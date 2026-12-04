import { z } from "zod";

export const LabelProposal = z.object({
  dimension: z.string().describe("One of the taxonomy dimension keys"),
  value: z.string().describe("snake_case value; for closed dimensions use one of the listed values"),
  confidence: z.number().describe("0 to 1"),
  rationale: z.string().describe("One short sentence citing the evidence (slide number, transcript line, or note)"),
});

export const SlideOcr = z.object({
  text: z.string().describe("All legible text on the slide, verbatim, in reading order"),
  visual_notes: z.string().describe("Brief description of layout/visual devices (not people's identities)"),
});

export const ItemAnalysis = z.object({
  summary: z.string().describe("2-3 sentence summary of what the post does and why it works, based only on the evidence"),
  format: z.enum(["reel", "carousel", "single_image", "video", "other", "unknown"]),
  labels: z.array(LabelProposal),
  evidence_gaps: z.array(z.string()).describe("What is missing to judge this post confidently"),
});

export const AskQuery = z.object({
  semantic_query: z.string().describe("Rewritten query for semantic search over notes/transcripts/OCR"),
  keywords: z.string().describe("Short keyword string for full-text search; may be empty"),
  formats: z.array(z.enum(["reel", "carousel", "single_image", "video", "other", "unknown"])),
  statuses: z.array(z.enum(["unreviewed", "borrow", "test", "adapt", "skip"])),
  label_filters: z.array(z.object({ dimension: z.string(), values: z.array(z.string()) })),
  creator: z.string().describe("Creator handle if explicitly mentioned, else empty"),
});

export const Rerank = z.object({
  ranked: z.array(z.object({ id: z.string(), relevance: z.number(), why: z.string() })),
});

export const SeedBrief = z.object({
  working_title: z.string(),
  format_name: z.string(),
  why_the_format_works: z.string(),
  structure: z.array(z.object({ beat: z.string(), purpose: z.string(), draft: z.string() })),
  hook_options: z.array(z.string()),
  caption_draft: z.string(),
  cta: z.string(),
  proof_needed: z.array(z.string()),
  production_checklist: z.array(z.string()),
  originality_guardrails: z.array(z.string()).describe("How this differs from the reference posts; never copy their wording"),
  agent_handoff_prompt: z.string().describe("A self-contained prompt an AI agent could use to produce the final asset"),
});

export const VideoAnalysis = z.object({
  language: z.string(),
  transcript: z.string(),
  segments: z.array(z.object({ start_s: z.number(), end_s: z.number(), text: z.string() })),
  on_screen_text: z.string(),
  summary: z.string(),
  hook_first_3s: z.string(),
  format: z.enum(["reel", "carousel", "single_image", "video", "other", "unknown"]),
  labels: z.array(LabelProposal),
});

export type TItemAnalysis = z.infer<typeof ItemAnalysis>;
export type TVideoAnalysis = z.infer<typeof VideoAnalysis>;
export type TAskQuery = z.infer<typeof AskQuery>;
export type TSeedBrief = z.infer<typeof SeedBrief>;
