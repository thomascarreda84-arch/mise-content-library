import { errorJson, json, withUser } from "@/lib/api";
import { parseInstagramExport } from "@/lib/ingest/instagram-export";
import { ingestLinks } from "@/lib/ingest/service";

/**
 * Import the user's own Instagram data export (saved_posts.json / .html, saved_collections.json)
 * or any CSV/TXT list of links. This is the only official way to get a Saved list out of Instagram.
 */
export const POST = withUser(async ({ supabase, user }, req) => {
  const form = await req.formData();
  const files = form.getAll("file").filter((f): f is File => f instanceof File);
  if (!files.length) return errorJson("Attach the saved_posts.json or .html file from your Instagram export.");
  const perFile = [];
  let created = 0, duplicates = 0, updated = 0, found = 0;
  for (const file of files) {
    if (file.size > 50 * 1024 * 1024) return errorJson(`${file.name} is over 50 MB`);
    const saves = parseInstagramExport(await file.text());
    found += saves.length;
    const r = await ingestLinks(
      supabase,
      user.id,
      saves.map((s) => ({ url: s.url, savedAt: s.savedAt, creatorHandle: s.creatorHandle, caption: s.caption, collection: s.collection })),
      "export_import",
      { source: "instagram_export", file: file.name },
    );
    created += r.created;
    duplicates += r.duplicates;
    updated += r.updated;
    perFile.push({ file: file.name, found: saves.length, created: r.created, duplicates: r.duplicates, invalid: r.invalid.length });
  }
  return json({ found, created, duplicates, updated, files: perFile });
});
