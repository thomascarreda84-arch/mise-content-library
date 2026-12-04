import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { SettingsActions } from "./SettingsActions";
import { PasswordForm } from "./PasswordForm";


export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("ingest_token, role").eq("id", auth.user!.id).single();
  const { count: samples } = await supabase.from("items").select("id", { count: "exact", head: true }).eq("is_sample", true);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-serif text-2xl">Settings</h1>

      <section className="card space-y-2 p-5 text-sm">
        <div className="label-sm">Sign-in password</div>
        <p className="text-muted">Signed in as {auth.user!.email}. Set a password so you can sign in on your phone or another browser without waiting for an email link.</p>
        <PasswordForm />
      </section>

      <section className="card space-y-2 p-5 text-sm">
        <div className="label-sm">Export</div>
        <p className="text-muted">Download your whole library: notes, labels, collections, evidence status.</p>
        <div className="flex gap-2">
          <a className="btn" href="/api/export?format=csv">Download CSV</a>
          <a className="btn" href="/api/export?format=json">Download JSON</a>
        </div>
      </section>

      <section className="card space-y-2 p-5 text-sm">
        <div className="label-sm">Sample data</div>
        <p className="text-muted">Loads 8 fictional SAMPLE items (no real Instagram posts) so you can try filters, Ask search and the seed generator. You currently have {samples ?? 0}.</p>
        <SettingsActions />
      </section>

      <section className="card space-y-2 p-5 text-sm">
        <div className="label-sm">Text / email / share-it-in (coming next)</div>
        <p className="text-muted">
          Your personal ingest token routes texts, emails and share-sheet posts to your library once those channels are switched on
          ({env.ingestWebhooksEnabled ? "enabled on this server" : "currently a stub on this server"}). Keep it secret.
        </p>
        <code className="block break-all rounded bg-stone-100 p-2 text-xs">{profile?.ingest_token}</code>
        <p className="text-xs text-muted">On Android/desktop Chrome, install MISE (browser menu → Install app) and it appears in the share sheet now. iPhone users: paste links for now; a native share extension is planned.</p>
      </section>

      <section className="card space-y-2 p-5 text-sm">
        <div className="label-sm">How MISE handles Instagram content</div>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Posts play through Instagram&apos;s official embed, only for display. MISE never reads, stores or analyzes anything from the embed.</li>
          <li>Your Saved list comes from your own Instagram data export, since Instagram has no API for saves.</li>
          <li>AI only analyzes your notes, text you supply, and media you upload and confirm you have rights to.</li>
          <li>No scraping, no logging in as you, no downloading other people&apos;s content.</li>
          <li>When a post goes private or is deleted, it becomes a tombstone that keeps your notes and labels.</li>
        </ul>
      </section>
    </div>
  );
}
