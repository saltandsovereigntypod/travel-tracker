"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTrip } from "../TripProvider";
import { supabase } from "@/lib/supabase";
import { cleanLines, freeSpot, type Board, type BoardKind, type WallCard, type WallLine } from "@/lib/walls";

const SAVE_DELAY = 700;

interface Draft {
  blocks: WallCard[];
  lines: WallLine[];
}

/**
 * One wall (a moodboard, cue cards or the research wall). Changes show at once and are
 * saved a moment later; the board row is created on the first change.
 */
export function useBoard(kind: BoardKind, itemId: string | null) {
  const { rows, insert, update } = useTrip();
  const board = rows.boards.find((b) => b.kind === kind && (b.item_id ?? null) === (itemId ?? null));
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const boardRef = useRef<Board | undefined>(board);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  const save = useCallback(async () => {
    if (saving.current) await saving.current;
    const d = draftRef.current;
    if (!d) return;
    const run = (async () => {
      const lines = cleanLines(d.lines, d.blocks);
      const b = boardRef.current;
      let ok: boolean;
      if (b) ok = await update("boards", b.id, { blocks: d.blocks, lines });
      else {
        const made = await insert("boards", { kind, item_id: itemId, blocks: d.blocks, lines });
        ok = !!made;
        if (made) boardRef.current = made;
      }
      // Only clear if nothing changed while we were saving.
      if (ok && draftRef.current === d) {
        draftRef.current = null;
        setDraft(null);
      }
    })();
    saving.current = run;
    await run;
    saving.current = null;
  }, [insert, update, kind, itemId]);

  useEffect(() => {
    const flush = () => {
      if (timer.current) clearTimeout(timer.current);
      void save();
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [save]);

  const cards = draft?.blocks ?? board?.blocks ?? [];
  const lines = draft?.lines ?? board?.lines ?? [];

  const change = useCallback(
    (next: Partial<Draft> | ((cur: Draft) => Partial<Draft>)) => {
      const cur: Draft = draftRef.current ?? { blocks: boardRef.current?.blocks ?? [], lines: boardRef.current?.lines ?? [] };
      const patch = typeof next === "function" ? next(cur) : next;
      const d = { ...cur, ...patch };
      draftRef.current = d;
      setDraft(d);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), SAVE_DELAY);
    },
    [save],
  );

  return { board, cards, lines, change, pending: !!draft };
}

/** Put a card on another item's wall (used to send research to an episode or guest). */
export function useSendCard() {
  const { rows, insert, update } = useTrip();
  return useCallback(
    async (kind: BoardKind, itemId: string | null, card: WallCard): Promise<boolean> => {
      const known = rows.boards.find((b) => b.kind === kind && (b.item_id ?? null) === itemId);
      // Read the latest copy so we never overwrite someone else's edit.
      const fresh = known ? ((await supabase().from("boards").select("blocks, lines").eq("id", known.id).maybeSingle()).data as Pick<Board, "blocks" | "lines"> | null) : null;
      const blocks = fresh?.blocks ?? known?.blocks ?? [];
      const placed = { ...card, ...freeSpot(blocks, card.w), z: Math.max(0, ...blocks.map((c) => c.z)) + 1 };
      if (known) return update("boards", known.id, { blocks: [...blocks, placed] });
      return !!(await insert("boards", { kind, item_id: itemId, blocks: [placed], lines: [] }));
    },
    [rows.boards, insert, update],
  );
}
