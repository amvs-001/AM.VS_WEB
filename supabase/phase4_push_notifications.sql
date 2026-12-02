begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://[^[:space:]]+$'),
  p256dh text not null,
  auth text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_enabled
  on public.push_subscriptions (user_id)
  where enabled = true;

create table if not exists public.notification_push_queue (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null unique
    references public.notifications(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  claimed_until timestamptz,
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending', 'accepted', 'skipped', 'failed')),
  completed_at timestamptz,
  last_error text check (char_length(last_error) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_push_queue_pending
  on public.notification_push_queue (next_attempt_at, created_at)
  where delivery_status = 'pending';

alter table public.push_subscriptions enable row level security;
alter table public.notification_push_queue enable row level security;

revoke all on public.push_subscriptions, public.notification_push_queue
  from public, anon, authenticated;

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;
grant select, update, delete on public.notification_push_queue to service_role;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.enqueue_notification_push_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_push_queue (notification_id, recipient_id)
  values (new.id, new.recipient_id)
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

drop trigger if exists enqueue_notification_push_job on public.notifications;
create trigger enqueue_notification_push_job
  after insert on public.notifications
  for each row execute function public.enqueue_notification_push_job();

revoke all on function public.enqueue_notification_push_job()
  from public, anon, authenticated;

create or replace function public.claim_notification_push_jobs(p_limit integer default 25)
returns table (
  job_id uuid,
  notification_id uuid,
  recipient_id uuid,
  tipo text,
  titulo text,
  mensaje text,
  path text,
  attempt_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notification_push_queue q
     set delivery_status = 'failed',
         claimed_until = null,
         last_error = coalesce(q.last_error, 'Se agotaron los intentos de envío.')
   where q.delivery_status = 'pending'
     and q.attempt_count >= 5
     and q.claimed_until < now();

  delete from public.notification_push_queue q
   where (q.delivery_status in ('accepted', 'skipped')
          and q.completed_at < now() - interval '30 days')
      or (q.delivery_status = 'failed' and q.created_at < now() - interval '90 days');

  return query
  with candidates as (
    select q.id
      from public.notification_push_queue q
     where q.delivery_status = 'pending'
       and q.attempt_count < 5
       and q.next_attempt_at <= now()
       and (q.claimed_until is null or q.claimed_until < now())
     order by q.created_at
     limit least(greatest(coalesce(p_limit, 25), 1), 50)
     for update skip locked
  ),
  claimed as (
    update public.notification_push_queue q
       set attempt_count = q.attempt_count + 1,
           claimed_until = now() + interval '5 minutes',
           next_attempt_at = now() + make_interval(
             secs => least(21600, (60 * power(2, q.attempt_count))::integer)
           )
      from candidates c
     where q.id = c.id
    returning q.id, q.notification_id, q.recipient_id, q.attempt_count
  )
  select c.id, n.id, c.recipient_id, n.tipo, n.titulo, n.mensaje, n.path, c.attempt_count
    from claimed c
    join public.notifications n on n.id = c.notification_id;
end;
$$;

revoke all on function public.claim_notification_push_jobs(integer)
  from public, anon, authenticated;
grant execute on function public.claim_notification_push_jobs(integer) to service_role;

create or replace function public.dispatch_pending_push_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispatch_url text;
  dispatch_token text;
begin
  select s.decrypted_secret
    into dispatch_url
    from vault.decrypted_secrets s
   where s.name = 'amvs_push_dispatch_url'
   limit 1;

  select s.decrypted_secret
    into dispatch_token
    from vault.decrypted_secrets s
   where s.name = 'amvs_push_dispatch_token'
   limit 1;

  if nullif(dispatch_url, '') is null or nullif(dispatch_token, '') is null then
    raise warning 'Configura amvs_push_dispatch_url y amvs_push_dispatch_token en Supabase Vault.';
    return;
  end if;

  perform net.http_post(
    url := dispatch_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-amvs-dispatch-secret', dispatch_token
    ),
    timeout_milliseconds := 2000
  );
end;
$$;

revoke all on function public.dispatch_pending_push_notifications()
  from public, anon, authenticated;

select cron.schedule(
  'amvs-push-notification-dispatch',
  '* * * * *',
  'select public.dispatch_pending_push_notifications();'
);

do $$
begin
  if exists (
    select 1
      from pg_publication
     where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

commit;
