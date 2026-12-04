import { errorJson, json, withUser } from "@/lib/api";

export const GET = withUser(async ({ supabase }) => {
  const { data, error } = await supabase.from("collections").select("*, collection_items(count)").order("created_at", { ascending: false });
  if (error) throw error;
  return json({ collections: data ?? [] });
});

export const POST = withUser(async ({ supabase, user }, req) => {
  const { name, description, kind } = await req.json();
  if (!name?.trim()) return errorJson("Name required");
  const { data, error } = await supabase
    .from("collections")
    .insert({ user_id: user.id, name: name.trim(), description: description ?? null, kind: kind === "project" ? "project" : "collection" })
    .select("*")
    .single();
  if (error) return errorJson(error.code === "23505" ? "You already have a collection with that name" : error.message);
  return json(data);
});
