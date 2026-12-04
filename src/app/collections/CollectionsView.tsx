"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

interface Col { id: string; name: string; kind: string; description: string | null; collection_items: { count: number }[] }

export function CollectionsView() {
  const [cols, setCols] = useState<Col[]>([]);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("collection");
  const [err, setErr] = useState<string | null>(null);

  const load = () => fetch("/api/collections").then((r) => r.json()).then((d) => setCols(d.collections ?? []));
  useEffect(() => { load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/collections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, kind }) });
    const d = await res.json();
    if (!res.ok) setErr(d.error);
    else { setName(""); setErr(null); load(); }
  }

  async function remove(id: string) {
    if (!confirm("Delete this collection? Items stay in your library.")) return;
    await fetch(`/api/collections/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl">Collections & projects</h1>
      <form onSubmit={create} className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="New collection name" value={name} onChange={(e) => setName(e.target.value)} required />
        <select className="btn" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="collection">Collection</option>
          <option value="project">Project</option>
        </select>
        <button className="btn-primary">Create</button>
        {err && <span className="text-sm text-rose-700">{err}</span>}
      </form>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cols.map((c) => (
          <div key={c.id} className="card flex items-start justify-between p-4">
            <Link href={`/collections/${c.id}`} className="flex-1">
              <div className="label-sm">{c.kind}</div>
              <div className="font-medium">{c.name}</div>
              <div className="text-xs text-muted">{c.collection_items?.[0]?.count ?? 0} items</div>
            </Link>
            <button className="text-xs text-muted hover:text-rose-700" onClick={() => remove(c.id)}>Delete</button>
          </div>
        ))}
        {!cols.length && <p className="text-sm text-muted">No collections yet. Imported Instagram collections show up here automatically.</p>}
      </div>
    </div>
  );
}
