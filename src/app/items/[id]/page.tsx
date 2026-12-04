import { notFound } from "next/navigation";
import { decideEvidence } from "@/lib/evidence";
import { createClient } from "@/lib/supabase/server";
import type { Item, Label, MediaAsset } from "@/lib/types";
import { ItemDetail } from "./ItemDetail";

export default async function ItemPage({ params }: PageProps<"/items/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: item } = await supabase.from("items").select("*").eq("id", id).single();
  if (!item) notFound();

  const [{ data: assets }, { data: transcripts }, { data: ocr }, { data: labels }, { data: collections }, { data: memberships }, { data: jobs }] =
    await Promise.all([
      supabase.from("media_assets").select("*").eq("item_id", id).order("position"),
      supabase.from("transcripts").select("*").eq("item_id", id).order("created_at"),
      supabase.from("ocr_slides").select("*").eq("item_id", id).order("position"),
      supabase.from("labels").select("*").eq("item_id", id).order("dimension"),
      supabase.from("collections").select("id, name, kind").order("name"),
      supabase.from("collection_items").select("collection_id").eq("item_id", id),
      supabase.from("jobs").select("id, kind, status, last_error, attempts, updated_at").eq("item_id", id).order("created_at", { ascending: false }).limit(10),
    ]);

  const paths = (assets ?? []).map((a) => a.storage_path);
  const { data: signed } = paths.length ? await supabase.storage.from("media").createSignedUrls(paths, 3600) : { data: [] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const decision = decideEvidence({
    format: item.format,
    user_note: item.user_note,
    caption: item.caption,
    comments_text: item.comments_text,
    assets: assets ?? [],
    ocrCount: ocr?.length ?? 0,
    transcriptCount: (transcripts ?? []).filter((t) => t.media_asset_id).length,
  });

  return (
    <ItemDetail
      item={item as Item}
      assets={((assets ?? []) as MediaAsset[]).map((a) => ({ ...a, url: urlByPath.get(a.storage_path) ?? null }))}
      transcripts={transcripts ?? []}
      ocr={ocr ?? []}
      labels={(labels ?? []) as Label[]}
      collections={collections ?? []}
      memberIds={(memberships ?? []).map((m) => m.collection_id)}
      jobs={jobs ?? []}
      prompts={decision.prompts}
    />
  );
}
