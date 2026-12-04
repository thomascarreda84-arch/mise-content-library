import { errorJson, json, withUser } from "@/lib/api";
import { ingestLinks } from "@/lib/ingest/service";
import { parsePasted } from "@/lib/ingest/paste";
import { enqueueEnrichment } from "@/lib/jobs/evidence-sync";

/** Paste one or many links (or a share-sheet payload). POST { text, note?, via? }. A line may be "link | note". */
export const POST = withUser(async ({ supabase, user }, req) => {
  const { text, note, via } = await req.json();
  const entries = parsePasted(String(text ?? ""), note ? String(note) : null);
  if (!entries.length) return errorJson("No links found. Paste Instagram post or reel links.");
  const channel = via === "share_target" ? "share_target" : "paste";
  const r = await ingestLinks(supabase, user.id, entries, channel, { channel });
  if (entries.some((e) => e.note)) for (const id of r.itemIds.slice(0, 50)) await enqueueEnrichment(supabase, user.id, id);
  return json(r);
});
