import { describe, expect, it } from "vitest";
import { buildLists } from "@/lib/list-templates";
import { valuesFromIdea } from "@/lib/idea-to-item";
import type { ListDef } from "@/lib/fields";
import type { Idea } from "@/lib/types";

const idea = {
  id: "idea-1",
  title: "Interview a sound designer",
  description: "How they build a show's sound",
  url: "https://example.com/notes",
} as Idea;

describe("valuesFromIdea", () => {
  const [episodes] = buildLists(["episodes", "podcast_guests"], "trip-1") as ListDef[];

  it("starts an episode at the Idea stage with the idea's notes and a link back", () => {
    const v = valuesFromIdea(episodes, idea);
    const stage = episodes.fields.find((f) => f.type === "status")!;
    expect(stage.options!.find((o) => o.id === v[stage.id])?.label).toBe("Idea");
    expect(v.topic).toBe("How they build a show's sound\n\nhttps://example.com/notes");
    expect(v.__idea).toBe("idea-1");
  });

  it("falls back to the first to-do stage and skips empty notes", () => {
    const list: ListDef = {
      ...episodes,
      fields: [{ id: "s", name: "Status", type: "status", options: [{ id: "a", label: "Later", color: "", kind: "todo" }] }],
    };
    expect(valuesFromIdea(list, { ...idea, description: "", url: null })).toEqual({ __idea: "idea-1", s: "a" });
  });
});
