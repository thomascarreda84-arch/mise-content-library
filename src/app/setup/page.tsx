export default function SetupPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="font-serif text-3xl">Finish setting up MISE</h1>
      <p className="text-muted">The app can&apos;t reach your database yet. Add these to <code>.env.local</code> (or your Vercel project settings), then restart:</p>
      <pre className="card overflow-x-auto p-4 text-sm">{`NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...`}</pre>
      <p className="text-sm text-muted">Step-by-step instructions are in <code>docs/SETUP.md</code> in the repository.</p>
    </div>
  );
}
