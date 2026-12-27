// Links that can play or preview right where they're pasted: YouTube (videos and Shorts),
// Vimeo, Loom, Spotify, Apple Podcasts, SoundCloud, TikTok and Instagram.
// Returns null for anything else, which then shows as an ordinary link.

export interface Embed {
  provider: string;
  src: string;
  /** width / height; tall for Shorts, Reels and TikToks, short strips for audio players. */
  ratio: number;
  /** Fixed height in px for audio players, which don't scale with width. */
  height?: number;
  vertical?: boolean;
}

function parse(url: string): URL | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

const id = (s: string | null | undefined, re = /^[\w-]{4,64}$/) => (s && re.test(s) ? s : null);

export function embedFor(url: string | null | undefined): Embed | null {
  if (!url) return null;
  const u = parse(url);
  if (!u) return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") {
    let v: string | null = null;
    let vertical = false;
    if (host === "youtu.be") v = id(parts[0]);
    else if (parts[0] === "watch") v = id(u.searchParams.get("v"));
    else if (parts[0] === "shorts") { v = id(parts[1]); vertical = true; }
    else if (parts[0] === "embed" || parts[0] === "live") v = id(parts[1]);
    if (!v) return null;
    return { provider: "YouTube", src: `https://www.youtube-nocookie.com/embed/${v}`, ratio: vertical ? 9 / 16 : 16 / 9, vertical };
  }
  if (host === "vimeo.com") {
    const v = id(parts.find((p) => /^\d+$/.test(p)), /^\d{3,12}$/);
    return v ? { provider: "Vimeo", src: `https://player.vimeo.com/video/${v}`, ratio: 16 / 9 } : null;
  }
  if (host === "loom.com" && parts[0] === "share") {
    const v = id(parts[1], /^[a-f0-9]{16,64}$/i);
    return v ? { provider: "Loom", src: `https://www.loom.com/embed/${v}`, ratio: 16 / 9 } : null;
  }
  if (host === "open.spotify.com") {
    const p = parts[0]?.startsWith("intl-") ? parts.slice(1) : parts;
    const kind = p[0];
    const v = id(p[1], /^[A-Za-z0-9]{10,40}$/);
    if (!v || !["episode", "show", "track", "playlist", "album"].includes(kind)) return null;
    return { provider: "Spotify", src: `https://open.spotify.com/embed/${kind}/${v}`, ratio: 16 / 9, height: kind === "episode" || kind === "track" ? 152 : 352 };
  }
  if (host === "podcasts.apple.com") {
    if (!parts.some((p) => p.startsWith("id"))) return null;
    return { provider: "Apple Podcasts", src: `https://embed.podcasts.apple.com${u.pathname}${u.search}`, ratio: 16 / 9, height: u.searchParams.has("i") ? 175 : 450 };
  }
  if (host === "soundcloud.com" && parts.length >= 1) {
    return { provider: "SoundCloud", src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com/${parts.join("/")}`)}&visual=false`, ratio: 16 / 9, height: 166 };
  }
  if (host === "tiktok.com") {
    const i = parts.indexOf("video");
    const v = i >= 0 ? id(parts[i + 1], /^\d{8,25}$/) : null;
    return v ? { provider: "TikTok", src: `https://www.tiktok.com/embed/v2/${v}`, ratio: 9 / 16, vertical: true } : null;
  }
  if (host === "instagram.com" && ["p", "reel", "reels", "tv"].includes(parts[0])) {
    const v = id(parts[1], /^[\w-]{5,40}$/);
    const kind = parts[0] === "reels" ? "reel" : parts[0];
    return v ? { provider: "Instagram", src: `https://www.instagram.com/${kind}/${v}/embed`, ratio: 9 / 16, vertical: true } : null;
  }
  return null;
}

/** A YouTube thumbnail for a link, when there is one (no API needed). */
export function thumbnailFor(url: string | null | undefined): string | null {
  const e = embedFor(url);
  if (e?.provider !== "YouTube") return null;
  const v = e.src.split("/").pop();
  return v ? `https://i.ytimg.com/vi/${v}/hqdefault.jpg` : null;
}
