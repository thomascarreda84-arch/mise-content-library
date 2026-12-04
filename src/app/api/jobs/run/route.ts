import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { isAdmin } from "@/lib/api";
import { env, isSupabaseConfigured } from "@/lib/env";
import { runQueue } from "@/lib/jobs/worker";
import { requireUser } from "@/lib/supabase/server";

export const maxDuration = 60;

function cronAuthorized(req: Request) {
  if (!env.cronSecret) return false;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${env.cronSecret}`;
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** Run the enrichment queue. Called by Vercel Cron (GET + CRON_SECRET) or an admin (POST). */
async function handle(req: Request) {
  if (!isSupabaseConfigured() || !env.supabaseServiceRoleKey) {
    return NextResponse.json({ error: "Supabase service role key not configured" }, { status: 503 });
  }
  if (!cronAuthorized(req)) {
    const { supabase, user } = await requireUser();
    if (!user || !(await isAdmin(supabase, user.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    return NextResponse.json(await runQueue());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Queue run failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
