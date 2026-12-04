"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { TSeedBrief } from "@/lib/ai/schemas";
import type { LibraryItem } from "@/lib/search";

interface BriefRow { id: string; topic: string; brief: TSeedBrief; created_at: string; item_ids: string[]; model: string | null }

export function SeedView({ initialIds }: { initialIds: string[] }) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set(initialIds));
  const [topic, setTopic] = useState("");
  const [caseNotes, setCaseNotes] = useState("");
  const [voice, setVoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [briefs, setBriefs] = useState<BriefRow[]>([]);
  const [open, setOpen] = useState<BriefRow | null>(null);

  useEffect(() => {
    fetch("/api/library", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ filters: { status: ["borrow", "test", "adapt", "unreviewed"] }, limit: 200 }) })
      .then((r) => r.json())
      .then((d) => setItems(d.items ?? []));
    fetch("/api/seed").then((r) => r.json()).then((d) => setBriefs(d.briefs ?? []));
  }, []);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/seed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ item_ids: [...chosen], topic, case_notes: caseNotes, brand_voice: voice }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(d.error);
    setBriefs((b) => [d, ...b]);
    setOpen(d);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <form onSubmit={generate} className="space-y-3">
        <h1 className="font-serif text-2xl">Seed-post generator</h1>
        <p className="text-sm text-muted">Pick 1–8 reference formats, then give your topic and case. You get an original brief that borrows structure, never wording.</p>
        <div className="card max-h-80 space-y-1 overflow-y-auto p-2 text-sm">
          {items.map((i) => (
            <label key={i.id} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-stone-50">
              <input
                type="checkbox"
                checked={chosen.has(i.id)}
                onChange={() => setChosen((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else if (n.size < 8) n.add(i.id); return n; })}
              />
              <span className="flex-1 truncate">{i.title || i.user_note?.slice(0, 60) || i.shortcode}</span>
              <span className="text-xs text-muted">{i.format}</span>
            </label>
          ))}
          {!items.length && <p className="p-2 text-muted">No items yet.</p>}
        </div>
        <input className="input" required placeholder="My topic (e.g. why MIRA consults beat guessing your shade)" value={topic} onChange={(e) => setTopic(e.target.value)} />
        <textarea className="input" placeholder="My case / offer / proof I actually have (results, numbers, client story)" value={caseNotes} onChange={(e) => setCaseNotes(e.target.value)} />
        <input className="input" placeholder="Brand voice (optional)" value={voice} onChange={(e) => setVoice(e.target.value)} />
        <button className="btn-primary" disabled={busy || !chosen.size}>{busy ? "Writing brief…" : `Generate from ${chosen.size} reference${chosen.size === 1 ? "" : "s"}`}</button>
        {err && <p className="text-sm text-rose-700">{err}</p>}

        {briefs.length > 0 && (
          <div className="space-y-1 pt-4">
            <div className="label-sm">Past briefs</div>
            {briefs.map((b) => (
              <button type="button" key={b.id} onClick={() => setOpen(b)} className="block w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-stone-100">
                {new Date(b.created_at).toLocaleDateString()}: {b.brief.working_title}
              </button>
            ))}
          </div>
        )}
      </form>

      <div>{open ? <BriefView b={open} /> : <div className="card p-8 text-sm text-muted">Your brief will appear here.</div>}</div>
    </div>
  );
}

function BriefView({ b }: { b: BriefRow }) {
  const x = b.brief;
  const copy = () => navigator.clipboard.writeText(JSON.stringify(x, null, 2));
  return (
    <article className="card space-y-4 p-5 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="label-sm">{x.format_name}</div>
          <h2 className="font-serif text-2xl">{x.working_title}</h2>
        </div>
        <button className="btn" onClick={copy}>Copy JSON</button>
      </div>
      <p>{x.why_the_format_works}</p>
      <section>
        <div className="label-sm mb-1">Hook options</div>
        <ul className="list-disc pl-5">{x.hook_options.map((h) => <li key={h}>{h}</li>)}</ul>
      </section>
      <section>
        <div className="label-sm mb-1">Structure</div>
        <ol className="space-y-2">
          {x.structure.map((s, n) => (
            <li key={n} className="rounded-lg bg-stone-50 p-2">
              <strong>{n + 1}. {s.beat}</strong> <span className="text-muted">({s.purpose})</span>
              <p className="mt-1 whitespace-pre-wrap">{s.draft}</p>
            </li>
          ))}
        </ol>
      </section>
      <section><div className="label-sm mb-1">Caption draft</div><p className="whitespace-pre-wrap">{x.caption_draft}</p></section>
      <section><div className="label-sm mb-1">CTA</div><p>{x.cta}</p></section>
      <section><div className="label-sm mb-1">Proof you need</div><ul className="list-disc pl-5">{x.proof_needed.map((p) => <li key={p}>{p}</li>)}</ul></section>
      <section><div className="label-sm mb-1">Production checklist</div><ul className="list-disc pl-5">{x.production_checklist.map((p) => <li key={p}>{p}</li>)}</ul></section>
      <section><div className="label-sm mb-1">Originality guardrails</div><ul className="list-disc pl-5">{x.originality_guardrails.map((p) => <li key={p}>{p}</li>)}</ul></section>
      <section>
        <div className="label-sm mb-1">Agent hand-off prompt</div>
        <pre className="whitespace-pre-wrap rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{x.agent_handoff_prompt}</pre>
      </section>
      <p className="text-xs text-muted">References: {b.item_ids.map((id, n) => <Link key={id} href={`/items/${id}`} className="mr-1 underline">#{n + 1}</Link>)} · {b.model}</p>
    </article>
  );
}
