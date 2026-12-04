import { errorJson, json, withUser } from "@/lib/api";

export const PATCH = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/labels/[id]">) => {
  const { id } = await ctx.params;
  const { review_state } = await req.json();
  if (!["approved", "pending", "rejected"].includes(review_state)) return errorJson("Invalid review_state");
  const { error } = await supabase.from("labels").update({ review_state }).eq("id", id).eq("user_id", user.id);
  if (error) throw error;
  return json({ ok: true });
});

export const DELETE = withUser(async ({ supabase, user }, _req, ctx: RouteContext<"/api/labels/[id]">) => {
  const { id } = await ctx.params;
  const { error } = await supabase.from("labels").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw error;
  return json({ ok: true });
});
