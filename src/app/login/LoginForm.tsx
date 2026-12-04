"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ next, error }: { next: string; error?: string }) {
  const [mode, setMode] = useState<"magic" | "password">("magic");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(error ?? null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent, signUp = false) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const redirect = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        setMsg(error ? error.message : "Check your email for a sign-in link.");
      } else if (signUp) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) setMsg(error.message);
        else if (data.session) window.location.assign(next); // confirmations off: signed in already
        else setMsg("Account created. Confirm via the email we sent, then sign in.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setMsg(error.message);
        // Full navigation so no prefetched signed-out redirect is reused.
        else window.location.assign(next);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => submit(e)} className="card space-y-3 p-5">
      <div className="flex gap-1 text-sm">
        <button type="button" onClick={() => setMode("magic")} className={mode === "magic" ? "btn-primary" : "btn"}>Email link</button>
        <button type="button" onClick={() => setMode("password")} className={mode === "password" ? "btn-primary" : "btn"}>Password</button>
      </div>
      <input className="input" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      {mode === "password" && (
        <input className="input" type="password" required minLength={8} placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
      )}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>{mode === "magic" ? "Send link" : "Sign in"}</button>
        {mode === "password" && <button type="button" className="btn" disabled={busy} onClick={(e) => submit(e, true)}>Create account</button>}
      </div>
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </form>
  );
}
