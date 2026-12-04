import { errorJson, json, withUser } from "@/lib/api";
import { enqueueEnrichment } from "@/lib/jobs/evidence-sync";

interface AssetIn {
  storage_path: string;
  mime_type: string;
  kind: "image" | "slide" | "video" | "audio" | "screenshot";
  position: number;
  bytes?: number;
}

/**
 * Register files the browser already uploaded to the private bucket under <user_id>/<item_id>/.
 * `attest` = the user confirmed they have the right to have this media analyzed (their own
 * content, permission from the creator, or a license). Without it, files are stored but never
 * sent to an AI provider.
 */
export const POST = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/items/[id]/assets">) => {
  const { id } = await ctx.params;
  const body = (await req.json()) as { assets: AssetIn[]; attest: boolean; analyze?: boolean };
  if (!Array.isArray(body.assets) || !body.assets.length) return errorJson("No assets");
  const prefix = `${user.id}/${id}/`;
  if (body.assets.some((a) => !a.storage_path.startsWith(prefix))) return errorJson("Invalid storage path", 403);
  const { data: item } = await supabase.from("items").select("id").eq("id", id).eq("user_id", user.id).single();
  if (!item) return errorJson("Item not found", 404);

  const attestedAt = body.attest ? new Date().toISOString() : null;
  const { error } = await supabase.from("media_assets").upsert(
    body.assets.map((a) => ({
      user_id: user.id,
      item_id: id,
      storage_path: a.storage_path,
      mime_type: a.mime_type,
      kind: a.kind,
      position: a.position,
      bytes: a.bytes ?? null,
      rights_basis: "user_upload",
      rights_attested_at: attestedAt,
    })),
    { onConflict: "item_id,kind,position" },
  );
  if (error) throw error;
  const r = body.analyze === false ? { queued: [], decision: null } : await enqueueEnrichment(supabase, user.id, id);
  return json({ ok: true, queued: r.queued, evidence: r.decision?.evidenceStatus });
});
