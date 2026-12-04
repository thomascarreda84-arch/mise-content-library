"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LibraryItem } from "@/lib/search";
import { prettyValue } from "@/lib/taxonomy";
import { EvidenceBadge } from "./ItemCard";

const ACTIONS = [
  { status: "skip", label: "Skip", key: "ArrowLeft", hint: "←" },
  { status: "adapt", label: "Adapt", key: "ArrowDown", hint: "↓" },
  { status: "test", label: "Test", key: "ArrowUp", hint: "↑" },
  { status: "borrow", label: "Borrow", key: "ArrowRight", hint: "→" },
] as const;

/** Triage mode: one card at a time, swipe or use arrow keys to set borrow/test/adapt/skip. */
export function SwipeDeck({ items, onStatus }: { items: LibraryItem[]; onStatus: (i: LibraryItem, s: string) => Promise<void> }) {
  const [idx, setIdx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const item = items[idx];

  async function act(status: string) {
    if (!item) return;
    await onStatus(item, status);
    setIdx((i) => i + 1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = ACTIONS.find((x) => x.key === e.key);
      if (a && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        act(a.status);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item) {
    return <div className="card p-8 text-center text-sm text-muted">You&apos;ve triaged everything in this view.</div>;
  }
  return (
    <div className="mx-auto max-w-md space-y-3">
      <div className="text-center text-xs text-muted">{idx + 1} / {items.length}</div>
      <div
        className="card select-none p-5"
        onTouchStart={(e) => (start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          if (!start.current) return;
          const dx = e.changedTouches[0].clientX - start.current.x;
          const dy = e.changedTouches[0].clientY - start.current.y;
          start.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 60) return;
          if (Math.abs(dx) > Math.abs(dy)) act(dx > 0 ? "borrow" : "skip");
          else act(dy < 0 ? "test" : "adapt");
        }}
      >
        {item.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.cover_url} alt="" className="mb-3 aspect-[4/5] w-full rounded-lg object-cover" />
        )}
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs text-muted">{item.creator_handle ? `@${item.creator_handle}` : ""} · {item.format}</span>
          <EvidenceBadge status={item.evidence_status} />
        </div>
        <h2 className="font-serif text-xl">{item.title || item.shortcode}</h2>
        {item.user_note && <p className="mt-2 text-sm">{item.user_note}</p>}
        {item.ai_summary && <p className="mt-2 text-sm text-muted">{item.ai_summary}</p>}
        <div className="mt-3 flex flex-wrap gap-1">{item.labels.map((l) => <span key={l.id} className="chip">{prettyValue(l.dimension)}: {prettyValue(l.value)}</span>)}</div>
        <Link href={`/items/${item.id}`} className="mt-3 inline-block text-sm underline">Open & watch</Link>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {ACTIONS.map((a) => (
          <button key={a.status} onClick={() => act(a.status)} className="btn flex-col py-2">
            <span>{a.label}</span>
            <span className="text-[10px] text-muted">{a.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
