import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as claude from "@/lib/ai/claude";
import * as gemini from "@/lib/ai/gemini";
import { env, isClaudeConfigured, isGeminiConfigured } from "@/lib/env";
import { normalizeValue } from "@/lib/taxonomy";
import type { Item, Label, LibraryFilters, SortKey } from "@/lib/types";

export interface LibraryQuery {
  q?: string;
  mode?: "keyword" | "ask";
  filters?: LibraryFilters;
  sort?: SortKey;
  limit?: number;
  offset?: number;
}

export type LibraryItem = Item & { labels: Label[]; pending_labels: number; why?: string; cover_url?: string | null; cover_kind?: "image" | "video" | null };

export interface LibraryResult {
  items: LibraryItem[];
  total: number | null;
  explain: {
    mode: "browse" | "keyword" | "ask";
    appliedFilters: LibraryFilters;
    signals: string[];
    notes: string[];
  };
}

const ITEM_COLUMNS =
  "id,user_id,platform,source_url,shortcode,media_kind_from_url,format,title,creator_handle,caption,comments_text,user_note,status,rating,watched_at,saved_at,ingested_via,provenance,rights_basis,evidence_status,availability,availability_checked_at,tombstoned_at,tombstone_reason,ai_summary,ai_summary_model,derived_text,label_text,is_sample,created_at,updated_at";

function mergeFilters(a: LibraryFilters, b: LibraryFilters): LibraryFilters {
  const labels = { ...(a.labels ?? {}) };
  for (const [k, vs] of Object.entries(b.labels ?? {})) labels[k] = [...new Set([...(labels[k] ?? []), ...vs])];
  return {
    ...a,
    format: a.format?.length ? a.format : b.format,
    status: a.status?.length ? a.status : b.status,
    creator: a.creator || b.creator,
    labels,
  };
}

/** Item ids that carry ALL requested label filters (OR within a dimension). */
async function idsForLabels(supabase: SupabaseClient, labels: Record<string, string[]>): Promise<string[] | null> {
  const dims = Object.entries(labels).filter(([, v]) => v.length);
  if (!dims.length) return null;
  let current = null as Set<string> | null;
  for (const [dim, values] of dims) {
    const { data } = await supabase
      .from("labels")
      .select("item_id")
      .eq("dimension", dim)
      .in("value", values.map(normalizeValue))
      .eq("review_state", "approved");
    const ids = new Set((data ?? []).map((r) => r.item_id as string));
    const prev: Set<string> | null = current;
    current = prev ? new Set([...prev].filter((x) => ids.has(x))) : ids;
  }
  return [...(current ?? [])];
}

