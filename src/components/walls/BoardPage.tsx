"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, LayoutDashboard, ListOrdered, Network } from "lucide-react";
import { useTrip } from "../TripProvider";
import { ModuleTitle } from "../ModuleTitle";
import { EmptyState, Segmented } from "../ui/Fields";
import { Wall } from "./Wall";
import { CueCards } from "./CueCards";
import { ConnectionMap } from "./ConnectionMap";
import { hasCues } from "@/lib/walls";

/** /board is the space's wall; /board?item=… is one item's moodboard (and cue cards for episodes). */
export function BoardPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const { rows, tripId, template, loading } = useTrip();
  const params = useSearchParams();
  const router = useRouter();
  const itemId = params.get("item");
  const tab = params.get("tab") === "cues" ? "cues" : "mood";
  const wallTab = params.get("tab") === "map" ? "map" : "wall";

  if (!itemId) {
    const podcast = template.kind === "podcast";
    return (
      <div>
        <div className="section-head">
          <div>
            <ModuleTitle id="board" fallback="Board" />
            <p>
              {wallTab === "map"
                ? "Everything linked to everything: each list is a column, each line a link. Tap an item to light up what it touches."
                : podcast
                  ? "Pin research as you find it: articles, clips, quotes, pictures. Join ideas with arrows, then send cards to the episode or guest they belong to."
                  : "A pinboard for inspiration and research. Drop in pictures, links and notes, join them with arrows, and send cards to the item they belong to."}
            </p>
          </div>
          <Segmented
            value={wallTab}
            onChange={(v) => router.replace(`/trips/${tripId}/board${v === "map" ? "?tab=map" : ""}`, { scroll: false })}
            options={[
              { value: "wall", label: <><LayoutDashboard size={14} /> Wall</> },
              { value: "map", label: <><Network size={14} /> Connections</> },
            ]}
          />
        </div>
        {wallTab === "map" ? (
          <ConnectionMap />
        ) : (
          <Wall
            kind="research"
            itemId={null}
            empty={<EmptyState icon={<LayoutDashboard />} title="An empty wall">Add a note, a picture or a link, or paste one straight in.</EmptyState>}
          />
        )}
      </div>
    );
  }

  const item = rows.list_items.find((i) => i.id === itemId);
  const list = item ? rows.lists.find((l) => l.id === item.list_id) : undefined;
  if (!item || !list) return loading ? null : <EmptyState title="This board's item was deleted">Its board went with it.</EmptyState>;
  const cues = hasCues(list);
  const noun = (list.settings as { titleLabel?: string })?.titleLabel ?? "item";

  return (
    <div>
      <div className="section-head">
        <div>
          <Link href={`/trips/${tripId}/lists/${list.id}?item=${item.id}`} className="small muted row" style={{ gap: 2 }}><ChevronLeft size={14} /> {list.icon} {list.name}</Link>
          <h1>{item.title || "Untitled"}</h1>
        </div>
        {cues && (
          <Segmented
            value={tab}
            onChange={(v) => router.replace(`/trips/${tripId}/board?item=${item.id}${v === "cues" ? "&tab=cues" : ""}`, { scroll: false })}
            options={[
              { value: "mood", label: <><LayoutDashboard size={14} /> Moodboard</> },
              { value: "cues", label: <><ListOrdered size={14} /> Cue cards</> },
            ]}
          />
        )}
      </div>
      {tab === "cues" && cues ? (
        <CueCards item={item} />
      ) : (
        <Wall
          kind="mood"
          itemId={item.id}
          empty={<EmptyState icon={<LayoutDashboard />} title={`This ${noun.toLowerCase()}'s moodboard`}>Collect the look and feel: pictures, clips, colors, quotes and notes.</EmptyState>}
        />
      )}
    </div>
  );
}
