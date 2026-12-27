import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { asFiles, fileKind, fileProblem, formatBytes, mimeFor, safeName, firstImage } from "@/lib/files";
import { embedFor, thumbnailFor } from "@/lib/embeds";
import { docxToBlocks, readScriptFile, textToBlocks, unzipEntry } from "@/lib/script-import";
import { pageStats } from "@/lib/pages";
import { coverField, type ListDef } from "@/lib/fields";

describe("files", () => {
  it("knows types from names when the browser doesn't", () => {
    expect(mimeFor("logo.SVG", "")).toBe("image/svg+xml");
    expect(mimeFor("ep1.m4a", "")).toMatch(/audio/);
    expect(fileKind({ name: "contract.pdf", type: "application/pdf" })).toBe("pdf");
    expect(fileKind({ name: "intro.mp3", type: "audio/mpeg" })).toBe("audio");
    expect(fileKind({ name: "a.docx", type: "" })).toBe("doc");
  });
  it("explains what's wrong with a file", () => {
    expect(fileProblem("big.mov", 60 * 1024 * 1024, "video/quicktime")).toMatch(/50/);
    expect(fileProblem("x.exe", 10, "application/x-msdownload")).toBeTruthy();
    expect(fileProblem("ok.png", 10, "image/png")).toBeNull();
  });
  it("formats and cleans", () => {
    expect(formatBytes(1536)).toBe("2 KB");
    expect(formatBytes(3.4 * 1024 * 1024)).toMatch(/3\.4 MB/);
    expect(safeName("My Logo (final)!!.png")).not.toMatch(/[ ()!]/);
    expect(safeName("My Logo (final)!!.png")).toMatch(/\.png$/);
  });
  it("reads stored values safely", () => {
    expect(asFiles(null)).toEqual([]);
    expect(asFiles([{ path: "a/b.png", name: "b.png", size: 1, type: "image/png" }, { nope: 1 }])).toHaveLength(1);
    expect(firstImage(asFiles([{ path: "a", name: "a.pdf", size: 1, type: "application/pdf" }, { path: "b", name: "b.jpg", size: 1, type: "image/jpeg" }]))?.path).toBe("b");
  });
  it("picks the cover field", () => {
    const list = { id: "l", fields: [{ id: "f1", name: "Files", type: "files" }, { id: "f2", name: "Art", type: "files" }], settings: {} } as unknown as ListDef;
    expect(coverField(list)?.id).toBe("f1");
    expect(coverField({ ...list, settings: { coverField: "f2" } })?.id).toBe("f2");
    expect(coverField({ ...list, settings: { coverField: "none" } })).toBeUndefined();
  });
});

describe("embeds", () => {
  it("plays YouTube videos and Shorts", () => {
    expect(embedFor("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.src).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(embedFor("https://youtu.be/dQw4w9WgXcQ?t=3")?.src).toContain("/embed/dQw4w9WgXcQ");
    const short = embedFor("https://youtube.com/shorts/abcDEF12345");
    expect(short?.vertical).toBe(true);
    expect(thumbnailFor("https://youtu.be/dQw4w9WgXcQ")).toContain("dQw4w9WgXcQ");
  });
  it("plays podcasts", () => {
    expect(embedFor("https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk")?.src).toContain("open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk");
    expect(embedFor("https://podcasts.apple.com/us/podcast/some-show/id123456789?i=1000600000000")?.src).toContain("embed.podcasts.apple.com");
  });
  it("handles TikTok and leaves other links alone", () => {
    expect(embedFor("https://www.tiktok.com/@someone/video/7234567890123456789")?.vertical).toBe(true);
    expect(embedFor("https://example.com/page")).toBeNull();
    expect(embedFor("not a url")).toBeNull();
  });
});

describe("script import", () => {
  it("turns pasted writing into blocks", () => {
    const b = textToBlocks("# Cold open\nIt was 1693.\n\n- first\n- second\n1. one\n> a quote\nPlain line");
    expect(b.map((x) => x.type)).toEqual(["h1", "text", "bullet", "bullet", "numbered", "quote", "text"]);
    expect(b[1].text).toBe("It was 1693.");
  });
  it("reads Word headings and lists", () => {
    const xml = `<w:document><w:body>
      <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>The Salem Trials</w:t></w:r></w:p>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Cold open</w:t></w:r></w:p>
      <w:p><w:r><w:t xml:space="preserve">Rain &amp; </w:t></w:r><w:r><w:t>fog.</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Point</w:t></w:r></w:p>
      <w:p></w:p>
    </w:body></w:document>`;
    const { title, blocks } = docxToBlocks(xml);
    expect(title).toBe("The Salem Trials");
    expect(blocks.map((b) => [b.type, b.text])).toEqual([["h1", "Cold open"], ["text", "Rain & fog."], ["bullet", "Point"]]);
  });
  it("unzips a .docx and reads it", async () => {
    const xml = `<w:document><w:body><w:p><w:r><w:t>Hello there friend</w:t></w:r></w:p></w:body></w:document>`;
    const buf = zip("word/document.xml", Buffer.from(xml));
    const out = await unzipEntry(buf, "word/document.xml");
    expect(new TextDecoder().decode(out!)).toBe(xml);
    const file = new File([buf], "episode_12-script.docx");
    const read = await readScriptFile(file);
    expect(read?.title).toBe("episode 12 script");
    expect(read?.blocks[0].text).toBe("Hello there friend");
  });
  it("uses a Markdown title and skips PDFs", async () => {
    const md = await readScriptFile(new File(["# Witches\n\nBody text"], "w.md", { type: "text/markdown" }));
    expect(md?.title).toBe("Witches");
    expect(md?.blocks).toHaveLength(1);
    expect(await readScriptFile(new File(["%PDF"], "x.pdf", { type: "application/pdf" }))).toBeNull();
  });
  it("counts words and read-aloud time", () => {
    const words = Array.from({ length: 300 }, () => "word").join(" ");
    expect(pageStats(textToBlocks(words))).toEqual({ words: 300, minutes: 2 });
    expect(pageStats([])).toEqual({ words: 0, minutes: 0 });
    expect(pageStats(textToBlocks("- — -\nreal words here"))).toEqual({ words: 3, minutes: 1 });
  });
});

/** A one-file deflated zip, the way Word writes them. */
function zip(name: string, data: Buffer): ArrayBuffer {
  const comp = deflateRawSync(data);
  const n = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(n.length, 28); central.writeUInt32LE(0, 42);
  const cdOffset = 30 + n.length + comp.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  const all = Buffer.concat([local, n, comp, central, n, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}
