import { SeedView } from "./SeedView";

export default async function SeedPage({ searchParams }: PageProps<"/seed">) {
  const sp = await searchParams;
  const ids = typeof sp.items === "string" ? sp.items.split(",").filter(Boolean) : [];
  return <SeedView initialIds={ids} />;
}
