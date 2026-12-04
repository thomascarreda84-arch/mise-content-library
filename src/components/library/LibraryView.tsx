"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { LibraryItem, LibraryResult } from "@/lib/search";
import { DIMENSIONS, FORMATS, STATUSES, prettyValue } from "@/lib/taxonomy";
import type { LibraryFilters, SortKey } from "@/lib/types";
import { ItemCard } from "./ItemCard";
import { SwipeDeck } from "./SwipeDeck";

interface Facets {
  creators: { name: string; count: number }[];
  labels: Record<string, Record<string, number>>;
  collections: { id: string; name: string; kind: string }[];
  pendingLabels: number;
}

const SORTS: [SortKey, string][] = [
  ["saved_desc", "Newest saved"],
  ["saved_asc", "Oldest saved"],
  ["created_desc", "Recently added"],
  ["creator_asc", "Creator A–Z"],
  ["rating_desc", "Highest rated"],
  ["relevance", "Relevance (search)"],
];

function toggle(list: string[] | undefined, v: string) {
  const s = new Set(list ?? []);
  if (s.has(v)) s.delete(v);
  else s.add(v);
  return [...s];
}

const PREVIEW_KEY = "mise.livePreviews";
function subscribePreviews(cb: () => void) {
  window.addEventListener(PREVIEW_KEY, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(PREVIEW_KEY, cb);
    window.removeEventListener("storage", cb);
  };
}
const readPreviews = () => localStorage.getItem(PREVIEW_KEY) !== "0";

