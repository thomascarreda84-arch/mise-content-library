// The compliance gate. Decides what the AI is allowed to read for an item.
//
// RULES (from Meta's oEmbed terms + the project's research constraint):
//  - Never derive labels / transcripts / embeddings from oEmbed responses or the embed DOM.
//    This module never receives embed data, by design.
//  - Only user-supplied text (notes, captions/comments the user pasted or that came from their
//    own export) and uploaded media the user attested rights to are analyzable.
//  - If there is no authorized media, the item is "incomplete" and the UI asks for a note,
//    tags, or an upload instead of guessing.

import type { EvidenceStatus, ItemFormat, RightsBasis } from "@/lib/types";

export interface EvidenceInput {
  format: ItemFormat;
  user_note: string | null;
  caption: string | null;
  comments_text: string | null;
  assets: { kind: string; rights_attested_at: string | null }[];
  ocrCount: number;
  transcriptCount: number;
}

export interface EvidenceDecision {
  rightsBasis: RightsBasis;
  evidenceStatus: EvidenceStatus;
  attestedImages: number;
  attestedVideos: number;
  hasUserText: boolean;
  /** Which AI jobs may run. */
  allowed: { analyzeSlides: boolean; analyzeVideo: boolean; label: boolean; embed: boolean };
  /** What to ask the user for when evidence is incomplete. */
  prompts: string[];
}

const MIN_NOTE_CHARS = 20;

export function decideEvidence(input: EvidenceInput): EvidenceDecision {
  const attested = input.assets.filter((a) => a.rights_attested_at);
  const attestedImages = attested.filter((a) => ["image", "slide", "screenshot"].includes(a.kind)).length;
  const attestedVideos = attested.filter((a) => ["video", "audio"].includes(a.kind)).length;
  const noteLen = (input.user_note ?? "").trim().length;
  const hasCaption = Boolean(input.caption?.trim());
  const hasComments = Boolean(input.comments_text?.trim());
  const hasUserText = noteLen > 0 || hasCaption || hasComments;
  const substantialText = noteLen >= MIN_NOTE_CHARS || hasCaption || hasComments;

  const rightsBasis: RightsBasis =
    attestedImages + attestedVideos > 0 ? "user_upload" : hasCaption || hasComments ? "user_text" : "link_only";

  let evidenceStatus: EvidenceStatus = "incomplete";
  if (attestedImages + attestedVideos > 0) {
    const slidesDone = attestedImages === 0 || input.ocrCount >= attestedImages;
    const videoDone = attestedVideos === 0 || input.transcriptCount >= attestedVideos;
    evidenceStatus = slidesDone && videoDone ? "complete" : "partial";
    // A carousel represented by only one uploaded image is not the full post.
    if (input.format === "carousel" && attestedImages === 1 && evidenceStatus === "complete") evidenceStatus = "partial";
  } else if (hasCaption || hasComments) {
    evidenceStatus = "partial";
  }

  const prompts: string[] = [];
  if (evidenceStatus === "incomplete") {
    prompts.push("The AI has not seen this post. Add a note about why you saved it, tag it, or upload the slides / video you have rights to.");
  }
  if (input.format === "carousel" && attestedImages < 2) {
    prompts.push("Carousels are judged by every slide, not the cover. Upload all slides in order to get OCR and labels.");
  }
  if (input.format === "reel" && attestedVideos === 0) {
    prompts.push("Upload the video (if you have rights to it) to get a transcript and hook analysis.");
  }

  return {
    rightsBasis,
    evidenceStatus,
    attestedImages,
    attestedVideos,
    hasUserText,
    allowed: {
      analyzeSlides: attestedImages > 0,
      analyzeVideo: attestedVideos > 0,
      label: attestedImages + attestedVideos > 0 || substantialText,
      embed: hasUserText || attestedImages + attestedVideos > 0,
    },
    prompts,
  };
}
