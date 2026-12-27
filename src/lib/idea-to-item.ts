import { statusField, type ListDef } from "./fields";
import type { Idea } from "./types";

/** Starting values for a list item made from an idea: first stage, the idea's notes and link. */
export function valuesFromIdea(list: ListDef, idea: Idea): Record<string, unknown> {
  const values: Record<string, unknown> = { __idea: idea.id };
  const sf = statusField(list);
  const first = sf?.options?.find((o) => o.label.trim().toLowerCase() === "idea") ?? sf?.options?.find((o) => o.kind === "todo");
  if (sf && first) values[sf.id] = first.id;
  const notes = list.fields.find((f) => f.type === "longtext");
  const text = [idea.description?.trim(), idea.url?.trim()].filter(Boolean).join("\n\n");
  if (notes && text) values[notes.id] = text;
  return values;
}
