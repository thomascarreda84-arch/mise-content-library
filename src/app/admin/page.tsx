import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { env, isClaudeConfigured, isGeminiConfigured } from "@/lib/env";
import { AdminActions, JobRowActions, ProviderToggle } from "./AdminActions";


export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", auth.user.id).single();
  if (me?.role !== "admin") redirect("/");

  const statusFilter = typeof sp.status === "string" ? sp.status : undefined;
  const counts = await Promise.all(
    (["queued", "running", "succeeded", "failed", "cancelled"] as const).map(async (s) => {
      const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", s);
      return [s, count ?? 0] as const;
    }),
  );
  let jobsQ = supabase.from("jobs").select("id, user_id, item_id, kind, status, attempts, max_attempts, last_error, run_after, updated_at, checkpoint").order("updated_at", { ascending: false }).limit(100);
  if (statusFilter) jobsQ = jobsQ.eq("status", statusFilter);
  const [{ data: jobs }, { data: providers }, { data: events }, { count: pendingLabels }] = await Promise.all([
    jobsQ,
    supabase.from("provider_limits").select("*"),
    supabase.from("ingest_events").select("id, channel, status, created_at, error").order("created_at", { ascending: false }).limit(20),
    supabase.from("labels").select("id", { count: "exact", head: true }).eq("review_state", "pending"),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-serif text-2xl">Admin · jobs & health</h1>
        <AdminActions />
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {counts.map(([s, n]) => (
          <a key={s} href={`/admin?status=${s}`} className={`card p-3 ${statusFilter === s ? "ring-2 ring-stone-800" : ""}`}>
            <div className="label-sm">{s}</div>
            <div className="text-2xl">{n}</div>
          </a>
        ))}
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <div className="card space-y-2 p-4 text-sm">
          <div className="label-sm">Configuration</div>
          <p>Claude: {isClaudeConfigured() ? <>on (<code>{env.claudeModel}</code>, fast <code>{env.claudeFastModel}</code>)</> : <span className="text-rose-700">ANTHROPIC_API_KEY missing</span>}</p>
          <p>Gemini: {isGeminiConfigured() ? <>on (<code>{env.geminiModel}</code>, embeddings <code>{env.geminiEmbedModel}</code>)</> : <span className="text-rose-700">GEMINI_API_KEY missing</span>}</p>
          <p>Cron secret: {env.cronSecret ? "set" : <span className="text-rose-700">CRON_SECRET missing (queue only runs from this page)</span>}</p>
          <p>Webhook ingest: {env.ingestWebhooksEnabled ? "enabled" : "stub (disabled)"}</p>
          <p>Your pending AI labels: {pendingLabels ?? 0}</p>
        </div>
        <div className="card space-y-2 p-4 text-sm md:col-span-2">
          <div className="label-sm">Provider rate-limit stops</div>
          {(providers ?? []).map((p) => (
            <div key={p.provider} className="flex items-center justify-between">
              <span>
                <strong>{p.provider}</strong>:{" "}
                {p.paused_until && new Date(p.paused_until) > new Date() ? (
                  <span className="text-amber-700">paused until {new Date(p.paused_until).toLocaleTimeString()} ({p.reason})</span>
                ) : (
                  "running"
                )}
              </span>
              <ProviderToggle provider={p.provider} paused={Boolean(p.paused_until && new Date(p.paused_until) > new Date())} />
            </div>
          ))}
        </div>
      </section>

      <section className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr><th className="p-2">Kind</th><th>Status</th><th>Attempts</th><th>Checkpoint</th><th>Last error</th><th>Updated</th><th>Item</th><th /></tr>
          </thead>
          <tbody>
            {(jobs ?? []).map((j) => (
              <tr key={j.id} className="border-b border-line/60 align-top">
                <td className="p-2">{j.kind}</td>
                <td>{j.status}</td>
                <td>{j.attempts}/{j.max_attempts}</td>
                <td className="max-w-40 truncate font-mono text-xs">{Object.keys(j.checkpoint ?? {}).length ? JSON.stringify(j.checkpoint) : "—"}</td>
                <td className="max-w-72 truncate text-xs text-rose-700" title={j.last_error ?? ""}>{j.last_error ?? ""}</td>
                <td className="whitespace-nowrap text-xs">{new Date(j.updated_at).toLocaleString()}</td>
                <td className="text-xs">{j.user_id === auth.user!.id && j.item_id ? <a className="underline" href={`/items/${j.item_id}`}>open</a> : <span className="text-muted">other user</span>}</td>
                <td><JobRowActions id={j.id} status={j.status} /></td>
              </tr>
            ))}
            {!jobs?.length && <tr><td className="p-4 text-muted" colSpan={8}>No jobs.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card p-4 text-sm">
        <div className="label-sm mb-2">Recent webhook ingest events (email / SMS / share stubs)</div>
        {(events ?? []).map((e) => <div key={e.id} className="text-xs">{new Date(e.created_at).toLocaleString()} · {e.channel} · {e.status} {e.error ?? ""}</div>)}
        {!events?.length && <p className="text-xs text-muted">None yet.</p>}
      </section>
      <p className="text-xs text-muted">Admins see job metadata for every user (to operate the queue) but never other users&apos; items, notes or labels. That&apos;s enforced by row-level security.</p>
    </div>
  );
}
