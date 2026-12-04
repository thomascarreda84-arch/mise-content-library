import { seedBrief } from "@/lib/ai/claude";
import { errorJson, json, withUser } from "@/lib/api";
import { isClaudeConfigured } from "@/lib/env";

export const GET = withUser(async ({ supabase }) => {
  const { data, error } = await supabase.from("seed_briefs").select("*").order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return json({ briefs: data ?? [] });
});

/** Generate a seed-post brief from selected reference formats + the user's topic/case. */
export const POST = withUser(async ({ supabase, user }, req) => {
  const { item_ids, topic, case_notes, brand_voice } = await req.json();
  if (!Array.isArray(item_ids) || !item_ids.length) return errorJson("Select at least one reference item.");
  if (!topic?.trim()) return errorJson("Tell me your topic.");
  if (!isClaudeConfigured()) return errorJson("ANTHROPIC_API_KEY is not set, so briefs can't be generated yet.", 503);

  const ids = item_ids.slice(0, 8);
  const [{ data: items }, { data: labels }, { data: ocr }, { data: tr }] = await Promise.all([
    supabase.from("items").select("id, title, creator_handle, format, user_note, caption, ai_summary, evidence_status").in("id", ids),
    supabase.from("labels").select("item_id, dimension, value").in("item_id", ids).eq("review_state", "approved"),
    supabase.from("ocr_slides").select("item_id, position, text").in("item_id", ids).order("position"),
    supabase.from("transcripts").select("item_id, text").in("item_id", ids),
  ]);
  // References are built only from lawful fields: user notes/labels, user-supplied captions,
  // and OCR/transcripts of media the user uploaded.
  const references = (items ?? []).map((i, n) => {
    const ls = (labels ?? []).filter((l) => l.item_id === i.id).map((l) => `${l.dimension}=${l.value}`).join(", ");
    const slides = (ocr ?? []).filter((o) => o.item_id === i.id).map((o) => `  slide ${o.position + 1}: ${o.text}`).join("\n");
    const transcript = (tr ?? []).filter((t) => t.item_id === i.id).map((t) => t.text).join("\n").slice(0, 4000);
    return [
      `Reference ${n + 1}: ${i.title ?? "(untitled)"} — format ${i.format}${i.evidence_status === "incomplete" ? " (only my notes/labels, the post itself was not analyzed)" : ""}`,
      ls && `Labels: ${ls}`,
      i.user_note && `My note: ${i.user_note}`,
      i.ai_summary && `Summary: ${i.ai_summary}`,
      i.caption && `Caption: ${i.caption.slice(0, 1500)}`,
      slides && `Slides:\n${slides}`,
      transcript && `Transcript: ${transcript}`,
    ].filter(Boolean).join("\n");
  });

  const { data: brief, model } = await seedBrief({ topic, caseNotes: case_notes ?? "", references, brandVoice: brand_voice });
  const { data, error } = await supabase
    .from("seed_briefs")
    .insert({ user_id: user.id, item_ids: ids, topic, case_notes: case_notes ?? null, brief, model })
    .select("*")
    .single();
  if (error) throw error;
  return json(data);
});
