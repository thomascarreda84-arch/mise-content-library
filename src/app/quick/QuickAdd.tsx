"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { extractUrls } from "@/lib/ingest/url";

type Sent = { id: string; label: string; analyzing: boolean };

function kindFor(f: File) {
  if (f.type.startsWith("video/")) return "video";
  if (f.type.startsWith("audio/")) return "audio";
  return "slide";
}

/**
 * Phone-first capture: reel link + the video you downloaded with Instagram's own Download button
 * (or your own screen recording) + a note. One tap sends it for transcription and labeling.
 */
export function QuickAdd() {
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pasteLink() {
    try {
      const text = await navigator.clipboard.readText();
      const url = extractUrls(text)[0];
      if (url) setLink(url);
      else setMsg("No link on your clipboard. In Instagram tap Share → Copy link first.");
    } catch {
      setMsg("Tap the link box and choose Paste.");
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!link && !files.length) return setMsg("Add a link, a video, or both.");
    setBusy(true);
    setMsg("Saving…");
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("You're signed out. Open MISE and sign in again.");
      const isVideo = files.some((f) => f.type.startsWith("video/"));

      // 1) Create (or find, if already saved) the library item.
      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          link
            ? { url: link, note: note || undefined }
            : { note: note || undefined, format: isVideo ? "reel" : "carousel", title: note ? note.slice(0, 60) : "Quick add" },
        ),
      });
      const item = await res.json();
      if (!res.ok) throw new Error(item.error ?? "Couldn't save that link.");
      if (!item.created && note) {
        await fetch(`/api/items/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ user_note: note }) });
      }
      if (files.length && isVideo) {
        await fetch(`/api/items/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ format: "reel" }) });
      }

      // 2) Upload the media straight to your private storage, then register it.
      if (files.length) {
        const stamp = Date.now();
        const assets = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          setMsg(files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : "Uploading video…");
          const safe = f.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
          const path = `${auth.user.id}/${item.id}/${stamp}-${String(i).padStart(3, "0")}-${safe}`;
          const { error } = await supabase.storage.from("media").upload(path, f, { contentType: f.type, upsert: true });
          if (error) throw new Error(error.message.includes("size") ? "That file is too big for your storage plan (50 MB on Supabase Free)." : error.message);
          assets.push({ storage_path: path, mime_type: f.type || "application/octet-stream", kind: kindFor(f), position: i, bytes: f.size });
        }
        const r2 = await fetch(`/api/items/${item.id}/assets`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ assets, attest }),
        });
        const d2 = await r2.json();
        if (!r2.ok) throw new Error(d2.error);
      }

      // 3) Nudge the AI queue (works when you're the admin; the scheduler picks it up otherwise).
      if (attest && files.length) fetch("/api/jobs/run", { method: "POST" }).catch(() => {});

      setSent((s) => [{ id: item.id, label: link || files[0]?.name || "Item", analyzing: attest && files.length > 0 }, ...s]);
      setLink("");
      setFiles([]);
      setNote("");
      setAttest(false);
      if (fileRef.current) fileRef.current.value = "";
      setMsg(item.created === false ? "Already in your library, so the video was added to it." : "Saved.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="font-serif text-2xl">Quick add</h1>
      <form onSubmit={send} className="card space-y-4 p-4 text-sm">
        <div className="space-y-1">
          <div className="label-sm">1 · Reel link</div>
          <div className="flex gap-2">
            <input className="input flex-1" inputMode="url" placeholder="https://www.instagram.com/reel/…" value={link} onChange={(e) => setLink(e.target.value)} />
            <button type="button" className="btn" onClick={pasteLink}>Paste</button>
          </div>
          <p className="text-xs text-muted">Instagram → Share → Copy link.</p>
        </div>

        <div className="space-y-1">
          <div className="label-sm">2 · The video (so AI can watch it)</div>
          <input ref={fileRef} type="file" accept="video/*,image/*" multiple className="block w-full text-xs"
            onChange={(e) => setFiles([...(e.target.files ?? [])])} />
          <p className="text-xs text-muted">Instagram → Share → Download saves it to Photos (only when the creator allows it). Optional: skip it to save just the link.</p>
          {files.length > 0 && <p className="text-xs">{files.length} file{files.length > 1 ? "s" : ""} · {(files.reduce((n, f) => n + f.size, 0) / 1e6).toFixed(1)} MB</p>}
        </div>

        <div className="space-y-1">
          <div className="label-sm">3 · Your note (optional)</div>
          <textarea className="input w-full" rows={2} placeholder="Why I saved it / which project it's for" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {files.length > 0 && (
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} className="mt-0.5" />
            <span className="text-xs">
              I have the right to have this video analyzed by AI for my own private research.
              <span className="block text-muted">Unticked: the file is stored privately and never sent to an AI provider.</span>
            </span>
          </label>
        )}

        <button className="btn-primary w-full py-3 text-base" disabled={busy}>{busy ? "Sending…" : "Send to MISE"}</button>
        {msg && <p className="text-center">{msg}</p>}
      </form>

      {sent.length > 0 && (
        <div className="card space-y-2 p-4 text-sm">
          <div className="label-sm">Sent this session</div>
          {sent.map((s) => (
            <Link key={s.id + s.label} href={`/items/${s.id}`} className="block truncate underline">
              {s.analyzing ? "⏳ " : "✓ "}{s.label}
            </Link>
          ))}
          <p className="text-xs text-muted">⏳ = AI is transcribing and labeling. Open it in a few minutes to see the transcript and suggested labels.</p>
        </div>
      )}
    </div>
  );
}
