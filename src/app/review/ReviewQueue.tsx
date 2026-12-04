"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { prettyValue } from "@/lib/taxonomy";

interface Row {
  id: string;
  dimension: string;
  value: string;
  confidence: number | null;
  rationale: string | null;
  model: string | null;
  item_id: string;
  items: { id: string; title: string | null; creator_handle: string | null; format: string; evidence_status: string } | null;
}

/** Approval queue: AI labels stay out of filters/search until you approve them. */
export function ReviewQueue() {
  const [rows, setRows] = useState<Row[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/labels/review").then((r) => r.json()).then((d) => { setRows(d.labels ?? []); setLoading(false); });
  }, []);

  const byItem = useMemo(() => {
    const m = new Map<string, Row[]>();
    rows.forEach((r) => m.set(r.item_id, [...(m.get(r.item_id) ?? []), r]));
    return [...m.entries()];
  }, [rows]);

  async function act(ids: string[], review_state: "approved" | "rejected") {
    if (!ids.length) return;
    await fetch("/api/labels/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids, review_state }) });
    setRows((rs) => rs.filter((r) => !ids.includes(r.id)));
    setSel(new Set());
  }

  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl">Review AI labels</h1>
      <p className="text-sm text-muted">AI suggestions don&apos;t affect filters or search until approved. Your own labels always win.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={!sel.size} onClick={() => act([...sel], "approved")}>Approve selected ({sel.size})</button>
        <button className="btn" disabled={!sel.size} onClick={() => act([...sel], "rejected")}>Reject selected</button>
        <button className="btn" onClick={() => setSel(new Set(rows.filter((r) => (r.confidence ?? 0) >= 0.8).map((r) => r.id)))}>Select all ≥ 80% confidence</button>
      </div>
      {loading && <p className="text-sm text-muted">Loading…</p>}
      {!loading && !rows.length && <div className="card p-8 text-center text-sm text-muted">Nothing to review.</div>}
      {byItem.map(([itemId, ls]) => (
        <div key={itemId} className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <Link href={`/items/${itemId}`} className="font-medium underline-offset-2 hover:underline">{ls[0].items?.title || "(untitled)"}</Link>
            <span className="text-xs text-muted">{ls[0].items?.format} · {ls[0].model}</span>
          </div>
          <div className="space-y-1">
            {ls.map((l) => (
              <label key={l.id} className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={sel.has(l.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} className="mt-1" />
                <span className="flex-1">
                  <strong>{prettyValue(l.dimension)}:</strong> {prettyValue(l.value)}
                  {l.confidence != null && <span className="ml-1 text-xs text-muted">{Math.round(Number(l.confidence) * 100)}%</span>}
                  {l.rationale && <span className="block text-xs text-muted">{l.rationale}</span>}
                </span>
                <button className="text-emerald-700" onClick={(e) => { e.preventDefault(); act([l.id], "approved"); }}>Approve</button>
                <button className="text-rose-700" onClick={(e) => { e.preventDefault(); act([l.id], "rejected"); }}>Reject</button>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
