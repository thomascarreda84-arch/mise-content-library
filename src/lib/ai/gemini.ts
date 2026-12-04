import "server-only";
import { ApiError, createPartFromUri, FileState, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/lib/env";
import { DIMENSIONS } from "@/lib/taxonomy";
import { ProviderNotConfiguredError, ProviderRateLimitError } from "./errors";
import { VideoAnalysis } from "./schemas";

let _ai: GoogleGenAI | null = null;
function ai() {
  if (!env.geminiApiKey) throw new ProviderNotConfiguredError("gemini");
  _ai ??= new GoogleGenAI({ apiKey: env.geminiApiKey });
  return _ai;
}

function rethrow(e: unknown): never {
  if (e instanceof ApiError && (e.status === 429 || e.status === 503)) {
    throw new ProviderRateLimitError("gemini", e.status === 429 ? 60 : 120, `Gemini ${e.status}: ${e.message}`);
  }
  throw e;
}

/**
 * Step 1 of video analysis: upload a USER-UPLOADED file (bytes from our private Supabase bucket)
 * to the Gemini Files API. Returns the Gemini file name so the worker can checkpoint it.
 */
export async function uploadForAnalysis(bytes: Blob, mimeType: string, displayName: string) {
  try {
    const f = await ai().files.upload({ file: bytes, config: { mimeType, displayName } });
    return { name: f.name!, uri: f.uri!, state: f.state };
  } catch (e) {
    rethrow(e);
  }
}

/** Step 2: poll until ACTIVE. Returns null while still processing (worker retries later). */
export async function checkFile(name: string) {
  try {
    const f = await ai().files.get({ name });
    if (f.state === FileState.FAILED) throw new Error(`Gemini could not process file ${name}`);
    return f.state === FileState.ACTIVE ? { uri: f.uri!, mimeType: f.mimeType! } : null;
  } catch (e) {
    rethrow(e);
  }
}

/** Step 3: one structured call → transcript + on-screen text + summary + labels. */
export async function analyzeVideo(file: { uri: string; mimeType: string }, context: { userNote?: string | null; format: string }) {
  const taxonomy = DIMENSIONS.map((d) => `${d.key}: ${d.values.join(", ") || "free snake_case"}`).join("\n");
  try {
    const res = await ai().models.generateContent({
      model: env.geminiModel,
      contents: [
        createPartFromUri(file.uri, file.mimeType),
        {
          text: `This video was uploaded by the library owner, who attested they have the right to analyze it.
Produce: a verbatim transcript with timestamped segments, all on-screen text, a 2-3 sentence summary of the format and why it works, the hook in the first 3 seconds, and labels using this taxonomy (max 2 per dimension, confidence 0-1, a one-line rationale citing a timestamp):
${taxonomy}
Do not identify real people. Declared format: ${context.format}. Owner's note: ${context.userNote ?? "(none)"}`,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(VideoAnalysis),
        temperature: 0.2,
      },
    });
    const text = res.text;
    if (!text) throw new Error("Gemini returned an empty response");
    return { data: VideoAnalysis.parse(JSON.parse(text)), model: env.geminiModel };
  } catch (e) {
    rethrow(e);
  }
}

export async function deleteFile(name: string) {
  try {
    await ai().files.delete({ name });
  } catch {
    // Files expire on their own after 48h; ignore.
  }
}

function l2normalize(v: number[]) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

/** Text embedding for semantic search. Truncated dimensions are re-normalized for cosine search. */
export async function embedText(text: string, taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  try {
    const res = await ai().models.embedContent({
      model: env.geminiEmbedModel,
      contents: text.slice(0, 30_000),
      config: { outputDimensionality: env.embeddingDimensions, taskType },
    });
    const values = res.embeddings?.[0]?.values;
    if (!values?.length) throw new Error("Gemini returned no embedding");
    if (values.length !== env.embeddingDimensions) {
      throw new Error(`Embedding has ${values.length} dims; database expects ${env.embeddingDimensions}`);
    }
    return { vector: l2normalize(values), model: env.geminiEmbedModel };
  } catch (e) {
    rethrow(e);
  }
}
