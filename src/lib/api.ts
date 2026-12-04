import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { requireUser } from "@/lib/supabase/server";

export function json(data: unknown, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

export function errorJson(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

type Ctx = { supabase: SupabaseClient; user: User };

/** Wrap a route handler: requires a signed-in user and converts thrown errors to JSON. */
export function withUser<A extends unknown[]>(fn: (ctx: Ctx, req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A) => {
    if (!isSupabaseConfigured()) return errorJson("Supabase is not configured. See docs/SETUP.md.", 503);
    const { supabase, user } = await requireUser();
    if (!user) return errorJson("Not signed in", 401);
    try {
      return await fn({ supabase, user }, req, ...rest);
    } catch (e) {
      console.error(e);
      const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "Unexpected error";
      return errorJson(msg, 500);
    }
  };
}

export async function isAdmin(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from("profiles").select("role").eq("id", userId).single();
  return data?.role === "admin";
}
