import { errorJson, isAdmin, json, withUser } from "@/lib/api";

/** Admin: pause/resume a provider (the circuit breaker the worker uses on 429s). */
export const POST = withUser(async ({ supabase, user }, req) => {
  if (!(await isAdmin(supabase, user.id))) return errorJson("Forbidden", 403);
  const { provider, action, minutes } = await req.json();
  if (!["anthropic", "gemini"].includes(provider)) return errorJson("Unknown provider");
  const paused_until = action === "pause" ? new Date(Date.now() + (Number(minutes) || 60) * 60_000).toISOString() : null;
  const { error } = await supabase
    .from("provider_limits")
    .update({ paused_until, reason: action === "pause" ? "paused by admin" : null, updated_at: new Date().toISOString() })
    .eq("provider", provider);
  if (error) throw error;
  return json({ ok: true, paused_until });
});
