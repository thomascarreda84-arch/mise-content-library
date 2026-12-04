"use client";
import { useState } from "react";

export interface Slide {
  id: string;
  position: number;
  url: string | null;
  ocr: string | null;
  visual_notes: string | null;
}

/** Ordered viewer for the user's uploaded carousel slides, with OCR shown beside each slide. */
export function SlideViewer({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0);
  const s = slides[i];
  if (!s) return null;
  return (
    <div className="space-y-2">
      <div className="relative">
        {s.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.url} alt={`Slide ${s.position + 1}`} className="mx-auto max-h-[70vh] rounded-lg object-contain" />
        ) : (
          <div className="flex h-64 items-center justify-center text-muted">Slide unavailable</div>
        )}
        <button className="btn absolute left-1 top-1/2 -translate-y-1/2" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0} aria-label="Previous slide">‹</button>
        <button className="btn absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setI((x) => Math.min(slides.length - 1, x + 1))} disabled={i === slides.length - 1} aria-label="Next slide">›</button>
      </div>
      <div className="flex justify-center gap-1">
        {slides.map((x, n) => (
          <button key={x.id} onClick={() => setI(n)} className={`h-2 w-2 rounded-full ${n === i ? "bg-stone-800" : "bg-stone-300"}`} aria-label={`Slide ${n + 1}`} />
        ))}
      </div>
      <div className="card p-3 text-sm">
        <div className="label-sm mb-1">Slide {s.position + 1} of {slides.length}: text (OCR)</div>
        <p className="whitespace-pre-wrap">{s.ocr ?? <span className="text-muted">Not OCR&apos;d yet. Run analysis.</span>}</p>
        {s.visual_notes && <p className="mt-2 text-xs text-muted">{s.visual_notes}</p>}
      </div>
    </div>
  );
}
