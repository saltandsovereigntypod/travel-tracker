"use client";

import { useState } from "react";
import { Copy, ExternalLink, FileText, Globe } from "lucide-react";
import { useTrip } from "../TripProvider";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/Toast";
import { friendlyError, supabase } from "@/lib/supabase";
import { backlinksFor, fieldTypeMeta, type FieldDef, type FieldType, type ListDef, type ListItem } from "@/lib/fields";

/** Field types that can never go on a one-sheet (computed, private working notes, money plans). */
export const NEVER_SHARED: FieldType[] = ["rollup", "page", "checklist", "repeat"];
/** Ticked by default: descriptive things you'd happily send a guest. Money, contacts and people stay off until chosen. */
/** Status is left off: an internal stage ("Invited", "Negotiating") rarely belongs on a public page. */
const SAFE_BY_DEFAULT: FieldType[] = ["text", "longtext", "date", "datetime", "select", "multiselect", "url", "place", "rating", "relation", "files"];

export function shareableFields(list: ListDef): FieldDef[] {
  return list.fields.filter((f) => !NEVER_SHARED.includes(f.type));
}

export function defaultShareFields(list: ListDef, backKeys: string[] = []): string[] {
  return [...shareableFields(list).filter((f) => SAFE_BY_DEFAULT.includes(f.type) && f.moneyKind !== "income").map((f) => f.id), ...backKeys];
}

/**
 * A public, read-only page for one item: a guest's one-sheet, an episode's press page,
 * a sponsor recap. Off until someone turns it on, and only the ticked fields show.
 */
export function OneSheetButton({ list, item }: { list: ListDef; item: ListItem & { share_token?: string | null; share_fields?: string[] } }) {
  const { canEdit, rows } = useTrip();
  // Other lists that link here (a guest's episodes): shown as titles only.
  const backs = backlinksFor(list, { lists: rows.lists, items: rows.list_items });
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(item.share_token ?? null);
  const [fields, setFields] = useState<string[]>(item.share_fields?.length ? item.share_fields : defaultShareFields(list, backs.map((b) => b.key)));
  const [busy, setBusy] = useState(false);
  const url = token ? `${typeof window !== "undefined" ? window.location.origin : ""}/share/item/${token}` : null;
  const options = shareableFields(list);

  if (!canEdit && !token) return null;

  async function save(enabled: boolean, next = fields) {
    setBusy(true);
    const { data, error } = await supabase().rpc("set_item_share", { p_item: item.id, p_enabled: enabled, p_fields: next });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    setToken((data as string | null) ?? null);
    if (enabled && !token) toast.success("One-sheet link is on");
  }

  function toggleField(id: string) {
    const next = fields.includes(id) ? fields.filter((x) => x !== id) : [...fields, id];
    setFields(next);
    if (token) void save(true, next);
  }

  return (
    <>
      <button className="btn btn-sm" onClick={() => setOpen(true)}>
        <FileText size={14} /> One-sheet{token ? <span className="tiny muted"> · shared</span> : null}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={<span className="row"><Globe size={18} /> One-sheet</span>} size="sm">
        <div className="stack" style={{ gap: "0.9rem" }}>
          <p className="small muted">
            A clean, read-only page for <strong>{item.title || "this item"}</strong> that anyone with the link can open, no account needed.
            Only what you tick below is shown. Nothing else from this space is.
          </p>
          <div className="stack" style={{ gap: 4 }}>
            <span className="tiny muted">Show on the page</span>
            {options.map((f) => (
              <label key={f.id} className="row small" style={{ gap: 8 }}>
                <input type="checkbox" checked={fields.includes(f.id)} disabled={!canEdit || busy} onChange={() => toggleField(f.id)} />
                <span aria-hidden>{fieldTypeMeta(f.type).icon}</span> {f.name}
              </label>
            ))}
            {backs.map((b) => (
              <label key={b.key} className="row small" style={{ gap: 8 }}>
                <input type="checkbox" checked={fields.includes(b.key)} disabled={!canEdit || busy} onChange={() => toggleField(b.key)} />
                <span aria-hidden>↔</span> {b.fromList.icon} {b.fromList.name} <span className="tiny muted">(titles only)</span>
              </label>
            ))}
            {options.length === 0 && backs.length === 0 && <span className="small muted">Just the title: this list has no fields to show.</span>}
          </div>
          {url ? (
            <div className="stack" style={{ gap: 8 }}>
              <div className="row">
                <input className="input grow" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="One-sheet link" />
                <button className="btn" onClick={() => { void navigator.clipboard?.writeText(url); toast.success("Link copied"); }}><Copy size={14} /> Copy</button>
              </div>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Preview</a>
                {canEdit && <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => save(false)}>Turn off</button>}
              </div>
            </div>
          ) : (
            <button className="btn btn-primary" disabled={busy} onClick={() => save(true)}><Globe size={16} /> Create the link</button>
          )}
        </div>
      </Modal>
    </>
  );
}
