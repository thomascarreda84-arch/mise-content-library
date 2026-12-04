import { json, withUser } from "@/lib/api";
import { enqueueEnrichment } from "@/lib/jobs/evidence-sync";

export const POST = withUser(async ({ supabase, user }, _req, ctx: RouteContext<"/api/items/[id]/analyze">) => {
  const { id } = await ctx.params;
  const { queued, decision } = await enqueueEnrichment(supabase, user.id, id);
  return json({
    queued,
    evidence: decision?.evidenceStatus,
    prompts: decision?.prompts ?? [],
    message: queued.length ? `Queued: ${queued.join(", ")}` : "Nothing to analyze: add a note, caption, or upload media you have rights to.",
  });
});
