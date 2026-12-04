"use client";
import Link from "next/link";
import type { LibraryItem } from "@/lib/search";
import { prettyValue } from "@/lib/taxonomy";

const FORMAT_ICON: Record<string, string> = { reel: "▶", video: "▶", carousel: "⧉", single_image: "▢", other: "•", unknown: "?" };
const STATUS_STYLE: Record<string, string> = {
  borrow: "bg-emerald-100 text-emerald-800",
  test: "bg-sky-100 text-sky-800",
  adapt: "bg-amber-100 text-amber-800",
  skip: "bg-stone-200 text-stone-600",
  unreviewed: "bg-stone-100 text-stone-500",
};

export function EvidenceBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    complete: ["AI read full post", "bg-emerald-50 text-emerald-700 border-emerald-200"],
    partial: ["Partial evidence", "bg-amber-50 text-amber-700 border-amber-200"],
    incomplete: ["Evidence incomplete", "bg-rose-50 text-rose-700 border-rose-200"],
  };
  const [label, cls] = map[status] ?? map.incomplete;
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${cls}`}>{label}</span>;
}

export function ItemCard({
  item,
  view,
  selected,
  onToggle,
  livePreview = false,
}: {
  item: LibraryItem;
  view: "grid" | "list";
  selected: boolean;
  onToggle: () => void;
  livePreview?: boolean;
}) {
  const tomb = Boolean(item.tombstoned_at) || item.availability === "embed_unavailable";
  const keyLabels = item.labels.filter((l) => ["hook_type", "format_detail", "proof_type", "cta", "topic"].includes(l.dimension)).slice(0, view === "grid" ? 4 : 8);

  if (view === "list") {
    return (
      <div className={`card flex items-center gap-3 p-3 ${selected ? "ring-2 ring-stone-800" : ""}`}>
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label="Select" />
        <span className="w-6 text-center text-lg text-muted">{FORMAT_ICON[item.format]}</span>
        <Link href={`/items/${item.id}`} className="min-w-0 flex-1">
          <div className="truncate font-medium">{item.title || item.user_note?.slice(0, 80) || item.shortcode}</div>
          <div className="truncate text-xs text-muted">
            {item.creator_handle ? `@${item.creator_handle} · ` : ""}{item.format} · saved {item.saved_at ? new Date(item.saved_at).toLocaleDateString() : "—"}
          </div>
        </Link>
        <div className="hidden flex-wrap gap-1 md:flex">{keyLabels.map((l) => <span key={l.id} className="chip">{prettyValue(l.value)}</span>)}</div>
        <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[item.status]}`}>{item.status}</span>
        <EvidenceBadge status={item.evidence_status} />
      </div>
    );
  }

  const showLive = !item.cover_url && livePreview && !tomb && item.platform === "instagram" && Boolean(item.shortcode);

  const media = (
    <div className="relative flex aspect-[4/5] items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200">
      {item.cover_url && item.cover_kind === "video" ? (
        // First frame of YOUR uploaded video (private signed URL).
        <video src={`${item.cover_url}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
      ) : item.cover_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.cover_url} alt="" className="h-full w-full object-cover" />
      ) : showLive ? (
        // Instagram's official embed, rendered live for display only, and playable in place.
        // Nothing from it is read or stored.
        <iframe
          src={`https://www.instagram.com/p/${encodeURIComponent(item.shortcode!)}/embed/`}
          title="Instagram preview"
          loading="lazy"
          scrolling="no"
          allow="autoplay; encrypted-media; picture-in-picture"
          className="absolute inset-0 h-full w-full border-0 bg-white"
        />
      ) : (
        <div className="px-4 text-center">
          <div className="text-4xl text-stone-400">{FORMAT_ICON[item.format]}</div>
          <div className="mt-2 line-clamp-4 font-serif text-sm text-stone-600">{item.user_note || item.caption || "Link card: tap to watch via the official embed"}</div>
        </div>
      )}
      {tomb && <div className="absolute inset-x-0 bottom-0 bg-stone-900/80 px-2 py-1 text-center text-[11px] text-white">Post unavailable. Your notes are kept</div>}
      {item.is_sample && <div className="absolute right-2 top-2 rounded bg-amber-300 px-1.5 text-[10px] font-bold">SAMPLE</div>}
    </div>
  );

  const details = (
    <div className="flex flex-1 flex-col gap-1.5 p-3">
      <div className="line-clamp-2 text-sm font-medium">{item.title || item.shortcode}</div>
      <div className="text-xs text-muted">{item.creator_handle ? `@${item.creator_handle}` : "creator not set"} · {item.format}</div>
      {item.why && <div className="text-xs italic text-accent">{item.why}</div>}
      <div className="flex flex-wrap gap-1">{keyLabels.map((l) => <span key={l.id} className="chip">{prettyValue(l.value)}</span>)}</div>
      <div className="mt-auto flex items-center justify-between pt-1">
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS_STYLE[item.status]}`}>{item.status}</span>
        <EvidenceBadge status={item.evidence_status} />
      </div>
    </div>
  );

  return (
    <div className={`card group relative flex flex-col overflow-hidden ${selected ? "ring-2 ring-stone-800" : ""} ${tomb ? "opacity-70" : ""}`}>
      <input type="checkbox" checked={selected} onChange={onToggle} aria-label="Select" className="absolute left-2 top-2 z-10 h-4 w-4" />
      {showLive ? (
        // Live preview plays in the grid; the details below open the item.
        <>
          {media}
          <Link href={`/items/${item.id}`} className="flex flex-1 flex-col hover:bg-stone-50">{details}</Link>
        </>
      ) : (
        <Link href={`/items/${item.id}`} className="flex flex-1 flex-col">
          {media}
          {details}
        </Link>
      )}
    </div>
  );
}
