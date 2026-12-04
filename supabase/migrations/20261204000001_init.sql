-- MISE Content Library — initial schema
-- Multi-user from day one: every user-owned row carries user_id and is protected by RLS.
--
-- COMPLIANCE RULES ENFORCED BY THIS SCHEMA + APP CODE
--   * We store only what the user supplied: their URL, notes, captions/comments they paste or
--     that came from their own Instagram data export, uploads they attest they have rights to,
--     and AI output derived from those materials.
--   * Nothing is ever derived from Instagram oEmbed / embed HTML. Embeds are rendered at display
--     time only. `availability` records whether the embed rendered (a front-end outcome).
--   * rights_basis + evidence_status make it explicit what the AI was (and was not) allowed to read.

create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'member' check (role in ('member', 'admin')),
  -- Secret used by the email/SMS/share webhook stubs to route an inbound message to this user.
  ingest_token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now()
);

-- The very first account created becomes admin (so a solo founder can reach /admin).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles) then 'member' else 'admin' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------------
-- Items: one saved post / reel / carousel / upload
-- ---------------------------------------------------------------------------
create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,

  platform text not null default 'instagram'
    check (platform in ('instagram', 'tiktok', 'other', 'upload')),
  source_url text,
  -- Instagram shortcode (or other platform id / normalized URL). Dedupe key with user_id + platform.
  shortcode text,
  -- Guessed from the URL path only (/reel/ vs /p/). Never from oEmbed metadata.
  media_kind_from_url text not null default 'unknown'
    check (media_kind_from_url in ('reel', 'post', 'tv', 'video', 'unknown')),
  format text not null default 'unknown'
    check (format in ('reel', 'carousel', 'single_image', 'video', 'other', 'unknown')),

  title text,
  creator_handle text,           -- only as the user typed it or as it appears in their export
  caption text,                  -- user-supplied (pasted or from their own export)
  comments_text text,            -- user-supplied
  user_note text,

  status text not null default 'unreviewed'
    check (status in ('unreviewed', 'borrow', 'test', 'adapt', 'skip')),
  rating smallint check (rating between 1 and 5),
  watched_at timestamptz,
  saved_at timestamptz,          -- from export timestamp or ingest time

  ingested_via text not null default 'paste'
    check (ingested_via in ('paste', 'export_import', 'upload', 'share_target', 'email', 'sms', 'api', 'sample')),
  provenance jsonb not null default '{}'::jsonb,

  -- What the app is allowed to analyze for this item.
  --   link_only   : only the link + the user's own notes/labels. No AI derivation beyond user text.
  --   user_text   : user supplied caption/comments/notes text (pasted or from their export).
  --   user_upload : user uploaded media and attested they have the right to analyze it.
  --   own_api     : the user's own professional-account media (future).
  --   licensed    : user has a license/permission from the creator.
  rights_basis text not null default 'link_only'
    check (rights_basis in ('link_only', 'user_text', 'user_upload', 'own_api', 'licensed')),
  -- complete   : authorized media fully analyzed (all slides OCR'd / video transcribed)
  -- partial    : some lawful text/media analyzed, but not the full post
  -- incomplete : embed-only / link-only; the AI has NOT seen the post. Prompt for note/tags/upload.
  evidence_status text not null default 'incomplete'
    check (evidence_status in ('complete', 'partial', 'incomplete')),

  -- Set by whether the official embed rendered in the user's browser.
  availability text not null default 'unknown'
    check (availability in ('unknown', 'embed_ok', 'embed_unavailable')),
  availability_checked_at timestamptz,
  -- Tombstone: the post went private / was deleted / embeds were turned off. Notes + labels stay.
  tombstoned_at timestamptz,
  tombstone_reason text check (tombstone_reason in ('private', 'deleted', 'embeds_off', 'unsaved', 'other')),

  ai_summary text,
  ai_summary_model text,
  -- Denormalized searchable text maintained by the app / triggers.
  derived_text text,             -- transcripts + OCR of authorized media + AI summary
  label_text text,               -- approved/user label values

  is_sample boolean not null default false,

  search_tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(creator_handle, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(label_text, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(user_note, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(caption, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(derived_text, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(comments_text, '')), 'D')
  ) stored,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Dedupe by user + shortcode (NULL shortcodes, e.g. uploads, never collide).
  constraint items_user_platform_shortcode_key unique (user_id, platform, shortcode)
);

create index items_user_saved_idx on public.items (user_id, saved_at desc nulls last);
create index items_user_created_idx on public.items (user_id, created_at desc);
create index items_user_status_idx on public.items (user_id, status);
create index items_user_format_idx on public.items (user_id, format);
create index items_search_idx on public.items using gin (search_tsv);
create index items_creator_trgm_idx on public.items using gin (creator_handle extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Media assets (uploads only — never third-party media pulled from Instagram)
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  kind text not null check (kind in ('image', 'slide', 'video', 'audio', 'screenshot')),
  storage_path text not null,
  mime_type text not null,
  position integer not null default 0,     -- carousel slide order (0-based)
  bytes bigint,
  rights_basis text not null default 'user_upload'
    check (rights_basis in ('user_upload', 'own_api', 'licensed')),
  rights_attested_at timestamptz,          -- user confirmed they may analyze this file
  created_at timestamptz not null default now(),
  unique (item_id, kind, position)
);
create index media_assets_item_idx on public.media_assets (item_id, position);

-- ---------------------------------------------------------------------------
-- Transcripts & OCR (derived ONLY from authorized media or typed by the user)
-- ---------------------------------------------------------------------------
create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  media_asset_id uuid references public.media_assets(id) on delete cascade,
  source text not null check (source in ('ai', 'user')),
  model text,
  prompt_version text,
  language text,
  text text not null,
  segments jsonb not null default '[]'::jsonb,   -- [{start_s, end_s, text}]
  on_screen_text text,
  created_at timestamptz not null default now()
);
create index transcripts_item_idx on public.transcripts (item_id);
create unique index transcripts_asset_key on public.transcripts (media_asset_id) where media_asset_id is not null;

create table public.ocr_slides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  media_asset_id uuid references public.media_assets(id) on delete cascade,
  position integer not null,
  text text not null,
  visual_notes text,
  source text not null check (source in ('ai', 'user')),
  model text,
  prompt_version text,
  created_at timestamptz not null default now(),
  unique (item_id, position)
);

