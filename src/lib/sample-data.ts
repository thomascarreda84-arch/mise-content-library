// SAMPLE DATA — fictional items for trying the app. Every item is marked is_sample=true, titled
// "SAMPLE —", has no real Instagram link, and uses invented creator handles (sample_*).
// Remove it any time from Settings → "Remove sample data".

export interface SampleItem {
  key: string;
  title: string;
  creator_handle: string;
  format: "reel" | "carousel" | "single_image" | "video";
  status: "unreviewed" | "borrow" | "test" | "adapt" | "skip";
  user_note: string;
  caption: string;
  days_ago: number;
  labels: [string, string][];
  collection?: string;
}

export const SAMPLE_ITEMS: SampleItem[] = [
  {
    key: "sample-001",
    title: "SAMPLE — Premium mismatch carousel for salons",
    creator_handle: "sample_salon_coach",
    format: "carousel",
    status: "borrow",
    user_note: "Slide 1 shows a $40 haircut next to a luxury interior: 'your prices don't match your brand'. Great hook for salon owners who undercharge.",
    caption: "Sample caption (fictional): If your space says luxury but your menu says discount, clients notice. Save this before your next price review.",
    days_ago: 3,
    labels: [["hook_type", "premium_mismatch"], ["niche", "salons"], ["topic", "pricing"], ["cta", "save"], ["proof_type", "before_after"], ["repeatability", "template"], ["save_intent", "format_reference"], ["format_detail", "carousel_educational"]],
    collection: "SAMPLE — Pricing formats",
  },
  {
    key: "sample-002",
    title: "SAMPLE — 3 mistakes that make your color fade",
    creator_handle: "sample_colorist",
    format: "reel",
    status: "test",
    user_note: "Talking head, text on screen, fast cuts. Mistake #2 is the hook. Comment-keyword CTA for a free care guide.",
    caption: "Sample caption (fictional): Comment FADE and I'll send the aftercare checklist.",
    days_ago: 7,
    labels: [["hook_type", "mistake_callout"], ["format_detail", "talking_head"], ["cta", "comment_keyword"], ["topic", "hair_color_aftercare"], ["lead_intent", "high"], ["effort", "low"]],
  },
  {
    key: "sample-003",
    title: "SAMPLE — Before/after transformation with price reveal",
    creator_handle: "sample_lash_studio",
    format: "reel",
    status: "adapt",
    user_note: "Transformation first, then the price at the end as a pattern interrupt. Could adapt for MIRA consult results.",
    caption: "Sample caption (fictional): Booked out through Friday. Link in bio for the waitlist.",
    days_ago: 12,
    labels: [["hook_type", "result_first"], ["proof_type", "before_after"], ["format_detail", "transformation"], ["cta", "link_in_bio"], ["niche", "lash_artists"], ["aesthetic", "clean_minimal"]],
  },
  {
    key: "sample-004",
    title: "SAMPLE — Myth vs fact carousel: dry shampoo",
    creator_handle: "sample_trichology_notes",
    format: "carousel",
    status: "unreviewed",
    user_note: "Myth/fact split layout, 7 slides, cites a study on the last slide. Good proof pattern.",
    caption: "Sample caption (fictional): Myth: dry shampoo causes hair loss. Fact check inside.",
    days_ago: 18,
    labels: [["hook_type", "myth_bust"], ["proof_type", "data_stat"], ["format_detail", "carousel_educational"], ["topic", "scalp_health"], ["cta", "share"]],
  },
  {
    key: "sample-005",
    title: "SAMPLE — Day in the life of a solo esthetician",
    creator_handle: "sample_skin_studio",
    format: "reel",
    status: "skip",
    user_note: "Pretty but no hook and no CTA. Saving as a counter-example.",
    caption: "Sample caption (fictional): A Tuesday in the studio.",
    days_ago: 25,
    labels: [["format_detail", "day_in_the_life"], ["aesthetic", "lofi_phone"], ["cta", "none"], ["lead_intent", "low"], ["niche", "estheticians"]],
  },
  {
    key: "sample-006",
    title: "SAMPLE — Client testimonial screenshot stack",
    creator_handle: "sample_salon_coach",
    format: "single_image",
    status: "borrow",
    user_note: "DM screenshots stacked as social proof. Simple to recreate with consented client messages.",
    caption: "Sample caption (fictional): What clients said after switching to the new booking flow.",
    days_ago: 30,
    labels: [["proof_type", "testimonial"], ["effort", "low"], ["repeatability", "series"], ["niche", "salons"], ["topic", "client_experience"]],
    collection: "SAMPLE — Pricing formats",
  },
  {
    key: "sample-007",
    title: "SAMPLE — POV: you finally raised your prices",
    creator_handle: "sample_beauty_biz",
    format: "reel",
    status: "test",
    user_note: "POV hook + trending audio + caption doing the teaching. Fits premium-pricing theme.",
    caption: "Sample caption (fictional): POV: you raised your prices and lost the right clients only.",
    days_ago: 40,
    labels: [["hook_type", "pov"], ["topic", "pricing"], ["format_detail", "text_on_screen"], ["cta", "follow"], ["niche", "salons"], ["save_intent", "hook_reference"]],
  },
  {
    key: "sample-008",
    title: "SAMPLE — Step-by-step curl routine tutorial",
    creator_handle: "sample_curl_lab",
    format: "video",
    status: "unreviewed",
    user_note: "Numbered steps with product shots. Long (90s) but high saves according to my notes.",
    caption: "Sample caption (fictional): Save this routine for wash day.",
    days_ago: 55,
    labels: [["format_detail", "tutorial_steps"], ["topic", "curl_care"], ["cta", "save"], ["effort", "medium"], ["save_intent", "tutorial"]],
  },
];
