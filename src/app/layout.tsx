import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { SwRegister } from "@/components/SwRegister";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MISE — Content Library",
  description: "Your saved posts, reels and carousels as searchable content research.",
  applicationName: "MISE",
  appleWebApp: { capable: true, title: "MISE", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#faf8f5" };

const NAV = [
  ["/", "Library"],
  ["/quick", "Quick add"],
  ["/add", "Add"],
  ["/collections", "Collections"],
  ["/seed", "Seed post"],
  ["/review", "Review AI labels"],
  ["/settings", "Settings"],
] as const;

async function getSession() {
  if (!isSupabaseConfigured()) return { email: null, admin: false };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { email: null, admin: false };
  const { data: p } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  return { email: data.user.email ?? null, admin: p?.role === "admin" };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { email, admin } = await getSession();
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-background/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-4 overflow-x-auto px-4 py-3">
            <Link href="/" className="font-serif text-xl tracking-[0.2em]">MISE</Link>
            {email && (
              <nav className="flex gap-1 text-sm">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="whitespace-nowrap rounded-full px-3 py-1 hover:bg-stone-200/60">{label}</Link>
                ))}
                {admin && <Link href="/admin" className="whitespace-nowrap rounded-full px-3 py-1 hover:bg-stone-200/60">Admin</Link>}
              </nav>
            )}
            <div className="ml-auto flex items-center gap-2 text-xs text-muted">
              {email ? (
                <>
                  <span className="hidden sm:inline">{email}</span>
                  <form action="/auth/signout" method="post"><button className="btn">Sign out</button></form>
                </>
              ) : null}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
        <SwRegister />
      </body>
    </html>
  );
}
