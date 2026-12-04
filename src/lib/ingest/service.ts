import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IngestVia } from "@/lib/types";
import { formatFromKind, parseLink } from "./url";

export interface IngestEntry {
  url: string;
  savedAt?: string | null;
  creatorHandle?: string | null;
  caption?: string | null;
  note?: string | null;
  collection?: string | null;
}

export interface IngestResult {
  created: number;
  duplicates: number;
  updated: number;
  invalid: string[];
  itemIds: string[];
}

/**
 * The single ingest door used by paste, export import, share target and the webhooks.
 * Normalizes the URL, extracts the shortcode, dedupes per user+platform+shortcode and records
 * provenance. Never fetches anything from Instagram.
 */
export async function ingestLinks(
  supabase: SupabaseClient,
  userId: string,
  entries: IngestEntry[],
  via: IngestVia,
  provenance: Record<string, unknown> = {},
): Promise<IngestResult> {
  const result: IngestResult = { created: 0, duplicates: 0, updated: 0, invalid: [], itemIds: [] };
  const parsed = entries
    .map((e) => ({ e, p: parseLink(e.url) }))
    .filter(({ e, p }) => {
      if (!p) result.invalid.push(e.url);
      return Boolean(p);
    }) as { e: IngestEntry; p: NonNullable<ReturnType<typeof parseLink>> }[];

  // Within-batch dedupe
  const seen = new Set<string>();
  const unique = parsed.filter(({ p }) => {
    const k = `${p.platform}:${p.shortcode}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const now = new Date().toISOString();
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200);
    const codes = chunk.map(({ p }) => p.shortcode);
    const { data: existing, error } = await supabase
      .from("items")
      .select("id, platform, shortcode, saved_at, caption, creator_handle, user_note")
      .eq("user_id", userId)
      .in("shortcode", codes);
    if (error) throw error;
    const byKey = new Map((existing ?? []).map((r) => [`${r.platform}:${r.shortcode}`, r]));

    const inserts = [];
    for (const { e, p } of chunk) {
      const prev = byKey.get(`${p.platform}:${p.shortcode}`);
      if (prev) {
        result.duplicates++;
        result.itemIds.push(prev.id);
        // Re-import may fill gaps (save date / caption from the user's own export) but never overwrites.
        const patch: Record<string, unknown> = {};
        if (!prev.saved_at && e.savedAt) patch.saved_at = e.savedAt;
        if (!prev.caption && e.caption) patch.caption = e.caption;
        if (!prev.user_note && e.note) patch.user_note = e.note;
        if (!prev.creator_handle && (e.creatorHandle || p.creatorHandle)) patch.creator_handle = e.creatorHandle ?? p.creatorHandle;
        if (Object.keys(patch).length) {
          await supabase.from("items").update(patch).eq("id", prev.id).eq("user_id", userId);
          result.updated++;
        }
        continue;
      }
      inserts.push({
        user_id: userId,
        platform: p.platform,
        source_url: p.url,
        shortcode: p.shortcode,
        media_kind_from_url: p.mediaKind,
        format: formatFromKind(p.mediaKind),
        creator_handle: e.creatorHandle ?? p.creatorHandle,
        caption: e.caption ?? null,
        user_note: e.note ?? null,
        saved_at: e.savedAt ?? now,
        ingested_via: via,
        rights_basis: e.caption ? "user_text" : "link_only",
        evidence_status: e.caption ? "partial" : "incomplete",
        provenance: { ...provenance, ingested_at: now, original_url: e.url, export_collection: e.collection ?? undefined },
      });
    }
    if (inserts.length) {
      const { data, error: insErr } = await supabase
        .from("items")
        .upsert(inserts, { onConflict: "user_id,platform,shortcode", ignoreDuplicates: true })
        .select("id");
      if (insErr) throw insErr;
      result.created += data?.length ?? 0;
      result.duplicates += inserts.length - (data?.length ?? 0);
      result.itemIds.push(...(data ?? []).map((r) => r.id));
    }
  }

  // Export collections → MISE collections
  const collectionNames = [...new Set(entries.map((e) => e.collection).filter(Boolean))] as string[];
  for (const name of collectionNames) {
    const { data: col } = await supabase
      .from("collections")
      .upsert({ user_id: userId, name, kind: "collection" }, { onConflict: "user_id,name" })
      .select("id")
      .single();
    if (!col) continue;
    const codes = entries.filter((e) => e.collection === name).map((e) => parseLink(e.url)?.shortcode).filter(Boolean) as string[];
    const { data: its } = await supabase.from("items").select("id").eq("user_id", userId).in("shortcode", codes);
    if (its?.length) {
      await supabase
        .from("collection_items")
        .upsert(its.map((it) => ({ collection_id: col.id, item_id: it.id, user_id: userId })), { onConflict: "collection_id,item_id", ignoreDuplicates: true });
    }
  }
  return result;
}
