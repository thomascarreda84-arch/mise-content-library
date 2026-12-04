import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "/";
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <h1 className="mb-1 font-serif text-3xl tracking-[0.2em]">MISE</h1>
      <p className="mb-6 text-sm text-muted">Your saved posts, as content research.</p>
      <LoginForm next={next} error={typeof sp.error === "string" ? sp.error : undefined} />
    </div>
  );
}
