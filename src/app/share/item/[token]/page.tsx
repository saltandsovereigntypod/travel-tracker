"use client";

import { use, useEffect, useState } from "react";
import { ExternalLink, Loader2, Mail, MapPin, Phone, Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { asDate, asMoney, asPlace, type FieldDef } from "@/lib/fields";
import { asFiles, fileKind } from "@/lib/files";
import { formatDay, formatTime } from "@/lib/format";
import { FileList, LinkEmbed, useFileUrls } from "@/components/ui/files";

interface SharedItem {
  space: { name: string; cover_image: string | null };
  list: { name: string; icon: string; titleLabel?: string | null };
  title: string;
  fields: FieldDef[];
  values: Record<string, unknown>;
  linked: Record<string, { title: string; list: string; icon: string }[]>;
  backlinks: { key: string; name: string; icon: string; items: { title: string }[] }[];
}

/** Public one-sheet for one item (a guest, an episode, a sponsor). Shows only the fields its owner ticked. */
export default function SharedItemPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<SharedItem | null | undefined>(undefined);

  useEffect(() => {
    supabase()
      .rpc("get_shared_item", { p_token: token })
      .then(({ data: d }) => setData((d as SharedItem) ?? null));
  }, [token]);

  useEffect(() => {
    if (data) document.title = `${data.title} · ${data.space.name}`;
  }, [data]);

  if (data === undefined) return <div className="auth-wrap"><Loader2 className="spin" /></div>;
  if (!data) {
    return (
      <div className="auth-wrap">
        <div className="card auth-card" style={{ textAlign: "center", padding: "2rem" }}>
          <h1>Link not available</h1>
          <p className="muted" style={{ marginTop: 8 }}>This page was turned off or doesn&apos;t exist.</p>
        </div>
      </div>
    );
  }
  return <Sheet data={data} />;
}

