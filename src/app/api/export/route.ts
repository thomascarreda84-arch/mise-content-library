import { withUser } from "@/lib/api";
import { toCsv } from "@/lib/csv";

/** Export the signed-in user's library as CSV or JSON. GET /api/export?format=csv|json */
export const GET = withUser(async ({ supabase, user }, req) => {
  const format = new URL(req.url).searchParams.get("format") === "json" ? "json" : "csv";
  const [{ data: items }, { data: labels }, { data: cols }, { data: ci }] = await Promise.all([
    supabase.from("items").select("*").eq("user_id", user.id).order("saved_at", { ascending: false }).limit(20000),
    supabase.from("labels").select("item_id, dimension, value, source, review_state, confidence, model").eq("user_id", user.id).limit(100000),
    supabase.from("collections").select("id, name").eq("user_id", user.id),
    supabase.from("collection_items").select("collection_id, item_id").eq("user_id", user.id),
  ]);
  const colName = new Map((cols ?? []).map((c) => [c.id, c.name]));
  const stamp = new Date().toISOString().slice(0, 10);

  const enriched = (items ?? []).map((i) => {
    const { search_tsv: _tsv, derived_text: _d, ...rest } = i as Record<string, unknown>;
    void _tsv; void _d;
    return {
      ...rest,
      labels: (labels ?? []).filter((l) => l.item_id === i.id),
      collections: (ci ?? []).filter((c) => c.item_id === i.id).map((c) => colName.get(c.collection_id)),
    };
  });

  if (format === "json") {
    return new Response(JSON.stringify({ exported_at: new Date().toISOString(), items: enriched }, null, 2), {
      headers: { "content-type": "application/json", "content-disposition": `attachment; filename="mise-library-${stamp}.json"` },
    });
  }
  const rows = enriched.map((i) => {
    const r = i as Record<string, unknown> & { labels: { dimension: string; value: string; review_state: string }[] };
    const byDim: Record<string, string[]> = {};
    for (const l of r.labels.filter((l) => l.review_state === "approved")) (byDim[l.dimension] ??= []).push(l.value);
    return {
      id: r.id, source_url: r.source_url, shortcode: r.shortcode, platform: r.platform, format: r.format, title: r.title,
      creator_handle: r.creator_handle, status: r.status, rating: r.rating, saved_at: r.saved_at, user_note: r.user_note,
      caption: r.caption, ai_summary: r.ai_summary, rights_basis: r.rights_basis, evidence_status: r.evidence_status,
      availability: r.availability, tombstoned_at: r.tombstoned_at, is_sample: r.is_sample, collections: r.collections,
      topic: byDim.topic, niche: byDim.niche, aesthetic: byDim.aesthetic, hook_type: byDim.hook_type, proof_type: byDim.proof_type,
      cta: byDim.cta, effort: byDim.effort, repeatability: byDim.repeatability, lead_intent: byDim.lead_intent,
      save_intent: byDim.save_intent, format_detail: byDim.format_detail, tag: byDim.tag,
    };
  });
  return new Response(toCsv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="mise-library-${stamp}.csv"` },
  });
});
