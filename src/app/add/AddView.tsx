"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Tab = "paste" | "import" | "upload";

export function AddView({ shared, itemId }: { shared?: string; itemId?: string }) {
  const [tab, setTab] = useState<Tab>(itemId ? "upload" : "paste");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="font-serif text-2xl">Add to your library</h1>
      <div className="flex gap-1">
        {([
          ["paste", "Paste links"],
          ["import", "Import Instagram export"],
          ["upload", "Upload media"],
        ] as [Tab, string][]).map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} className={tab === t ? "btn-primary" : "btn"}>{l}</button>
        ))}
      </div>
      {tab === "paste" && <PasteForm initial={shared} />}
      {tab === "import" && <ImportForm />}
      {tab === "upload" && <UploadForm itemId={itemId} />}
    </div>
  );
}

function PasteForm({ initial }: { initial?: string }) {
  const [text, setText] = useState(initial ?? "");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(initial ? "Shared link received. Add a note and save." : null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/ingest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, note, via: initial ? "share_target" : "paste" }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setMsg(d.error);
    setMsg(`Added ${d.created}, already in library ${d.duplicates}${d.invalid.length ? `, couldn't read ${d.invalid.length}` : ""}.`);
    setText("");
    setNote("");
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-5">
      <p className="text-sm text-muted">Paste one or many Instagram post/reel links (one per line is fine). Duplicates are skipped automatically.</p>
      <textarea className="input min-h-28" value={text} onChange={(e) => setText(e.target.value)} placeholder={"One link per line. Add a note after a | to keep it:\nhttps://www.instagram.com/reel/… | hook idea for MIRA"} required />
      <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional: why you saved it (this is what makes it searchable and lets AI label it)" />
      <button className="btn-primary" disabled={busy}>{busy ? "Adding…" : "Add"}</button>
      {msg && <p className="text-sm">{msg}</p>}
      <p className="text-xs text-muted">MISE stores your link and notes only. The post itself plays through Instagram&apos;s official embed and is never analyzed unless you upload media you have rights to.</p>
    </form>
  );
}

function ImportForm() {
  const [files, setFiles] = useState<FileList | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!files?.length) return;
    setBusy(true);
    const fd = new FormData();
    [...files].forEach((f) => fd.append("file", f));
    const res = await fetch("/api/import", { method: "POST", body: fd });
    const d = await res.json();
    setBusy(false);
    setMsg(res.ok ? `Found ${d.found} saves: ${d.created} new, ${d.duplicates} already in your library${d.updated ? `, ${d.updated} updated with save dates/captions` : ""}.` : d.error);
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-5 text-sm">
      <ol className="list-decimal space-y-1 pl-5 text-muted">
        <li>In Instagram: Accounts Center → Your information and permissions → Export your information.</li>
        <li>Choose <strong>Saved</strong> (and Saved collections), date range <strong>All time</strong>, format JSON or HTML.</li>
        <li>When the download is ready, unzip it and upload <code>saved_posts.json</code> (or .html) and <code>saved_collections.json</code> here.</li>
      </ol>
      <p className="text-muted">
        <strong>Posts you DM&apos;d to yourself:</strong> in the same export also tick <strong>Messages</strong> (format JSON). Then open
        <code> your_instagram_activity/messages/inbox/</code>, find the folder named after your own username, and upload every
        <code> message_*.json</code> in it. Each shared post becomes a library item, dated when you sent it.
      </p>
      <input type="file" multiple accept=".json,.html,.htm,.csv,.txt" onChange={(e) => setFiles(e.target.files)} />
      <button className="btn-primary" disabled={busy || !files?.length}>{busy ? "Importing…" : "Import"}</button>
      {msg && <p>{msg}</p>}
      <p className="text-xs text-muted">Re-import any time: MISE dedupes by post shortcode and only fills in missing save dates/captions.</p>
    </form>
  );
}

function kindFor(file: File, asSlides: boolean) {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return asSlides ? "slide" : "image";
}

function UploadForm({ itemId }: { itemId?: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const [creator, setCreator] = useState("");
  const [note, setNote] = useState("");
  const [format, setFormat] = useState("carousel");
  const [attest, setAttest] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!files.length) return;
    setBusy(true);
    setMsg("Creating item…");
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Not signed in");
      let item: { id: string };
      if (itemId) {
        item = { id: itemId };
      } else {
        const res = await fetch("/api/items", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(link ? { url: link, note, creator_handle: creator } : { title, note, format, creator_handle: creator }),
        });
        const created = await res.json();
        if (!res.ok) throw new Error(created.error);
        item = created;
      }
      await fetch(`/api/items/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: title || undefined, format: itemId ? undefined : format }) });
      const assets = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setMsg(`Uploading ${i + 1} of ${files.length}…`);
        const safe = f.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
        const path = `${auth.user.id}/${item.id}/${String(i).padStart(3, "0")}-${safe}`;
        const { error } = await supabase.storage.from("media").upload(path, f, { contentType: f.type, upsert: true });
        if (error) throw new Error(error.message);
        assets.push({ storage_path: path, mime_type: f.type || "application/octet-stream", kind: kindFor(f, format === "carousel"), position: i, bytes: f.size });
      }
      const r2 = await fetch(`/api/items/${item.id}/assets`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assets, attest }),
      });
      const d2 = await r2.json();
      if (!r2.ok) throw new Error(d2.error);
      router.push(`/items/${item.id}`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Upload failed");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-5 text-sm">
      {itemId && <p className="rounded bg-stone-100 p-2">Adding media to an existing library item.</p>}
      <p className="text-muted">Upload screenshots, carousel slides (in order) or a video. Uploaded media is what lets the AI read every slide and transcribe audio.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="carousel">Carousel slides</option>
          <option value="reel">Reel / short video</option>
          <option value="video">Long video</option>
          <option value="single_image">Single image</option>
          <option value="other">Other</option>
        </select>
        <input className="input" placeholder="Original link (optional)" value={link} onChange={(e) => setLink(e.target.value)} />
        <input className="input" placeholder="Creator handle (optional)" value={creator} onChange={(e) => setCreator(e.target.value)} />
      </div>
      <textarea className="input" placeholder="Your note: why you saved it" value={note} onChange={(e) => setNote(e.target.value)} />
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif,video/*,audio/*"
        onChange={(e) => setFiles([...(e.target.files ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))}
      />
      {files.length > 0 && (
        <ol className="list-decimal pl-5 text-xs text-muted">{files.map((f) => <li key={f.name}>{f.name}</li>)}</ol>
      )}
      <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
        <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} className="mt-0.5" />
        <span>
          I have the right to have this media analyzed by AI (it&apos;s my own content, I have the creator&apos;s permission, or it&apos;s licensed).
          <span className="block text-xs text-muted">Without this, files are stored privately but never sent to an AI provider.</span>
        </span>
      </label>
      <button className="btn-primary" disabled={busy || !files.length}>{busy ? "Working…" : "Upload"}</button>
      {msg && <p>{msg}</p>}
      <p className="text-xs text-muted">Files are sorted by name so slide order is preserved. Don&apos;t download other people&apos;s content without permission. See <Link className="underline" href="/settings">Settings</Link> for the rules MISE follows.</p>
    </form>
  );
}
