# MISE setup guide (plain-language)

This gets MISE running for you in about 30–45 minutes. You don't need to write code. You will copy a few
values between websites and paste a few commands.

**What you'll set up**

| Piece | What it does | Cost to start |
|---|---|---|
| Supabase | Database, sign-in, private file storage | Free tier |
| Vercel | Hosts the web app | Free (Hobby) tier |
| Anthropic (Claude) API | Reads carousel slides, suggests labels, powers "Ask", writes seed briefs | Pay per use |
| Google Gemini API | Watches videos you upload, powers meaning-based search | Free tier, then pay per use |

The library works without the two AI keys. You can paste links, import, tag, filter and watch.
AI features switch on as soon as you add the keys.

---

## 1. Create the Supabase project

1. Go to <https://supabase.com>, sign in, and click **New project**. Pick a strong database password and save it in your password manager.
2. When it's ready, open **Project Settings → API** and copy three values into a note:
   - **Project URL** → this becomes `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / publishable key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role / secret key** → `SUPABASE_SERVICE_ROLE_KEY` (**secret: never share it or put it in the browser**)

## 2. Create the database tables (run the migration)

Pick **one** option.

**Option A, no install (easiest):**
1. In Supabase open **SQL Editor → New query**.
2. Open `supabase/migrations/20261204000001_init.sql` from this repo, copy the whole file, paste it, click **Run**.
3. You should see "Success. No rows returned".
4. Click **New query** again and do the same with `supabase/migrations/20261204000002_search_simple_config.sql`
   (it improves search on creator handles). Run the two files in this order.

**Option B, with the Supabase CLI (from a terminal in the repo folder):**
```bash
npm install
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF     # the part before .supabase.co in your URL
npx supabase db push
```

**Check it worked:** In **Table Editor** you should see `items`, `labels`, `jobs`, `embeddings`, `collections` and more,
and in **Storage** a private bucket called `media`.

## 3. Configure sign-in

1. **Authentication → URL Configuration**:
   - **Site URL**: your app URL (e.g. `https://mise-yourname.vercel.app`; use `http://localhost:3000` while testing locally).
   - **Redirect URLs**: add `https://YOUR-APP-URL/auth/callback` and `http://localhost:3000/auth/callback`.
2. **Authentication → Providers → Email**: keep it on. Magic links and passwords both work.
3. Optional but recommended before inviting anyone: set up custom SMTP (Authentication → Emails). Supabase's built-in email is rate-limited to a few emails per hour.

> The **first account that signs up becomes the admin** (can open `/admin`). Everyone after is a normal member.
> Each member only ever sees their own library (enforced in the database by row-level security).

## 4. Get the AI keys (optional, recommended)

- **Claude:** <https://console.anthropic.com> → API Keys → Create key → `ANTHROPIC_API_KEY`. Add a monthly spend limit under Billing.
- **Gemini:** <https://aistudio.google.com> → Get API key → `GEMINI_API_KEY`.

Default models (change them in env vars any time, no code change):

| Variable | Default | Used for |
|---|---|---|
| `CLAUDE_MODEL` | `claude-opus-5-5` | slide OCR, labels, seed briefs |
| `CLAUDE_FAST_MODEL` | `claude-sonnet-5-5` | turning your Ask question into filters, reranking results |
| `GEMINI_MODEL` | `gemini-3.8-flash` | watching videos you uploaded (transcript, on-screen text, labels) |
| `GEMINI_EMBED_MODEL` | `gemini-embedding-001` | meaning-based search (1536-dimension vectors) |

Model IDs were checked against Anthropic's and Google's docs on 2026-12-04. Claude calls have Anthropic's
server-side refusal fallback switched on (`fallbacks: "default"`), so a declined request is retried on a fallback model automatically.

## 5. Run it on your computer (optional)

