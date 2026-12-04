-- Ticks the MISE job queue every minute using Supabase's built-in scheduler (free).
-- 1) Database → Extensions: enable pg_cron and pg_net
-- 2) Replace YOUR-APP-URL and YOUR-CRON-SECRET below, then run this in the SQL Editor.
-- To stop it later:  select cron.unschedule('mise-run-jobs');

select cron.schedule(
  'mise-run-jobs',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://YOUR-APP-URL/api/jobs/run',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR-CRON-SECRET'),
    timeout_milliseconds := 60000
  );
  $$
);
