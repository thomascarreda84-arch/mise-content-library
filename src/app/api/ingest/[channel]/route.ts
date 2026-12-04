import { NextResponse } from "next/server";
import { env, isSupabaseConfigured } from "@/lib/env";
import { ingestLinks } from "@/lib/ingest/service";
import { extractUrls } from "@/lib/ingest/url";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * STUB webhooks for "text it / email it / share it" ingest (phase 2).
 *
 *   POST /api/ingest/sms    (Twilio-style form: Body, From)
 *   POST /api/ingest/email  (Postmark-style JSON: TextBody / HtmlBody / Subject)
 *   POST /api/ingest/share  (JSON: { url, text, title })
 *
 * Routing: the user's personal ingest token from Settings, sent as the `x-mise-ingest-token`
 * header or `?token=` query param.
 *
 * Disabled unless INGEST_WEBHOOKS_ENABLED=true. Before enabling in production you MUST add the
 * provider's signature verification (Twilio X-Twilio-Signature, Postmark basic auth / IP allowlist),
 * phone/email → account binding, and STOP handling for SMS. Those are intentionally not built yet.
 */
const CHANNELS = { sms: "sms", email: "email", share: "share_target" } as const;

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) return (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (ct.includes("form")) return Object.fromEntries((await req.formData()).entries()) as Record<string, unknown>;
  return { text: await req.text() };
}

export async function POST(req: Request, ctx: RouteContext<"/api/ingest/[channel]">) {
  const { channel } = await ctx.params;
  if (!(channel in CHANNELS)) return NextResponse.json({ error: "Unknown channel" }, { status: 404 });
  if (!env.ingestWebhooksEnabled) {
    return NextResponse.json(
      { status: "stub", message: `The ${channel} ingest webhook is a stub. Set INGEST_WEBHOOKS_ENABLED=true after adding signature verification.` },
      { status: 501 },
    );
  }
  if (!isSupabaseConfigured() || !env.supabaseServiceRoleKey) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  const token = req.headers.get("x-mise-ingest-token") ?? new URL(req.url).searchParams.get("token");
  if (!token || token.length < 20) return NextResponse.json({ error: "Missing ingest token" }, { status: 401 });

  const db = createServiceClient();
  const { data: profile } = await db.from("profiles").select("id").eq("ingest_token", token).maybeSingle();
  const body = await readBody(req);
  const logChannel = channel as "sms" | "email" | "share";
  if (!profile) {
    await db.from("ingest_events").insert({ channel: logChannel, status: "rejected", error: "bad token", payload: { keys: Object.keys(body) } });
    return NextResponse.json({ error: "Unknown token" }, { status: 401 });
  }

  const text = [body.Body, body.TextBody, body.Subject, body.text, body.url, body.title].filter((v) => typeof v === "string").join("\n");
  const urls = extractUrls(text);
  if (!urls.length) {
    await db.from("ingest_events").insert({ user_id: profile.id, channel: logChannel, status: "ignored", payload: { preview: text.slice(0, 500) } });
    return NextResponse.json({ status: "ignored", message: "No links found" });
  }
  // The service client bypasses RLS, so ingestLinks scopes every query to profile.id.
  const r = await ingestLinks(db, profile.id, urls.map((url) => ({ url })), CHANNELS[channel as keyof typeof CHANNELS], { channel });
  await db.from("ingest_events").insert({ user_id: profile.id, channel: logChannel, status: "created", item_ids: r.itemIds, payload: { urls } });
  return NextResponse.json({ status: "ok", created: r.created, duplicates: r.duplicates });
}
