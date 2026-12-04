// Label taxonomy. Fixed vocabularies keep labels sortable; `topic`, `aesthetic`, `niche` and
// `tag` are open (free text, normalized to snake_case).

export interface Dimension {
  key: string;
  label: string;
  open: boolean;              // open = free text allowed
  values: string[];           // suggested / allowed values
  help: string;
}

export const DIMENSIONS: Dimension[] = [
  { key: "topic", label: "Topic", open: true, values: [], help: "What the post is about (e.g. salon_pricing, curl_care)." },
  { key: "niche", label: "Niche / audience", open: true, values: [], help: "Who it targets (e.g. salons, estheticians, nail_techs)." },
  { key: "aesthetic", label: "Aesthetic", open: true, values: ["editorial", "clean_minimal", "lofi_phone", "luxury", "bold_graphic", "ugc", "studio"], help: "Visual style." },
  { key: "hook_type", label: "Hook type", open: false, values: ["question", "bold_claim", "premium_mismatch", "before_after", "pattern_interrupt", "pov", "listicle", "myth_bust", "storytime", "mistake_callout", "result_first", "controversial_take"], help: "How the first 1–3 seconds / first slide grabs attention." },
  { key: "proof_type", label: "Proof type", open: false, values: ["before_after", "testimonial", "data_stat", "demo", "credential", "ugc", "case_study", "social_proof_numbers", "none"], help: "What makes the claim believable." },
  { key: "cta", label: "CTA", open: false, values: ["save", "share", "comment_keyword", "dm", "link_in_bio", "follow", "book_now", "shop", "none"], help: "What the post asks the viewer to do." },
  { key: "effort", label: "Effort to recreate", open: false, values: ["low", "medium", "high"], help: "Production effort to make your own version." },
  { key: "repeatability", label: "Repeatability", open: false, values: ["one_off", "series", "template"], help: "Can it become a repeatable format?" },
  { key: "lead_intent", label: "Lead intent", open: false, values: ["low", "medium", "high"], help: "How directly it drives inquiries / bookings." },
  { key: "save_intent", label: "Why I saved it", open: false, values: ["format_reference", "hook_reference", "visual_inspiration", "swipe_copy", "tutorial", "competitor_watch", "trend"], help: "Your reason for saving." },
  { key: "format_detail", label: "Format detail", open: false, values: ["talking_head", "voiceover_broll", "text_on_screen", "carousel_educational", "carousel_story", "meme", "green_screen", "tutorial_steps", "transformation", "day_in_the_life", "interview", "slideshow"], help: "The specific content format." },
  { key: "tag", label: "Tag", open: true, values: [], help: "Anything else." },
];

export const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key);
export const STATUSES = ["unreviewed", "borrow", "test", "adapt", "skip"] as const;
export const FORMATS = ["reel", "carousel", "single_image", "video", "other", "unknown"] as const;

export function normalizeValue(v: string): string {
  return v
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/**
 * Validate a proposed label. Closed dimensions only accept known values; unknown values on a
 * closed dimension are re-filed as a free `tag` so nothing the AI says silently pollutes facets.
 */
export function validateLabel(dimension: string, value: string): { dimension: string; value: string } | null {
  const dim = DIMENSIONS.find((d) => d.key === dimension);
  const v = normalizeValue(value);
  if (!dim || !v) return null;
  if (dim.open || dim.values.includes(v)) return { dimension, value: v };
  return { dimension: "tag", value: `${dimension}:${v}`.slice(0, 60) };
}

export function prettyValue(v: string): string {
  return v.replace(/_/g, " ");
}
