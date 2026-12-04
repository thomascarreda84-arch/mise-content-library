import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decideEvidence, type EvidenceDecision } from "@/lib/evidence";
import type { Job } from "@/lib/types";

/** Recompute rights_basis / evidence_status for an item from what is actually stored. */
export async function syncEvidence(supabase: SupabaseClient, itemId: string): Promise<EvidenceDecision | null> {
  const { data: item } = await supabase
    .from("items")
    .select("id, user_id, format, user_note, caption, comments_text")
    .eq("id", itemId)
    .single();
  if (!item) return null;
  const [{ data: assets }, { count: ocrCount }, { count: transcriptCount }] = await Promise.all([
    supabase.from("media_assets").select("kind, rights_attested_at").eq("item_id", itemId),
    supabase.from("ocr_slides").select("id", { count: "exact", head: true }).eq("item_id", itemId),
    supabase.from("transcripts").select("id", { count: "exact", head: true }).eq("item_id", itemId).not("media_asset_id", "is", null),
  ]);
  const decision = decideEvidence({
    format: item.format,
    user_note: item.user_note,
    caption: item.caption,
    comments_text: item.comments_text,
    assets: assets ?? [],
    ocrCount: ocrCount ?? 0,
    transcriptCount: transcriptCount ?? 0,
  });
  await supabase
    .from("items")
    .update({ rights_basis: decision.rightsBasis, evidence_status: decision.evidenceStatus })
    .eq("id", itemId);
  return decision;
}

/**
 * Enqueue whatever enrichment the compliance gate allows. Media analysis runs first;
 * labeling and embedding are queued by those jobs when they finish (see handlers).
 */
export async function enqueueEnrichment(
  supabase: SupabaseClient,
  userId: string,
  itemId: string,
  opts: { relabel?: boolean } = {},
): Promise<{ queued: Job["kind"][]; decision: EvidenceDecision | null }> {
  const decision = await syncEvidence(supabase, itemId);
  if (!decision) return { queued: [], decision };
  const kinds: Job["kind"][] = [];
  if (decision.allowed.analyzeSlides) kinds.push("analyze_slides");
  if (decision.allowed.analyzeVideo) kinds.push("analyze_video");
  if (!decision.allowed.analyzeSlides && !decision.allowed.analyzeVideo) {
    if (decision.allowed.label && opts.relabel !== false) kinds.push("label_item");
    if (decision.allowed.embed) kinds.push("embed_item");
  }
  const queued = await enqueue(supabase, userId, itemId, kinds);
  return { queued, decision };
}

export async function enqueue(supabase: SupabaseClient, userId: string, itemId: string, kinds: Job["kind"][], priority = 5) {
  const queued: Job["kind"][] = [];
  for (const kind of kinds) {
    const { error } = await supabase.from("jobs").insert({ user_id: userId, item_id: itemId, kind, priority });
    if (!error) queued.push(kind);
    else if (error.code !== "23505") throw error; // 23505 = already queued/running for this item
  }
  return queued;
}

/**
 * Queue one job kind for many items in a few queries (e.g. a 600-line paste).
 * Handlers re-check the compliance gate (decideEvidence) before calling any AI provider.
 */
export async function enqueueMany(supabase: SupabaseClient, userId: string, itemIds: string[], kind: Job["kind"], priority = 6) {
  let queued = 0;
  for (let i = 0; i < itemIds.length; i += 200) {
    const chunk = itemIds.slice(i, i + 200);
    const { data: active, error } = await supabase
      .from("jobs")
      .select("item_id")
      .eq("user_id", userId)
      .eq("kind", kind)
      .in("status", ["queued", "running"])
      .in("item_id", chunk);
    if (error) throw error;
    const busy = new Set((active ?? []).map((r) => r.item_id));
    const rows = chunk.filter((id) => !busy.has(id)).map((item_id) => ({ user_id: userId, item_id, kind, priority }));
    if (!rows.length) continue;
    const { error: insErr } = await supabase.from("jobs").insert(rows);
    if (insErr && insErr.code !== "23505") throw insErr;
    if (!insErr) queued += rows.length;
  }
  return queued;
}
