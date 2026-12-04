import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as claude from "@/lib/ai/claude";
import * as gemini from "@/lib/ai/gemini";
import { buildEmbeddingText, contentHash } from "@/lib/embedding-text";
import { PROMPT_VERSION } from "@/lib/env";
import { validateLabel } from "@/lib/taxonomy";
import type { Job, MediaAsset } from "@/lib/types";
import { enqueue, syncEvidence } from "./evidence-sync";

export interface HandlerContext {
  db: SupabaseClient; // service role — every query below is scoped by job.user_id
  job: Job;
  saveCheckpoint: (cp: Record<string, unknown>) => Promise<void>;
  timeLeftMs: () => number;
}

/** Returned when a handler checkpointed and wants to continue in a later run. */
export class Yield extends Error {
  constructor(public delaySeconds: number, message = "yielded") {
    super(message);
  }
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

async function download(db: SupabaseClient, path: string) {
  const { data, error } = await db.storage.from("media").download(path);
  if (error || !data) throw new Error(`Storage download failed for ${path}: ${error?.message}`);
  return data;
}

async function attestedAssets(db: SupabaseClient, job: Job, kinds: string[]) {
  const { data, error } = await db
    .from("media_assets")
    .select("*")
    .eq("user_id", job.user_id)
    .eq("item_id", job.item_id!)
    .in("kind", kinds)
    .not("rights_attested_at", "is", null) // compliance gate: only attested uploads
    .order("position");
  if (error) throw error;
  return (data ?? []) as MediaAsset[];
}

async function saveAiLabels(
  db: SupabaseClient,
  job: Job,
  labels: { dimension: string; value: string; confidence: number; rationale: string }[],
  model: string,
) {
  const rows = labels
    .map((l) => {
      const v = validateLabel(l.dimension, l.value);
      if (!v) return null;
      return {
        user_id: job.user_id,
        item_id: job.item_id,
        dimension: v.dimension,
        value: v.value,
        source: "ai",
        model,
        prompt_version: PROMPT_VERSION,
        confidence: Math.max(0, Math.min(1, l.confidence)),
        rationale: l.rationale?.slice(0, 500),
        review_state: "pending", // AI labels go to the approval queue
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  if (rows.length) {
    // ignoreDuplicates: never overwrite a label the user already set or approved/rejected.
    const { error } = await db.from("labels").upsert(rows, { onConflict: "item_id,dimension,value", ignoreDuplicates: true });
    if (error) throw error;
  }
}

async function refreshDerivedText(db: SupabaseClient, itemId: string) {
  const [{ data: item }, { data: tr }, { data: ocr }] = await Promise.all([
    db.from("items").select("ai_summary").eq("id", itemId).single(),
    db.from("transcripts").select("text, on_screen_text").eq("item_id", itemId),
    db.from("ocr_slides").select("position, text").eq("item_id", itemId).order("position"),
  ]);
  const derived = [
    item?.ai_summary,
    ...(tr ?? []).flatMap((t) => [t.text, t.on_screen_text]),
    ...(ocr ?? []).map((o) => o.text),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 100_000);
  await db.from("items").update({ derived_text: derived }).eq("id", itemId);
}

// ---------------------------------------------------------------------------
// analyze_slides: OCR every uploaded slide IN ORDER, one slide per call, checkpointed.
// ---------------------------------------------------------------------------
async function analyzeSlides(ctx: HandlerContext) {
  const { db, job } = ctx;
  const slides = await attestedAssets(db, job, ["slide", "image", "screenshot"]);
  const done = new Set<number>((job.checkpoint.done_positions as number[]) ?? []);
  for (const slide of slides) {
    if (done.has(slide.position)) continue;
    if (ctx.timeLeftMs() < 20_000) throw new Yield(5, `checkpointed after ${done.size}/${slides.length} slides`);
    if (!IMAGE_TYPES.has(slide.mime_type)) {
      done.add(slide.position);
      continue;
    }
    const blob = await download(db, slide.storage_path);
    const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
    const { data, model } = await claude.ocrSlide({ mediaType: slide.mime_type as "image/png", base64 }, slide.position);
    const { error } = await db.from("ocr_slides").upsert(
      {
        user_id: job.user_id,
        item_id: job.item_id,
        media_asset_id: slide.id,
        position: slide.position,
        text: data.text,
        visual_notes: data.visual_notes,
        source: "ai",
        model,
        prompt_version: PROMPT_VERSION,
      },
      { onConflict: "item_id,position" },
    );
    if (error) throw error;
    done.add(slide.position);
    await ctx.saveCheckpoint({ done_positions: [...done] });
  }
  await refreshDerivedText(db, job.item_id!);
  await syncEvidence(db, job.item_id!);
  await enqueue(db, job.user_id, job.item_id!, ["label_item"]);
}

// ---------------------------------------------------------------------------
// analyze_video: upload → wait ACTIVE → one structured Gemini call. Checkpoints the file name.
// ---------------------------------------------------------------------------
async function analyzeVideo(ctx: HandlerContext) {
  const { db, job } = ctx;
  const videos = await attestedAssets(db, job, ["video", "audio"]);
  const doneIds = new Set<string>((job.checkpoint.done_asset_ids as string[]) ?? []);
  const { data: item } = await db.from("items").select("user_note, format").eq("id", job.item_id!).single();

  for (const v of videos) {
    if (doneIds.has(v.id)) continue;
    let fileName = (job.checkpoint.pending_file as { asset: string; name: string } | undefined)?.asset === v.id
      ? (job.checkpoint.pending_file as { name: string }).name
      : null;
    if (!fileName) {
      const blob = await download(db, v.storage_path);
      const up = await gemini.uploadForAnalysis(blob, v.mime_type, `mise-${v.id}`);
      fileName = up.name;
      job.checkpoint = { ...job.checkpoint, pending_file: { asset: v.id, name: fileName } };
      await ctx.saveCheckpoint(job.checkpoint);
    }
    const ready = await gemini.checkFile(fileName);
    if (!ready) throw new Yield(30, "waiting for Gemini to finish processing the video");

    const { data, model } = await gemini.analyzeVideo(ready, { userNote: item?.user_note, format: item?.format ?? "unknown" });
    await db.from("transcripts").upsert(
      {
        user_id: job.user_id,
        item_id: job.item_id,
        media_asset_id: v.id,
        source: "ai",
        model,
        prompt_version: PROMPT_VERSION,
        language: data.language,
        text: data.transcript,
        segments: data.segments,
        on_screen_text: data.on_screen_text,
      },
      { onConflict: "media_asset_id" },
    );
    await saveAiLabels(db, job, data.labels, model);
    await db.from("items").update({ ai_summary: `${data.summary}\nHook: ${data.hook_first_3s}`, ai_summary_model: model }).eq("id", job.item_id!);
    await gemini.deleteFile(fileName);
    doneIds.add(v.id);
    job.checkpoint = { done_asset_ids: [...doneIds] };
    await ctx.saveCheckpoint(job.checkpoint);
  }
  await refreshDerivedText(db, job.item_id!);
  await syncEvidence(db, job.item_id!);
  await enqueue(db, job.user_id, job.item_id!, ["label_item"]);
}

// ---------------------------------------------------------------------------
// label_item: Claude over lawful evidence only (notes, user-supplied text, OCR, transcripts, slides).
// ---------------------------------------------------------------------------
async function labelItem(ctx: HandlerContext) {
  const { db, job } = ctx;
  const decision = await syncEvidence(db, job.item_id!);
  if (!decision?.allowed.label) return; // nothing lawful to analyze — leave evidence incomplete

  const [{ data: item }, { data: tr }, { data: ocr }, { data: userLabels }] = await Promise.all([
    db.from("items").select("*").eq("id", job.item_id!).single(),
    db.from("transcripts").select("text").eq("item_id", job.item_id!),
    db.from("ocr_slides").select("position, text").eq("item_id", job.item_id!).order("position"),
    db.from("labels").select("dimension, value").eq("item_id", job.item_id!).eq("source", "user"),
  ]);
  if (!item) return;
  const slides = (await attestedAssets(db, job, ["slide", "image", "screenshot"])).filter((s) => IMAGE_TYPES.has(s.mime_type)).slice(0, 10);
  const images = await Promise.all(
    slides.map(async (s) => ({
      mediaType: s.mime_type as "image/png",
      base64: Buffer.from(await (await download(db, s.storage_path)).arrayBuffer()).toString("base64"),
    })),
  );
  const { data, model } = await claude.labelItem({
    title: item.title,
    format: item.format,
    userNote: item.user_note,
    caption: item.caption,
    comments: item.comments_text,
    transcripts: (tr ?? []).map((t) => t.text),
    ocr: ocr ?? [],
    images,
    userLabels: userLabels ?? [],
  });
  await saveAiLabels(db, job, data.labels, model);
  const patch: Record<string, unknown> = { ai_summary: data.summary, ai_summary_model: model };
  if (item.format === "unknown" && data.format !== "unknown") patch.format = data.format;
  await db.from("items").update(patch).eq("id", job.item_id!);
  await refreshDerivedText(db, job.item_id!);
  await enqueue(db, job.user_id, job.item_id!, ["embed_item"]);
}

// ---------------------------------------------------------------------------
// embed_item: Gemini text embedding over lawful text. Skips if content unchanged.
// ---------------------------------------------------------------------------
async function embedItem(ctx: HandlerContext) {
  const { db, job } = ctx;
  const [{ data: item }, { data: labels }, { data: tr }, { data: ocr }] = await Promise.all([
    db.from("items").select("*").eq("id", job.item_id!).single(),
    db.from("labels").select("dimension, value, review_state").eq("item_id", job.item_id!),
    db.from("transcripts").select("text").eq("item_id", job.item_id!),
    db.from("ocr_slides").select("position, text").eq("item_id", job.item_id!),
  ]);
  if (!item) return;
  const text = buildEmbeddingText({ ...item, labels: labels ?? [], transcripts: (tr ?? []).map((t) => t.text), ocr: ocr ?? [] });
  if (!text.trim()) return;
  const hash = contentHash(text);
  const { data: prev } = await db.from("embeddings").select("content_hash").eq("item_id", job.item_id!).eq("kind", "item").maybeSingle();
  if (prev?.content_hash === hash) return;
  const { vector, model } = await gemini.embedText(text, "RETRIEVAL_DOCUMENT");
  const { error } = await db.from("embeddings").upsert(
    { user_id: job.user_id, item_id: job.item_id, kind: "item", model, content_hash: hash, embedding: JSON.stringify(vector) },
    { onConflict: "item_id,kind" },
  );
  if (error) throw error;
}

export const HANDLERS: Record<Job["kind"], { provider: "anthropic" | "gemini"; run: (ctx: HandlerContext) => Promise<void> }> = {
  analyze_slides: { provider: "anthropic", run: analyzeSlides },
  analyze_video: { provider: "gemini", run: analyzeVideo },
  label_item: { provider: "anthropic", run: labelItem },
  embed_item: { provider: "gemini", run: embedItem },
};
