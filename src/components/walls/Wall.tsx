"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  StickyNote, Heading, ImagePlus, Link2, Palette, ListPlus, CheckSquare, ZoomIn, ZoomOut, Maximize,
  Spline, ArrowUpToLine, Copy, Trash2, Pencil, Send, Loader2, X, ExternalLink,
} from "lucide-react";
import { useTrip } from "../TripProvider";
import { useToast } from "../ui/Toast";
import { useIsPhone } from "../ui/hooks";
import { useFileUrl, useUploadFiles, removeStoredFiles, EmbedFrame } from "../ui/files";
import { useItemCover } from "../lists/Views";
import { useBoard, useSendCard } from "./useBoard";
import { embedFor, thumbnailFor } from "@/lib/embeds";
import { fileKind } from "@/lib/files";
import { statusField, type ListItem } from "@/lib/fields";
import { NOTE_COLORS, lineEnds, newCard, readingOrder, snap, type BoardKind, type WallCard, type WallCardType, type WallLine } from "@/lib/walls";

const MIN = { w: 80, h: 40 };
const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

/**
 * A pinboard: notes, pictures, links that play, color swatches and linked items, placed
 * anywhere and joined with arrows. On phones it becomes a tidy stack in reading order.
 */
export function Wall({ kind, itemId, empty }: { kind: Exclude<BoardKind, "cues">; itemId: string | null; empty?: React.ReactNode }) {
  const { canEdit, me } = useTrip();
  const phone = useIsPhone();
  const toast = useToast();
  const upload = useUploadFiles();
  const { cards, lines, change, pending } = useBoard(kind, itemId);
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [live, setLive] = useState<WallCard[] | null>(null);
  const [zoom, setZoom] = useState(1);
  const [adding, setAdding] = useState<null | "link" | "item">(null);
  const [busy, setBusy] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const shown = live ?? cards;
  const folder = `walls/${itemId ?? kind}`;

  const add = (type: WallCardType, extra: Partial<WallCard> = {}, at?: { x: number; y: number }) => {
    const c = newCard(type, cards, { by: me, ...extra }, at);
    change((d) => ({ blocks: [...d.blocks, c] }));
    setSel(c.id);
    if (type === "note" || type === "heading" || type === "todo") setEditing(c.id);
    return c;
  };
  const patch = (id: string, p: Partial<WallCard>) => change((d) => ({ blocks: d.blocks.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  const removeCard = (id: string) => {
    const c = cards.find((x) => x.id === id);
    change((d) => ({ blocks: d.blocks.filter((x) => x.id !== id), lines: d.lines.filter((l) => l.from !== id && l.to !== id) }));
    // Pictures can be duplicated or sent elsewhere; only delete the file when nothing else shows it.
    if (c?.file && !cards.some((x) => x.id !== id && x.file?.path === c.file!.path)) void removeStoredFiles([c.file.path]);
    setSel(null);
    setEditing(null);
  };
  const toFront = (id: string) => patch(id, { z: Math.max(0, ...cards.map((c) => c.z)) + 1 });
  const duplicate = (id: string) => {
    const c = cards.find((x) => x.id === id);
    if (!c) return;
    // A copy of a picture points at the same file; deleting one copy shouldn't delete the file.
    const fresh = newCard(c.type, cards, {}, { x: c.x + 24, y: c.y + 24 });
    const copy: WallCard = { ...c, id: fresh.id, x: fresh.x, y: fresh.y, z: fresh.z, by: me };
    change((d) => ({ blocks: [...d.blocks, copy] }));
    setSel(copy.id);
  };
  const connect = (from: string, to: string) => {
    if (from === to) return;
    const line: WallLine = { id: crypto.randomUUID().slice(0, 12), from, to };
    change((d) => ({ lines: [...d.lines, line] }));
  };

  async function addFiles(files: File[], at?: { x: number; y: number }) {
    if (!files.length) return;
    setBusy(true);
    const refs = await upload(files, folder);
    setBusy(false);
    let pos = at;
    let made: WallCard[] = [];
    for (const f of refs) {
      const type: WallCardType = fileKind(f) === "image" ? "image" : "link";
      const c = newCard(type, [...cards, ...made], { file: f, text: type === "link" ? f.name : "", by: me, ...(type === "link" ? { h: 96 } : {}) }, pos);
      made = [...made, c];
      if (pos) pos = { x: pos.x + 24, y: pos.y + 24 };
    }
    if (made.length) change((d) => ({ blocks: [...d.blocks, ...made] }));
  }

  const pointAt = (clientX: number, clientY: number) => {
    const el = viewport.current!;
    const r = el.getBoundingClientRect();
    return { x: snap(Math.max(0, (clientX - r.left + el.scrollLeft) / zoom - 40)), y: snap(Math.max(0, (clientY - r.top + el.scrollTop) / zoom - 30)) };
  };

  // Paste a picture, a link or some text straight onto the wall.
  function onPaste(e: React.ClipboardEvent) {
    if (!canEdit || editing) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea")) return;
    const files = Array.from(e.clipboardData.files);
    if (files.length) {
      e.preventDefault();
      void addFiles(files);
      return;
    }
    const text = e.clipboardData.getData("text/plain").trim();
    if (!text) return;
    e.preventDefault();
    if (isUrl(text)) addLink(text);
    else add("note", { text });
  }

  function addLink(url: string) {
    const e = embedFor(url);
    const size = e ? (e.vertical ? { w: 260, h: 470 } : e.height ? { w: 340, h: e.height + 8 } : { w: 360, h: 236 }) : thumbnailFor(url) ? { w: 300, h: 210 } : { w: 280, h: 96 };
    add("link", { url, ...size });
  }

  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (editing || !sel) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (sel.startsWith("line:")) {
          const id = sel.slice(5);
          change((d) => ({ lines: d.lines.filter((l) => l.id !== id) }));
          setSel(null);
        } else removeCard(sel);
      } else if (e.key === "Escape") {
        setSel(null);
        setConnectFrom(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function startDrag(e: React.PointerEvent, card: WallCard, mode: "move" | "resize") {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (mode === "move" && target.closest("textarea, input, button, a, select, .wall-noddrag")) return;
    if (connectFrom && mode === "move") {
      e.preventDefault();
      connect(connectFrom, card.id);
      setConnectFrom(null);
      setSel(card.id);
      return;
    }
    if (!canEdit) {
      setSel(card.id);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (editing !== card.id) setEditing(null);
    setSel(card.id);
    const sx = e.clientX;
    const sy = e.clientY;
    const o = { ...card };
    let latest: WallCard[] | null = null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / zoom;
      const dy = (ev.clientY - sy) / zoom;
      if (!latest && Math.abs(dx) + Math.abs(dy) < 3) return;
      latest = cards.map((c) =>
        c.id !== card.id
          ? c
          : mode === "move"
            ? { ...c, x: Math.max(0, snap(o.x + dx)), y: Math.max(0, snap(o.y + dy)) }
            : { ...c, w: Math.max(MIN.w, snap(o.w + dx)), h: Math.max(MIN.h, snap(o.h + dy)) },
      );
      setLive(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (latest) change({ blocks: latest });
      setLive(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  const width = Math.max(1400, ...shown.map((c) => c.x + c.w + 400));
  const height = Math.max(900, ...shown.map((c) => c.y + c.h + 300));
  const byId = useMemo(() => new Map(shown.map((c) => [c.id, c])), [shown]);
  const selCard = sel && !sel.startsWith("line:") ? byId.get(sel) : undefined;

  const toolbar = canEdit && (
    <div className="wall-toolbar">
      <button className="btn btn-sm" onClick={() => add("note")}><StickyNote size={15} /> Note</button>
      <button className="btn btn-sm" onClick={() => fileInput.current?.click()} disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <ImagePlus size={15} />} Picture or file</button>
      <button className={clsx("btn btn-sm", adding === "link" && "btn-primary")} onClick={() => setAdding(adding === "link" ? null : "link")}><Link2 size={15} /> Link</button>
      <button className="btn btn-sm" onClick={() => add("heading", { text: "" })}><Heading size={15} /> <span className="hide-phone">Heading</span></button>
      <button className="btn btn-sm" onClick={() => add("todo", { text: "", done: false })}><CheckSquare size={15} /> <span className="hide-phone">To-do</span></button>
      <button className="btn btn-sm" onClick={() => add("swatch")}><Palette size={15} /> <span className="hide-phone">Color</span></button>
      <button className={clsx("btn btn-sm", adding === "item" && "btn-primary")} onClick={() => setAdding(adding === "item" ? null : "item")}><ListPlus size={15} /> <span className="hide-phone">Linked card</span></button>
      {!phone && (
        <span className="row" style={{ gap: 2, marginLeft: "auto" }}>
          {pending && <span className="tiny muted row" style={{ gap: 4, marginRight: 6 }}><Loader2 size={12} className="spin" /> Saving</span>}
          <button className="icon-btn" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))} aria-label="Zoom out"><ZoomOut size={16} /></button>
          <button className="btn btn-ghost btn-sm" onClick={() => setZoom(1)} aria-label="Reset zoom">{Math.round(zoom * 100)}%</button>
          <button className="icon-btn" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(2)))} aria-label="Zoom in"><ZoomIn size={16} /></button>
          <button
            className="icon-btn"
            aria-label="Fit everything"
            onClick={() => {
              const el = viewport.current;
              if (!el || !cards.length) return;
              const w = Math.max(...cards.map((c) => c.x + c.w)) + 40;
              const h = Math.max(...cards.map((c) => c.y + c.h)) + 40;
              setZoom(Math.max(0.4, Math.min(1, +Math.min(el.clientWidth / w, el.clientHeight / h).toFixed(2))));
              el.scrollTo({ left: 0, top: 0 });
            }}
          >
            <Maximize size={16} />
          </button>
        </span>
      )}
      <input ref={fileInput} type="file" multiple hidden onChange={(e) => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
    </div>
  );

  const adder = adding === "link" ? (
    <LinkAdder onAdd={(u) => { addLink(u); setAdding(null); }} onClose={() => setAdding(null)} />
  ) : adding === "item" ? (
    <ItemAdder exclude={itemId} onAdd={(id) => { add("item", { itemId: id }); setAdding(null); }} onClose={() => setAdding(null)} />
  ) : null;

  const cardTools = (c: WallCard) =>
    canEdit && (
      <CardTools
        card={c}
        kind={kind}
        phone={phone}
        connecting={connectFrom === c.id}
        onEdit={() => setEditing(c.id)}
        onColor={(color) => patch(c.id, { color })}
        onConnect={() => { setConnectFrom(connectFrom === c.id ? null : c.id); if (connectFrom !== c.id) toast.info("Now tap the card to draw an arrow to."); }}
        onFront={() => toFront(c.id)}
        onDuplicate={() => duplicate(c.id)}
        onDelete={() => removeCard(c.id)}
        onSent={() => {
          change((d) => ({ blocks: d.blocks.filter((x) => x.id !== c.id), lines: d.lines.filter((l) => l.from !== c.id && l.to !== c.id) }));
          setSel(null);
        }}
      />
    );

  if (phone) {
    const ordered = readingOrder(shown);
    return (
      <div className="wall wall-phone" onPaste={onPaste}>
        {toolbar}
        {adder}
        {!ordered.length && <div className="wall-empty">{empty}</div>}
        <div className="wall-stack">
          {ordered.map((c) => (
            <div key={c.id} className={clsx("wall-stack-item", sel === c.id && "selected")} onClick={() => { if (connectFrom && connectFrom !== c.id) { connect(connectFrom, c.id); setConnectFrom(null); } setSel(c.id); }}>
              <CardBody card={c} editing={editing === c.id} canEdit={canEdit} stacked onPatch={(p) => patch(c.id, p)} onDone={() => setEditing(null)} />
              <LinkedTo card={c} lines={lines} byId={byId} />
              {sel === c.id && cardTools(c)}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="wall">
      {toolbar}
      {adder}
      {connectFrom && <p className="tiny wall-hint">Click the card to draw an arrow to. <button className="btn btn-ghost btn-sm" onClick={() => setConnectFrom(null)}>Cancel</button></p>}
      <div
        ref={viewport}
        className={clsx("wall-viewport", connectFrom && "connecting")}
        tabIndex={0}
        onPaste={onPaste}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("wall-inner")) {
            setSel(null);
            setEditing(null);
            setConnectFrom(null);
          }
        }}
        onDoubleClick={(e) => {
          if (!canEdit || (e.target as HTMLElement).closest(".wall-card")) return;
          add("note", {}, pointAt(e.clientX, e.clientY));
        }}
        onDragOver={(e) => {
          if (canEdit && e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!canEdit) return;
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files);
          if (files.length) void addFiles(files, pointAt(e.clientX, e.clientY));
          else {
            const u = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
            if (u && isUrl(u)) addLink(u.trim());
          }
        }}
      >
        <div style={{ width: width * zoom, height: height * zoom, position: "relative" }}>
          <div className="wall-inner" style={{ width, height, transform: `scale(${zoom})` }}>
            <svg className="wall-lines" width={width} height={height}>
              <defs>
                <marker id="wall-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
                </marker>
              </defs>
              {lines.map((l) => {
                const a = byId.get(l.from);
                const b = byId.get(l.to);
                const p = a && b ? lineEnds(a, b) : null;
                if (!p) return null;
                const on = sel === `line:${l.id}`;
                return (
                  <g key={l.id} className={clsx("wall-line", on && "on")} onPointerDown={(e) => { e.stopPropagation(); setSel(`line:${l.id}`); }}>
                    <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="transparent" strokeWidth={14} />
                    <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="currentColor" strokeWidth={on ? 3 : 2} markerEnd="url(#wall-arrow)" />
                    {on && canEdit && (
                      <foreignObject x={(p.x1 + p.x2) / 2 - 16} y={(p.y1 + p.y2) / 2 - 16} width={32} height={32}>
                        <button className="icon-btn wall-line-del" aria-label="Remove arrow" onClick={() => { change((d) => ({ lines: d.lines.filter((x) => x.id !== l.id) })); setSel(null); }}><X size={14} /></button>
                      </foreignObject>
                    )}
                  </g>
                );
              })}
            </svg>
            {[...shown].sort((a, b) => a.z - b.z).map((c) => (
              <div
                key={c.id}
                className={clsx("wall-card", `wall-${c.type}`, sel === c.id && "selected", connectFrom && connectFrom !== c.id && "target")}
                style={{ left: c.x, top: c.y, width: c.w, height: c.h, zIndex: c.z, background: c.type === "note" ? c.color : undefined }}
                onPointerDown={(e) => startDrag(e, c, "move")}
                onDoubleClick={(e) => { e.stopPropagation(); if (canEdit) setEditing(c.id); }}
              >
                <CardBody card={c} editing={editing === c.id} canEdit={canEdit} selected={sel === c.id} onPatch={(p) => patch(c.id, p)} onDone={() => setEditing(null)} />
                {canEdit && sel === c.id && <span className="wall-resize" onPointerDown={(e) => startDrag(e, c, "resize")} aria-hidden />}
              </div>
            ))}
            {selCard && !live && (
              <div className="wall-tools-float" style={{ left: selCard.x, top: Math.max(0, selCard.y - 46), zIndex: 100000 }}>
                {cardTools(selCard)}
              </div>
            )}
          </div>
        </div>
        {!shown.length && <div className="wall-empty">{empty}</div>}
      </div>
      {canEdit && <p className="tiny muted" style={{ marginTop: 6 }}>Double-click anywhere for a note. Drop pictures or links on the board, or paste them. Select a card, then <Spline size={12} style={{ verticalAlign: "-2px" }} /> to draw an arrow.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- card contents

function CardBody({ card: c, editing, canEdit, selected, stacked, onPatch, onDone }: { card: WallCard; editing: boolean; canEdit: boolean; selected?: boolean; stacked?: boolean; onPatch: (p: Partial<WallCard>) => void; onDone: () => void }) {
  const text = (placeholder: string, cls: string) =>
    editing && canEdit ? (
      <textarea
        className={clsx("wall-text-input", cls)}
        autoFocus
        defaultValue={c.text ?? ""}
        placeholder={placeholder}
        onBlur={(e) => { if (e.target.value !== (c.text ?? "")) onPatch({ text: e.target.value }); onDone(); }}
        onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) (e.target as HTMLTextAreaElement).blur(); if (e.key === "Enter" && c.type !== "note") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
      />
    ) : (
      <div className={clsx("wall-text", cls, !c.text && "muted")}>{c.text || (canEdit ? placeholder : "")}</div>
    );

  switch (c.type) {
    case "note":
      return <div className="wall-note-body" style={stacked ? { background: c.color } : undefined}>{text("Write something…", "")}</div>;
    case "heading":
      return text("Heading", "wall-heading-text");
    case "todo":
      return (
        <label className="wall-todo-body">
          <input type="checkbox" checked={!!c.done} disabled={!canEdit} onChange={(e) => onPatch({ done: e.target.checked })} className="wall-noddrag" />
          <span className={clsx(c.done && "done")} style={{ flex: 1, minWidth: 0 }}>{text("To-do", "")}</span>
        </label>
      );
    case "swatch":
      return (
        <div className="wall-swatch-body">
          <div className="wall-swatch-chip" style={{ background: c.color }} />
          <span className="tiny">{c.text || c.color}</span>
        </div>
      );
    case "image":
      return <ImageBody card={c} stacked={stacked} caption={editing || c.text ? text("Caption", "wall-caption") : null} />;
    case "link":
      return <LinkBody card={c} selected={!!selected || !!stacked} caption={editing || c.text ? text("Caption", "wall-caption") : null} />;
    case "item":
      return <ItemBody card={c} />;
  }
}

function ImageBody({ card: c, stacked, caption }: { card: WallCard; stacked?: boolean; caption: React.ReactNode }) {
  const url = useFileUrl(c.file?.path);
  return (
    <div className="wall-image-body">
      {url ? <img src={url} alt={c.text || c.file?.name || ""} draggable={false} style={stacked ? { maxHeight: 420, height: "auto" } : undefined} /> : <div className="wall-image-ph"><Loader2 size={16} className="spin" /></div>}
      {caption}
    </div>
  );
}

function LinkBody({ card: c, selected, caption }: { card: WallCard; selected: boolean; caption: React.ReactNode }) {
  const fileUrl = useFileUrl(c.file?.path);
  if (c.file) {
    return (
      <div className="wall-link-body plain">
        <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="wall-noddrag row" style={{ gap: 8 }}><ExternalLink size={14} /> <span className="truncate">{c.file.name}</span></a>
        {caption}
      </div>
    );
  }
  const url = c.url ?? "";
  const embed = embedFor(url);
  const thumb = thumbnailFor(url);
  return (
    <div className="wall-link-body">
      {embed ? (
        <div className="wall-embed" style={{ pointerEvents: selected ? "auto" : "none" }}>
          <EmbedFrame embed={{ ...embed, height: embed.height, ratio: embed.ratio }} />
        </div>
      ) : thumb ? (
        <div className="wall-thumb" style={{ backgroundImage: `url("${thumb}")` }} />
      ) : null}
      <a href={url} target="_blank" rel="noopener noreferrer" className="wall-noddrag wall-link-url row" style={{ gap: 6 }}>
        <ExternalLink size={13} /> <span className="truncate">{hostOf(url)}</span>
      </a>
      {caption}
    </div>
  );
}

function ItemBody({ card: c }: { card: WallCard }) {
  const { rows, tripId } = useTrip();
  const item = rows.list_items.find((i) => i.id === c.itemId);
  const list = item ? rows.lists.find((l) => l.id === item.list_id) : undefined;
  if (!item || !list) return <div className="wall-item-body muted small">This card was deleted.</div>;
  return <ItemBodyInner item={item} list={list} href={`/trips/${tripId}/lists/${list.id}?item=${item.id}`} />;
}

function ItemBodyInner({ item, list, href }: { item: ListItem; list: Parameters<typeof useItemCover>[0]; href: string }) {
  const cover = useItemCover(list, item);
  const sf = statusField(list);
  const st = sf?.options?.find((o) => o.id === item.values[sf.id]);
  return (
    <div className="wall-item-body">
      {cover && <div className="wall-item-cover" style={{ backgroundImage: `url("${cover.src.replace(/"/g, "")}")` }} />}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="tiny muted">{list.icon} {(list.settings as { titleLabel?: string })?.titleLabel ?? list.name}</div>
        <Link href={href} className="wall-noddrag wall-item-title">{item.title || "Untitled"}</Link>
        {st && <div className="tiny muted">{st.label}</div>}
      </div>
    </div>
  );
}

function LinkedTo({ card, lines, byId }: { card: WallCard; lines: WallLine[]; byId: Map<string, WallCard> }) {
  const out = lines.filter((l) => l.from === card.id).map((l) => byId.get(l.to)).filter(Boolean) as WallCard[];
  if (!out.length) return null;
  const label = (c: WallCard) => (c.text?.trim() ? c.text.trim().slice(0, 40) : c.type === "image" ? "a picture" : c.type === "link" ? hostOf(c.url ?? "") : c.type);
  return <div className="tiny muted" style={{ marginTop: 4 }}>→ {out.map(label).join(", ")}</div>;
}

// ---------------------------------------------------------------- tools

function CardTools({
  card, kind, phone, connecting, onEdit, onColor, onConnect, onFront, onDuplicate, onDelete, onSent,
}: {
  card: WallCard; kind: BoardKind; phone: boolean; connecting: boolean;
  onEdit: () => void; onColor: (c: string) => void; onConnect: () => void; onFront: () => void; onDuplicate: () => void; onDelete: () => void; onSent: () => void;
}) {
  const [send, setSend] = useState(false);
  const editable = ["note", "heading", "todo", "image", "link", "swatch"].includes(card.type);
  return (
    <div className="wall-tools" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {card.type === "note" && NOTE_COLORS.map((col) => (
        <button key={col} className={clsx("wall-dot", card.color === col && "on")} style={{ background: col }} onClick={() => onColor(col)} aria-label="Note color" />
      ))}
      {card.type === "swatch" && (
        <input type="color" value={card.color ?? "#e07a5f"} onChange={(e) => onColor(e.target.value)} aria-label="Swatch color" className="wall-color-input" />
      )}
      {editable && <button className="icon-btn" onClick={onEdit} aria-label={card.type === "image" || card.type === "link" || card.type === "swatch" ? "Edit caption" : "Edit text"} title="Edit"><Pencil size={15} /></button>}
      <button className={clsx("icon-btn", connecting && "active")} onClick={onConnect} aria-label="Draw an arrow" title="Draw an arrow"><Spline size={15} /></button>
      {!phone && <button className="icon-btn" onClick={onFront} aria-label="Bring to front" title="Bring to front"><ArrowUpToLine size={15} /></button>}
      <button className="icon-btn" onClick={onDuplicate} aria-label="Duplicate" title="Duplicate"><Copy size={15} /></button>
      <button className={clsx("icon-btn", send && "active")} onClick={() => setSend((s) => !s)} aria-label={kind === "research" ? "Send to an item" : "Move to another board"} title={kind === "research" ? "Send to an episode, guest…" : "Move to another board"}><Send size={15} /></button>
      <button className="icon-btn danger" onClick={onDelete} aria-label="Delete" title="Delete"><Trash2 size={15} /></button>
      {send && <SendTo card={card} onSent={onSent} research={kind !== "research"} />}
    </div>
  );
}

function SendTo({ card, onSent, research }: { card: WallCard; onSent: () => void; research: boolean }) {
  const { rows } = useTrip();
  const toast = useToast();
  const sendCard = useSendCard();
  const groups = rows.lists.map((l) => ({ list: l, items: rows.list_items.filter((i) => i.list_id === l.id) })).filter((g) => g.items.length);
  return (
    <select
      className="input wall-send"
      value=""
      autoFocus
      onChange={async (e) => {
        const v = e.target.value;
        if (!v) return;
        const ok = v === "research" ? await sendCard("research", null, card) : await sendCard("mood", v, card);
        if (ok) {
          toast.success(v === "research" ? "Moved to the wall." : `Sent to ${rows.list_items.find((i) => i.id === v)?.title || "its board"}.`);
          onSent();
        }
      }}
      aria-label="Send this card to"
    >
      <option value="">Send to…</option>
      {research && <option value="research">The space&apos;s wall</option>}
      {groups.map((g) => (
        <optgroup key={g.list.id} label={`${g.list.icon} ${g.list.name}`}>
          {g.items.map((i) => <option key={i.id} value={i.id}>{i.title || "Untitled"}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

function LinkAdder({ onAdd, onClose }: { onAdd: (url: string) => void; onClose: () => void }) {
  const [v, setV] = useState("");
  const ok = isUrl(v) || isUrl(`https://${v}`);
  return (
    <form
      className="wall-adder"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onAdd(isUrl(v) ? v.trim() : `https://${v.trim()}`);
      }}
    >
      <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste a link: YouTube, Spotify, TikTok, an article…" aria-label="Link" />
      <button className="btn btn-primary btn-sm" disabled={!ok}>Add</button>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
    </form>
  );
}

function ItemAdder({ exclude, onAdd, onClose }: { exclude: string | null; onAdd: (id: string) => void; onClose: () => void }) {
  const { rows } = useTrip();
  const groups = rows.lists.map((l) => ({ list: l, items: rows.list_items.filter((i) => i.list_id === l.id && i.id !== exclude) })).filter((g) => g.items.length);
  return (
    <div className="wall-adder">
      <select className="input" autoFocus value="" onChange={(e) => e.target.value && onAdd(e.target.value)} aria-label="Pick something to pin">
        <option value="">Pin a guest, sponsor, episode…</option>
        {groups.map((g) => (
          <optgroup key={g.list.id} label={`${g.list.icon} ${g.list.name}`}>
            {g.items.map((i) => <option key={i.id} value={i.id}>{i.title || "Untitled"}</option>)}
          </optgroup>
        ))}
      </select>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
    </div>
  );
}

