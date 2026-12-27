import { asIds, type ListDef, type ListItem } from "./fields";

/** One link between two items, made by a relation field on the `from` side. */
export interface Edge {
  from: string;
  to: string;
  fieldName: string;
}

export interface Graph {
  /** Lists that take part in at least one link, hub list in the middle. */
  columns: { list: ListDef; items: ListItem[] }[];
  edges: Edge[];
  /** Number of links per item id. */
  degree: Map<string, number>;
}

/**
 * Everything linked to everything: the relation fields across a space's lists, as a graph.
 * Columns are lists; the list with the most links sits in the middle so lines stay short.
 * With `onlyLinked`, items without a single link are left out to keep the map readable.
 */
export function connectionGraph(lists: ListDef[], items: ListItem[], opts: { onlyLinked?: boolean; hidden?: string[] } = {}): Graph {
  const hidden = new Set(opts.hidden ?? []);
  const byId = new Map(items.map((i) => [i.id, i]));
  const shown = (id: string) => {
    const it = byId.get(id);
    return !!it && !hidden.has(it.list_id);
  };
  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    if (hidden.has(list.id)) continue;
    const rels = list.fields.filter((f) => f.type === "relation" && f.listId);
    if (!rels.length) continue;
    for (const item of items) {
      if (item.list_id !== list.id) continue;
      for (const f of rels) {
        for (const to of asIds(item.values[f.id])) {
          if (to === item.id || !shown(to)) continue;
          const key = [item.id, to].sort().join("|");
          if (seen.has(key)) continue; // two-way links drawn once
          seen.add(key);
          edges.push({ from: item.id, to, fieldName: f.name });
        }
      }
    }
  }

  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }

  // Lists that are part of a relation at all (either side), even if nothing is linked yet.
  const related = new Set<string>();
  for (const l of lists) {
    for (const f of l.fields) {
      if (f.type === "relation" && f.listId && lists.some((x) => x.id === f.listId)) {
        related.add(l.id);
        related.add(f.listId);
      }
    }
  }
  const listDegree = (l: ListDef) => items.filter((i) => i.list_id === l.id).reduce((n, i) => n + (degree.get(i.id) ?? 0), 0);
  const involved = lists
    .filter((l) => related.has(l.id) && !hidden.has(l.id))
    .map((l) => ({ l, d: listDegree(l) }))
    .sort((a, b) => b.d - a.d || a.l.sort_order - b.l.sort_order);

  // Hub in the middle, the rest alternating left and right of it.
  const ordered: ListDef[] = [];
  involved.forEach(({ l }, i) => (i % 2 === 0 ? ordered.push(l) : ordered.unshift(l)));

  const columns = ordered
    .map((list) => ({
      list,
      items: items
        .filter((i) => i.list_id === list.id && (!opts.onlyLinked || degree.has(i.id)))
        .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title)),
    }))
    // With only linked items shown, a list with nothing linked would be an empty column.
    .filter((c) => !opts.onlyLinked || c.items.length > 0);
  return { columns, edges, degree };
}

/** Ids of the item and everything one link away from it. */
export function neighbours(id: string, edges: Edge[]): Set<string> {
  const out = new Set([id]);
  for (const e of edges) {
    if (e.from === id) out.add(e.to);
    if (e.to === id) out.add(e.from);
  }
  return out;
}

/** True when no list links to another yet, so there is nothing to map. */
export function noRelations(lists: ListDef[]): boolean {
  return !lists.some((l) => l.fields.some((f) => f.type === "relation" && f.listId));
}
