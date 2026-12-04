import { json, withUser } from "@/lib/api";

export const GET = withUser(async ({ supabase }) => {
  const [{ data: creators }, { data: labels }, { data: collections }, { count: pending }] = await Promise.all([
    supabase.from("items").select("creator_handle").not("creator_handle", "is", null).limit(5000),
    supabase.from("labels").select("dimension, value").eq("review_state", "approved").limit(20000),
    supabase.from("collections").select("id, name, kind").order("name"),
    supabase.from("labels").select("id", { count: "exact", head: true }).eq("review_state", "pending"),
  ]);
  const creatorCounts: Record<string, number> = {};
  for (const c of creators ?? []) creatorCounts[c.creator_handle as string] = (creatorCounts[c.creator_handle as string] ?? 0) + 1;
  const labelCounts: Record<string, Record<string, number>> = {};
  for (const l of labels ?? []) {
    labelCounts[l.dimension] ??= {};
    labelCounts[l.dimension][l.value] = (labelCounts[l.dimension][l.value] ?? 0) + 1;
  }
  return json({
    creators: Object.entries(creatorCounts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
    labels: labelCounts,
    collections: collections ?? [],
    pendingLabels: pending ?? 0,
  });
});
