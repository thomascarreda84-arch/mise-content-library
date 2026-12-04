-- Match handles / snake_case labels exactly as typed, in addition to English stemming.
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
  with q as (
    select websearch_to_tsquery('english', coalesce(p_query, '')) || websearch_to_tsquery('simple', coalesce(p_query, '')) as tsq
  ),
  fts as (
    select i.id, row_number() over (order by ts_rank_cd(i.search_tsv, q.tsq) desc)::int as rnk
      from public.items i, q
     where p_query is not null and p_query <> ''
       and i.search_tsv @@ q.tsq
     limit p_limit * 2
  ),
  fuzzy as (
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
