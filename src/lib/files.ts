// Files attached to things: scripts, logos, contracts, intro music, short videos.
// Stored privately in the trip-files bucket under <trip_id>/; the field keeps a small
// reference per file. Pure helpers, no React.

export interface FileRef {
  path: string;
  name: string;
  size: number;
  type: string;
}

export type FileKind = "image" | "pdf" | "audio" | "video" | "doc" | "sheet" | "slides" | "text" | "font" | "archive" | "other";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

const EXT_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", heic: "image/heic", avif: "image/avif", svg: "image/svg+xml",
  pdf: "application/pdf", txt: "text/plain", md: "text/markdown", csv: "text/csv", rtf: "application/rtf",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", zip: "application/zip",
  mp3: "audio/mpeg", m4a: "audio/x-m4a", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
};

/** The types the bucket accepts (kept in step with migration 0019). */
export const ALLOWED_TYPES = new Set(Object.values(EXT_TYPES).concat(["audio/mp4", "audio/x-wav"]));

export const ACCEPT = Object.keys(EXT_TYPES).map((e) => `.${e}`).join(",");

const ext = (name: string) => name.toLowerCase().split(".").pop() ?? "";

/** The browser's type, or a guess from the extension when it gives none (common for .md, fonts). */
export function mimeFor(name: string, browserType: string): string {
  if (browserType && ALLOWED_TYPES.has(browserType)) return browserType;
  return EXT_TYPES[ext(name)] ?? browserType ?? "";
}

export function fileKind(f: Pick<FileRef, "name" | "type">): FileKind {
  const t = f.type || EXT_TYPES[ext(f.name)] || "";
  if (t.startsWith("image/")) return "image";
  if (t === "application/pdf") return "pdf";
  if (t.startsWith("audio/")) return "audio";
  if (t.startsWith("video/")) return "video";
  if (t.startsWith("font/")) return "font";
  if (t === "application/zip") return "archive";
  if (/spreadsheet|excel|csv/.test(t)) return "sheet";
  if (/presentation|powerpoint/.test(t)) return "slides";
  if (/word|opendocument\.text|rtf/.test(t)) return "doc";
  if (t.startsWith("text/")) return "text";
  return "other";
}

export const KIND_ICON: Record<FileKind, string> = {
  image: "🖼️", pdf: "📕", audio: "🎵", video: "🎬", doc: "📝", sheet: "📊", slides: "📽️", text: "📄", font: "🔤", archive: "🗜️", other: "📎",
};

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** A storage-safe file name that still reads like the original. */
export function safeName(name: string): string {
  const e = ext(name);
  const base = name.slice(0, name.length - (e && name.includes(".") ? e.length + 1 : 0));
  const clean = base.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";
  return e && name.includes(".") ? `${clean}.${e.replace(/[^\w]/g, "")}` : clean;
}

export function asFiles(v: unknown): FileRef[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (f): f is FileRef => !!f && typeof f === "object" && typeof (f as FileRef).path === "string" && typeof (f as FileRef).name === "string",
  );
}

/** Why a file can't be added, or null if it can. */
export function fileProblem(name: string, size: number, type: string): string | null {
  if (size > MAX_FILE_BYTES) return `${name} is ${formatBytes(size)}. Files can be up to 50 MB; link bigger ones (Drive, Dropbox, YouTube) instead.`;
  if (!ALLOWED_TYPES.has(mimeFor(name, type))) return `${name} isn't a type Driftbook can store. Try a PDF, Word doc, image, audio or short video.`;
  return null;
}

/** First image among the files: used as a cover on cards. */
export const firstImage = (files: FileRef[]) => files.find((f) => fileKind(f) === "image");
