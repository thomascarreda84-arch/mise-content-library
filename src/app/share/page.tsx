import { redirect } from "next/navigation";

/** PWA share_target receiver (Android / desktop Chrome). Forwards to /add with the shared text. */
export default async function SharePage({ searchParams }: PageProps<"/share">) {
  const sp = await searchParams;
  const text = [sp.url, sp.text, sp.title].filter((v) => typeof v === "string").join(" ");
  redirect(`/add?shared=${encodeURIComponent(text)}`);
}
