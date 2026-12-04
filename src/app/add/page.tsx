import { AddView } from "./AddView";

export default async function AddPage({ searchParams }: PageProps<"/add">) {
  const sp = await searchParams;
  return <AddView shared={typeof sp.shared === "string" ? sp.shared : undefined} itemId={typeof sp.item === "string" ? sp.item : undefined} />;
}
