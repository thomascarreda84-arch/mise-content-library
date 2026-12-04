import { notFound } from "next/navigation";
import { LibraryView } from "@/components/library/LibraryView";
import { createClient } from "@/lib/supabase/server";

export default async function CollectionPage({ params }: PageProps<"/collections/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("collections").select("id, name, kind, description").eq("id", id).single();
  if (!data) notFound();
  return <LibraryView collectionId={data.id} title={`${data.kind === "project" ? "Project" : "Collection"}: ${data.name}`} />;
}
