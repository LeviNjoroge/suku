-- Suku: tables, row security, limits, billing, scheduled posts, render queue, storage.
-- Rule of thumb: a signed-in person can write projects, styles and their profile. Everything
-- that costs money or proves payment is written by the server (service_role) only.

create table public.plan_limits (
  plan text primary key,
  rank int not null,
  exports numeric not null,
  minutes numeric not null,
  messages numeric not null,
  accounts int not null
);
-- Keep in step with src/lib/plans.ts
insert into public.plan_limits (plan, rank, exports, minutes, messages, accounts) values
  ('free', 0, 3, 10, 20, 0),
  ('creator', 1, 40, 120, 400, 2),
  ('studio', 2, 1000, 600, 2000, 12);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 120),
  handle text not null default '' check (char_length(handle) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'Untitled video' check (char_length(title) <= 200),
  doc jsonb not null default '{}'::jsonb check (jsonb_typeof(doc) = 'object' and octet_length(doc::text) < 2000000),
  thumb text check (thumb is null or octet_length(thumb) < 200000),
  media_cleared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_time on public.projects (user_id, updated_at desc);
create index projects_time on public.projects (updated_at);

create table public.styles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default 'My style' check (char_length(name) between 1 and 120),
  style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object' and octet_length(style::text) < 50000),
  uses int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index styles_user_time on public.styles (user_id, updated_at desc);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('stripe', 'paystack', 'paypal', 'manual')),
  external_id text not null,
  customer_id text,
  plan text not null references public.plan_limits (plan),
  mode text not null default 'subscription' check (mode in ('subscription', 'pass')),
  status text not null default 'active' check (status in ('active', 'past_due', 'cancelled', 'refunded')),
  period_end timestamptz,
  event_at timestamptz not null default now(),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_id)
);
create index subscriptions_user_time on public.subscriptions (user_id, period_end desc);
create index subscriptions_plan on public.subscriptions (plan);

create table public.billing_events (
  provider text not null,
  event_id text not null,
  type text not null,
  note text,
  user_id uuid references auth.users (id) on delete set null,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);
create index billing_events_user on public.billing_events (user_id, received_at desc);

create table public.usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  kind text not null check (kind in ('exports', 'minutes', 'messages')),
  amount numeric not null default 0 check (amount >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month, kind)
);

create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  network text not null check (network in ('instagram', 'facebook', 'youtube', 'tiktok')),
  external_id text not null,
  name text not null default '',
  avatar text,
  status text not null default 'ok' check (status in ('ok', 'reconnect')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, network, external_id)
);

-- Encrypted tokens. No policies and no grants: only the server key can read this.
create table public.social_tokens (
  account_id uuid primary key references public.social_accounts (id) on delete cascade,
  access_enc text not null,
  refresh_enc text,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- One row per account per video, so each network succeeds, fails and retries on its own.
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  account_id uuid references public.social_accounts (id) on delete set null,
  network text not null,
  export_path text not null,
  title text not null default '' check (char_length(title) <= 200),
  caption text not null default '' check (char_length(caption) <= 5000),
  at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'publishing', 'posted', 'failed', 'cancelled')),
  attempts int not null default 0,
  next_try timestamptz not null default now(),
  claimed_at timestamptz,
  state jsonb not null default '{}'::jsonb,
  options jsonb not null default '{}'::jsonb,
  error text,
  url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_user_time on public.posts (user_id, at);
create index posts_due on public.posts (next_try) where status in ('scheduled', 'publishing');
create index posts_project on public.posts (project_id);
create index posts_account on public.posts (account_id);

create table public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'rendering', 'done', 'failed')),
  watermark boolean not null default true,
  output_path text,
  bytes bigint,
  error text,
  attempts int not null default 0,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index render_jobs_user_time on public.render_jobs (user_id, created_at desc);
create index render_jobs_queue on public.render_jobs (created_at) where status in ('queued', 'rendering');
create index render_jobs_project on public.render_jobs (project_id);