-- ---------------------------------------------------------------------------
-- Labels: manual + AI, with provenance and an approval state
-- ---------------------------------------------------------------------------
create table public.labels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  dimension text not null check (dimension in (
    'topic', 'aesthetic', 'hook_type', 'proof_type', 'cta', 'effort', 'repeatability',
    'lead_intent', 'save_intent', 'format_detail', 'niche', 'tag'
  )),
  value text not null,
  source text not null check (source in ('user', 'ai')),
  model text,
  prompt_version text,
  confidence numeric(4, 3) check (confidence between 0 and 1),
  rationale text,
  -- User labels are approved immediately. AI labels wait in the approval queue.
  review_state text not null default 'approved' check (review_state in ('approved', 'pending', 'rejected')),
  created_at timestamptz not null default now(),
  unique (item_id, dimension, value)
);
create index labels_user_dim_idx on public.labels (user_id, dimension, value);
create index labels_review_idx on public.labels (user_id, review_state);

-- Keep items.label_text in sync with approved labels so full-text search can match them.
create or replace function public.refresh_item_label_text()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.item_id, old.item_id);
begin
  update public.items
     set label_text = (
       select string_agg(replace(l.value, '_', ' '), ' ')
         from public.labels l
        where l.item_id = target and l.review_state = 'approved'
     ),
     updated_at = now()
   where id = target;
  return null;
end;
$$;

create trigger labels_refresh_item_text
  after insert or update or delete on public.labels
  for each row execute function public.refresh_item_label_text();

