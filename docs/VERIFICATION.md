# Verification evidence (2026-12-04)

| Check | Command | Result |
|---|---|---|
| Unit tests | `npm test` | **23/23 pass** (URL parsing + dedupe keys, Instagram export JSON/HTML/collections, compliance gate, taxonomy, CSV injection guard, embedding text) |
| Type check | `npm run typecheck` | **0 errors** |
| Lint | `npm run lint` | **0 errors, 0 warnings** |
| Production build | `npm run build` | **succeeds** (with and without env vars) |
| Migration on a real Supabase stack | `npx supabase db reset` (local Docker, Postgres 17) | **both migrations apply cleanly** |
| RLS + dedupe + search + queue SQL tests | `npm run verify:db` | **ALL DATABASE CHECKS PASSED**: cross-user reads/writes blocked on items, labels, embeddings, jobs, search and storage; self-promotion to admin blocked; `claim_jobs` service-role only and never double-claims; pending AI labels excluded from search |
| End-to-end browser test | `npm run e2e` against local Supabase + `next start` | **39/39 checks pass** (see list below) |

E2E covers: sign-up/sign-in, first user = admin, load/remove SAMPLE data, label/status filters, keyword search,
Ask-mode fallback without keys, grid/list/swipe triage, paste 2 links, dedupe across URL variants, Instagram export import
(JSON + collections + HTML, 5 saves), upload 3 slides with rights attestation → ordered slide viewer → `analyze_slides`
queued, manual labels, caption from export kept, official embed rendered, tombstone, admin queue run (missing keys fail
cleanly), collections, review queue, seed page, CSV + JSON export, SMS webhook returns 501 stub, cron secret auth,
second user sees nothing of the first (RLS), can't open their items or /admin, per-user dedupe, PWA manifest + share target.

## Not verified here (needs your API keys)
Live calls to Claude (slide OCR, labeling, Ask parsing, rerank, seed briefs) and Gemini (video analysis, embeddings)
were **not** executed. No keys were available in the build environment. The code paths compile against the current
SDKs (`@anthropic-ai/sdk` 1.17, `@google/genai` 3.7) and fail gracefully without keys, as the E2E run shows.
Steps 8–10 of the checklist in docs/SETUP.md exercise them once keys are set.
