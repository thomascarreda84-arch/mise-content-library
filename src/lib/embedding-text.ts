// Builds the text we embed for semantic search — ONLY from lawful sources:
// the user's own fields, approved/user labels, and transcripts/OCR of authorized uploads.
// Never from oEmbed or embed HTML (which this code never sees).
import { createHash } from "node:crypto";

export interface EmbeddingSource {
  title?: string | null;
  creator_handle?: string | null;
  format?: string | null;
  status?: string | null;
  user_note?: string | null;
  caption?: string | null;
  comments_text?: string | null;
  ai_summary?: string | null;
  labels: { dimension: string; value: string; review_state: string }[];
  transcripts: string[];
  ocr: { position: number; text: string }[];
}

export function buildEmbeddingText(s: EmbeddingSource): string {
  const lines: string[] = [];
  if (s.title) lines.push(`Title: ${s.title}`);
  if (s.creator_handle) lines.push(`Creator: ${s.creator_handle}`);
  if (s.format && s.format !== "unknown") lines.push(`Format: ${s.format}`);
  const approved = s.labels.filter((l) => l.review_state === "approved");
  if (approved.length) lines.push(`Labels: ${approved.map((l) => `${l.dimension.replace(/_/g, " ")}: ${l.value.replace(/_/g, " ")}`).join("; ")}`);
  if (s.user_note) lines.push(`My note: ${s.user_note}`);
  if (s.ai_summary) lines.push(`Summary: ${s.ai_summary}`);
  if (s.caption) lines.push(`Caption: ${s.caption}`);
  if (s.ocr.length) lines.push(`Slides: ${[...s.ocr].sort((a, b) => a.position - b.position).map((o) => `(${o.position + 1}) ${o.text}`).join(" ")}`);
  s.transcripts.forEach((t) => lines.push(`Transcript: ${t}`));
  if (s.comments_text) lines.push(`Comments: ${s.comments_text}`);
  return lines.join("\n").slice(0, 30_000);
}

export function contentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}
