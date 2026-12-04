"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EvidenceBadge } from "@/components/library/ItemCard";
import { OfficialEmbed } from "@/components/item/OfficialEmbed";
import { SlideViewer } from "@/components/item/SlideViewer";
import { DIMENSIONS, FORMATS, STATUSES, prettyValue } from "@/lib/taxonomy";
import type { Item, Label, MediaAsset } from "@/lib/types";

interface Transcript { id: string; text: string; segments: { start_s: number; end_s: number; text: string }[]; on_screen_text: string | null; model: string | null; source: string }
interface Ocr { id: string; position: number; text: string; visual_notes: string | null; media_asset_id: string | null; model: string | null }
interface JobRow { id: string; kind: string; status: string; last_error: string | null; attempts: number; updated_at: string }

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error ?? "Request failed");
  return d;
}

function fmtTime(s: number) {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export function ItemDetail(props: {
  item: Item;
  assets: (MediaAsset & { url: string | null })[];
  transcripts: Transcript[];
  ocr: Ocr[];
  labels: Label[];
  collections: { id: string; name: string; kind: string }[];
  memberIds: string[];
  jobs: JobRow[];
  prompts: string[];
}) {
  const router = useRouter();
  const [item, setItem] = useState(props.item);
  const [labels, setLabels] = useState(props.labels);
  const [members, setMembers] = useState(new Set(props.memberIds));
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<"notes" | "transcript" | "ocr" | "caption" | "comments">("notes");
  const [newDim, setNewDim] = useState("hook_type");
  const [newVal, setNewVal] = useState("");

  const slides = props.assets.filter((a) => ["slide", "image", "screenshot"].includes(a.kind));
  const videos = props.assets.filter((a) => ["video", "audio"].includes(a.kind));
  const ocrByPos = new Map(props.ocr.map((o) => [o.position, o]));
  const tomb = Boolean(item.tombstoned_at);

  async function patch(body: Record<string, unknown>, quiet = false) {
    try {
      await api(`/api/items/${item.id}`, "PATCH", body);
      const local: Record<string, unknown> = { ...body };
      if (body.tombstone) Object.assign(local, { tombstoned_at: new Date().toISOString(), tombstone_reason: body.tombstone });
      if (body.untombstone) Object.assign(local, { tombstoned_at: null, tombstone_reason: null });
      if ("watched" in body) local.watched_at = body.watched ? new Date().toISOString() : null;
      setItem((i) => ({ ...i, ...local }) as Item);
      if (!quiet) setMsg("Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  async function analyze() {
    try {
      const d = await api(`/api/items/${item.id}/analyze`, "POST");
      setMsg(d.message);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  async function addLabel(e: React.FormEvent) {
    e.preventDefault();
    if (!newVal.trim()) return;
    try {
      const l = await api(`/api/items/${item.id}/labels`, "POST", { dimension: newDim, value: newVal });
      setLabels((ls) => [...ls.filter((x) => x.id !== l.id), l]);
      setNewVal("");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed");
    }
  }

  async function review(l: Label, state: "approved" | "rejected") {
    await api(`/api/labels/review`, "POST", { ids: [l.id], review_state: state });
    setLabels((ls) => ls.map((x) => (x.id === l.id ? { ...x, review_state: state } : x)));
  }

  async function removeLabel(l: Label) {
    await api(`/api/labels/${l.id}`, "DELETE");
    setLabels((ls) => ls.filter((x) => x.id !== l.id));
  }

  async function toggleCollection(colId: string) {
    const isIn = members.has(colId);
    await api(`/api/collections/${colId}/items`, isIn ? "DELETE" : "POST", { item_ids: [item.id] });
    setMembers((m) => {
      const n = new Set(m);
      if (isIn) n.delete(colId);
      else n.add(colId);
      return n;
    });
  }

  async function del() {
    if (!confirm("Delete this item, its notes, labels and uploads?")) return;
    await api(`/api/items/${item.id}`, "DELETE");
    router.push("/");
  }

  const dimension = DIMENSIONS.find((d) => d.key === newDim);
  const visibleLabels = labels.filter((l) => l.review_state !== "rejected");

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      {/* LEFT: watch / read */}
      <div className="space-y-4">
        <Link href="/" className="text-sm text-muted">← Library</Link>
        {item.is_sample && <div className="rounded-lg bg-amber-100 p-3 text-sm">SAMPLE item with fictional content for trying the app. It has no real Instagram post.</div>}
        {tomb && (
          <div className="rounded-lg border border-stone-300 bg-stone-100 p-4 text-sm">
            <strong>Tombstone.</strong> This post is no longer available ({item.tombstone_reason ?? "unknown"}). Your notes, labels and uploads are kept.
            <button className="btn ml-2" onClick={() => patch({ untombstone: true })}>It&apos;s back</button>
          </div>
        )}
        {item.source_url && ["instagram", "tiktok"].includes(item.platform) && !tomb && (
          <div className="card p-3">
            <OfficialEmbed
              platform={item.platform}
              url={item.source_url}
              onAvailability={(a) => a !== item.availability && patch({ availability: a }, true)}
            />
          </div>
        )}
        {videos.map((v) => (
          <div key={v.id} className="card p-3">
            <div className="label-sm mb-2">Your upload</div>
            {v.url && (v.kind === "video" ? <video src={v.url} controls className="mx-auto max-h-[70vh] rounded-lg" /> : <audio src={v.url} controls className="w-full" />)}
          </div>
        ))}
        {slides.length > 0 && (
          <div className="card p-3">
            <div className="label-sm mb-2">Your uploaded slides ({slides.length})</div>
            <SlideViewer slides={slides.map((s) => ({ id: s.id, position: s.position, url: s.url, ocr: ocrByPos.get(s.position)?.text ?? null, visual_notes: ocrByPos.get(s.position)?.visual_notes ?? null }))} />
          </div>
        )}

        <div className="card p-4">
          <div className="mb-3 flex flex-wrap gap-1 text-sm">
            {([
              ["notes", "My notes"],
              ["transcript", `Transcript${props.transcripts.length ? "" : " (none)"}`],
              ["ocr", `Slide text${props.ocr.length ? ` (${props.ocr.length})` : " (none)"}`],
              ["caption", "Caption"],
              ["comments", "Comments"],
            ] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={tab === k ? "btn-primary" : "btn"}>{l}</button>
            ))}
          </div>
          {tab === "notes" && (
            <EditableText value={item.user_note} placeholder="Why did you save this? What would you borrow?" onSave={(v) => patch({ user_note: v })} />
          )}
          {tab === "caption" && (
            <EditableText value={item.caption} placeholder="Paste the caption if you want it searchable (from the post or your export)." onSave={(v) => patch({ caption: v })} />
          )}
          {tab === "comments" && (
            <EditableText value={item.comments_text} placeholder="Paste notable comments (optional)." onSave={(v) => patch({ comments_text: v })} />
          )}
          {tab === "transcript" && (
            <div className="space-y-3 text-sm">
              {!props.transcripts.length && <p className="text-muted">No transcript. Upload the video (with rights) to get one. MISE never transcribes from the embed.</p>}
              {props.transcripts.map((t) => (
                <div key={t.id} className="space-y-1">
                  <div className="text-xs text-muted">{t.source === "ai" ? `AI transcript (${t.model})` : "Your transcript"}</div>
                  {t.segments?.length ? (
                    t.segments.map((s, n) => (
                      <p key={n}><span className="mr-2 font-mono text-xs text-muted">{fmtTime(s.start_s)}</span>{s.text}</p>
                    ))
                  ) : (
                    <p className="whitespace-pre-wrap">{t.text}</p>
                  )}
                  {t.on_screen_text && <p className="text-xs text-muted">On-screen text: {t.on_screen_text}</p>}
                </div>
              ))}
            </div>
          )}
          {tab === "ocr" && (
            <ol className="space-y-2 text-sm">
              {!props.ocr.length && <p className="text-muted">No slide text yet. Upload every slide in order and run analysis.</p>}
              {props.ocr.map((o) => (
                <li key={o.id}><span className="label-sm mr-2">Slide {o.position + 1}</span><span className="whitespace-pre-wrap">{o.text}</span></li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {/* RIGHT: research panel */}
      <aside className="space-y-4">
        <div className="card space-y-3 p-4">
          <EditableLine value={item.title} placeholder="Add a title" className="font-serif text-xl" onSave={(v) => patch({ title: v })} />
          <EditableLine value={item.creator_handle} placeholder="creator handle (as you know it)" className="text-sm text-muted" onSave={(v) => patch({ creator_handle: v })} />
          <div className="flex flex-wrap gap-1">
            {STATUSES.map((s) => (
              <button key={s} onClick={() => patch({ status: s }, true)} className={item.status === s ? "btn-primary" : "btn"}>{s}</button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-sm">
            <select className="btn" value={item.format} onChange={(e) => patch({ format: e.target.value })} aria-label="Format">
              {FORMATS.map((f) => <option key={f} value={f}>{f.replace("_", " ")}</option>)}
            </select>
            <span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => patch({ rating: item.rating === n ? null : n }, true)} className={n <= (item.rating ?? 0) ? "text-amber-500" : "text-stone-300"} aria-label={`Rate ${n}`}>★</button>
              ))}
            </span>
            <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(item.watched_at)} onChange={(e) => patch({ watched: e.target.checked }, true)} />watched</label>
          </div>
          <div className="text-xs text-muted">
            Saved {item.saved_at ? new Date(item.saved_at).toLocaleDateString() : "—"} via {item.ingested_via.replace("_", " ")}
            {item.source_url && <> · <a href={item.source_url} target="_blank" rel="noreferrer" className="underline">original</a></>}
          </div>
          {msg && <p className="text-xs text-accent">{msg}</p>}
        </div>

        <div className="card space-y-2 p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="label-sm">What the AI may read</span>
            <EvidenceBadge status={item.evidence_status} />
          </div>
          <p className="text-xs text-muted">Rights basis: <strong>{item.rights_basis.replace("_", " ")}</strong>. AI uses only your notes, text you supplied, and media you uploaded with rights. Never the Instagram embed.</p>
          {props.prompts.map((p) => <p key={p} className="rounded bg-rose-50 p-2 text-xs text-rose-800">{p}</p>)}
          <div className="flex gap-2">
            <button className="btn-primary" onClick={analyze}>Analyze / re-label</button>
            <Link className="btn" href={`/add?item=${item.id}`}>Upload media</Link>
          </div>
          {item.ai_summary && (
            <div className="rounded-lg bg-stone-50 p-2">
              <div className="label-sm">AI summary</div>
              <p className="whitespace-pre-wrap">{item.ai_summary}</p>
              <p className="mt-1 text-[11px] text-muted">{item.ai_summary_model}</p>
            </div>
          )}
          {props.jobs.length > 0 && (
            <ul className="space-y-0.5 text-xs text-muted">
              {props.jobs.map((j) => (
                <li key={j.id}>{j.kind.replace("_", " ")}: <strong>{j.status}</strong>{j.last_error ? `: ${j.last_error.slice(0, 120)}` : ""}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="card space-y-3 p-4 text-sm">
          <div className="label-sm">Labels</div>
          {DIMENSIONS.map((d) => {
            const ls = visibleLabels.filter((l) => l.dimension === d.key);
            if (!ls.length) return null;
            return (
              <div key={d.key}>
                <div className="text-xs text-muted">{d.label}</div>
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {ls.map((l) => (
                    <span key={l.id} className={`chip ${l.review_state === "pending" ? "border-dashed border-amber-400 bg-amber-50" : ""}`} title={l.rationale ?? (l.source === "user" ? "Added by you" : "")}>
                      {prettyValue(l.value)}
                      {l.source === "ai" && <span className="opacity-60">AI{l.confidence != null ? ` ${Math.round(Number(l.confidence) * 100)}%` : ""}</span>}
                      {l.review_state === "pending" ? (
                        <>
                          <button onClick={() => review(l, "approved")} className="text-emerald-700" aria-label="Approve">✓</button>
                          <button onClick={() => review(l, "rejected")} className="text-rose-700" aria-label="Reject">✕</button>
                        </>
                      ) : (
                        <button onClick={() => removeLabel(l)} className="opacity-50 hover:opacity-100" aria-label="Remove">×</button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
          <form onSubmit={addLabel} className="flex gap-1">
            <select className="input w-36" value={newDim} onChange={(e) => setNewDim(e.target.value)}>
              {DIMENSIONS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
            </select>
            <input className="input" list="dim-values" value={newVal} onChange={(e) => setNewVal(e.target.value)} placeholder={dimension?.open ? "any value" : "pick a value"} />
            <datalist id="dim-values">{dimension?.values.map((v) => <option key={v} value={v} />)}</datalist>
            <button className="btn">Add</button>
          </form>
        </div>

        <div className="card space-y-2 p-4 text-sm">
          <div className="label-sm">Collections & projects</div>
          <div className="flex flex-wrap gap-1">
            {props.collections.map((c) => (
              <button key={c.id} onClick={() => toggleCollection(c.id)} className={`chip ${members.has(c.id) ? "border-stone-900 bg-stone-900 text-white" : ""}`}>{c.name}</button>
            ))}
            {!props.collections.length && <Link href="/collections" className="text-xs underline">Create a collection</Link>}
          </div>
        </div>

        <div className="card flex flex-wrap gap-2 p-4 text-sm">
          <Link href={`/seed?items=${item.id}`} className="btn-primary">Make a seed post from this format</Link>
          {!tomb && (
            <select className="btn" defaultValue="" onChange={(e) => e.target.value && patch({ tombstone: e.target.value })}>
              <option value="" disabled>Mark unavailable…</option>
              <option value="private">Went private</option>
              <option value="deleted">Deleted</option>
              <option value="embeds_off">Embeds turned off</option>
              <option value="unsaved">I unsaved it</option>
              <option value="other">Other</option>
            </select>
          )}
          <button className="btn text-rose-700" onClick={del}>Delete</button>
        </div>
      </aside>
    </div>
  );
}

function EditableText({ value, placeholder, onSave }: { value: string | null; placeholder: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value ?? "");
  const dirty = v !== (value ?? "");
  return (
    <div className="space-y-2">
      <textarea className="input min-h-32" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} />
      <button className="btn" disabled={!dirty} onClick={() => onSave(v)}>Save</button>
    </div>
  );
}

function EditableLine({ value, placeholder, className, onSave }: { value: string | null; placeholder: string; className?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value ?? "");
  return (
    <input
      className={`w-full bg-transparent outline-none focus:border-b focus:border-stone-400 ${className ?? ""}`}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== (value ?? "") && onSave(v)}
    />
  );
}
