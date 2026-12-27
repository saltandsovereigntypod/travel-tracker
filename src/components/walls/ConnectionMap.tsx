"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowUpRight, Network, X } from "lucide-react";
import { useTrip } from "../TripProvider";
import { EmptyState } from "../ui/Fields";
import { connectionGraph, neighbours, noRelations } from "@/lib/connections";

const COL_W = 200;
const GAP = 120;
const NODE_H = 38;
const ROW_GAP = 8;
const HEAD = 52;
const HUES = ["#E07A5F", "#3D5A80", "#81B29A", "#C9A227", "#9C6ADE", "#2A9D8F", "#D1495B"];

/**
 * Every linked list in the space at once: lists are columns, items are nodes, and each link
 * between them is a line. Tap an item to light up everything it touches.
 */
export function ConnectionMap() {
  const { rows, tripId } = useTrip();
  const [onlyLinked, setOnlyLinked] = useState(true);
  const [hidden, setHidden] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);

  const all = useMemo(() => connectionGraph(rows.lists, rows.list_items), [rows.lists, rows.list_items]);
  const graph = useMemo(
    () => connectionGraph(rows.lists, rows.list_items, { onlyLinked, hidden }),
    [rows.lists, rows.list_items, onlyLinked, hidden],
  );

  if (noRelations(rows.lists)) {
    return (
      <EmptyState icon={<Network />} title="Nothing is linked yet">
        Add a &quot;Link to another list&quot; field to a list (say, guests on episodes) and the map draws itself.
      </EmptyState>
    );
  }

  const pos = new Map<string, { col: number; y: number }>();
  graph.columns.forEach((c, ci) => c.items.forEach((it, ri) => pos.set(it.id, { col: ci, y: HEAD + ri * (NODE_H + ROW_GAP) + NODE_H / 2 })));
  const colX = (ci: number) => ci * (COL_W + GAP);
  const width = Math.max(1, graph.columns.length * COL_W + (graph.columns.length - 1) * GAP);
  const height = HEAD + Math.max(1, ...graph.columns.map((c) => c.items.length)) * (NODE_H + ROW_GAP) + 12;
  const lit = sel ? neighbours(sel, graph.edges) : null;
  const selItem = sel ? rows.list_items.find((i) => i.id === sel) : undefined;
  const selList = selItem ? rows.lists.find((l) => l.id === selItem.list_id) : undefined;
  const hueOf = new Map(all.columns.map((c, i) => [c.list.id, HUES[i % HUES.length]]));

  return (
    <div className="stack" style={{ gap: "0.8rem" }}>
      <div className="row wrap" style={{ gap: 6 }}>
        {all.columns.map((c) => {
          const off = hidden.includes(c.list.id);
          return (
            <button
              key={c.list.id}
              className={clsx("chip chip-toggle map-chip", !off && "chip-on")}
              style={{ ["--hue" as string]: hueOf.get(c.list.id) }}
              aria-pressed={!off}
              onClick={() => setHidden(off ? hidden.filter((x) => x !== c.list.id) : [...hidden, c.list.id])}
            >
              <span className="map-dot" /> {c.list.icon} {c.list.name}
            </button>
          );
        })}
        <label className="row small muted" style={{ gap: 6, marginLeft: "auto" }}>
          <input type="checkbox" checked={onlyLinked} onChange={(e) => setOnlyLinked(e.target.checked)} /> Only items with links
        </label>
      </div>

      {selItem && selList && (
        <div className="map-sel">
          <span className="truncate">
            <strong>{selList.icon} {selItem.title || "Untitled"}</strong>
            <span className="muted small"> · {lit ? lit.size - 1 : 0} {lit && lit.size - 1 === 1 ? "link" : "links"}</span>
          </span>
          <Link className="btn btn-sm" href={`/trips/${tripId}/lists/${selList.id}?item=${selItem.id}`}>Open <ArrowUpRight size={13} /></Link>
          <button className="icon-btn" aria-label="Clear selection" onClick={() => setSel(null)}><X size={15} /></button>
          {lit && lit.size > 1 && (
            <div className="map-sel-links">
              {[...lit].filter((id) => id !== sel).map((id) => {
                const it = rows.list_items.find((i) => i.id === id);
                const l = it && rows.lists.find((x) => x.id === it.list_id);
                if (!it || !l) return null;
                return (
                  <button key={id} className="chip chip-toggle map-chip chip-on" style={{ ["--hue" as string]: hueOf.get(l.id) }} onClick={() => setSel(id)}>
                    <span className="map-dot" /> {l.icon} {it.title || "Untitled"}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {graph.edges.length === 0 && (
        <p className="small muted">The lists are connected, but no items are linked yet. Open an item and use its link field to join it to another.</p>
      )}

      <div className="map-scroll" onClick={(e) => e.target === e.currentTarget && setSel(null)}>
        <div className="map-canvas" style={{ width, height }}>
          <svg className="map-lines" width={width} height={height} aria-hidden>
            {graph.edges.map((e) => {
              const a = pos.get(e.from);
              const b = pos.get(e.to);
              if (!a || !b) return null;
              let d: string;
              if (a.col === b.col) {
                const x = colX(a.col) + COL_W;
                d = `M${x},${a.y} C${x + 50},${a.y} ${x + 50},${b.y} ${x},${b.y}`;
              } else {
                const [l, r] = a.col < b.col ? [a, b] : [b, a];
                const x1 = colX(l.col) + COL_W;
                const x2 = colX(r.col);
                const mid = (x1 + x2) / 2;
                d = `M${x1},${l.y} C${mid},${l.y} ${mid},${r.y} ${x2},${r.y}`;
              }
              const on = !lit || (lit.has(e.from) && lit.has(e.to) && (e.from === sel || e.to === sel));
              return (
                <path key={e.from + e.to} d={d} className={clsx("map-line", lit && on && "lit", lit && !on && "dim")}>
                  <title>{e.fieldName}</title>
                </path>
              );
            })}
          </svg>
          {graph.columns.map((c, ci) => (
            <div key={c.list.id} className="map-col" style={{ left: colX(ci), width: COL_W, ["--hue" as string]: hueOf.get(c.list.id) }}>
              <div className="map-head"><span className="map-dot" /> {c.list.icon} {c.list.name} <span className="muted tiny">{c.items.length}</span></div>
              {c.items.map((it, ri) => {
                const n = graph.degree.get(it.id) ?? 0;
                return (
                  <button
                    key={it.id}
                    className={clsx("map-node", sel === it.id && "sel", lit && !lit.has(it.id) && "dim", lit && lit.has(it.id) && sel !== it.id && "lit")}
                    style={{ top: HEAD + ri * (NODE_H + ROW_GAP), height: NODE_H }}
                    onClick={() => setSel(sel === it.id ? null : it.id)}
                    title={it.title}
                  >
                    <span className="truncate">{it.title || "Untitled"}</span>
                    {n > 0 && <span className="map-count">{n}</span>}
                  </button>
                );
              })}
              {c.items.length === 0 && <p className="tiny muted" style={{ position: "absolute", top: HEAD }}>{onlyLinked ? "Nothing linked yet" : "Empty list"}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
