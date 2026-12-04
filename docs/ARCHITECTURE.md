# MISE architecture

## System overview

```mermaid
flowchart TD
  subgraph Ingest["Ingest (all roads lead to one door)"]
    P[Paste links] --> I
    E[Instagram export file<br/>saved_posts.json/html] --> I
    U[Upload slides / video<br/>+ rights attestation] --> A
    S[PWA share sheet<br/>Android/desktop] --> I
    W[Email / SMS webhooks<br/>STUB, phase 2] -.-> I
  end
  I["ingestLinks()<br/>normalize URL → shortcode<br/>dedupe user+platform+shortcode<br/>record provenance"] --> DB[(Supabase Postgres<br/>RLS on every row)]
  A[media_assets in private Storage bucket] --> DB
  DB --> G{Compliance gate<br/>decideEvidence}
  G -- link only --> X[No AI derivation<br/>evidence = incomplete<br/>prompt for note / tags / upload]
  G -- attested slides --> J1[analyze_slides<br/>Claude OCR per slide, in order]
  G -- attested video --> J2[analyze_video<br/>Gemini transcript + on-screen text]
  G -- user text --> J3
  J1 --> J3[label_item<br/>Claude labels → PENDING]
  J2 --> J3
  J3 --> J4[embed_item<br/>Gemini embedding 1536d]
  J4 --> DB
  DB --> UI[Library UI<br/>grid / list / swipe<br/>filters · sort · Ask]
  UI --> EMB[Official Instagram embed<br/>display only, rendered in browser]
  UI --> R[Review queue<br/>approve AI labels]
  UI --> SB[Seed-post brief<br/>Claude]
```

## Data model

| Table | Purpose |
|---|---|
| `profiles` | role (`admin`/`member`), personal `ingest_token` for webhooks |
| `items` | one saved post: URL, shortcode, format, status, your notes/caption, `rights_basis`, `evidence_status`, `availability`, tombstone fields, generated full-text `search_tsv` |
| `media_assets` | your uploads (private bucket path, slide `position`, `rights_attested_at`) |
| `transcripts` | AI or user transcripts of **uploaded** media, with timestamped segments |
| `ocr_slides` | per-slide text of **uploaded** carousel slides, in order |
| `labels` | dimension + value, `source` (user/ai), model, prompt version, confidence, rationale, `review_state` |
| `embeddings` | `vector(1536)` per item, HNSW cosine index, content hash to skip unchanged text |
| `collections`, `collection_items` | collections and projects |
| `seed_briefs` | generated briefs + which items they came from |
| `jobs` | queue: status, attempts, `checkpoint` JSON, `run_after`, lock fields |
| `provider_limits` | circuit breaker: provider paused after a 429 |
| `ingest_events` | log of webhook stub hits |

### Key fields

- **`rights_basis`**: `link_only` · `user_text` · `user_upload` · `own_api` · `licensed`. What MISE is allowed to analyze.
- **`evidence_status`**: `complete` (every slide OCR'd / video transcribed) · `partial` · `incomplete` (AI never saw the post).
- **`availability`**: `unknown` · `embed_ok` · `embed_unavailable`. Set by whether the official embed rendered in your browser.
- **Tombstones**: `tombstoned_at` + `tombstone_reason` (private/deleted/embeds_off/unsaved). Notes, labels and uploads are kept.

## Search

`search_items()` (SQL, `SECURITY INVOKER`, so RLS applies) fuses three ranked lists with **Reciprocal Rank Fusion**:
1. Postgres full-text (`websearch_to_tsquery`) over title, creator, **approved** labels, notes, caption, transcripts/OCR.
2. Trigram fuzzy match on creator/title (typos).
3. pgvector cosine similarity on the item embedding.

**Ask mode** first sends your question to Claude (`CLAUDE_FAST_MODEL`) to extract filters (format, status, label values,
creator) and a rewritten semantic query, runs the hybrid search inside those filters, then has Claude rerank the top 30
with a one-line "why" per result. Each step degrades gracefully if a key is missing.

## Job queue

- `claim_jobs()` uses `FOR UPDATE SKIP LOCKED`, so two workers never take the same job; stale locks (15 min) are recovered.
- Ticked by `/api/jobs/run` (cron with `CRON_SECRET`, or an admin button). Each run has a time budget (`JOB_RUN_BUDGET_MS`).
- **Checkpoints:** slide OCR saves `done_positions` after every slide; video saves the Gemini file name while it processes.
  A job that runs out of time yields and resumes from its checkpoint.
- **Rate-limit stop:** a 429/503 from a provider pauses that provider in `provider_limits` and ends the run. Jobs
  return to the queue with `run_after = paused_until`, without spending an attempt.
- Retries use exponential backoff (30s → 1h); missing keys and model refusals fail immediately (no pointless retries).

## Security

- RLS on every table: owner-only for library data. Admins can see **job metadata** for all users but not their items.
- Storage bucket `media` is private; files live under `<user_id>/<item_id>/…`; the app serves 1-hour signed URLs.
- The service-role key is used only server-side (worker + webhooks), and those code paths scope every query by `user_id`.
- `claim_jobs()` is callable by the service role only. Users can't promote themselves to admin.
- Verified by `supabase/tests/rls_test.sql` (`npm run verify:db`).