-- ---------- updated_at ----------
create function public.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
-- Projects only count as edited when the content changes, so housekeeping does not reset the clock.
create function public.touch_project() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.doc is distinct from old.doc or new.title is distinct from old.title or new.thumb is distinct from old.thumb then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end $$;
create trigger touch before update on public.projects for each row execute function public.touch_project();
create trigger touch before update on public.profiles for each row execute function public.touch();
create trigger touch before update on public.styles for each row execute function public.touch();
create trigger touch before update on public.subscriptions for each row execute function public.touch();
create trigger touch before update on public.social_accounts for each row execute function public.touch();
create trigger touch before update on public.social_tokens for each row execute function public.touch();
create trigger touch before update on public.posts for each row execute function public.touch();
create trigger touch before update on public.render_jobs for each row execute function public.touch();

-- ---------- profile on sign-up ----------
create function public.on_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 120))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger suku_new_user after insert on auth.users for each row execute function public.on_new_user();
insert into public.profiles (id) select id from auth.users on conflict do nothing;

-- ---------- plans and usage ----------
create function public.plan_of(uid uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.plan from public.subscriptions s join public.plan_limits l on l.plan = s.plan
    where s.user_id = uid and s.status <> 'refunded' and s.period_end > now() - interval '1 day'
    order by l.rank desc limit 1), 'free')
$$;

create function public.my_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plan', public.plan_of(auth.uid()),
    'usage', jsonb_build_object('exports', 0, 'minutes', 0, 'messages', 0) || coalesce((
      select jsonb_object_agg(u.kind, u.amount) from public.usage u
      where u.user_id = auth.uid() and u.month = date_trunc('month', now() at time zone 'utc')::date), '{}'::jsonb))
$$;