export function LibraryView({ collectionId, title }: { collectionId?: string; title?: string }) {
  const router = useRouter();
  const [view, setView] = useState<"grid" | "list" | "swipe">("grid");
  const livePreviews = useSyncExternalStore(subscribePreviews, readPreviews, () => true);
  const setLivePreviews = (on: boolean) => {
    localStorage.setItem(PREVIEW_KEY, on ? "1" : "0");
    window.dispatchEvent(new Event(PREVIEW_KEY));
  };
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"keyword" | "ask">("ask");
  const [submittedQ, setSubmittedQ] = useState("");
  const [filters, setFilters] = useState<LibraryFilters>({ collectionId });
  const [sort, setSort] = useState<SortKey>("saved_desc");
  const [result, setResult] = useState<LibraryResult | null>(null);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q: submittedQ, mode, filters, sort: submittedQ && sort === "saved_desc" ? "relevance" : sort, limit: 120 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to load");
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [submittedQ, mode, filters, sort]);

  useEffect(() => {
    // Debounce: also avoids a synchronous setState inside the effect body.
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    fetch("/api/facets").then((r) => (r.ok ? r.json() : null)).then(setFacets).catch(() => {});
  }, []);

  const items = result?.items ?? [];
  const activeFilterCount = useMemo(() => {
    let n = (filters.format?.length ?? 0) + (filters.status?.length ?? 0) + (filters.evidence?.length ?? 0) + (filters.platform?.length ?? 0);
    n += Object.values(filters.labels ?? {}).reduce((s, v) => s + v.length, 0);
    if (filters.creator) n++;
    if (filters.savedFrom || filters.savedTo) n++;
    if (filters.includeTombstoned) n++;
    return n;
  }, [filters]);

  async function bulkAddToCollection(colId: string) {
    if (!colId || !selected.size) return;
    await fetch(`/api/collections/${colId}/items`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item_ids: [...selected] }) });
    setSelected(new Set());
  }

  async function setStatus(item: LibraryItem, status: string) {
    await fetch(`/api/items/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    setResult((r) => (r ? { ...r, items: r.items.map((i) => (i.id === item.id ? { ...i, status: status as LibraryItem["status"] } : i)) } : r));
  }

  return (
    <div className="space-y-4">
      {title && <h1 className="font-serif text-2xl">{title}</h1>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSubmittedQ(q.trim());
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <div className="flex flex-1 items-center gap-2 rounded-full border border-line bg-card px-4 py-2">
          <select value={mode} onChange={(e) => setMode(e.target.value as "keyword" | "ask")} className="bg-transparent text-sm text-muted outline-none" aria-label="Search mode">
            <option value="ask">Ask AI</option>
            <option value="keyword">Keyword</option>
          </select>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={mode === "ask" ? "e.g. show premium mismatch carousel formats for salons" : "Search notes, captions, transcripts, labels, creators…"}
            className="flex-1 bg-transparent text-sm outline-none"
          />
          {submittedQ && (
            <button type="button" className="text-xs text-muted" onClick={() => { setQ(""); setSubmittedQ(""); setSort("saved_desc"); }}>
              Clear
            </button>
          )}
        </div>
        <button className="btn-primary">{mode === "ask" ? "Ask" : "Search"}</button>
      </form>

      {result?.explain && (result.explain.signals.length > 0 || result.explain.notes.length > 0) && (
        <div className="text-xs text-muted">
          {result.explain.signals.length > 0 && <span>Used: {result.explain.signals.join(" + ")}. </span>}
          {result.explain.notes.map((n) => <span key={n}>{n} </span>)}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full border border-line bg-card p-0.5 text-sm">
          {(["grid", "list", "swipe"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`rounded-full px-3 py-1 capitalize ${view === v ? "bg-stone-900 text-white" : ""}`}>{v}</button>
          ))}
        </div>
        {view === "grid" && (
          <button className="btn" onClick={() => setLivePreviews(!livePreviews)} aria-pressed={livePreviews} title="Show each post's live Instagram embed in the grid (display only, nothing is stored)">
            Live previews: {livePreviews ? "on" : "off"}
          </button>
        )}
        <button className="btn" onClick={() => setShowFilters((s) => !s)}>Filters{activeFilterCount ? ` (${activeFilterCount})` : ""}</button>
        <select className="btn" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
          {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <span className="text-sm text-muted">{loading ? "Loading…" : `${result?.total ?? items.length} items`}</span>
        {facets && facets.pendingLabels > 0 && (
          <Link href="/review" className="chip ml-auto border-amber-300 bg-amber-50 text-amber-800">{facets.pendingLabels} AI labels to review</Link>
        )}
      </div>

      {selected.size > 0 && (
        <div className="card sticky top-16 z-20 flex flex-wrap items-center gap-2 p-3 text-sm">
          <strong>{selected.size} selected</strong>
          <button className="btn-primary" onClick={() => router.push(`/seed?items=${[...selected].join(",")}`)}>Make a seed post from these</button>
          <select className="btn" defaultValue="" onChange={(e) => bulkAddToCollection(e.target.value)}>
            <option value="" disabled>Add to collection…</option>
            {facets?.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      <div className="flex flex-col gap-6 md:flex-row">
        {showFilters && (
          <aside className="w-full shrink-0 space-y-4 text-sm md:w-64">
            <FilterGroup title="Format" values={[...FORMATS]} active={filters.format} onToggle={(v) => setFilters((f) => ({ ...f, format: toggle(f.format, v) }))} />
            <FilterGroup title="Status" values={[...STATUSES]} active={filters.status} onToggle={(v) => setFilters((f) => ({ ...f, status: toggle(f.status, v) }))} />
            <FilterGroup title="Platform" values={["instagram", "tiktok", "upload", "other"]} active={filters.platform} onToggle={(v) => setFilters((f) => ({ ...f, platform: toggle(f.platform, v) }))} />
            <FilterGroup title="Evidence" values={["complete", "partial", "incomplete"]} active={filters.evidence} onToggle={(v) => setFilters((f) => ({ ...f, evidence: toggle(f.evidence, v) }))} />
            <div>
              <div className="label-sm mb-1">Creator</div>
              <input className="input" list="creators" value={filters.creator ?? ""} onChange={(e) => setFilters((f) => ({ ...f, creator: e.target.value || undefined }))} placeholder="handle" />
              <datalist id="creators">{facets?.creators.map((c) => <option key={c.name} value={c.name}>{c.count}</option>)}</datalist>
            </div>
            <div>
              <div className="label-sm mb-1">Date saved</div>
              <div className="flex gap-1">
                <input type="date" className="input" value={filters.savedFrom?.slice(0, 10) ?? ""} onChange={(e) => setFilters((f) => ({ ...f, savedFrom: e.target.value || undefined }))} />
                <input type="date" className="input" value={filters.savedTo?.slice(0, 10) ?? ""} onChange={(e) => setFilters((f) => ({ ...f, savedTo: e.target.value ? `${e.target.value}T23:59:59Z` : undefined }))} />
              </div>
            </div>
            {DIMENSIONS.map((d) => {
              const values = Object.entries(facets?.labels[d.key] ?? {}).sort((a, b) => b[1] - a[1]);
              if (!values.length) return null;
              return (
                <FilterGroup
                  key={d.key}
                  title={d.label}
                  values={values.map(([v]) => v)}
                  counts={Object.fromEntries(values)}
                  active={filters.labels?.[d.key]}
                  onToggle={(v) => setFilters((f) => ({ ...f, labels: { ...(f.labels ?? {}), [d.key]: toggle(f.labels?.[d.key], v) } }))}
                />
              );
            })}
            <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(filters.includeTombstoned)} onChange={(e) => setFilters((f) => ({ ...f, includeTombstoned: e.target.checked }))} />Show unavailable (tombstoned) posts</label>
            <button className="btn" onClick={() => setFilters({ collectionId })}>Reset filters</button>
          </aside>
        )}

        <div className="min-w-0 flex-1">
          {error && <p className="text-sm text-rose-700">{error}</p>}
          {!loading && !items.length && !error && (
            <div className="card p-8 text-center text-sm text-muted">
              Nothing here yet. <Link className="underline" href="/add">Add links or import your Instagram export</Link>, or load sample data from <Link className="underline" href="/settings">Settings</Link>.
            </div>
          )}
          {view === "swipe" ? (
            <SwipeDeck items={items} onStatus={setStatus} />
          ) : (
            <div className={view === "grid" ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" : "space-y-2"}>
              {items.map((i) => (
                <ItemCard
                  key={i.id}
                  item={i}
                  view={view}
                  livePreview={livePreviews}
                  selected={selected.has(i.id)}
                  onToggle={() => setSelected((s) => new Set(toggle([...s], i.id)))}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterGroup({
  title,
  values,
  active,
  counts,
  onToggle,
}: {
  title: string;
  values: string[];
  active?: string[];
  counts?: Record<string, number>;
  onToggle: (v: string) => void;
}) {
  return (
    <div>
      <div className="label-sm mb-1">{title}</div>
      <div className="flex flex-wrap gap-1">
        {values.map((v) => (
          <button key={v} onClick={() => onToggle(v)} className={`chip ${active?.includes(v) ? "border-stone-900 bg-stone-900 text-white" : ""}`}>
            {prettyValue(v)}{counts ? <span className="opacity-60"> {counts[v]}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
