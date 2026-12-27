import { describe, expect, it } from "vitest";
import { cleanLines, clock, cuesIn, freeSpot, hasCues, lineEnds, moveCue, newCard, readingOrder, runOrder, runTimes, type WallCard } from "@/lib/walls";

const card = (id: string, p: Partial<WallCard> = {}): WallCard => ({ id, type: "note", x: 0, y: 0, w: 100, h: 100, z: 1, ...p });

describe("walls", () => {
  it("places new cards in free space", () => {
    expect(freeSpot([])).toEqual({ x: 40, y: 40 });
    const a = card("a", { x: 40, y: 40, w: 200, h: 100 });
    const spot = freeSpot([a], 200);
    expect(spot.y).toBe(40);
    expect(spot.x).toBeGreaterThanOrEqual(264);
    const full = card("b", { x: 1000, y: 40, w: 200, h: 100 });
    expect(freeSpot([a, full], 200).y).toBeGreaterThan(140);
    const n = newCard("note", [a]);
    expect(n.z).toBe(2);
    expect(n.color).toBeTruthy();
  });
  it("reads top to bottom, left to right", () => {
    const cards = [card("c", { x: 0, y: 300 }), card("b", { x: 400, y: 10 }), card("a", { x: 0, y: 0 })];
    expect(readingOrder(cards).map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
  it("draws arrows from edge to edge", () => {
    const p = lineEnds(card("a", { x: 0, y: 0 }), card("b", { x: 300, y: 0 }))!;
    expect(p).toEqual({ x1: 100, y1: 50, x2: 300, y2: 50 });
    expect(lineEnds(card("a"), card("b"))).toBeNull();
  });
  it("drops broken and repeated arrows", () => {
    const cards = [card("a"), card("b")];
    const lines = [
      { id: "1", from: "a", to: "b" },
      { id: "2", from: "b", to: "a" },
      { id: "3", from: "a", to: "gone" },
      { id: "4", from: "a", to: "a" },
    ];
    expect(cleanLines(lines, cards).map((l) => l.id)).toEqual(["1"]);
  });
});

describe("cue cards", () => {
  const cues = [
    card("s2", { col: "segments", y: 20, minutes: 10 }),
    card("o", { col: "outro", y: 10, minutes: 2 }),
    card("s1", { col: "segments", y: 10, minutes: 12.5 }),
    card("i", { col: "intro", y: 10, minutes: 1.5 }),
    card("ad", { col: "ads", y: 10, minutes: 1 }),
  ];
  it("runs in column order", () => {
    expect(runOrder(cues).map((c) => c.id)).toEqual(["i", "s1", "s2", "ad", "o"]);
    const { total, starts } = runTimes(cues);
    expect(total).toBe(27);
    expect(starts.s2).toBe(14);
    expect(clock(14)).toBe("14:00");
    expect(clock(1.5)).toBe("1:30");
    expect(clock(75)).toBe("1:15:00");
  });
  it("moves cues between columns", () => {
    const moved = moveCue(cues, "ad", "segments", 1);
    expect(cuesIn(moved, "segments").map((c) => c.id)).toEqual(["s1", "ad", "s2"]);
    expect(cuesIn(moved, "ads")).toHaveLength(0);
    const end = moveCue(cues, "i", "outro", 999);
    expect(cuesIn(end, "outro").map((c) => c.id)).toEqual(["o", "i"]);
  });
  it("is on for episodes, or when switched on", () => {
    expect(hasCues({ settings: { template: "episodes" } })).toBe(true);
    expect(hasCues({ settings: { template: "vendors" } })).toBe(false);
    expect(hasCues({ settings: { template: "vendors", cues: true } })).toBe(true);
    expect(hasCues({ settings: { template: "episodes", cues: false } })).toBe(false);
  });
});
