import { errorJson, json, withUser } from "@/lib/api";
import { enqueue } from "@/lib/jobs/evidence-sync";
import { validateLabel } from "@/lib/taxonomy";

/** Add a manual label. User labels are approved immediately and always win over AI labels. */
export const POST = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/items/[id]/labels">) => {
  const { id } = await ctx.params;
  const { dimension, value } = await req.json();
  const v = validateLabel(String(dimension ?? ""), String(value ?? ""));
  if (!v) return errorJson("Unknown dimension or empty value");
  const { data, error } = await supabase
    .from("labels")
    .upsert(
      { user_id: user.id, item_id: id, dimension: v.dimension, value: v.value, source: "user", review_state: "approved", model: null, confidence: null },
      { onConflict: "item_id,dimension,value" },
    )
    .select("*")
    .single();
  if (error) throw error;
  await enqueue(supabase, user.id, id, ["embed_item"], 7);
  return json(data);
});
