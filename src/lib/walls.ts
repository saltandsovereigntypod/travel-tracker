// Walls: free-form visual boards, like a pinboard. Every item in a list (an episode, a guest,
// a vendor) can have its own moodboard, and every space has a wall for loose research.
// Cue cards are the same cards laid out in columns: an episode's running order.

import type { FileRef } from "./files";

export type BoardKind = "mood" | "cues" | "research";

export type WallCardType = "note" | "heading" | "image" | "link" | "swatch" | "item" | "todo";

export interface WallCard {
  id: string;
  type: WallCardType;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  /** note, heading, todo, link caption, cue text */
  text?: string;
  /** note paper color or swatch color (hex) */
  color?: string;
  file?: FileRef;
  url?: string;
  /** item: a list item it points to (a guest, a sponsor, another episode) */
  itemId?: string;
  done?: boolean;
  /** cue cards: which column */
  col?: string;
  /** cue cards: rough minutes this segment runs */
  minutes?: number;
  /** cue cards: an ad read for this sponsor */
  sponsorId?: string;
  /** who added it */
  by?: string;
}

export interface WallLine {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface Board {
  id: string;
  trip_id: string;
  item_id: string | null;
  kind: BoardKind;
  blocks: WallCard[];
  lines: WallLine[];
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export const NOTE_COLORS = ["#fff6bf", "#ffe1d6", "#dff3e4", "#dcecff", "#efe1ff", "#ffffff"];

export const CARD_SIZE: Record<WallCardType, { w: number; h: number }> = {
  note: { w: 220, h: 150 },
  heading: { w: 320, h: 56 },
  image: { w: 240, h: 200 },
  link: { w: 300, h: 220 },
  swatch: { w: 120, h: 120 },
  item: { w: 240, h: 96 },
  todo: { w: 240, h: 56 },
};

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14));

/** A new card placed in the next free spot, below and to the right of what's there. */
export function newCard(type: WallCardType, cards: WallCard[], extra: Partial<WallCard> = {}, at?: { x: number; y: number }): WallCard {
  const size = CARD_SIZE[type];
  const pos = at ?? freeSpot(cards, size.w);
  return {
    id: uid(),
    type,
    ...size,
    ...pos,
    z: Math.max(0, ...cards.map((c) => c.z)) + 1,
    ...(type === "note" ? { color: NOTE_COLORS[cards.filter((c) => c.type === "note").length % NOTE_COLORS.length], text: "" } : {}),
    ...(type === "swatch" ? { color: "#e07a5f" } : {}),
    ...extra,
  };
}

/** Somewhere new cards can go: the next spot in rows of four, below the lowest card. */
export function freeSpot(cards: WallCard[], w = 240): { x: number; y: number } {
  if (!cards.length) return { x: 40, y: 40 };
  const bottom = Math.max(...cards.map((c) => c.y + c.h));
  const lastRow = cards.filter((c) => c.y + c.h > bottom - 40);
  const right = Math.max(...lastRow.map((c) => c.x + c.w));
  if (right + 24 + w <= 1200) return { x: snap(right + 24), y: snap(Math.min(...lastRow.map((c) => c.y))) };
  return { x: 40, y: snap(bottom + 32) };
}

export const snap = (n: number, grid = 8) => Math.round(n / grid) * grid;

/** Reading order for phones and printouts: top to bottom, then left to right. */
export function readingOrder(cards: WallCard[]): WallCard[] {
  return [...cards].sort((a, b) => (Math.abs(a.y - b.y) < 40 ? a.x - b.x : a.y - b.y));
}

/** Where the straight line between two cards' centers leaves each card. */
export function lineEnds(a: WallCard, b: WallCard): { x1: number; y1: number; x2: number; y2: number } | null {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = cb.x - ca.x;
  const dy = cb.y - ca.y;
  if (!dx && !dy) return null;
  const edge = (c: WallCard, sx: number, sy: number, from: { x: number; y: number }) => {
    const tx = sx ? c.w / 2 / Math.abs(sx) : Infinity;
    const ty = sy ? c.h / 2 / Math.abs(sy) : Infinity;
    const t = Math.min(tx, ty);
    return { x: from.x + sx * t, y: from.y + sy * t };
  };
  const p1 = edge(a, dx, dy, ca);
  const p2 = edge(b, -dx, -dy, cb);
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
}

/** Drop lines whose cards are gone (and duplicates). */
export function cleanLines(lines: WallLine[], cards: WallCard[]): WallLine[] {
  const ids = new Set(cards.map((c) => c.id));
  const seen = new Set<string>();
  return lines.filter((l) => {
    const k = [l.from, l.to].sort().join(">");
    if (!ids.has(l.from) || !ids.has(l.to) || l.from === l.to || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------------------------------------------------------------- cue cards

export interface CueColumn {
  id: string;
  name: string;
  hint: string;
}

export const CUE_COLUMNS: CueColumn[] = [
  { id: "intro", name: "Intro", hint: "Cold open, hook, welcome" },
  { id: "segments", name: "Segments", hint: "The main beats, in order" },
  { id: "ads", name: "Ad reads", hint: "Sponsor spots and plugs" },
  { id: "outro", name: "Outro", hint: "Wrap-up, call to action, next week" },
];

/** Cards of one column in running order (cue cards keep their order in y). */
export const cuesIn = (cards: WallCard[], col: string) => cards.filter((c) => (c.col ?? "segments") === col).sort((a, b) => a.y - b.y);

/** The running order: intro, then segments with ad reads where they were dropped, then outro. */
export function runOrder(cards: WallCard[]): WallCard[] {
  return CUE_COLUMNS.flatMap((c) => cuesIn(cards, c.id));
}

/** Total planned minutes, and the clock time each cue starts at. */
export function runTimes(cards: WallCard[]): { total: number; starts: Record<string, number> } {
  let t = 0;
  const starts: Record<string, number> = {};
  for (const c of runOrder(cards)) {
    starts[c.id] = t;
    t += c.minutes ?? 0;
  }
  return { total: t, starts };
}

export const clock = (min: number) => `${Math.floor(min / 60) ? `${Math.floor(min / 60)}:` : ""}${String(Math.floor(min % 60)).padStart(Math.floor(min / 60) ? 2 : 1, "0")}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;

/** Move a cue to a column at a position; renumbers that column. */
export function moveCue(cards: WallCard[], id: string, col: string, index: number): WallCard[] {
  const card = cards.find((c) => c.id === id);
  if (!card) return cards;
  const others = cuesIn(cards, col).filter((c) => c.id !== id);
  others.splice(Math.max(0, Math.min(index, others.length)), 0, { ...card, col });
  const ys = new Map(others.map((c, i) => [c.id, (i + 1) * 10]));
  return cards.map((c) => (ys.has(c.id) ? { ...c, col: c.id === id ? col : c.col, y: ys.get(c.id)! } : c));
}

/** Lists whose items get cue cards: episodes, or any list switched on in its settings. */
export function hasCues(list: { settings?: unknown }): boolean {
  const s = (list.settings ?? {}) as { template?: string; cues?: boolean };
  return s.cues ?? s.template === "episodes";
}
