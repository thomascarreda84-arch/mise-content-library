import { errorJson, json, withUser } from "@/lib/api";
import { ingestLinks } from "@/lib/ingest/service";
import { enqueueEnrichment } from "@/lib/jobs/evidence-sync";
import { FORMATS } from "@/lib/taxonomy";

/** Create a single item: either from a link, or an "upload" item that will receive media files. */
export const POST = withUser(async ({ supabase, user }, req) => {
  const body = await req.json();
  if (body.url) {
    const r = await ingestLinks(supabase, user.id, [{ url: body.url, note: body.note, caption: body.caption, creatorHandle: body.creator_handle }], "paste");
    if (!r.itemIds.length) return errorJson("That doesn't look like a supported link.");
    if (body.note || body.caption) await enqueueEnrichment(supabase, user.id, r.itemIds[0]);
    return json({ id: r.itemIds[0], created: r.created === 1 });
  }
  const format = FORMATS.includes(body.format) ? body.format : "unknown";
  const { data, error } = await supabase
    .from("items")
    .insert({
      user_id: user.id,
      platform: body.source_url ? "instagram" : "upload",
      source_url: body.source_url ?? null,
      title: body.title ?? null,
      creator_handle: body.creator_handle ?? null,
      user_note: body.note ?? null,
      caption: body.caption ?? null,
      format,
      ingested_via: "upload",
      saved_at: new Date().toISOString(),
      provenance: { ingested_at: new Date().toISOString(), channel: "upload" },
    })
    .select("id")
    .single();
  if (error) throw error;
  return json({ id: data.id, created: true });
});
