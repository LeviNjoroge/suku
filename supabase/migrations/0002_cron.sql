-- Vercel's Hobby plan only runs daily crons, so Postgres does the every-minute call.
-- Before (or after) running this, store two secrets once in the SQL editor:
--   select vault.create_secret('https://your-site', 'suku_site_url');
--   select vault.create_secret('<same value as CRON_SECRET>', 'suku_cron_secret');
-- Until both exist the job does nothing.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.call_cron(p_path text) returns void language plpgsql security definer set search_path = '' as $$
declare site text; secret text;
begin
  select decrypted_secret into site from vault.decrypted_secrets where name = 'suku_site_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'suku_cron_secret';
  if site is null or secret is null then return; end if;
  perform net.http_post(
    url := rtrim(site, '/') || p_path,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
end $$;
revoke execute on function public.call_cron(text) from public, anon, authenticated;

-- Skips the network call when nothing is due.
create or replace function public.cron_publish() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.posts where status in ('scheduled', 'publishing') and at <= now() and next_try <= now()) then
    perform public.call_cron('/api/cron/publish');
  end if;
end $$;
revoke execute on function public.cron_publish() from public, anon, authenticated;

select cron.schedule('suku-publish', '* * * * *', 'select public.cron_publish()');
select cron.schedule('suku-cleanup', '20 2 * * *', $$select public.call_cron('/api/cron/cleanup')$$);
