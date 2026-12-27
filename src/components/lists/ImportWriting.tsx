"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { useTrip } from "../TripProvider";
import { useToast } from "../ui/Toast";
import { useCreatePage } from "../pages/usePageDoc";
import { useUploadFiles } from "../ui/files";
import { readScriptFile } from "@/lib/script-import";
import { PAGE_TEMPLATES } from "@/lib/page-templates";
import { statusField, type ListDef, type ListItem } from "@/lib/fields";

/**
 * Bring a back catalogue in at once: each Word, Markdown or text file becomes one item
 * with its writing in a page. Files that can't be read here (PDF, Pages, old .doc) are
 * kept as attachments on their own item, so nothing gets left behind.
 */
export function ImportWriting({ list, items }: { list: ListDef; items: ListItem[] }) {
  const { insert, update } = useTrip();
  const toast = useToast();
  const createPage = useCreatePage();
  const upload = useUploadFiles();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pageField = list.fields.find((f) => f.type === "page");
  const filesField = list.fields.find((f) => f.type === "files");
  if (!pageField) return null;
  // New items start at the first stage (Idea/Draft), like items added by hand.
  const sf = statusField(list);
  const start = sf ? { [sf.id]: (sf.options?.find((o) => o.kind === "todo") ?? sf.options?.[0])?.id ?? null } : {};
  const icon = PAGE_TEMPLATES.find((t) => t.key === pageField.pageTemplate)?.icon ?? "📄";

  async function run(files: File[]) {
    let order = Math.max(0, ...items.map((i) => i.sort_order));
    let made = 0;
    let attached = 0;
    const skipped: string[] = [];
    for (const [n, file] of files.entries()) {
      setBusy(`${n + 1} of ${files.length}`);
      try {
        const read = await readScriptFile(file);
        if (read) {
          const page = await createPage(null, { title: read.title, icon, ...(read.blocks.length ? { blocks: read.blocks } : {}) }, { open: false, linkInParent: false });
          if (!page) continue;
          await insert("list_items", { list_id: list.id, title: read.title, values: { ...start, [pageField!.id]: page.id }, sort_order: ++order });
          made++;
        } else if (filesField) {
          const title = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || file.name;
          const item = await insert("list_items", { list_id: list.id, title, values: { ...start }, sort_order: ++order });
          if (!item) continue;
          const refs = await upload([file], `items/${item.id}`);
          if (refs.length) await update("list_items", item.id, { values: { ...start, [filesField.id]: refs } });
          attached++;
        } else skipped.push(file.name);
      } catch {
        skipped.push(file.name);
      }
    }
    setBusy(null);
    const parts = [made && `${made} imported as pages`, attached && `${attached} attached as files`].filter(Boolean);
    if (parts.length) toast.success(`${parts.join(", ")}.`);
    if (skipped.length) toast.error(`Couldn't read ${skipped.slice(0, 3).join(", ")}${skipped.length > 3 ? ` and ${skipped.length - 3} more` : ""}. Word (.docx), Markdown and text files work best.`);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={filesField ? undefined : ".docx,.txt,.md,.markdown,text/plain,text/markdown"}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void run(files);
        }}
      />
      <button
        className="btn"
        disabled={!!busy}
        onClick={() => input.current?.click()}
        title="Word (.docx), Markdown or text files each become their own page. Pick as many as you like."
      >
        {busy ? <Loader2 size={15} className="spin" /> : <FileUp size={15} />} <span className="hide-phone">{busy ? `Importing ${busy}` : "Import"}</span>
      </button>
    </>
  );
}
