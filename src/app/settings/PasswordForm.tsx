"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Lets an email-link user add a password, so other devices can sign in without waiting for an email. */
export function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setMsg("Use at least 8 characters.");
    if (password !== confirm) return setMsg("The two passwords don't match.");
    setBusy(true);
    setMsg(null);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) return setMsg(error.message);
    setPassword("");
    setConfirm("");
    setMsg("Password saved. On another device, choose Password on the sign-in page and use your email + this password.");
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <input className="input w-full" type="password" autoComplete="new-password" placeholder="New password (8+ characters)"
        value={password} onChange={(e) => setPassword(e.target.value)} />
      <input className="input w-full" type="password" autoComplete="new-password" placeholder="Type it again"
        value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <div className="flex items-center gap-2">
        <button className="btn-primary" disabled={busy || !password}>{busy ? "Saving…" : "Save password"}</button>
        {msg && <span className="text-xs text-muted">{msg}</span>}
      </div>
    </form>
  );
}
