begin;

alter table public.events
  add column if not exists hora time,
  add column if not exists lugar text;

alter table public.news
  add column if not exists destacada boolean not null default false;

create table if not exists public.event_repertoire (
  event_id uuid not null references public.events(id) on delete cascade,
  repertoire_id uuid not null references public.repertoire(id) on delete cascade,
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (event_id, repertoire_id)
);

create index if not exists idx_event_repertoire_order
  on public.event_repertoire (event_id, orden);

alter table public.event_repertoire enable row level security;

grant select on public.event_repertoire to anon, authenticated;
grant insert, update, delete on public.event_repertoire to authenticated;

drop policy if exists "Public read event repertoire" on public.event_repertoire;
create policy "Public read event repertoire"
  on public.event_repertoire
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins manage event repertoire" on public.event_repertoire;
create policy "Admins manage event repertoire"
  on public.event_repertoire
  for all
  to authenticated
  using ((select public.has_content_role()))
  with check ((select public.has_content_role()));

commit;
