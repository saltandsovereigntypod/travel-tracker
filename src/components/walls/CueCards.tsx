"use client";

import { useState } from "react";
import clsx from "clsx";
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Plus, Trash2, Printer, Clock, GripVertical } from "lucide-react";
import { useTrip } from "../TripProvider";
import { useToast } from "../ui/Toast";
import { useCommitItem } from "../lists/automation";
import { useBoard } from "./useBoard";
import { asIds, type ListItem } from "@/lib/fields";
import { CUE_COLUMNS, clock, cuesIn, moveCue, newCard, runOrder, runTimes, type WallCard } from "@/lib/walls";

/**
 * An episode's running order as cue cards: Intro, Segments, Ad reads, Outro. Drag cards
 * between columns (or use the arrows on a phone), give each rough minutes, and print it
 * as a run of show. An ad read tied to a sponsor books the episode on that sponsor's deal.
 */
export function CueCards({ item }: { item: ListItem }) {
  const { rows, canEdit, me } = useTrip();
  const { cards, change, pending } = useBoard("cues", item.id);
  const commit = useCommitItem();
  const toast = useToast();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);

  // Sponsors: any list whose relation field points at this item's list.
  const sponsorLinks = rows.lists.flatMap((l) =>
    (l.settings as { template?: string })?.template === "sponsors"
      ? l.fields.filter((f) => f.type === "relation" && f.listId === item.list_id).map((f) => ({ list: l, field: f }))
      : [],
  );
  const sponsors = sponsorLinks.flatMap(({ list, field }) => rows.list_items.filter((i) => i.list_id === list.id).map((i) => ({ item: i, list, field })));
  const { total, starts } = runTimes(cards);

  const patch = (id: string, p: Partial<WallCard>) => change((d) => ({ blocks: d.blocks.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  const add = (col: string) => {
    const inCol = cuesIn(cards, col);
    const c = newCard("note", cards, { col, text: "", color: undefined, by: me, minutes: col === "ads" ? 1 : undefined }, { x: 0, y: ((inCol[inCol.length - 1]?.y ?? 0) + 10) });
    change((d) => ({ blocks: [...d.blocks, c] }));
  };
  const remove = (id: string) => change((d) => ({ blocks: d.blocks.filter((c) => c.id !== id) }));
  const move = (id: string, col: string, index: number) => change((d) => ({ blocks: moveCue(d.blocks, id, col, index) }));

  async function setSponsor(card: WallCard, sponsorId: string) {
    patch(card.id, { sponsorId: sponsorId || undefined, text: card.text || (sponsorId ? `Ad read: ${sponsors.find((s) => s.item.id === sponsorId)?.item.title ?? ""}` : card.text) });
    const s = sponsors.find((x) => x.item.id === sponsorId);
    if (!s) return;
    const ids = asIds(s.item.values[s.field.id]);
    if (ids.includes(item.id)) return;
    await commit(s.list, s.item, { ...s.item.values, [s.field.id]: [...ids, item.id] });
    toast.success(`${item.title || "This episode"} is now booked on ${s.item.title}'s deal.`);
  }

  const colIndex = (col: string) => CUE_COLUMNS.findIndex((c) => c.id === col);

  return (
    <div className="cues">
      <div className="row-between wrap" style={{ gap: 8, marginBottom: 10 }}>
        <span className="small muted row" style={{ gap: 6 }}>
          <Clock size={14} /> {cards.length ? <>Runs about <strong>{clock(total)}</strong> · {cards.length} {cards.length === 1 ? "cue" : "cues"}</> : "Plan the running order"}
          {pending && <span className="tiny"> · Saving…</span>}
        </span>
        {cards.length > 0 && <button className="btn btn-sm" onClick={() => printRunOfShow(item.title, cards, sponsors.map((s) => s.item))}><Printer size={14} /> Run of show</button>}
      </div>
      <div className="cue-cols">
        {CUE_COLUMNS.map((col) => {
          const list = cuesIn(cards, col.id);
          return (
            <section
              key={col.id}
              className={clsx("cue-col", overCol === col.id && "over")}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                setOverCol(col.id);
              }}
              onDragLeave={() => setOverCol(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOverCol(null);
                if (!dragId) return;
                // Drop position: before the first card whose middle is below the pointer.
                const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-cue]"));
                const idx = els.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
                move(dragId, col.id, idx === -1 ? els.length : idx);
                setDragId(null);
              }}
            >
              <header>
                <strong>{col.name}</strong>
                <span className="tiny muted">{col.hint}</span>
              </header>
              {list.map((c, i) => (
                <article
                  key={c.id}
                  data-cue
                  className={clsx("cue-card", col.id === "ads" && "ad", dragId === c.id && "dragging")}
                  draggable={canEdit}
                  onDragStart={(e) => { setDragId(c.id); e.dataTransfer.effectAllowed = "move"; }}
                  onDragEnd={() => { setDragId(null); setOverCol(null); }}
                >
                  <div className="row" style={{ gap: 4, alignItems: "flex-start" }}>
                    {canEdit && <GripVertical size={14} className="muted hide-phone" style={{ marginTop: 6, cursor: "grab", flexShrink: 0 }} />}
                    <textarea
                      className="cue-text"
                      defaultValue={c.text ?? ""}
                      key={c.text}
                      readOnly={!canEdit}
                      placeholder={col.id === "ads" ? "Ad read: talking points" : col.id === "intro" ? "Cold open, hook…" : col.id === "outro" ? "Thanks, next week…" : "Segment: the beat, key points"}
                      rows={2}
                      onBlur={(e) => e.target.value !== (c.text ?? "") && patch(c.id, { text: e.target.value })}
                      aria-label="Cue"
                    />
                  </div>
                  <div className="cue-meta">
                    <span className="tiny muted" title="Starts at">{clock(starts[c.id] ?? 0)}</span>
                    <label className="row tiny" style={{ gap: 4 }}>
                      <input
                        className="input cue-min"
                        type="number"
                        min={0}
                        step={0.5}
                        inputMode="decimal"
                        value={c.minutes ?? ""}
                        disabled={!canEdit}
                        onChange={(e) => patch(c.id, { minutes: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
                        aria-label="Minutes"
                      />
                      min
                    </label>
                    {col.id === "ads" && sponsors.length > 0 && (
                      <select className="input cue-sponsor" value={c.sponsorId ?? ""} disabled={!canEdit} onChange={(e) => void setSponsor(c, e.target.value)} aria-label="Sponsor">
                        <option value="">Sponsor…</option>
                        {sponsors.map((s) => <option key={s.item.id} value={s.item.id}>{s.item.title}</option>)}
                      </select>
                    )}
                    {canEdit && (
                      <span className="cue-arrows">
                        <button className="icon-btn" disabled={i === 0} onClick={() => move(c.id, col.id, i - 1)} aria-label="Move up"><ArrowUp size={13} /></button>
                        <button className="icon-btn" disabled={i === list.length - 1} onClick={() => move(c.id, col.id, i + 1)} aria-label="Move down"><ArrowDown size={13} /></button>
                        <button className="icon-btn" disabled={colIndex(col.id) === 0} onClick={() => move(c.id, CUE_COLUMNS[colIndex(col.id) - 1].id, 999)} aria-label="Move to the previous column"><ArrowLeft size={13} /></button>
                        <button className="icon-btn" disabled={colIndex(col.id) === CUE_COLUMNS.length - 1} onClick={() => move(c.id, CUE_COLUMNS[colIndex(col.id) + 1].id, 999)} aria-label="Move to the next column"><ArrowRight size={13} /></button>
                        <button className="icon-btn danger" onClick={() => remove(c.id)} aria-label="Delete cue"><Trash2 size={13} /></button>
                      </span>
                    )}
                  </div>
                </article>
              ))}
              {canEdit && <button className="btn btn-ghost btn-sm cue-add" onClick={() => add(col.id)}><Plus size={14} /> Add a cue</button>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A clean one-page run of show, opened in a new window to print or save as PDF. */
function printRunOfShow(title: string, cards: WallCard[], sponsors: ListItem[]) {
  const { total, starts } = runTimes(cards);
  const rowsHtml = runOrder(cards)
    .map((c) => {
      const col = CUE_COLUMNS.find((x) => x.id === (c.col ?? "segments"))?.name ?? "";
      const sp = c.sponsorId ? sponsors.find((s) => s.id === c.sponsorId)?.title : "";
      return `<tr><td class="t">${clock(starts[c.id] ?? 0)}</td><td class="c">${esc(col)}${sp ? `<br><b>${esc(sp)}</b>` : ""}</td><td>${esc(c.text ?? "").replace(/\n/g, "<br>")}</td><td class="t">${c.minutes ? `${c.minutes} min` : ""}</td></tr>`;
    })
    .join("");
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Run of show: ${esc(title)}</title>
<style>body{font:14px/1.45 system-ui,sans-serif;color:#222;margin:32px}h1{font:600 22px Georgia,serif;margin:0 0 4px}p{color:#666;margin:0 0 18px}
table{border-collapse:collapse;width:100%}td{border-top:1px solid #ddd;padding:8px 10px;vertical-align:top}.t{white-space:nowrap;color:#555;width:1%}.c{width:110px;color:#555}
@media print{body{margin:12mm}}</style></head><body><h1>${esc(title || "Episode")}</h1><p>Run of show · about ${clock(total)}</p><table>${rowsHtml}</table>
<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