Needs Node.js 20.9+ (<https://nodejs.org>).
```bash
npm install
cp .env.example .env.local        # then open .env.local and paste your values
npm run dev
```
Open <http://localhost:3000>, sign up, then go to **Settings → Load sample data** to try it.

## 6. Deploy to Vercel

1. Push this repo to GitHub (already done if you're reading this there).
2. <https://vercel.com> → **Add New → Project** → import `mise-content-library`.
3. Before clicking Deploy, open **Environment Variables** and add every variable from `.env.example`
   with your real values. Set `NEXT_PUBLIC_SITE_URL` to your Vercel URL. Generate `CRON_SECRET` with
   `openssl rand -hex 32` (or any long random password).
4. Deploy. Then update Supabase's Site URL / Redirect URLs (step 3) to the real Vercel URL.

## 7. Turn on the AI job queue (so analysis runs by itself)

AI work (OCR, transcripts, labels, embeddings) goes into a queue. Something has to "tick" the queue.

- **Manual:** as admin, open `/admin` → **Run queue now**. Fine for a personal library.
- **Automatic, free (recommended):** let Supabase call your app every minute. In Supabase:
  1. **Database → Extensions**: enable `pg_cron` and `pg_net`.
  2. **SQL Editor**: open `supabase/cron.example.sql`, replace `YOUR-APP-URL` and `YOUR-CRON-SECRET`, run it.
- **Vercel Cron:** Vercel's free plan only allows a daily cron. On Pro you can add a per-minute cron hitting `GET /api/jobs/run`.

Rate limits: if Claude or Gemini answers "too many requests", the worker **stops**, pauses that provider
(visible on `/admin`) and resumes automatically later. Every job saves checkpoints (e.g. "slides 1–6 done"),
so nothing finished is redone.

## 8. Verify everything works (5-minute checklist)

1. Sign in → you land on the Library.
2. **Settings → Load sample data** → 8 cards marked **SAMPLE** appear.
3. Library → **Filters** → Hook type → `premium mismatch` → exactly 1 card.
4. Search box, **Keyword** mode: `pricing` → sample pricing cards appear.
5. **Add → Paste links**: paste a public Instagram reel link → open it → the official Instagram player loads inside MISE.
6. Paste the same link again → it says "already in library 1" (dedupe works).
7. **Add → Import Instagram export** with your `saved_posts.json` → it reports how many saves it found.
8. With AI keys: **Add → Upload media** → choose 3+ carousel slide images, tick the rights box → Upload →
   `/admin` → **Run queue now** (twice: OCR first, then labels) → the item shows slide text and AI labels waiting
   on **Review AI labels**.
9. With AI keys: Ask mode: `show premium mismatch carousel formats for salons` → the sample salon carousel ranks first.
10. Select 2 cards → **Make a seed post from these** → enter a topic → Generate → a brief appears.
11. **Settings → Download CSV** opens in Excel/Sheets.
12. **Settings → Remove sample data** → sample cards disappear.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Redirected to `/setup` | Supabase env vars missing. Add them and redeploy/restart. |
| "Email rate limit exceeded" | Supabase's built-in email sends only ~2 per hour. Wait an hour, or set up custom SMTP (Authentication → Emails). Once signed in, add a password in **Settings → Sign-in password** so other devices don't need an email. |
| Email link fails on a phone | Links only work in the browser that requested them. Sign in with a password (Settings → Sign-in password), or, with custom SMTP set up, change the Magic Link template link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`. |
| Magic link opens an error page | Add `/auth/callback` to Supabase Redirect URLs (step 3). |
| Embed shows "didn't load" | The post is private, deleted, has embeds off, or an ad-blocker blocks instagram.com. Mark it unavailable to keep it as a tombstone. |
| Jobs stuck in "queued" | Nothing is ticking the queue (step 7), or a provider is paused (see `/admin`). |
| Job failed "ANTHROPIC_API_KEY is not set" | Add the key, then `/admin` → Retry. |
| "Embedding has N dims" error | `EMBEDDING_DIMENSIONS` must be 1536 to match the database. |
