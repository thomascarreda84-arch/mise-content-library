import { json, withUser } from "@/lib/api";
import { queryLibrary, type LibraryQuery } from "@/lib/search";

export const POST = withUser(async ({ supabase, user }, req) => {
  const body = (await req.json()) as LibraryQuery;
  return json(await queryLibrary(supabase, user.id, body));
});
