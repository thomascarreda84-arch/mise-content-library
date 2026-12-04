import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env, PROMPT_VERSION } from "@/lib/env";
import { DIMENSIONS } from "@/lib/taxonomy";
import { ProviderNotConfiguredError, ProviderRateLimitError, ProviderRefusalError } from "./errors";
import { AskQuery, ItemAnalysis, Rerank, SeedBrief, SlideOcr } from "./schemas";

let _client: Anthropic | null = null;
function client() {
  if (!env.anthropicApiKey) throw new ProviderNotConfiguredError("anthropic");
  _client ??= new Anthropic({ apiKey: env.anthropicApiKey });
  return _client;
}

const SYSTEM_RULES = `You are the analyst inside MISE, a private content-research library.
Hard rules:
- Use ONLY the evidence provided in this request (the user's notes, captions/comments the user supplied, transcripts and slide images/OCR from media the user uploaded). Never invent what a post says or shows.
- If evidence is thin, say so in evidence_gaps and lower confidence. Never guess a carousel from its cover alone.
- Do not identify real people in images. Describe formats and techniques, not individuals.`;

type ImageInput = { mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; base64: string };

/**
 * Structured call with server-side refusal fallbacks enabled ("default" routing).
 * Returns the parsed object or throws a typed error the worker understands.
 */
async function structured<T extends z.ZodType>(opts: {
  model: string;
  schema: T;
  system: string;
  content: Anthropic.Beta.Messages.BetaContentBlockParam[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
}): Promise<{ data: z.infer<T>; model: string }> {
  try {
    const res = await client().beta.messages.parse({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.content }],
    });
    if (res.stop_reason === "refusal") {
      throw new ProviderRefusalError(`Claude declined (${res.stop_details?.category ?? "unspecified"})`);
    }
    if (res.stop_reason === "max_tokens") throw new Error("Claude response hit max_tokens");
    if (!res.parsed_output) throw new Error("Claude returned no parsable output");
    return { data: res.parsed_output as z.infer<T>, model: res.model };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      const ra = Number(e.headers?.get?.("retry-after") ?? 60);
      throw new ProviderRateLimitError("anthropic", Number.isFinite(ra) ? ra : 60);
    }
    if (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 503)) {
      throw new ProviderRateLimitError("anthropic", 120, `Claude overloaded (${e.status})`);
    }
    throw e;
  }
}

function taxonomyText() {
  return DIMENSIONS.map(
    (d) => `- ${d.key}${d.open ? " (open: any snake_case value)" : ""}: ${d.values.join(", ") || "free text"} — ${d.help}`,
  ).join("\n");
}

/** OCR + visual notes for ONE carousel slide the user uploaded. */
export async function ocrSlide(image: ImageInput, position: number) {
  return structured({
    model: env.claudeModel,
    schema: SlideOcr,
    system: SYSTEM_RULES,
    effort: "low",
    maxTokens: 4000,
    content: [
      { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } },
      { type: "text", text: `This is slide ${position + 1} of a carousel the user uploaded. Transcribe all legible text verbatim and note the visual devices used.` },
    ],
  });
}

export interface LabelEvidence {
  title?: string | null;
  format: string;
  userNote?: string | null;
  caption?: string | null;
  comments?: string | null;
  transcripts: string[];
  ocr: { position: number; text: string }[];
  images: ImageInput[]; // up to ~10 slides, in order
  userLabels: { dimension: string; value: string }[];
}

/** Label an item from lawful evidence only. */
export async function labelItem(ev: LabelEvidence) {
  const parts: string[] = [];
  parts.push(`Declared format: ${ev.format}`);
  if (ev.title) parts.push(`User's title: ${ev.title}`);
  if (ev.userNote) parts.push(`User's note: ${ev.userNote}`);
  if (ev.caption) parts.push(`Caption (supplied by user):\n${ev.caption}`);
  if (ev.comments) parts.push(`Comments (supplied by user):\n${ev.comments}`);
  ev.transcripts.forEach((t, i) => parts.push(`Transcript ${i + 1} (from user-uploaded video):\n${t}`));
  if (ev.ocr.length) parts.push(`Slide OCR in order:\n${ev.ocr.map((o) => `[slide ${o.position + 1}] ${o.text}`).join("\n")}`);
  if (ev.userLabels.length) parts.push(`Labels the user already set (treat as ground truth, do not repeat):\n${ev.userLabels.map((l) => `${l.dimension}=${l.value}`).join(", ")}`);

  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = ev.images.map((img) => ({
    type: "image" as const,
    source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 },
  }));
  content.push({
    type: "text",
    text: `Label this saved post for a content-research library.\n\nTaxonomy:\n${taxonomyText()}\n\nEvidence:\n${parts.join("\n\n")}\n\nReturn at most 2 values per dimension, only where the evidence supports it.`,
  });
  return structured({ model: env.claudeModel, schema: ItemAnalysis, system: SYSTEM_RULES, content, effort: "medium" });
}

/** Turn a natural-language ask into filters + a semantic query. */
export async function parseAsk(question: string, knownCreators: string[]) {
  return structured({
    model: env.claudeFastModel,
    schema: AskQuery,
    system: "You translate a founder's natural-language request into structured search filters for her content library. Only add a filter when the request clearly implies it; otherwise leave arrays empty.",
    effort: "low",
    maxTokens: 2000,
    content: [
      {
        type: "text",
        text: `Taxonomy:\n${taxonomyText()}\n\nKnown creators: ${knownCreators.slice(0, 200).join(", ") || "none"}\n\nRequest: ${question}`,
      },
    ],
  });
}

/** Rerank the top candidates (text cards built only from lawful fields). */
export async function rerank(question: string, candidates: { id: string; card: string }[]) {
  return structured({
    model: env.claudeFastModel,
    schema: Rerank,
    system: "Rank library items by how well they answer the request. Judge only from the cards. Items whose card says EVIDENCE INCOMPLETE can still match on the user's own notes/labels but must not be credited with content you cannot see.",
    effort: "low",
    maxTokens: 4000,
    content: [
      {
        type: "text",
        text: `Request: ${question}\n\nCandidates:\n${candidates.map((c) => `<item id="${c.id}">\n${c.card}\n</item>`).join("\n")}\n\nReturn every candidate id once, most relevant first, with a one-line reason.`,
      },
    ],
  });
}

export async function seedBrief(input: { topic: string; caseNotes: string; references: string[]; brandVoice?: string }) {
  return structured({
    model: env.claudeModel,
    schema: SeedBrief,
    system: `${SYSTEM_RULES}\nYou turn proven content FORMATS into an original seed-post brief. Borrow structure and technique, never wording, visuals, or identity of the reference creators.`,
    effort: "high",
    content: [
      {
        type: "text",
        text: `Reference formats (from my library, labels + my notes + lawful transcripts/OCR):\n${input.references.join("\n\n---\n\n")}\n\nMy topic: ${input.topic}\nMy case / offer / proof I have: ${input.caseNotes || "(none given)"}\n${input.brandVoice ? `Brand voice: ${input.brandVoice}` : ""}\n\nWrite a seed-post brief I can produce this week.`,
      },
    ],
  });
}

export const CLAUDE_PROMPT_VERSION = PROMPT_VERSION;