function card(i: Item, labels: Label[]) {
  const ok = labels.filter((l) => l.review_state === "approved");
  return [
    `title: ${i.title ?? "(untitled)"} | creator: ${i.creator_handle ?? "?"} | format: ${i.format} | status: ${i.status}`,
    i.evidence_status === "incomplete" ? "EVIDENCE INCOMPLETE (AI has not seen the post)" : `evidence: ${i.evidence_status}`,
    ok.length ? `labels: ${ok.map((l) => `${l.dimension}=${l.value}`).join(", ")}` : "",
    i.user_note ? `note: ${i.user_note.slice(0, 300)}` : "",
    i.ai_summary ? `summary: ${i.ai_summary.slice(0, 300)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function queryLibrary(supabase: SupabaseClient, userId: string, query: LibraryQuery): Promise<LibraryResult> {
  const q = (query.q ?? "").trim();
  const mode: LibraryResult["explain"]["mode"] = !q ? "browse" : query.mode === "ask" ? "ask" : "keyword";
  let filters: LibraryFilters = query.filters ?? {};
  const signals: string[] = [];
  const notes: string[] = [];
  let rankedIds: string[] | null = null;
  let searchText = q;
  let semantic = q;

  if (mode === "ask") {
    if (isClaudeConfigured()) {
      try {
        const { data: creators } = await supabase.from("items").select("creator_handle").not("creator_handle", "is", null).limit(500);
        const { data: parsed } = await claude.parseAsk(q, [...new Set((creators ?? []).map((c) => c.creator_handle as string))]);
        const labelFilters: Record<string, string[]> = {};
        for (const lf of parsed.label_filters) if (lf.values.length) labelFilters[lf.dimension] = lf.values;
        filters = mergeFilters(filters, { format: parsed.formats, status: parsed.statuses, creator: parsed.creator || undefined, labels: labelFilters });
        searchText = parsed.keywords;
        semantic = parsed.semantic_query || q;
        signals.push("ai-parsed filters");
      } catch (e) {
        notes.push(`AI query parsing unavailable (${e instanceof Error ? e.message : "error"}); used plain search.`);
      }
    } else {
      notes.push("ANTHROPIC_API_KEY not set: Ask mode fell back to keyword + semantic search.");
    }
  }

  if (mode !== "browse") {
    let embedding: number[] | null = null;
    if (isGeminiConfigured()) {
      try {
        embedding = (await gemini.embedText(semantic, "RETRIEVAL_QUERY")).vector;
        signals.push("vector");
      } catch (e) {
        notes.push(`Semantic search unavailable (${e instanceof Error ? e.message : "error"}).`);
      }
    }
    if (searchText) signals.push("full-text");
    const { data, error } = await supabase.rpc("search_items", {
      p_query: searchText,
      p_embedding: embedding ? JSON.stringify(embedding) : null,
      p_limit: 100,
    });
    if (error) throw error;
    rankedIds = (data ?? []).map((r: { item_id: string }) => r.item_id);
    if (!rankedIds!.length && mode === "ask" && Object.keys(filters.labels ?? {}).length + (filters.format?.length ?? 0) > 0) {
      rankedIds = null; // filters alone may answer the question
      notes.push("No text matches; showing items that match the parsed filters.");
    }
  }

  // Constrain by label filters + collection
  let allowed: string[] | null = await idsForLabels(supabase, filters.labels ?? {});
  if (filters.collectionId) {
    const { data } = await supabase.from("collection_items").select("item_id").eq("collection_id", filters.collectionId);
    const ids = (data ?? []).map((r) => r.item_id as string);
    allowed = allowed ? allowed.filter((x) => ids.includes(x)) : ids;
  }
  if (rankedIds) allowed = allowed ? rankedIds.filter((x) => allowed!.includes(x)) : rankedIds;

  const limit = Math.min(query.limit ?? 60, 200);
  const offset = query.offset ?? 0;
  let sel = supabase.from("items").select(ITEM_COLUMNS, { count: "exact" }).eq("user_id", userId);
  if (allowed) sel = sel.in("id", allowed.length ? allowed.slice(0, 1000) : ["00000000-0000-0000-0000-000000000000"]);
  if (filters.platform?.length) sel = sel.in("platform", filters.platform);
  if (filters.format?.length) sel = sel.in("format", filters.format);
  if (filters.status?.length) sel = sel.in("status", filters.status);
  if (filters.evidence?.length) sel = sel.in("evidence_status", filters.evidence);
  if (filters.availability?.length) sel = sel.in("availability", filters.availability);
  if (filters.creator) sel = sel.ilike("creator_handle", `%${filters.creator.replace(/[%_]/g, "")}%`);
  if (filters.savedFrom) sel = sel.gte("saved_at", filters.savedFrom);
  if (filters.savedTo) sel = sel.lte("saved_at", filters.savedTo);
  if (!filters.includeTombstoned) sel = sel.is("tombstoned_at", null);

  const sort: SortKey = query.sort ?? (rankedIds ? "relevance" : "saved_desc");
  if (sort !== "relevance") {
    const [col, asc] =
      sort === "saved_asc" ? ["saved_at", true] :
      sort === "created_desc" ? ["created_at", false] :
      sort === "creator_asc" ? ["creator_handle", true] :
      sort === "rating_desc" ? ["rating", false] : ["saved_at", false];
    sel = sel.order(col as string, { ascending: asc as boolean, nullsFirst: false }).range(offset, offset + limit - 1);
  }
  const { data: rows, error, count } = await sel;
  if (error) throw error;
  let items = (rows ?? []) as unknown as Item[];
  if (sort === "relevance" && rankedIds) {
    const pos = new Map(rankedIds.map((id, i) => [id, i]));
    items.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
    items = items.slice(offset, offset + limit);
  }

  const ids = items.map((i) => i.id);
  const { data: labelRows } = ids.length
    ? await supabase.from("labels").select("*").in("item_id", ids).neq("review_state", "rejected")
    : { data: [] as Label[] };
  const byItem = new Map<string, Label[]>();
  for (const l of (labelRows ?? []) as Label[]) byItem.set(l.item_id, [...(byItem.get(l.item_id) ?? []), l]);
  // Covers come ONLY from the user's own uploads (signed URLs to the private bucket),
  // never from Instagram thumbnails.
  const covers = new Map<string, string>();
  const videoCover = new Set<string>();
  if (ids.length) {
    const { data: assets } = await supabase
      .from("media_assets")
      .select("item_id, storage_path, position, kind")
      .in("item_id", ids)
      .in("kind", ["slide", "image", "screenshot", "video"])
      .order("position");
    // Prefer an image (slide/screenshot) as the cover; fall back to the first frame of an uploaded video.
    const first = new Map<string, string>();
    for (const a of assets ?? []) if (a.kind !== "video" && !first.has(a.item_id)) first.set(a.item_id, a.storage_path);
    for (const a of assets ?? []) if (a.kind === "video" && !first.has(a.item_id)) { first.set(a.item_id, a.storage_path); videoCover.add(a.item_id); }
    if (first.size) {
      const { data: signed } = await supabase.storage.from("media").createSignedUrls([...first.values()], 3600);
      const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
      for (const [itemId, path] of first) {
        const u = byPath.get(path);
        if (u) covers.set(itemId, u);
      }
    }
  }
  let result: LibraryItem[] = items.map((i) => {
    const ls = byItem.get(i.id) ?? [];
    return {
      ...i,
      cover_url: covers.get(i.id) ?? null,
      cover_kind: covers.has(i.id) ? (videoCover.has(i.id) ? "video" : "image") : null,
      labels: ls.filter((l) => l.review_state === "approved"),
      pending_labels: ls.filter((l) => l.review_state === "pending").length,
    };
  });

  if (mode === "ask" && env.rerankEnabled && isClaudeConfigured() && result.length > 1) {
    try {
      const top = result.slice(0, 30);
      const { data } = await claude.rerank(q, top.map((i) => ({ id: i.id, card: card(i, i.labels) })));
      const order = new Map(data.ranked.map((r, idx) => [r.id, { idx, why: r.why }]));
      const reranked = top
        .map((i) => ({ ...i, why: order.get(i.id)?.why }))
        .sort((a, b) => (order.get(a.id)?.idx ?? 1e9) - (order.get(b.id)?.idx ?? 1e9));
      result = [...reranked, ...result.slice(30)];
      signals.push("ai rerank");
    } catch (e) {
      notes.push(`Rerank skipped (${e instanceof Error ? e.message : "error"}).`);
    }
  }
  const incomplete = result.filter((i) => i.evidence_status === "incomplete").length;
  if (mode !== "browse" && incomplete) {
    notes.push(`${incomplete} result(s) matched only on your notes/labels: the AI has not seen those posts.`);
  }

  return { items: result, total: count ?? null, explain: { mode, appliedFilters: filters, signals, notes } };
}