function Sheet({ data }: { data: SharedItem }) {
  const { fields, values } = data;
  const fileFields = fields.filter((f) => f.type === "files");
  // The first picture becomes the portrait; every other file is listed under its field.
  const portrait = fileFields.flatMap((f) => asFiles(values[f.id])).find((x) => fileKind(x) === "image");
  const urls = useFileUrls(portrait ? [portrait.path] : []);
  const longs = fields.filter((f) => f.type === "longtext" && str(values[f.id]));
  const facts = fields.filter((f) => !["longtext", "files", "url"].includes(f.type) && hasValue(f, values[f.id], data.linked[f.id]));
  const backs = (data.backlinks ?? []).filter((b) => b.items.length);
  const links = fields.filter((f) => f.type === "url" && str(values[f.id]));
  const rest = fileFields.map((f) => ({ f, files: asFiles(values[f.id]).filter((x) => x.path !== portrait?.path) })).filter((x) => x.files.length);

  return (
    <div className="one-sheet">
      <div className="one-sheet-top no-print">
        <span className="small muted">{data.space.name}</span>
        <button className="btn btn-sm" onClick={() => window.print()}><Printer size={14} /> Print or save as PDF</button>
      </div>
      <header className="one-sheet-head">
        {portrait && <div className="one-sheet-portrait" style={urls[portrait.path] ? { backgroundImage: `url("${urls[portrait.path]!.replace(/"/g, "")}")` } : undefined} role="img" aria-label={data.title} />}
        <div>
          <p className="day-num">{data.list.icon} {data.list.titleLabel || data.list.name}</p>
          <h1>{data.title || "Untitled"}</h1>
          <p className="muted small">{data.space.name}</p>
        </div>
      </header>

      {facts.length + backs.length > 0 && (
        <dl className="one-sheet-facts">
          {facts.map((f) => (
            <div key={f.id}>
              <dt>{f.name}</dt>
              <dd><Value field={f} value={values[f.id]} linked={data.linked[f.id]} /></dd>
            </div>
          ))}
          {backs.map((b) => (
            <div key={b.key}>
              <dt>{b.name}</dt>
              <dd className="row wrap" style={{ gap: 6 }}>{b.items.map((it, i) => <span key={i} className="chip">{b.icon} {it.title || "Untitled"}</span>)}</dd>
            </div>
          ))}
        </dl>
      )}

      {longs.map((f) => (
        <section key={f.id} className="one-sheet-section">
          <h2>{f.name}</h2>
          {str(values[f.id])!.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}
        </section>
      ))}

      {links.length > 0 && (
        <section className="one-sheet-section">
          <h2>Links</h2>
          <div className="stack" style={{ gap: "0.8rem" }}>
            {links.map((f) => {
              const url = safeUrl(str(values[f.id])!);
              if (!url) return null;
              return (
                <div key={f.id} className="stack" style={{ gap: 6 }}>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="row" style={{ gap: 6 }}><ExternalLink size={14} /> <strong>{f.name}</strong> <span className="muted small truncate">{url.replace(/^https?:\/\//, "")}</span></a>
                  <div className="no-print"><LinkEmbed url={url} title={f.name} /></div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {rest.map(({ f, files }) => (
        <section key={f.id} className="one-sheet-section">
          <h2>{f.name}</h2>
          <FileList files={files} big />
        </section>
      ))}

      <p className="tiny muted one-sheet-foot">Made with Driftbook</p>
    </div>
  );
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function safeUrl(u: string): string | null {
  const withScheme = /^[a-z]+:\/\//i.test(u) ? u : `https://${u}`;
  try {
    const p = new URL(withScheme);
    return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : null;
  } catch {
    return null;
  }
}

function hasValue(f: FieldDef, v: unknown, linked?: unknown[]): boolean {
  if (f.type === "relation") return !!linked?.length;
  if (f.type === "checkbox") return v === true;
  if (f.type === "person" || f.type === "people") return false; // member ids mean nothing outside the space
  if (Array.isArray(v)) return v.length > 0;
  return v != null && v !== "" && !(typeof v === "object" && !Object.values(v as object).some((x) => x != null && x !== ""));
}

function Value({ field: f, value: v, linked }: { field: FieldDef; value: unknown; linked?: { title: string; icon: string }[] }) {
  const label = (id: unknown) => f.options?.find((o) => o.id === id)?.label ?? null;
  switch (f.type) {
    case "relation":
      return <span className="row wrap" style={{ gap: 6 }}>{(linked ?? []).map((l, i) => <span key={i} className="chip">{l.icon} {l.title || "Untitled"}</span>)}</span>;
    case "select":
    case "status":
      return <>{label(v) ?? ""}</>;
    case "multiselect":
      return <>{(Array.isArray(v) ? v : []).map(label).filter(Boolean).join(", ")}</>;
    case "date":
    case "datetime": {
      const d = asDate(f, v);
      return <>{d ? `${formatDay(d.date, { weekday: "short", month: "long", day: "numeric", year: "numeric" })}${d.time ? ` · ${formatTime(d.time)}` : ""}` : ""}</>;
    }
    case "money": {
      const m = asMoney(v);
      return <>{m?.price != null ? m.price.toLocaleString(undefined, { maximumFractionDigits: 2 }) : ""}</>;
    }
    case "checkbox":
      return <>Yes</>;
    case "rating":
      return <span aria-label={`${Number(v)} out of 5`}>{"★".repeat(Math.max(0, Math.min(5, Number(v) || 0)))}</span>;
    case "email":
      return <a href={`mailto:${String(v)}`} className="row" style={{ gap: 4 }}><Mail size={13} /> {String(v)}</a>;
    case "phone":
      return <a href={`tel:${String(v).replace(/[^\d+]/g, "")}`} className="row" style={{ gap: 4 }}><Phone size={13} /> {String(v)}</a>;
    case "place": {
      const p = asPlace(v);
      return p ? <span className="row" style={{ gap: 4 }}><MapPin size={13} /> {[p.name, p.address].filter(Boolean).join(", ")}</span> : null;
    }
    default:
      return <>{typeof v === "number" ? v.toLocaleString() : String(v)}</>;
  }
}
