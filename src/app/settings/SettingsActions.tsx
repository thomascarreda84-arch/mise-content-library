"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function SettingsActions() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function call(method: "POST" | "DELETE") {
    const res = await fetch("/api/sample", { method });
    const d = await res.json();
    setMsg(res.ok ? (method === "POST" ? `Loaded ${d.loaded} sample items.` : `Removed ${d.removed} sample items.`) : d.error);
    router.refresh();
  }
  return (
    <div className="flex items-center gap-2">
      <button className="btn" onClick={() => call("POST")}>Load sample data</button>
      <button className="btn" onClick={() => call("DELETE")}>Remove sample data</button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </div>
  );
}
