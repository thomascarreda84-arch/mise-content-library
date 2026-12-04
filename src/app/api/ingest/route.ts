import { errorJson, json, withUser } from "@/lib/api";
import { ingestLinks } from "@/lib/ingest/service";
import { parsePasted } from "@/lib/ingest/paste";
import { enqueueMany } from "@/lib/jobs/evidence-sync";

export const maxDuration = 60;

/** Paste one or many links (or a share-sheet payload). POST { text, note?, via? }. A line may be "link | note". */
export const POST = withUser(async ({ supabase, user }, req) => {
  const { text, note, via } = await req.json();
  const entries = parsePasted(String(text ?? ""), note ? String(note) : null);
  if (!entries.length) return errorJson("No links found. Paste Instagram post or reel links.");
  if (entries.length > 2000) return errorJson("That's more than 2,000 links. Paste them in smaller batches.");
  const channel = via === "share_target" ? "share_target" : "paste";
  const r = await ingestLinks(supabase, user.id, entries, channel, { channel });
  // Items that have a note get AI labels suggested from it (the label job re-checks the compliance gate).
  const noted: string[] = [];
  const ids = [...new Set(r.itemIds)];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("items").select("id").in("id", ids.slice(i, i + 200)).not("user_note", "is", null);
    noted.push(...(data ?? []).map((d) => d.id));
  }
  const queued = noted.length ? await enqueueMany(supabase, user.id, noted, "label_item") : 0;
  return json({ ...r, queuedForLabels: queued });
});
