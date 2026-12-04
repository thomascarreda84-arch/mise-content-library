import { json, withUser } from "@/lib/api";
import { enqueue } from "@/lib/jobs/evidence-sync";
import { SAMPLE_ITEMS } from "@/lib/sample-data";

/** Load clearly-labeled SAMPLE items (no real Instagram links) for trying the app. */
export const POST = withUser(async ({ supabase, user }) => {
  const now = Date.now();
  const { data: items, error } = await supabase
    .from("items")
    .upsert(
      SAMPLE_ITEMS.map((s) => ({
        user_id: user.id,
        platform: "other",
        source_url: null,
        shortcode: s.key,
        title: s.title,
        creator_handle: s.creator_handle,
        format: s.format,
        status: s.status,
        user_note: s.user_note,
        caption: s.caption,
        saved_at: new Date(now - s.days_ago * 86_400_000).toISOString(),
        ingested_via: "sample",
        rights_basis: "user_text",
        evidence_status: "partial",
        is_sample: true,
        provenance: { sample: true, note: "Fictional sample data created by MISE" },
      })),
      { onConflict: "user_id,platform,shortcode" },
    )
    .select("id, shortcode");
  if (error) throw error;
  const idByKey = new Map((items ?? []).map((i) => [i.shortcode, i.id]));

  const labels = SAMPLE_ITEMS.flatMap((s) =>
    s.labels.map(([dimension, value]) => ({ user_id: user.id, item_id: idByKey.get(s.key), dimension, value, source: "user", review_state: "approved" })),
  );
  const { error: lErr } = await supabase.from("labels").upsert(labels, { onConflict: "item_id,dimension,value", ignoreDuplicates: true });
  if (lErr) throw lErr;

  for (const name of new Set(SAMPLE_ITEMS.map((s) => s.collection).filter(Boolean) as string[])) {
    const { data: col } = await supabase.from("collections").upsert({ user_id: user.id, name, kind: "collection" }, { onConflict: "user_id,name" }).select("id").single();
    if (!col) continue;
    await supabase.from("collection_items").upsert(
      SAMPLE_ITEMS.filter((s) => s.collection === name).map((s) => ({ collection_id: col.id, item_id: idByKey.get(s.key), user_id: user.id })),
      { onConflict: "collection_id,item_id", ignoreDuplicates: true },
    );
  }
  // Queue embeddings so semantic search works on samples (runs only if GEMINI_API_KEY is set).
  for (const itemId of idByKey.values()) await enqueue(supabase, user.id, itemId, ["embed_item"], 9);
  return json({ loaded: items?.length ?? 0 });
});

export const DELETE = withUser(async ({ supabase, user }) => {
  const { error, count } = await supabase.from("items").delete({ count: "exact" }).eq("user_id", user.id).eq("is_sample", true);
  if (error) throw error;
  await supabase.from("collections").delete().eq("user_id", user.id).like("name", "SAMPLE —%");
  return json({ removed: count ?? 0 });
});