-- ---------------------------------------------------------------------------
-- Embeddings (semantic search). Dimension must match EMBEDDING_DIMENSIONS (default 1536).
-- ---------------------------------------------------------------------------
create table public.embeddings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  kind text not null default 'item',
  model text not null,
  content_hash text not null,
  embedding extensions.vector(1536) not null,
  created_at timestamptz not null default now(),
  unique (item_id, kind)
);
create index embeddings_hnsw_idx on public.embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Collections / projects
-- ---------------------------------------------------------------------------
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  kind text not null default 'collection' check (kind in ('collection', 'project')),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.collection_items (
  collection_id uuid not null references public.collections(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (collection_id, item_id)
);

-- ---------------------------------------------------------------------------
-- Seed-post briefs
-- ---------------------------------------------------------------------------
create table public.seed_briefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_ids uuid[] not null default '{}',
  topic text not null,
  case_notes text,
  brief jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Enrichment job queue (DB-backed, with checkpoints and provider rate-limit stops)
-- ---------------------------------------------------------------------------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid references public.items(id) on delete cascade,
  kind text not null check (kind in ('analyze_slides', 'analyze_video', 'label_item', 'embed_item')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  priority smallint not null default 5,
  attempts smallint not null default 0,
  max_attempts smallint not null default 3,
  checkpoint jsonb not null default '{}'::jsonb,
  last_error text,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_ready_idx on public.jobs (status, run_after, priority);
create index jobs_user_idx on public.jobs (user_id, created_at desc);
-- At most one active job of a kind per item.
create unique index jobs_one_active_per_item on public.jobs (item_id, kind)
  where status in ('queued', 'running');

-- Provider-level circuit breaker: a 429 from Gemini/Claude pauses that provider for everyone.
create table public.provider_limits (
  provider text primary key check (provider in ('anthropic', 'gemini')),
  paused_until timestamptz,
  reason text,
  updated_at timestamptz not null default now()
);
insert into public.provider_limits (provider) values ('anthropic'), ('gemini');

-- Atomically claim ready jobs (FOR UPDATE SKIP LOCKED). Also recovers jobs whose worker died.
create or replace function public.claim_jobs(p_limit integer, p_worker text, p_stale_seconds integer default 900)
returns setof public.jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.jobs
     set status = 'queued', locked_at = null, locked_by = null,
         last_error = coalesce(last_error, '') || ' [recovered stale lock]'
   where status = 'running' and locked_at < now() - make_interval(secs => p_stale_seconds);

  return query
  update public.jobs j
     set status = 'running', locked_at = now(), locked_by = p_worker,
         attempts = j.attempts + 1, updated_at = now()
   where j.id in (
     select id from public.jobs
      where status = 'queued' and run_after <= now()
      order by priority asc, created_at asc
      limit p_limit
      for update skip locked
   )
  returning j.*;
end;
$$;
revoke all on function public.claim_jobs(integer, text, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Inbound webhook log (email / SMS / share-sheet stubs)
-- ---------------------------------------------------------------------------
create table public.ingest_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  channel text not null check (channel in ('email', 'sms', 'share')),
  status text not null check (status in ('received', 'created', 'ignored', 'rejected')),
  payload jsonb not null default '{}'::jsonb,
  item_ids uuid[] not null default '{}',
  error text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Hybrid search: full-text + vector, fused with Reciprocal Rank Fusion.
-- SECURITY INVOKER so RLS restricts results to the caller's own items.
-- ---------------------------------------------------------------------------
create or replace function public.search_items(
  p_query text,
  p_embedding extensions.vector(1536) default null,
  p_limit integer default 60,
  p_rrf_k integer default 60
)
returns table (item_id uuid, score double precision, fts_rank integer, vector_rank integer)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with fts as (
    select i.id, row_number() over (
             order by ts_rank_cd(i.search_tsv, websearch_to_tsquery('english', p_query)) desc
           )::int as rnk
      from public.items i
     where p_query is not null and p_query <> ''
       and i.search_tsv @@ websearch_to_tsquery('english', p_query)
     limit p_limit * 2
  ),
  fuzzy as (
    -- creator handle / title typo tolerance
    select i.id, row_number() over (order by similarity(coalesce(i.creator_handle, '') || ' ' || coalesce(i.title, ''), p_query) desc)::int as rnk
      from public.items i
     where p_query is not null and length(p_query) >= 3
       and (coalesce(i.creator_handle, '') || ' ' || coalesce(i.title, '')) % p_query
     limit p_limit
  ),
  vec as (
    select e.item_id as id, row_number() over (order by e.embedding <=> p_embedding)::int as rnk
      from public.embeddings e
     where p_embedding is not null
     order by e.embedding <=> p_embedding
     limit p_limit * 2
  ),
  fused as (
    select id, sum(1.0 / (p_rrf_k + rnk)) as score,
           min(case when src = 'fts' then rnk end) as fts_rank,
           min(case when src = 'vec' then rnk end) as vector_rank
      from (
        select id, rnk, 'fts' as src from fts
        union all select id, rnk, 'fuzzy' from fuzzy
        union all select id, rnk, 'vec' from vec
      ) u
     group by id
  )
  select id, score, fts_rank, vector_rank from fused order by score desc limit p_limit;
$$;

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger items_touch before update on public.items for each row execute function public.touch_updated_at();
create trigger jobs_touch before update on public.jobs for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.media_assets enable row level security;
alter table public.transcripts enable row level security;
alter table public.ocr_slides enable row level security;
alter table public.labels enable row level security;
alter table public.embeddings enable row level security;
alter table public.collections enable row level security;
alter table public.collection_items enable row level security;
alter table public.seed_briefs enable row level security;
alter table public.jobs enable row level security;
alter table public.provider_limits enable row level security;
alter table public.ingest_events enable row level security;

create policy "profiles: read own or admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles: update own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- Owner-only policies for every user-owned table.
do $$
declare t text;
begin
  foreach t in array array['items', 'media_assets', 'transcripts', 'ocr_slides', 'labels',
                           'embeddings', 'collections', 'collection_items', 'seed_briefs']
  loop
    execute format('create policy "%1$s: owner select" on public.%1$I for select using (user_id = auth.uid())', t);
    execute format('create policy "%1$s: owner insert" on public.%1$I for insert with check (user_id = auth.uid())', t);
    execute format('create policy "%1$s: owner update" on public.%1$I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create policy "%1$s: owner delete" on public.%1$I for delete using (user_id = auth.uid())', t);
  end loop;
end $$;

-- Jobs: users see/enqueue/cancel their own; admins can see and manage all (job metadata only —
-- admins still cannot read other users' items, notes or labels).
create policy "jobs: owner or admin select" on public.jobs
  for select using (user_id = auth.uid() or public.is_admin());
create policy "jobs: owner insert" on public.jobs
  for insert with check (user_id = auth.uid());
create policy "jobs: owner or admin update" on public.jobs
  for update using (user_id = auth.uid() or public.is_admin());

create policy "provider_limits: admin read" on public.provider_limits
  for select using (public.is_admin());
create policy "provider_limits: admin update" on public.provider_limits
  for update using (public.is_admin());

create policy "ingest_events: owner or admin read" on public.ingest_events
  for select using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage: private bucket, files live under <user_id>/...
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 524288000)
on conflict (id) do nothing;

create policy "media: owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media: owner write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media: owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media: owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
