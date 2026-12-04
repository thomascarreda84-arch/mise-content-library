# MISE Content Library: notes for coding agents

@AGENTS.md

## Non-negotiable product rules (see docs/COMPLIANCE.md)
- Never call Instagram oEmbed server-side, never read the embed DOM, never persist oEmbed metadata/thumbnails.
  Embeds render in the browser for display only.
- AI may only receive user notes, user-supplied caption/comments, and uploads with `rights_attested_at` set.
  Any new AI feature must go through `src/lib/evidence.ts` (`decideEvidence`).
- No scraping, no session automation, no downloading third-party media.
- AI labels are inserted with `review_state = 'pending'`; only approved/user labels feed filters, FTS and embeddings.
- Every user-owned table has `user_id` + RLS. Service-role code must scope every query by `user_id`.
- Never hardcode secrets; add new config to `src/lib/env.ts` and `.env.example`.

## Commands
`npm test` · `npm run lint` · `npm run typecheck` · `npm run build` · `npm run verify:db` · `npm run e2e` (needs local Supabase)
