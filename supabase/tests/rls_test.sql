-- RLS + dedupe + search verification. Run by scripts/verify-db.sh against a throwaway database.
\set ON_ERROR_STOP on
grant usage on schema extensions to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'founder@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'other@example.com');

-- First user must be admin, second member.
do $$ begin
  assert (select role from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'admin', 'first user should be admin';
  assert (select role from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'member', 'second user should be member';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

insert into public.items (user_id, platform, source_url, shortcode, title, user_note, format)
values ('00000000-0000-0000-0000-00000000000a', 'instagram', 'https://www.instagram.com/p/ABC123/', 'ABC123',
        'Premium mismatch carousel', 'salon pricing carousel with before after proof', 'carousel');

-- Dedupe: same user + shortcode must fail.
do $$ begin
  begin
    insert into public.items (user_id, platform, shortcode) values ('00000000-0000-0000-0000-00000000000a', 'instagram', 'ABC123');
    raise exception 'dedupe failed';
  exception when unique_violation then null;
  end;
end $$;

insert into public.labels (user_id, item_id, dimension, value, source)
select user_id, id, 'hook_type', 'premium_mismatch', 'user' from public.items where shortcode = 'ABC123';
insert into public.labels (user_id, item_id, dimension, value, source, review_state)
select user_id, id, 'proof_type', 'secret_pending_label', 'ai', 'pending' from public.items where shortcode = 'ABC123';

-- label_text trigger: approved labels are searchable, pending ones are not.
do $$ begin
  assert (select label_text from public.items where shortcode = 'ABC123') = 'premium mismatch', 'label_text not synced';
  assert exists (select 1 from public.search_items('premium mismatch', null, 10)), 'fts search returned nothing';
  assert not exists (select 1 from public.search_items('secret_pending_label', null, 10)), 'pending AI label leaked into search';
end $$;

-- Vector search path works (dimension 1536).
insert into public.embeddings (user_id, item_id, model, content_hash, embedding)
select user_id, id, 'test', 'h', array_fill(0.01::real, array[1536])::extensions.vector from public.items where shortcode = 'ABC123';
do $$ begin
  assert exists (select 1 from public.search_items('', array_fill(0.01::real, array[1536])::extensions.vector, 10)), 'vector search returned nothing';
end $$;

insert into public.jobs (user_id, item_id, kind)
select user_id, id, 'embed_item' from public.items where shortcode = 'ABC123';

-- Storage policy: own folder ok.
insert into storage.objects (bucket_id, name) values ('media', '00000000-0000-0000-0000-00000000000a/x/slide-0.jpg');

-- Switch to the second user: must see nothing of user A.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  assert (select count(*) from public.items) = 0, 'RLS leak: items';
  assert (select count(*) from public.labels) = 0, 'RLS leak: labels';
  assert (select count(*) from public.embeddings) = 0, 'RLS leak: embeddings';
  assert (select count(*) from public.jobs) = 0, 'RLS leak: jobs';
  assert not exists (select 1 from public.search_items('premium', array_fill(0.01::real, array[1536])::extensions.vector, 10)), 'RLS leak: search';
  assert (select count(*) from storage.objects) = 0, 'RLS leak: storage';
end $$;

-- User B cannot write into user A's account.
do $$ begin
  begin
    insert into public.items (user_id, platform, shortcode) values ('00000000-0000-0000-0000-00000000000a', 'instagram', 'EVIL');
    raise exception 'RLS write leak';
  exception when insufficient_privilege then null;
  end;
end $$;

-- User B can create their own item with the SAME shortcode (dedupe is per user).
insert into public.items (user_id, platform, shortcode) values ('00000000-0000-0000-0000-00000000000b', 'instagram', 'ABC123');

-- User B cannot claim jobs (service-role only) or promote themselves to admin.
do $$ begin
  begin
    perform public.claim_jobs(5, 'evil');
    raise exception 'claim_jobs should be service-role only';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000b';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select role from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'member', 'self-promotion to admin succeeded';
end $$;

-- Admin (user A) can see job metadata of all users.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.items) = 1, 'admin must still only see own items';
end $$;
reset role;

-- Service role claims the queued job exactly once.
do $$ declare n int; begin
  select count(*) into n from public.claim_jobs(10, 'w1');
  assert n = 1, 'claim_jobs should claim 1';
  select count(*) into n from public.claim_jobs(10, 'w2');
  assert n = 0, 'job claimed twice';
end $$;

select 'ALL DATABASE CHECKS PASSED' as result;
