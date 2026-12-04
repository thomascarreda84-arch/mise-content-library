import { json, withUser } from "@/lib/api";

export const DELETE = withUser(async ({ supabase, user }, _req, ctx: RouteContext<"/api/collections/[id]">) => {
  const { id } = await ctx.params;
  const { error } = await supabase.from("collections").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw error;
  return json({ ok: true });
});
