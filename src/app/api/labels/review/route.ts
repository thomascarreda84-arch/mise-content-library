import { errorJson, json, withUser } from "@/lib/api";
import { enqueue } from "@/lib/jobs/evidence-sync";

/** Approval queue: GET pending AI labels; POST bulk approve/reject. */
export const GET = withUser(async ({ supabase, user }) => {
  const { data, error } = await supabase
    .from("labels")
    .select("*, items(id, title, creator_handle, format, source_url, evidence_status)")
    .eq("user_id", user.id)
    .eq("review_state", "pending")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  return json({ labels: data ?? [] });
});

export const POST = withUser(async ({ supabase, user }, req) => {
  const { ids, review_state } = await req.json();
  if (!Array.isArray(ids) || !ids.length || !["approved", "rejected"].includes(review_state)) return errorJson("Bad request");
  const { data, error } = await supabase
    .from("labels")
    .update({ review_state })
    .in("id", ids)
    .eq("user_id", user.id)
    .select("item_id");
  if (error) throw error;
  // Approved labels change what's searchable → re-embed affected items.
  if (review_state === "approved") {
    for (const itemId of new Set((data ?? []).map((d) => d.item_id as string))) await enqueue(supabase, user.id, itemId, ["embed_item"], 8);
  }
  return json({ updated: data?.length ?? 0 });
});
