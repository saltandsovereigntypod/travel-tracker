// Bring writing in from elsewhere: pasted text, Markdown, plain text and Word (.docx)
// files become page blocks (headings, paragraphs, bullets), so a whole back catalogue
// of scripts can be dropped in at once.

import { newBlock, type DocBlock } from "./pages";

/** Plain or Markdown-ish text → blocks. Blank lines and line breaks both start a new block. */
export function textToBlocks(text: string): DocBlock[] {
  const out: DocBlock[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) out.push(newBlock(`h${m[1].length}` as DocBlock["type"], { text: m[2] }));
    else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) out.push(newBlock("bullet", { text: m[1] }));
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) out.push(newBlock("numbered", { text: m[1] }));
    else if ((m = line.match(/^\s*>\s?(.*)$/))) out.push(newBlock("quote", { text: m[1] }));
    else if ((m = line.match(/^\s*-\s?\[( |x)\]\s+(.*)$/i))) out.push(newBlock("todo", { text: m[2], checked: m[1].toLowerCase() === "x" }));
    else out.push(newBlock("text", { text: line.trim() }));
  }
  return out;
}

export interface DocxParagraph {
  text: string;
  style: string;
  list: boolean;
}

/** Word's document.xml → paragraphs with their style (Heading1, Title…) and whether they're list items. */
export function docxParagraphs(xml: string): DocxParagraph[] {
  const out: DocxParagraph[] = [];
  const paras = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) ?? [];
  for (const p of paras) {
    const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
    const list = /<w:numPr>/.test(p);
    let text = "";
    for (const m of p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)) {
      if (m[0] === "<w:tab/>") text += "\t";
      else if (m[0] === "<w:br/>") text += "\n";
      else text += m[1];
    }
    text = text
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&amp;/g, "&");
    out.push({ text, style, list });
  }
  return out;
}

export function docxToBlocks(xml: string): { title: string | null; blocks: DocBlock[] } {
  let title: string | null = null;
  const blocks: DocBlock[] = [];
  for (const p of docxParagraphs(xml)) {
    const text = p.text.trim();
    if (!text) continue;
    const s = p.style.toLowerCase();
    if (s === "title" && !title) title = text;
    else if (/heading1$|^heading1|^berschrift1/.test(s)) blocks.push(newBlock("h1", { text }));
    else if (/heading2|^berschrift2/.test(s)) blocks.push(newBlock("h2", { text }));
    else if (/heading[3-9]|^berschrift[3-9]/.test(s)) blocks.push(newBlock("h3", { text }));
    else if (p.list) blocks.push(newBlock("bullet", { text }));
    else if (/quote/.test(s)) blocks.push(newBlock("quote", { text }));
    else blocks.push(newBlock("text", { text }));
  }
  return { title, blocks };
}

// ---------------------------------------------------------------- tiny zip reader
// Enough of the zip format to pull one file (word/document.xml) out of a .docx,
// using the browser's own deflate support. No library needed.

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function unzipEntry(buf: ArrayBuffer, name: string): Promise<Uint8Array | null> {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  // End of central directory: scan back for its signature.
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66_000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const entry = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    if (entry === name) {
      const lNameLen = v.getUint16(local + 26, true);
      const lExtraLen = v.getUint16(local + 28, true);
      const start = local + 30 + lNameLen + lExtraLen;
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** Read a script file the browser handed us. PDFs and others aren't read: they're attached instead. */
export async function readScriptFile(file: File): Promise<{ title: string; blocks: DocBlock[] } | null> {
  const base = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Untitled script";
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".docx")) {
    const xml = await unzipEntry(await file.arrayBuffer(), "word/document.xml");
    if (!xml) return null;
    const { title, blocks } = docxToBlocks(new TextDecoder().decode(xml));
    return { title: title ?? base, blocks };
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown") || file.type.startsWith("text/")) {
    const text = await file.text();
    const blocks = textToBlocks(text);
    // A Markdown file that opens with "# Title" uses it as the title.
    if (blocks[0]?.type === "h1") return { title: blocks[0].text || base, blocks: blocks.slice(1) };
    return { title: base, blocks };
  }
  return null;
}
