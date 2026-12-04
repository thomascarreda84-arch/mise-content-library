import { extractUrls } from "./url";

export interface PastedEntry {
  url: string;
  note: string | null;
  creatorHandle?: string | null;
}

const PLACEHOLDER_NOTES = /^(no note( recorded)?|n\/a|none|-)$/i;

/**
 * Turns pasted text into links with optional per-line notes.
 * "https://instagram.com/reel/ABC | hook idea for MIRA" → { url, note: "hook idea for MIRA" }.
 * A shared note (from the note box) is added to every entry.
 */
export function parsePasted(text: string, sharedNote?: string | null): PastedEntry[] {
  const out = new Map<string, PastedEntry>();
  const shared = sharedNote?.trim() || null;
  for (const line of text.split(/\r?\n/)) {
    const urls = extractUrls(line);
    if (!urls.length) continue;
    let rest = line;
    for (const u of urls) rest = rest.replace(u, " ");
    const own = urls.length === 1 ? rest.replace(/^[\s|•\-–—:,;>*\d.)]+|[\s|•\-–—:,;]+$/g, "").replace(/\s+/g, " ").trim() : "";
    // Drop placeholder segments like "No note recorded" from "a · b · c" style notes.
    const cleaned = own.split(" · ").filter((part) => !PLACEHOLDER_NOTES.test(part.trim())).join(" · ").trim();
    const handle = cleaned.match(/\bby @([A-Za-z0-9._]{1,30})/)?.[1] ?? null;
    const note = [cleaned, shared].filter(Boolean).join("\n") || null;
    for (const url of urls) if (!out.has(url)) out.set(url, { url, note, ...(handle ? { creatorHandle: handle } : {}) });
  }
  return [...out.values()];
}
