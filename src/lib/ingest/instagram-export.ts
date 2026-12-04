// Parser for Instagram's "Export your information" Saved files (saved_posts.json / .html,
// saved_collections.json). The export is the user's own data — the only official way to get
// their Saved list. Formats drift over time, so parsing is deliberately tolerant.
import { parseLink } from "./url";

export interface ExportedSave {
  url: string;
  savedAt: string | null;       // ISO timestamp
  creatorHandle: string | null; // export "title" is the author's username
  caption: string | null;       // only if the export itself contains it (HTML sometimes does)
  collection: string | null;
}

/** Meta's JSON exports store UTF-8 text as Latin-1 escapes ("\u00e2\u0080\u0099"); undo that when it applies. */
export function fixMetaText(t: string): string {
  if (!/[\u0080-\u00ff]/.test(t) || /[^\u0000-\u00ff]/.test(t)) return t;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(t, (c) => c.charCodeAt(0)));
  } catch {
    return t;
  }
}

function toIso(ts: unknown): string | null {
  if (typeof ts === "number" && Number.isFinite(ts)) {
    const ms = ts > 1e12 ? ts : ts * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof ts === "string" && ts.trim()) {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

/** Recursively walk any JSON shape and collect entries that contain an Instagram href. */
/** Returns a collection name when the node is a collection header (so following siblings inherit it). */
function walkJson(node: unknown, ctx: { title: string | null; collection: string | null }, out: ExportedSave[]): string | null {
  if (Array.isArray(node)) {
    // In saved_collections.json a header entry precedes the saves that belong to it.
    let running = ctx.collection;
    for (const n of node) {
      const header = walkJson(n, { title: ctx.title, collection: running }, out);
      if (header) running = header;
    }
    return null;
  }
  if (!node || typeof node !== "object") return null;
  const obj = node as Record<string, unknown>;

  let title = ctx.title;
  if (typeof obj.title === "string" && obj.title.trim()) title = obj.title.trim();
  let collection = ctx.collection;
  let header: string | null = null;

  // saved_collections.json uses entries with string_map_data.Name for collection headers
  const smd = (obj.string_map_data ?? obj.label_values) as Record<string, unknown> | unknown[] | undefined;

  if (smd && !Array.isArray(smd) && typeof smd === "object") {
    const map = smd as Record<string, { href?: string; timestamp?: number; value?: string }>;
    const nameEntry = map["Name"];
    if (nameEntry?.value && !Object.values(map).some((v) => v?.href)) {
      collection = nameEntry.value;
      header = nameEntry.value;
    }
    for (const v of Object.values(map)) {
      if (v && typeof v === "object" && typeof v.href === "string" && parseLink(v.href)) {
        out.push({
          url: v.href,
          savedAt: toIso(v.timestamp ?? (map["Saved on"]?.timestamp ?? map["Added Time"]?.timestamp)),
          creatorHandle: title,
          caption: null,
          collection,
        });
      }
    }
  }

  // Messages export (inbox/<thread>/message_1.json): posts you sent in DMs, e.g. to yourself.
  // { sender_name, timestamp_ms, share: { link, share_text, original_content_owner } }
  const share = obj.share as { link?: unknown; share_text?: unknown; original_content_owner?: unknown } | undefined;
  if (share && typeof share === "object" && typeof share.link === "string" && parseLink(share.link)) {
    out.push({
      url: share.link,
      savedAt: toIso(obj.timestamp_ms ?? obj.timestamp),
      creatorHandle: typeof share.original_content_owner === "string" ? fixMetaText(share.original_content_owner) : null,
      caption: typeof share.share_text === "string" && share.share_text.trim() ? fixMetaText(share.share_text.trim()) : null,
      collection: ctx.collection,
    });
  }

  // Newer exports: { media_list_data: [{ uri }], ... } or { href, timestamp }
  if (typeof obj.href === "string" && parseLink(obj.href)) {
    out.push({ url: obj.href, savedAt: toIso(obj.timestamp), creatorHandle: title, caption: null, collection });
  }

  for (const [k, v] of Object.entries(obj)) {
    if (k === "string_map_data" || k === "share") continue;
    if (v && typeof v === "object") walkJson(v, { title, collection }, out);
  }
  return header;
}

function parseHtml(html: string): ExportedSave[] {
  const out: ExportedSave[] = [];
  // Each saved entry in the HTML export sits in its own block; split on common containers.
  const blocks = html.split(/<div[^>]*class="[^"]*(?:pam|uiBoxWhite)[^"]*"[^>]*>/i);
  const source = blocks.length > 1 ? blocks : [html];
  for (const block of source) {
    const hrefs = [...block.matchAll(/href="([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
    const href = hrefs.find((h) => parseLink(h)?.platform === "instagram");
    if (!href) continue;
    const text = block.replace(/<[^>]+>/g, "\n").replace(/&amp;/g, "&").replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"');
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const titleLine = lines.find((l) => !l.startsWith("http") && !/saved on|\d{1,2}:\d{2}/i.test(l) && l.length <= 40 && !/\s/.test(l));
    const dateLine = lines.find((l) => /\b(19|20)\d{2}\b/.test(l) && /\d{1,2}:\d{2}/.test(l));
    const captionLine = lines.find((l) => l.length > 40 && !l.startsWith("http"));
    out.push({
      url: href,
      savedAt: dateLine ? toIso(dateLine.replace(/\s+(am|pm)$/i, " $1")) : null,
      creatorHandle: titleLine ?? null,
      caption: captionLine ?? null,
      collection: null,
    });
  }
  return out;
}

export function parseInstagramExport(fileText: string): ExportedSave[] {
  const trimmed = fileText.trim();
  let results: ExportedSave[] = [];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      walkJson(JSON.parse(trimmed), { title: null, collection: null }, results);
    } catch {
      results = [];
    }
  } else if (/<html|<div|<a\s/i.test(trimmed)) {
    results = parseHtml(trimmed);
  } else {
    // Plain list of links (CSV / TXT)
    results = trimmed
      .split(/[\r\n,]+/)
      .map((s) => s.trim().replace(/^"|"$/g, ""))
      .filter((s) => parseLink(s))
      .map((url) => ({ url, savedAt: null, creatorHandle: null, caption: null, collection: null }));
  }
  // Dedupe within the file by shortcode, keeping the earliest save + any caption found.
  const byCode = new Map<string, ExportedSave>();
  for (const r of results) {
    const code = parseLink(r.url)?.shortcode;
    if (!code) continue;
    const prev = byCode.get(code);
    if (!prev) byCode.set(code, r);
    else
      byCode.set(code, {
        ...prev,
        savedAt: prev.savedAt ?? r.savedAt,
        caption: prev.caption ?? r.caption,
        creatorHandle: prev.creatorHandle ?? r.creatorHandle,
        collection: prev.collection ?? r.collection,
      });
  }
  return [...byCode.values()];
}
