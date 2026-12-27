"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, Loader2, Paperclip, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useTrip } from "../TripProvider";
import { useToast } from "./Toast";
import { ACCEPT, KIND_ICON, fileKind, fileProblem, formatBytes, mimeFor, safeName, type FileRef } from "@/lib/files";
import { embedFor, type Embed } from "@/lib/embeds";

export const FILES_BUCKET = "trip-files";

// ---------------------------------------------------------------- signed links
// One shared cache of short-lived links for private files, so a grid of covers
// asks storage once per batch rather than once per card.

const cache = new Map<string, { url: string; at: number }>();
const listeners = new Set<() => void>();
const pending = new Set<string>();
let queued: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;

function flush() {
  timer = null;
  const batch = queued;
  queued = [];
  if (!batch.length) return;
  supabase()
    .storage.from(FILES_BUCKET)
    .createSignedUrls(batch, 3600)
    .then(({ data }) => {
      const now = Date.now();
      data?.forEach((d) => d.path && d.signedUrl && cache.set(d.path, { url: d.signedUrl, at: now }));
      batch.forEach((p) => pending.delete(p));
      version++;
      listeners.forEach((l) => l());
    });
}

function request(paths: string[]) {
  const now = Date.now();
  for (const p of paths) {
    const c = cache.get(p);
    if ((c && now - c.at < 50 * 60_000) || pending.has(p)) continue;
    pending.add(p);
    queued.push(p);
  }
  if (queued.length && !timer) timer = setTimeout(flush, 30);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Signed links for private files; undefined until they arrive. */
export function useFileUrls(paths: string[]): Record<string, string | undefined> {
  const key = paths.join("|");
  useSyncExternalStore(subscribe, () => version, () => 0);
  useEffect(() => {
    if (key) request(key.split("|"));
  }, [key]);
  const out: Record<string, string | undefined> = {};
  for (const p of paths) out[p] = cache.get(p)?.url;
  return out;
}

export const useFileUrl = (path: string | null | undefined) => useFileUrls(path ? [path] : [])[path ?? ""];

// ---------------------------------------------------------------- uploads

export function useUploadFiles() {
  const { tripId } = useTrip();
  const toast = useToast();
  return async (files: File[], folder = "files"): Promise<FileRef[]> => {
    const out: FileRef[] = [];
    for (const f of files) {
      const problem = fileProblem(f.name, f.size, f.type);
      if (problem) {
        toast.error(problem);
        continue;
      }
      const type = mimeFor(f.name, f.type);
      const path = `${tripId}/${folder}/${crypto.randomUUID().slice(0, 8)}-${safeName(f.name)}`;
      const { error } = await supabase().storage.from(FILES_BUCKET).upload(path, f, { contentType: type, upsert: false });
      if (error) {
        toast.error(`Couldn't upload ${f.name}: ${error.message}`);
        continue;
      }
      out.push({ path, name: f.name, size: f.size, type });
    }
    return out;
  };
}

export async function removeStoredFiles(paths: string[]) {
  if (paths.length) await supabase().storage.from(FILES_BUCKET).remove(paths);
}

// ---------------------------------------------------------------- display

/** A tile for one file: image thumbnail, audio/video player, or an icon with name and size. */
export function FileTile({ file, url, big, onRemove }: { file: FileRef; url?: string; big?: boolean; onRemove?: () => void }) {
  const kind = fileKind(file);
  return (
    <div className={big ? "file-tile big" : "file-tile"}>
      {kind === "image" && url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="file-thumb" style={{ backgroundImage: `url("${url.replace(/"/g, "")}")` }} aria-label={`Open ${file.name}`} />
      ) : big && kind === "audio" && url ? (
        <audio controls preload="none" src={url} style={{ width: "100%" }} />
      ) : big && kind === "video" && url ? (
        <video controls preload="metadata" src={url} style={{ width: "100%", borderRadius: 10, maxHeight: 360, background: "#000" }} />
      ) : (
        <span className="file-icon" aria-hidden>{KIND_ICON[kind]}</span>
      )}
      <span className="file-meta">
        <span className="truncate" title={file.name}>{file.name}</span>
        <span className="tiny muted">{formatBytes(file.size)}</span>
      </span>
      {url && (
        <a className="icon-btn" href={url} download={file.name} target="_blank" rel="noopener noreferrer" aria-label={`Download ${file.name}`} onClick={(e) => e.stopPropagation()}>
          <Download size={15} />
        </a>
      )}
      {onRemove && (
        <button type="button" className="icon-btn" onClick={onRemove} aria-label={`Remove ${file.name}`}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function FileList({ files, big, onRemove }: { files: FileRef[]; big?: boolean; onRemove?: (f: FileRef) => void }) {
  const urls = useFileUrls(files.map((f) => f.path));
  if (!files.length) return null;
  return (
    <div className={big ? "file-list big" : "file-list"}>
      {files.map((f) => <FileTile key={f.path} file={f} url={urls[f.path]} big={big} onRemove={onRemove && (() => onRemove(f))} />)}
    </div>
  );
}

/** Pick or drop files, upload them, and hand back the new list. */
export function FilesInput({ value, onChange, disabled, folder }: { value: FileRef[]; onChange: (v: FileRef[]) => void; disabled?: boolean; folder?: string }) {
  const upload = useUploadFiles();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    const added = await upload(Array.from(list), folder);
    setBusy(false);
    if (added.length) onChange([...value, ...added]);
  };
  return (
    <div
      className={over ? "files-input over" : "files-input"}
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) add(e.dataTransfer.files);
      }}
    >
      <FileList
        files={value}
        onRemove={
          disabled
            ? undefined
            : (f) => {
                if (!window.confirm(`Remove ${f.name}? The file is deleted for everyone.`)) return;
                onChange(value.filter((x) => x.path !== f.path));
                removeStoredFiles([f.path]);
              }
        }
      />
      {!disabled && (
        <button type="button" className="btn btn-sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 size={14} className="spin" /> : <Paperclip size={14} />} {busy ? "Uploading…" : value.length ? "Add more" : "Add files"}
          <span className="tiny muted hide-phone" style={{ marginLeft: 4 }}>or drop them here</span>
        </button>
      )}
      <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
    </div>
  );
}

// ---------------------------------------------------------------- embeds

/** A playable preview of a YouTube/Spotify/TikTok… link. */
export function EmbedFrame({ embed, title }: { embed: Embed; title?: string }) {
  const style: React.CSSProperties = embed.height
    ? { width: "100%", height: embed.height }
    : { width: embed.vertical ? "min(100%, 325px)" : "100%", aspectRatio: String(embed.ratio) };
  return (
    <iframe
      className="embed-frame"
      src={embed.src}
      title={title ?? `${embed.provider} player`}
      style={{ ...style, border: 0, borderRadius: 12, display: "block", background: "var(--surface-2, #eee)" }}
      loading="lazy"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
    />
  );
}

export function LinkEmbed({ url, title }: { url: string; title?: string }) {
  const e = embedFor(url);
  return e ? <EmbedFrame embed={e} title={title} /> : null;
}
