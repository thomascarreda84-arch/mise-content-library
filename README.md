# MISE Content Library

Turn your saved Instagram posts, reels and carousels into sortable, AI-searchable content research, then
turn proven formats into your own seed posts.

**Stack:** Next.js 16 (PWA) · Supabase (Postgres + pgvector + Auth + Storage, row-level security) · Claude · Gemini

## What's in this MVP

- **Ingest:** paste links (one or many), import your Instagram *Saved* export (JSON/HTML + saved collections),
  upload screenshots / carousel slides / video. Dedupe per user + shortcode. Android/desktop share-sheet via PWA.
- **Library:** grid, list, and swipe-to-triage (borrow / test / adapt / skip). Sort by saved date, added date, creator,
  rating. Filter by format, status, platform, evidence, creator, date range and every label dimension (topic, niche,
  aesthetic, hook type, proof type, CTA, effort, repeatability, lead intent, save intent, format detail).
- **Ask:** natural-language search ("show premium mismatch carousel formats for salons") = Claude query parsing +
  hybrid full-text/vector search (RRF) + Claude rerank with reasons.
- **Detail view:** official Instagram/TikTok embed, ordered slide viewer for your uploads with per-slide OCR,
  timestamped transcript, caption, comments, notes, labels (manual + AI with approve/reject), collections, tombstones.
- **AI pipeline (authorized material only):** Claude OCRs every uploaded slide and labels items; Gemini transcribes
  and labels uploaded video; Gemini embeddings for semantic search. DB-backed queue with checkpoints and rate-limit stops.
- **Seed-post generator:** pick reference formats + your topic/case → original brief with hooks, beat-by-beat
  structure, caption, CTA, proof checklist, originality guardrails and an agent hand-off prompt.
- **Admin:** job dashboard (retry/cancel, provider pause/resume, run queue), approval queue, CSV/JSON export.
- **Phase 2 stubs:** `/api/ingest/{email,sms,share}` webhooks (disabled until signature verification is added).

## Start here

- **Setup (plain language):** [docs/SETUP.md](docs/SETUP.md)
- **How it works:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Instagram rules and how MISE follows them:** [docs/COMPLIANCE.md](docs/COMPLIANCE.md)

## Commands

```bash
npm install
cp .env.example .env.local   # fill in values, never commit this file
npm run dev                  # http://localhost:3000
npm test                     # unit tests (URL parsing, export import, compliance gate, CSV, taxonomy)
npm run typecheck
npm run lint
npm run build
npm run verify:db            # migration + RLS tests on a local Postgres with pgvector (see script header)
```

## Sample data

Settings → **Load sample data** adds 8 fictional items, all titled "SAMPLE —", flagged `is_sample`, with no real
Instagram links and invented `sample_*` creators. **Remove sample data** deletes them.

## Not built yet (next phases)

Live email/SMS ingest (needs provider signature checks, phone binding, STOP handling), native iOS share extension
(Expo), scheduled export re-import diffing, professional-account API import of your own posts.
