// Ready-made lists. Each comes with sensible fields so a new list is useful in one tap,
// and every field can be changed afterwards.

import type { FieldDef, FieldOption, FieldType, ListDef, OptionKind } from "./fields";
import { defaultStatusOptions, stepsFromText } from "./fields";

interface TplField {
  key: string;
  name: string;
  type: FieldType;
  options?: [string, OptionKind?][];
  /** relation: key of another template list created alongside. */
  linkTo?: string;
  rollup?: FieldDef["rollup"];
  feeds?: FieldDef["feeds"];
  moneyKind?: FieldDef["moneyKind"];
  /** checklist: steps, one per line; "# Stage" lines start a stage. */
  steps?: string;
  autoAdvance?: boolean;
  cadence?: FieldDef["cadence"];
  pageTemplate?: string;
  /** rollup over a link: "own:<fieldKey>" or "back:<listKey>:<fieldKey>". */
  rollupVia?: string;
  rollupOp?: NonNullable<FieldDef["rollup"]>["op"];
}

export interface ListTemplate {
  key: string;
  name: string;
  icon: string;
  description: string;
  titleLabel: string;
  fields: TplField[];
  /** Extra list behavior, e.g. autoPay: ticking done records the payment. */
  settings?: Record<string, unknown>;
}

const status = (...opts: [string, OptionKind?][]): TplField["options"] => opts;

