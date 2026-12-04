export type Platform = "instagram" | "tiktok" | "other" | "upload";
export type ItemFormat = "reel" | "carousel" | "single_image" | "video" | "other" | "unknown";
export type ItemStatus = "unreviewed" | "borrow" | "test" | "adapt" | "skip";
export type RightsBasis = "link_only" | "user_text" | "user_upload" | "own_api" | "licensed";
export type EvidenceStatus = "complete" | "partial" | "incomplete";
export type Availability = "unknown" | "embed_ok" | "embed_unavailable";
export type IngestVia =
  | "paste" | "export_import" | "upload" | "share_target" | "email" | "sms" | "api" | "sample";

export interface Item {
  id: string;
  user_id: string;
  platform: Platform;
  source_url: string | null;
  shortcode: string | null;
  media_kind_from_url: "reel" | "post" | "tv" | "video" | "unknown";
  format: ItemFormat;
  title: string | null;
  creator_handle: string | null;
  caption: string | null;
  comments_text: string | null;
  user_note: string | null;
  status: ItemStatus;
  rating: number | null;
  watched_at: string | null;
  saved_at: string | null;
  ingested_via: IngestVia;
  provenance: Record<string, unknown>;
  rights_basis: RightsBasis;
  evidence_status: EvidenceStatus;
  availability: Availability;
  availability_checked_at: string | null;
  tombstoned_at: string | null;
  tombstone_reason: string | null;
  ai_summary: string | null;
  ai_summary_model: string | null;
  derived_text: string | null;
  label_text: string | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface Label {
  id: string;
  item_id: string;
  user_id: string;
  dimension: string;
  value: string;
  source: "user" | "ai";
  model: string | null;
  prompt_version: string | null;
  confidence: number | null;
  rationale: string | null;
  review_state: "approved" | "pending" | "rejected";
  created_at: string;
}

export interface MediaAsset {
  id: string;
  item_id: string;
  user_id: string;
  kind: "image" | "slide" | "video" | "audio" | "screenshot";
  storage_path: string;
  mime_type: string;
  position: number;
  bytes: number | null;
  rights_basis: string;
  rights_attested_at: string | null;
}

export interface Job {
  id: string;
  user_id: string;
  item_id: string | null;
  kind: "analyze_slides" | "analyze_video" | "label_item" | "embed_item";
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  priority: number;
  attempts: number;
  max_attempts: number;
  checkpoint: Record<string, unknown>;
  last_error: string | null;
  run_after: string;
  locked_at: string | null;
  locked_by: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface LibraryFilters {
  platform?: string[];
  format?: string[];
  status?: string[];
  creator?: string;
  labels?: Record<string, string[]>;
  collectionId?: string;
  evidence?: string[];
  availability?: string[];
  savedFrom?: string;
  savedTo?: string;
  includeTombstoned?: boolean;
}

export type SortKey = "saved_desc" | "saved_asc" | "created_desc" | "creator_asc" | "rating_desc" | "relevance";
