import { errorJson, json, withUser } from "@/lib/api";
import { ingestLinks } from "@/lib/ingest/service";
import { extractUrls } from "@/lib/ingest/url";
import { enqueueEnrichment } from "@/lib/jobs/evidence-sync";

/** Paste one or many links (or a share-sheet payload). POST { text, note?, via? } */
export const POST = withUser(async ({ supabase, user }, req) => {
  const { text, note, via } = await req.json();
  const urls = extractUrls(String(text ?? ""));
  if (!urls.length) return errorJson("No links found. Paste Instagram post or reel links.");
  const channel = via === "share_target" ? "share_target" : "paste";
  const r = await ingestLinks(supabase, user.id, urls.map((url) => ({ url, note: note || null })), channel, { channel });
  if (note) for (const id of r.itemIds.slice(0, 20)) await enqueueEnrichment(supabase, user.id, id);
  return json(r);
});
