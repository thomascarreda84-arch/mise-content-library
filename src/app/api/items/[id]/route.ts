import { errorJson, json, withUser } from "@/lib/api";
import { enqueue, syncEvidence } from "@/lib/jobs/evidence-sync";
import { FORMATS, STATUSES } from "@/lib/taxonomy";

const TEXT_FIELDS = ["title", "creator_handle", "caption", "comments_text", "user_note"] as const;

export const PATCH = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/items/[id]">) => {
  const { id } = await ctx.params;
  const body = await req.json();
  const patch: Record<string, unknown> = {};
  for (const f of TEXT_FIELDS) if (f in body) patch[f] = body[f] === "" ? null : body[f];
  if (body.status && (STATUSES as readonly string[]).includes(body.status)) patch.status = body.status;
  if (body.format && (FORMATS as readonly string[]).includes(body.format)) patch.format = body.format;
  if ("rating" in body) patch.rating = body.rating === null ? null : Math.max(1, Math.min(5, Number(body.rating)));
  if ("watched" in body) patch.watched_at = body.watched ? new Date().toISOString() : null;
  // Availability is a FRONT-END outcome: did the official embed render in the user's browser?
  if (["unknown", "embed_ok", "embed_unavailable"].includes(body.availability)) {
    patch.availability = body.availability;
    patch.availability_checked_at = new Date().toISOString();
  }
  if (body.tombstone) {
    patch.tombstoned_at = new Date().toISOString();
    patch.tombstone_reason = ["private", "deleted", "embeds_off", "unsaved", "other"].includes(body.tombstone) ? body.tombstone : "other";
  }
  if (body.untombstone) {
    patch.tombstoned_at = null;
    patch.tombstone_reason = null;
  }
  if (!Object.keys(patch).length) return errorJson("Nothing to update");
  const { data, error } = await supabase.from("items").update(patch).eq("id", id).eq("user_id", user.id).select("id").single();
  if (error || !data) return errorJson("Item not found", 404);

  const textChanged = TEXT_FIELDS.some((f) => f in patch) || "format" in patch;
  if (textChanged) {
    const decision = await syncEvidence(supabase, id);
    if (decision?.allowed.embed) await enqueue(supabase, user.id, id, ["embed_item"], 7);
  }
  return json({ ok: true });
});

export const DELETE = withUser(async ({ supabase, user }, _req, ctx: RouteContext<"/api/items/[id]">) => {
  const { id } = await ctx.params;
  const { data: assets } = await supabase.from("media_assets").select("storage_path").eq("item_id", id).eq("user_id", user.id);
  if (assets?.length) await supabase.storage.from("media").remove(assets.map((a) => a.storage_path));
  const { error } = await supabase.from("items").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw error;
  return json({ ok: true });
});
