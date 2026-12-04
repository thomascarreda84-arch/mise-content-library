"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminActions() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const res = await fetch("/api/jobs/run", { method: "POST" });
    const d = await res.json();
    setBusy(false);
    setMsg(res.ok ? `Claimed ${d.claimed}: ${d.succeeded.length} done, ${d.yielded.length} checkpointed, ${d.failed.length} failed${d.stoppedReason ? `. Stopped: ${d.stoppedReason}` : ""}` : d.error);
    router.refresh();
  }
  return (
    <div className="flex items-center gap-2 text-sm">
      {msg && <span className="text-muted">{msg}</span>}
      <button className="btn-primary" onClick={run} disabled={busy}>{busy ? "Running…" : "Run queue now"}</button>
    </div>
  );
}

export function JobRowActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  async function act(action: "retry" | "cancel") {
    await fetch(`/api/admin/jobs/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    router.refresh();
  }
  return (
    <div className="flex gap-1 p-1">
      {["failed", "cancelled"].includes(status) && <button className="btn" onClick={() => act("retry")}>Retry</button>}
      {["queued"].includes(status) && <button className="btn" onClick={() => act("cancel")}>Cancel</button>}
    </div>
  );
}

export function ProviderToggle({ provider, paused }: { provider: string; paused: boolean }) {
  const router = useRouter();
  async function act() {
    await fetch("/api/admin/providers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, action: paused ? "resume" : "pause", minutes: 60 }) });
    router.refresh();
  }
  return <button className="btn" onClick={act}>{paused ? "Resume" : "Pause 1h"}</button>;
}
