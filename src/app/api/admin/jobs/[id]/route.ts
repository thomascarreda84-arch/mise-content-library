import { errorJson, isAdmin, json, withUser } from "@/lib/api";

/** Admin: retry or cancel a job. RLS lets admins update any job's metadata. */
export const PATCH = withUser(async ({ supabase, user }, req, ctx: RouteContext<"/api/admin/jobs/[id]">) => {
  const { id } = await ctx.params;
  const { action } = await req.json();
  const admin = await isAdmin(supabase, user.id);
  let q = supabase.from("jobs").update(
    action === "retry"
      ? { status: "queued", attempts: 0, run_after: new Date().toISOString(), last_error: null, finished_at: null }
      : { status: "cancelled", finished_at: new Date().toISOString() },
  ).eq("id", id);
  if (!admin) q = q.eq("user_id", user.id);
  if (!["retry", "cancel"].includes(action)) return errorJson("action must be retry or cancel");
  const { error } = await q;
  if (error) throw error;
  return json({ ok: true });
});
