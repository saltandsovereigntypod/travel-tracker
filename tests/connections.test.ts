import { describe, expect, it } from "vitest";
import { connectionGraph, neighbours, noRelations } from "@/lib/connections";
import type { ListDef, ListItem } from "@/lib/fields";

const list = (id: string, fields: ListDef["fields"] = [], sort_order = 0): ListDef => ({ id, trip_id: "t", name: id, icon: "", description: "", fields, settings: {}, sort_order });
const item = (id: string, list_id: string, values: Record<string, unknown> = {}): ListItem => ({ id, trip_id: "t", list_id, title: id, values, sort_order: 0, created_by: null, created_at: "", updated_at: "" });

const episodes = list("episodes", [{ id: "g", name: "Guests", type: "relation", listId: "guests" }], 0);
const guests = list("guests", [{ id: "e", name: "Episodes", type: "relation", listId: "episodes" }], 1);
const sponsors = list("sponsors", [{ id: "s", name: "Episodes", type: "relation", listId: "episodes" }], 2);
const notes = list("notes", [], 3);
const items = [
  item("ep1", "episodes", { g: ["gu1"] }),
  item("ep2", "episodes", { g: ["gu1", "gu2"] }),
  item("ep3", "episodes"),
  item("gu1", "guests", { e: ["ep1"] }), // same link from the other side
  item("gu2", "guests"),
  item("sp1", "sponsors", { s: ["ep2", "missing"] }),
  item("n1", "notes"),
];

describe("connection map", () => {
  it("collects links once, even when both sides store them", () => {
    const g = connectionGraph([episodes, guests, sponsors, notes], items);
    expect(g.edges).toHaveLength(4);
    expect(g.degree.get("ep2")).toBe(3);
    expect(g.degree.get("gu1")).toBe(2);
  });

  it("puts the most linked list in the middle and leaves unrelated lists out", () => {
    const g = connectionGraph([episodes, guests, sponsors, notes], items);
    const ids = g.columns.map((c) => c.list.id);
    expect(ids).toHaveLength(3);
    expect(ids[1]).toBe("episodes");
    expect(ids).not.toContain("notes");
  });

  it("can hide unlinked items and whole lists", () => {
    const g = connectionGraph([episodes, guests, sponsors, notes], items, { onlyLinked: true, hidden: ["sponsors"] });
    expect(g.columns.map((c) => c.list.id)).not.toContain("sponsors");
    expect(g.columns.find((c) => c.list.id === "episodes")!.items.map((i) => i.id)).toEqual(["ep1", "ep2"]);
    expect(g.edges.every((e) => e.from !== "sp1")).toBe(true);
  });

  it("finds an item's neighbours", () => {
    const g = connectionGraph([episodes, guests, sponsors], items);
    expect([...neighbours("ep2", g.edges)].sort()).toEqual(["ep2", "gu1", "gu2", "sp1"]);
  });

  it("knows when nothing can be linked", () => {
    expect(noRelations([notes])).toBe(true);
    expect(noRelations([episodes, notes])).toBe(false);
  });
});
