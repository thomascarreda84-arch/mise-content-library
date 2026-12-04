// URL normalization + shortcode extraction. Works from the URL string only —
// no network calls, no scraping, no oEmbed.
import type { Platform } from "@/lib/types";

export interface ParsedLink {
  platform: Platform;
  url: string;              // normalized, tracking params stripped
  shortcode: string;        // dedupe key
  mediaKind: "reel" | "post" | "tv" | "video" | "unknown";
  creatorHandle: string | null; // only when the handle is literally in the URL path
}

const IG_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com", "instagr.am", "www.instagr.am"]);
const IG_KIND: Record<string, ParsedLink["mediaKind"]> = { p: "post", reel: "reel", reels: "reel", tv: "tv" };
const SHORTCODE_RE = /^[A-Za-z0-9_-]{5,64}$/;

export function parseLink(input: string): ParsedLink | null {
  let raw = input.trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || !/^https?:$/.test(u.protocol)) return null;
  const parts = u.pathname.split("/").filter(Boolean);

  if (IG_HOSTS.has(host)) {
    // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, or /username/p/CODE, /username/reel/CODE
    for (let i = 0; i < parts.length - 1; i++) {
      const kind = IG_KIND[parts[i].toLowerCase()];
      const code = parts[i + 1];
      if (kind && SHORTCODE_RE.test(code)) {
        const creator = i === 1 ? parts[0] : null;
        const seg = parts[i].toLowerCase() === "reels" ? "reel" : parts[i].toLowerCase();
        return {
          platform: "instagram",
          url: `https://www.instagram.com/${seg}/${code}/`,
          shortcode: code,
          mediaKind: kind,
          creatorHandle: creator,
        };
      }
    }
    return null; // profile pages, stories, etc. are not supported items
  }

  if (host.endsWith("tiktok.com")) {
    const vi = parts.indexOf("video");
    if (vi >= 0 && /^\d{6,25}$/.test(parts[vi + 1] ?? "")) {
      const handle = parts[0]?.startsWith("@") ? parts[0].slice(1) : null;
      return {
        platform: "tiktok",
        url: `https://www.tiktok.com/${parts[0]}/video/${parts[vi + 1]}`,
        shortcode: parts[vi + 1],
        mediaKind: "video",
        creatorHandle: handle,
      };
    }
  }

  // Any other link: keep it, dedupe on the normalized URL.
  const clean = new URL(u.toString());
  [...clean.searchParams.keys()].forEach((k) => {
    if (/^(utm_|igsh|igshid|fbclid|gclid|si$|ref)/i.test(k)) clean.searchParams.delete(k);
  });
  clean.hash = "";
  const normalized = clean.toString();
  return { platform: "other", url: normalized, shortcode: normalized, mediaKind: "unknown", creatorHandle: null };
}

/** Pull every http(s) / instagram link out of free text (SMS body, email, pasted list). */
export function extractUrls(text: string): string[] {
  const re = /(https?:\/\/[^\s<>"')\]]+|(?:www\.)?instagram\.com\/[^\s<>"')\]]+)/gi;
  const out = new Set<string>();
  for (const m of text.matchAll(re)) out.add(m[0].replace(/[.,;!?]+$/, ""));
  return [...out];
}

export function formatFromKind(kind: ParsedLink["mediaKind"]): "reel" | "video" | "unknown" {
  if (kind === "reel" || kind === "tv") return "reel";
  if (kind === "video") return "video";
  return "unknown"; // a /p/ post may be a single image OR a carousel — the user decides
}
