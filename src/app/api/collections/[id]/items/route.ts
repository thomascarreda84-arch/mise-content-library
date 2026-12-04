import { errorJson, json, withUser } from "@/lib/api";

export const POST = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/collections/[id]/items">) => {
  const { id } = await ctx.params;
  const { item_ids } = await req.json();
  if (!Array.isArray(item_ids) || !item_ids.length) return errorJson("item_ids required");
  const { error } = await supabase
    .from("collection_items")
    .upsert(item_ids.map((item_id: string) => ({ collection_id: id, item_id, user_id: user.id })), { onConflict: "collection_id,item_id", ignoreDuplicates: true });
  if (error) throw error;
  return json({ ok: true });
});

export const DELETE = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/collections/[id]/items">) => {
  const { id } = await ctx.params;
  const { item_ids } = await req.json();
  const { error } = await supabase.from("collection_items").delete().eq("collection_id", id).eq("user_id", user.id).in("item_id", item_ids ?? []);
  if (error) throw error;
  return json({ ok: true });
});