export const LIST_TEMPLATES: ListTemplate[] = [
  {
    key: "blank",
    name: "Blank list",
    icon: "📋",
    description: "Start with just a name and notes; add any fields you like",
    titleLabel: "Name",
    fields: [{ key: "notes", name: "Notes", type: "longtext" }],
  },
  {
    key: "tasks",
    name: "To-dos",
    icon: "✅",
    description: "Who's doing what, by when",
    titleLabel: "Task",
    fields: [
      { key: "status", name: "Status", type: "status" },
      { key: "who", name: "Who", type: "person" },
      { key: "due", name: "Due", type: "date" },
      { key: "notes", name: "Notes", type: "longtext" },
    ],
  },
  {
    key: "guests",
    name: "Guests",
    icon: "💌",
    description: "RSVPs, party size, meals and tables",
    titleLabel: "Guest",
    fields: [
      { key: "rsvp", name: "RSVP", type: "status", options: status(["Not sent", "todo"], ["Invited", "doing"], ["Coming", "done"], ["Can't come", "cancelled"]) },
      { key: "size", name: "Party size", type: "number" },
      { key: "side", name: "Side / group", type: "select", options: status(["Family"], ["Friends"], ["Work"]) },
      { key: "meal", name: "Meal", type: "select", options: status(["Chicken"], ["Fish"], ["Vegetarian"], ["Kids"]) },
      { key: "table", name: "Table", type: "select" },
      { key: "email", name: "Email", type: "email" },
      { key: "phone", name: "Phone", type: "phone" },
      { key: "address", name: "Mailing address", type: "place", feeds: { map: false } },
    ],
  },
  {
    key: "vendors",
    name: "Vendors",
    icon: "🤝",
    description: "Venues, photographers, florists: prices, deposits and due dates",
    titleLabel: "Vendor",
    fields: [
      { key: "category", name: "Category", type: "select", options: status(["Venue"], ["Photographer"], ["Catering"], ["Florist"], ["Music"], ["Cake"], ["Attire"], ["Other"]) },
      { key: "status", name: "Status", type: "status", options: status(["Researching", "todo"], ["Contacted", "doing"], ["Booked", "done"], ["Passed", "cancelled"]) },
      { key: "price", name: "Price", type: "money" },
      { key: "deposit_due", name: "Deposit due", type: "date" },
      { key: "final_due", name: "Final payment due", type: "date" },
      { key: "contact", name: "Contact", type: "text" },
      { key: "phone", name: "Phone", type: "phone" },
      { key: "email", name: "Email", type: "email" },
      { key: "website", name: "Website", type: "url" },
      { key: "where", name: "Location", type: "place" },
    ],
  },
  {
    key: "episodes",
    name: "Episodes",
    icon: "🎧",
    description: "From idea to published: stages, production steps, guests, sponsors and release dates",
    titleLabel: "Episode",
    fields: [
      { key: "cover", name: "Cover art", type: "files" },
      { key: "number", name: "Episode #", type: "number" },
      { key: "status", name: "Stage", type: "status", options: status(["Idea", "todo"], ["Written", "doing"], ["Recorded", "doing"], ["Edited", "doing"], ["Published", "done"], ["Shelved", "cancelled"]) },
      { key: "release", name: "Release date", type: "date", cadence: "week" },
      { key: "record", name: "Recording session", type: "datetime" },
      { key: "guests", name: "Guests", type: "relation", linkTo: "podcast_guests" },
      {
        key: "production",
        name: "Production",
        type: "checklist",
        autoAdvance: true,
        steps: "# Written\nResearch the topic\nOutline or script\nPrep questions\n# Recorded\nTest mics and levels\nRecord\nBack up the raw files\n# Edited\nEdit\nMix and master\nExport the final audio\n# Published\nWrite show notes\nMake the episode artwork\nUpload and schedule\nShare clips",
      },
      { key: "shownotes", name: "Show notes", type: "page", pageTemplate: "outline" },
      { key: "host", name: "Hosts", type: "people" },
      { key: "editor", name: "Editor", type: "person" },
      { key: "topic", name: "Topic & notes", type: "longtext" },
      { key: "youtube", name: "YouTube", type: "url" },
      { key: "spotify", name: "Spotify", type: "url" },
      { key: "apple", name: "Apple Podcasts", type: "url" },
      { key: "downloads", name: "Downloads", type: "number" },
    ],
  },
  {
    key: "scripts",
    name: "Scripts",
    icon: "✍️",
    description: "Every essay and script in one place: drafts, word counts, the episode it's for",
    titleLabel: "Script",
    fields: [
      { key: "stage", name: "Stage", type: "status", options: status(["Idea", "todo"], ["Drafting", "doing"], ["Editing", "doing"], ["Final", "done"], ["Recorded", "done"], ["Shelved", "cancelled"]) },
      { key: "script", name: "Script", type: "page", pageTemplate: "essay" },
      { key: "episode", name: "Episode", type: "relation", linkTo: "episodes" },
      { key: "writer", name: "Writer", type: "person" },
      { key: "due", name: "Draft due", type: "date" },
      { key: "files", name: "Drafts & attachments", type: "files" },
      { key: "sources", name: "Sources", type: "longtext" },
    ],
  },
  {
    key: "videos",
    name: "Videos & Shorts",
    icon: "🎬",
    description: "Full videos, Shorts, Reels and clips: where they're posted, when, and how they did",
    titleLabel: "Video",
    fields: [
      { key: "thumb", name: "Thumbnail", type: "files" },
      { key: "format", name: "Format", type: "select", options: [["Full episode"], ["Short"], ["Clip"], ["Reel / TikTok"], ["Trailer"], ["Behind the scenes"]] },
      { key: "status", name: "Status", type: "status", options: status(["Idea", "todo"], ["Editing", "doing"], ["Scheduled", "doing"], ["Posted", "done"], ["Scrapped", "cancelled"]) },
      { key: "platforms", name: "Platforms", type: "multiselect", options: [["YouTube"], ["TikTok"], ["Instagram"], ["Facebook"], ["X"], ["Threads"], ["Other"]] },
      { key: "link", name: "Link", type: "url" },
      { key: "post", name: "Post date", type: "date" },
      { key: "episode", name: "Episode", type: "relation", linkTo: "episodes" },
      { key: "views", name: "Views", type: "number" },
      { key: "caption", name: "Caption & hashtags", type: "longtext" },
      { key: "editor", name: "Editor", type: "person" },
    ],
  },
  {
    key: "brandkit",
    name: "Brand kit & files",
    icon: "🗂️",
    description: "Logos, artwork, fonts, intro music, contracts and release forms, all findable",
    titleLabel: "File",
    fields: [
      { key: "files", name: "Files", type: "files" },
      { key: "type", name: "Type", type: "select", options: [["Logo"], ["Cover art"], ["Brand guide"], ["Fonts & colors"], ["Music & sound"], ["Template"], ["Contract"], ["Release form"], ["Media kit"], ["Other"]] },
      { key: "link", name: "Link", type: "url" },
      { key: "notes", name: "Notes", type: "longtext" },
      { key: "episode", name: "Episode", type: "relation", linkTo: "episodes" },
      { key: "guest", name: "Guest", type: "relation", linkTo: "podcast_guests" },
    ],
  },
  {
    key: "podcast_guests",
    name: "Guests",
    icon: "🎤",
    description: "From asked to thanked: contact info, prep and their episodes",
    titleLabel: "Guest",
    fields: [
      { key: "status", name: "Status", type: "status", options: status(["Asked", "todo"], ["Confirmed", "doing"], ["Recorded", "doing"], ["Thanked", "done"], ["Declined", "cancelled"]) },
      { key: "photo", name: "Photo", type: "files" },
      { key: "topic", name: "Topic", type: "text" },
      { key: "bio", name: "Bio", type: "longtext" },
      { key: "email", name: "Email", type: "email" },
      { key: "phone", name: "Phone", type: "phone" },
      { key: "socials", name: "Website / socials", type: "url" },
      {
        key: "prep",
        name: "Guest steps",
        type: "checklist",
        autoAdvance: true,
        steps: "# Confirmed\nSend the prep sheet\nSchedule the recording\n# Recorded\nRecord the episode\n# Thanked\nSend a thank-you\nShare the episode with them",
      },
      { key: "episodes_count", name: "Episodes", type: "rollup", rollupVia: "back:episodes:guests", rollupOp: "count" },
    ],
  },
  {
    key: "sponsors",
    name: "Sponsors",
    icon: "💸",
    description: "Deals, ad reads promised, booked and aired, and the money in",
    titleLabel: "Sponsor",
    fields: [
      { key: "status", name: "Status", type: "status", options: status(["Prospect", "todo"], ["Pitched", "doing"], ["Negotiating", "doing"], ["Signed", "doing"], ["Paid", "done"], ["Lost", "cancelled"]) },
      { key: "deal", name: "Deal type", type: "select", options: [["Per episode"], ["Per ad read"], ["Flat deal"]] },
      // Sponsor money is income: it shows as money coming in, not spending.
      { key: "amount", name: "Deal amount", type: "money", moneyKind: "income" },
      { key: "reads", name: "Reads promised", type: "number" },
      { key: "episodes", name: "Episodes", type: "relation", linkTo: "episodes" },
      { key: "booked", name: "Reads booked", type: "rollup", rollupVia: "own:episodes", rollupOp: "count" },
      { key: "aired", name: "Reads aired", type: "rollup", rollupVia: "own:episodes", rollupOp: "checked" },
      { key: "due", name: "Invoice due", type: "date" },
      { key: "contact", name: "Contact", type: "text" },
      { key: "email", name: "Email", type: "email" },
    ],
  },
  {
    key: "bills",
    name: "Bills",
    icon: "🧾",
    description: "What's due, how much, and who's paying",
    titleLabel: "Bill",
    fields: [
      { key: "amount", name: "Amount", type: "money" },
      { key: "due", name: "Due", type: "date" },
      { key: "repeat", name: "Repeats", type: "repeat" },
      { key: "paid", name: "Paid", type: "checkbox" },
      { key: "who", name: "Paid by", type: "person" },
    ],
    // Ticking Paid records the payment, and repeating bills roll to their next due date.
    settings: { autoPay: true },
  },
  {
    key: "chores",
    name: "Chores",
    icon: "🧹",
    description: "Who's on what, and when it's due",
    titleLabel: "Chore",
    fields: [
      { key: "who", name: "Who", type: "person" },
      { key: "due", name: "Due", type: "date" },
      { key: "repeat", name: "Repeats", type: "repeat" },
      { key: "done", name: "Done", type: "checkbox" },
    ],
  },
  {
    key: "routines",
    name: "Routines & events",
    icon: "🔁",
    description: "Standing plans that repeat: date nights, recordings, appointments",
    titleLabel: "Event",
    fields: [
      { key: "when", name: "When", type: "datetime" },
      { key: "repeat", name: "Repeats", type: "repeat" },
      { key: "who", name: "Who", type: "people" },
      { key: "where", name: "Where", type: "place" },
      { key: "notes", name: "Notes", type: "longtext" },
    ],
  },
  {
    key: "contacts",
    name: "Contacts",
    icon: "📇",
    description: "People who aren't on Driftbook: vendors, guests, coordinators",
    titleLabel: "Name",
    fields: [
      { key: "role", name: "Role", type: "text" },
      { key: "company", name: "Company", type: "text" },
      { key: "phone", name: "Phone", type: "phone" },
      { key: "email", name: "Email", type: "email" },
      { key: "website", name: "Website", type: "url" },
      { key: "address", name: "Address", type: "place", feeds: { map: false } },
      { key: "notes", name: "Notes", type: "longtext" },
    ],
  },
  {
    key: "restaurants",
    name: "Restaurants",
    icon: "🍽️",
    description: "Places to eat, reservations and verdicts",
    titleLabel: "Restaurant",
    fields: [
      { key: "status", name: "Status", type: "status", options: status(["Want to try", "todo"], ["Booked", "doing"], ["Been there", "done"]) },
      { key: "where", name: "Where", type: "place" },
      { key: "cuisine", name: "Cuisine", type: "select" },
      { key: "price", name: "Price level", type: "select", options: status(["$"], ["$$"], ["$$$"], ["$$$$"]) },
      { key: "reservation", name: "Reservation", type: "datetime" },
      { key: "rating", name: "Rating", type: "rating" },
    ],
  },
  {
    key: "costumes",
    name: "Costumes & outfits",
    icon: "🎭",
    description: "Who's wearing what, links and costs",
    titleLabel: "Outfit",
    fields: [
      { key: "who", name: "Who", type: "people" },
      { key: "status", name: "Status", type: "status", options: status(["Idea", "todo"], ["Ordered", "doing"], ["Ready", "done"]) },
      { key: "link", name: "Link", type: "url" },
      { key: "cost", name: "Cost", type: "money" },
    ],
  },
  {
    key: "gifts",
    name: "Gifts",
    icon: "🎁",
    description: "Gift ideas, who they're for, bought or not",
    titleLabel: "Gift",
    fields: [
      { key: "for", name: "For", type: "text" },
      { key: "link", name: "Link", type: "url" },
      { key: "cost", name: "Cost", type: "money" },
      { key: "bought", name: "Bought", type: "checkbox" },
    ],
  },
];