-- Shared by the two functions below. The limit always comes from plan_limits.
create function public.spend(uid uuid, kind text, amount numeric, cap numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  lim numeric; used numeric; m date := date_trunc('month', now() at time zone 'utc')::date;
begin
  if uid is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if spend.amount is null or spend.amount < 0 or spend.amount > 100000 or spend.amount = 'NaN'::numeric then
    raise exception 'bad amount' using errcode = '22023'; end if;
  select case spend.kind when 'exports' then l.exports when 'minutes' then l.minutes when 'messages' then l.messages end
    into lim from public.plan_limits l where l.plan = public.plan_of(uid);
  if lim is null then raise exception 'unknown kind' using errcode = '22023'; end if;
  if cap is not null then lim := least(lim, cap); end if;
  insert into public.usage as u (user_id, month, kind, amount) values (uid, m, spend.kind, 0)
    on conflict on constraint usage_pkey do nothing;
  update public.usage u set amount = u.amount + spend.amount, updated_at = now()
    where u.user_id = uid and u.month = m and u.kind = spend.kind and u.amount + spend.amount <= lim
    returning u.amount into used;
  if found then return jsonb_build_object('allowed', true, 'left', lim - used, 'limit', lim); end if;
  select u.amount into used from public.usage u where u.user_id = uid and u.month = m and u.kind = spend.kind;
  return jsonb_build_object('allowed', false, 'left', greatest(lim - used, 0), 'limit', lim);
end $$;

-- "max" can only lower the plan's own limit, never raise it.
create function public.take_usage(kind text, amount numeric, max numeric default null) returns jsonb
language sql security definer set search_path = '' as $$
  select public.spend(auth.uid(), take_usage.kind, take_usage.amount, take_usage.max)
$$;

-- Server only: settle the difference after the real length is known, or refund a failed call.
create function public.adjust_usage(uid uuid, kind text, delta numeric) returns void
language sql security definer set search_path = '' as $$
  insert into public.usage as u (user_id, month, kind, amount)
  values (uid, date_trunc('month', now() at time zone 'utc')::date, adjust_usage.kind, greatest(delta, 0))
  on conflict on constraint usage_pkey do update set amount = greatest(u.amount + delta, 0), updated_at = now()
$$;

-- ---------- billing ----------
-- Records the event and applies it in one transaction. A replay changes nothing. An older event
-- can extend nothing backwards and cannot undo a newer status.
create function public.apply_billing(p_provider text, p_event_id text, p_type text, p_note text default null, p_sub jsonb default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := nullif(p_sub ->> 'user_id', '')::uuid;
  ends timestamptz := nullif(p_sub ->> 'period_end', '')::timestamptz;
  at timestamptz := coalesce(nullif(p_sub ->> 'event_at', '')::timestamptz, now());
  days int := nullif(p_sub ->> 'days', '')::int;
begin
  if uid is not null then
    -- one billing change at a time per person, so two passes stack instead of overlapping
    perform 1 from auth.users u where u.id = uid for update;
    if not found then uid := null; end if;
  end if;
  insert into public.billing_events (provider, event_id, type, note, user_id)
    values (p_provider, p_event_id, p_type, p_note, uid) on conflict do nothing;
  if not found then return 'replay'; end if;
  if p_sub is null then return 'noted'; end if;
  if uid is null then return 'no_user'; end if;
  if days is not null then
    select greatest(now(), coalesce(max(s.period_end), now())) + make_interval(days => days) into ends
      from public.subscriptions s
      where s.user_id = uid and s.plan = p_sub ->> 'plan' and s.mode = 'pass' and s.status = 'active';
  end if;
  insert into public.subscriptions as s (user_id, provider, external_id, customer_id, plan, mode, status, period_end, event_at, meta)
  values (uid, p_provider, p_sub ->> 'external_id', p_sub ->> 'customer_id', p_sub ->> 'plan',
          coalesce(p_sub ->> 'mode', 'subscription'), coalesce(p_sub ->> 'status', 'active'), ends, at, coalesce(p_sub -> 'meta', '{}'::jsonb))
  on conflict (provider, external_id) do update set
    customer_id = coalesce(excluded.customer_id, s.customer_id),
    plan = case when excluded.event_at >= s.event_at then excluded.plan else s.plan end,
    status = case when s.status = 'refunded' and s.mode = 'pass' then s.status
                  when excluded.event_at >= s.event_at then excluded.status else s.status end,
    period_end = greatest(s.period_end, excluded.period_end),
    event_at = greatest(s.event_at, excluded.event_at),
    meta = s.meta || excluded.meta
  where s.user_id = excluded.user_id;
  if not found then return 'other_user'; end if;
  return 'applied';
end $$;

create function public.user_by_email(p_email text) returns uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(p_email) and u.email_confirmed_at is not null limit 1
$$;

-- ---------- queues ----------
create function public.claim_posts(n int default 5) returns setof public.posts language sql security definer set search_path = '' as $$
  update public.posts p set status = 'publishing', claimed_at = now()
  where p.id in (
    select q.id from public.posts q
    where q.at <= now() and q.next_try <= now()
      and (q.status = 'scheduled' or (q.status = 'publishing' and (q.claimed_at is null or q.claimed_at < now() - interval '6 minutes')))
    order by q.at limit n for update skip locked)
  returning p.*
$$;

create function public.claim_render() returns setof public.render_jobs language sql security definer set search_path = '' as $$
  update public.render_jobs j set status = 'rendering', claimed_at = now(), attempts = j.attempts + 1
  where j.id = (
    select q.id from public.render_jobs q
    where q.attempts < 3 and (q.status = 'queued' or (q.status = 'rendering' and q.claimed_at < now() - interval '20 minutes'))
    order by q.created_at limit 1 for update skip locked)
  returning j.*
$$;

create function public.stale_projects(days int default 60, n int default 50) returns table (id uuid, user_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id, p.user_id from public.projects p
  where p.updated_at < now() - make_interval(days => days)
    and (p.media_cleared_at is null or p.media_cleared_at < p.updated_at)
  order by p.updated_at limit n
$$;

-- ---------- grants: nothing for anon, only what is needed for authenticated ----------
revoke all on public.plan_limits, public.profiles, public.projects, public.styles, public.subscriptions, public.billing_events,
  public.usage, public.social_accounts, public.social_tokens, public.posts, public.render_jobs from public, anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant all on public.plan_limits, public.profiles, public.projects, public.styles, public.subscriptions, public.billing_events,
  public.usage, public.social_accounts, public.social_tokens, public.posts, public.render_jobs to service_role;
grant select on public.plan_limits, public.usage, public.social_accounts, public.render_jobs to authenticated;
grant select on public.profiles to authenticated;
grant update (name, handle) on public.profiles to authenticated;
grant select, delete on public.projects to authenticated;
grant insert (id, user_id, title, doc, thumb, created_at, updated_at) on public.projects to authenticated;
grant update (id, user_id, title, doc, thumb, created_at, updated_at) on public.projects to authenticated;
grant select, insert, update, delete on public.styles to authenticated;
grant select (id, user_id, provider, plan, mode, status, period_end, created_at, updated_at) on public.subscriptions to authenticated;
grant select (id, user_id, project_id, account_id, network, export_path, title, caption, at, status, attempts, next_try, error, url, created_at, updated_at) on public.posts to authenticated;

revoke execute on function public.touch(), public.touch_project(), public.on_new_user(), public.plan_of(uuid), public.my_state(),
  public.spend(uuid, text, numeric, numeric), public.take_usage(text, numeric, numeric), public.adjust_usage(uuid, text, numeric),
  public.apply_billing(text, text, text, text, jsonb), public.user_by_email(text), public.claim_posts(int), public.claim_render(),
  public.stale_projects(int, int) from public, anon, authenticated;
grant execute on function public.my_state(), public.take_usage(text, numeric, numeric) to authenticated, service_role;
grant execute on function public.plan_of(uuid), public.spend(uuid, text, numeric, numeric), public.adjust_usage(uuid, text, numeric),
  public.apply_billing(text, text, text, text, jsonb), public.user_by_email(text), public.claim_posts(int), public.claim_render(),
  public.stale_projects(int, int) to service_role;

-- ---------- row security ----------
alter table public.plan_limits enable row level security;
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.styles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;
alter table public.usage enable row level security;
alter table public.social_accounts enable row level security;
alter table public.social_tokens enable row level security;
alter table public.posts enable row level security;
alter table public.render_jobs enable row level security;

create policy "read limits" on public.plan_limits for select to authenticated using (true);
create policy "read own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "edit own" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "read own" on public.projects for select to authenticated using (user_id = (select auth.uid()));
create policy "add own" on public.projects for insert to authenticated with check (user_id = (select auth.uid()));
create policy "edit own" on public.projects for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own" on public.projects for delete to authenticated using (user_id = (select auth.uid()));
create policy "read own" on public.styles for select to authenticated using (user_id = (select auth.uid()));
create policy "add own" on public.styles for insert to authenticated with check (user_id = (select auth.uid()));
create policy "edit own" on public.styles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own" on public.styles for delete to authenticated using (user_id = (select auth.uid()));
create policy "read own" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "read own" on public.usage for select to authenticated using (user_id = (select auth.uid()));
create policy "read own" on public.social_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy "read own" on public.posts for select to authenticated using (user_id = (select auth.uid()));
create policy "read own" on public.render_jobs for select to authenticated using (user_id = (select auth.uid()));

-- ---------- storage: private buckets, one folder per person ----------
insert into storage.buckets (id, name, public) values ('media', 'media', false), ('exports', 'exports', false)
  on conflict (id) do update set public = false;
create policy "suku read own files" on storage.objects for select to authenticated
  using (bucket_id in ('media', 'exports') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "suku add own files" on storage.objects for insert to authenticated
  with check (bucket_id in ('media', 'exports') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "suku change own files" on storage.objects for update to authenticated
  using (bucket_id in ('media', 'exports') and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('media', 'exports') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "suku delete own files" on storage.objects for delete to authenticated
  using (bucket_id in ('media', 'exports') and (storage.foldername(name))[1] = (select auth.uid())::text);