export const listTemplate = (key: string) => LIST_TEMPLATES.find((t) => t.key === key) ?? LIST_TEMPLATES[0];

/** Starter lists created along with each kind of space. */
export const SPACE_LISTS: Record<string, string[]> = {
  wedding: ["guests", "vendors", "tasks"],
  podcast: ["episodes", "podcast_guests", "sponsors", "scripts", "videos", "brandkit"],
  household: ["bills", "chores"],
  event: ["guests", "tasks"],
  trip: [],
  blank: [],
};

/**
 * Build list rows for one or more templates, resolving links between them
 * (e.g. Episodes ↔ Guests) when they're created together, or to existing lists.
 */
export function buildLists(
  keys: string[],
  tripId: string,
  existing: Pick<ListDef, "id" | "settings">[] = [],
  startOrder = 0,
): Omit<ListDef, "created_at" | "updated_at" | "created_by">[] {
  const ids: Record<string, string> = {};
  // Existing lists made from a template can be linked to as well.
  for (const l of existing) {
    const k = (l.settings as { template?: string })?.template;
    if (k && !ids[k]) ids[k] = l.id;
  }
  for (const k of keys) ids[k] = crypto.randomUUID();
  return keys.map((k, n) => {
    const t = listTemplate(k);
    const fields: FieldDef[] = t.fields
      .filter((f) => f.type !== "relation" || (f.linkTo && ids[f.linkTo]))
      .map((f) => {
        const def: FieldDef = { id: f.key, name: f.name, type: f.type };
        if (f.type === "status") {
          def.options = f.options
            ? f.options.map(([label, kind], i) => opt(label, i, kind))
            : defaultStatusOptions();
        } else if (f.options) def.options = f.options.map(([label], i) => opt(label, i));
        else if (f.type === "select" || f.type === "multiselect") def.options = [];
        if (f.linkTo) def.listId = ids[f.linkTo];
        if (f.feeds) def.feeds = f.feeds;
        if (f.moneyKind) def.moneyKind = f.moneyKind;
        if (f.rollup) def.rollup = f.rollup;
        if (f.steps) def.steps = stepsFromText(f.steps);
        if (f.autoAdvance) def.autoAdvance = true;
        if (f.cadence) def.cadence = f.cadence;
        if (f.pageTemplate) def.pageTemplate = f.pageTemplate;
        if (f.rollupVia) {
          const [kind, a, b] = f.rollupVia.split(":");
          const via = kind === "own" ? a : ids[a] ? `back:${ids[a]}:${b}` : "";
          def.rollup = { via, op: f.rollupOp ?? "count" };
        }
        return def;
      });
    return {
      id: ids[k],
      trip_id: tripId,
      name: t.name,
      icon: t.icon,
      description: t.description,
      fields,
      settings: { template: k, titleLabel: t.titleLabel, ...(t.settings ?? {}) },
      sort_order: startOrder + n,
    };
  });
}

const COLORS = ["#3D5A80", "#E07A5F", "#81B29A", "#F2CC8F", "#9B5DE5", "#F15BB5", "#00BBF9", "#6D597A"];
function opt(label: string, i: number, kind?: OptionKind): FieldOption {
  const color = kind === "done" ? "#81B29A" : kind === "cancelled" ? "#A3A3A3" : kind === "doing" ? "#F2CC8F" : kind === "todo" ? "#C9C9C9" : COLORS[i % COLORS.length];
  return { id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `o${i}`, label, color, ...(kind ? { kind } : {}) };
}
