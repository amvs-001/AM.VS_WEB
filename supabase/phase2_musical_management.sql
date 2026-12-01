-- Run after the user-role setup. This migration is safe to rerun.
begin;

alter table public.profiles
  add column if not exists es_componente boolean not null default false;

update public.profiles
   set es_componente = true
 where rol = 'Componente'
   and es_componente = false;

create or replace function public.has_component_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.activo = true
       and (p.rol = 'Componente' or p.es_componente = true)
  );
$$;

create table if not exists public.music_voices (
  id uuid primary key default gen_random_uuid(),
  repertoire_id uuid not null references public.repertoire(id) on delete cascade,
  nombre text not null,
  instrumento text not null,
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_music_voices_unique_name
  on public.music_voices (repertoire_id, lower(instrumento), lower(nombre));
create index if not exists idx_music_voices_repertoire_order
  on public.music_voices (repertoire_id, orden, nombre);

create table if not exists public.music_assignments (
  id uuid primary key default gen_random_uuid(),
  voice_id uuid not null references public.music_voices(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  orden integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (voice_id, profile_id),
  unique (voice_id, orden)
);

create index if not exists idx_music_assignments_profile
  on public.music_assignments (profile_id, voice_id);

create table if not exists public.music_resources (
  id uuid primary key default gen_random_uuid(),
  resource_group_id uuid not null,
  repertoire_id uuid not null references public.repertoire(id) on delete cascade,
  voice_id uuid references public.music_voices(id) on delete restrict,
  titulo text not null,
  tipo text not null check (tipo in ('partitura', 'audio', 'video', 'documento', 'enlace')),
  instrumento text,
  storage_path text,
  external_url text,
  version integer not null,
  is_current boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((storage_path is null) <> (external_url is null)),
  check (external_url is null or external_url ~ '^https://')
);

create unique index if not exists idx_music_resources_group_version
  on public.music_resources (resource_group_id, version);
create unique index if not exists idx_music_resources_one_current
  on public.music_resources (resource_group_id)
  where is_current = true;
create index if not exists idx_music_resources_repertoire
  on public.music_resources (repertoire_id, voice_id, tipo, is_current);

create or replace function public.has_music_voice_access(p_voice_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.has_admin_role())
      or (
        (select public.has_component_access())
        and exists (
          select 1
            from public.music_assignments a
           where a.voice_id = p_voice_id
             and a.profile_id = (select auth.uid())
        )
      );
$$;

create or replace function public.has_music_resource_access(
  p_repertoire_id uuid,
  p_voice_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.has_admin_role())
      or (
        (select public.has_component_access())
        and exists (
          select 1
            from public.music_assignments a
            join public.music_voices v on v.id = a.voice_id
           where a.profile_id = (select auth.uid())
             and v.repertoire_id = p_repertoire_id
             and (p_voice_id is null or a.voice_id = p_voice_id)
        )
      );
$$;

alter table public.music_voices enable row level security;
alter table public.music_assignments enable row level security;
alter table public.music_resources enable row level security;

revoke all on public.music_voices, public.music_assignments, public.music_resources from public, anon;
grant select, insert, update, delete on public.music_voices, public.music_assignments, public.music_resources to authenticated;

drop policy if exists "Admins manage music voices" on public.music_voices;
create policy "Admins manage music voices"
  on public.music_voices
  for all to authenticated
  using ((select public.has_admin_role()))
  with check ((select public.has_admin_role()));

drop policy if exists "Assigned components read music voices" on public.music_voices;
create policy "Assigned components read music voices"
  on public.music_voices
  for select to authenticated
  using ((select public.has_music_voice_access(id)));

drop policy if exists "Admins manage music assignments" on public.music_assignments;
create policy "Admins manage music assignments"
  on public.music_assignments
  for all to authenticated
  using ((select public.has_admin_role()))
  with check ((select public.has_admin_role()));

drop policy if exists "Components read own music assignments" on public.music_assignments;
create policy "Components read own music assignments"
  on public.music_assignments
  for select to authenticated
  using (
    profile_id = (select auth.uid())
    and (select public.has_component_access())
  );

drop policy if exists "Admins manage music resources" on public.music_resources;
create policy "Admins manage music resources"
  on public.music_resources
  for all to authenticated
  using ((select public.has_admin_role()))
  with check ((select public.has_admin_role()));

drop policy if exists "Components read current authorized music resources" on public.music_resources;
create policy "Components read current authorized music resources"
  on public.music_resources
  for select to authenticated
  using (
    is_current = true
    and (select public.has_music_resource_access(repertoire_id, voice_id))
  );

create or replace function public.assign_component_to_voice(
  p_voice_id uuid,
  p_profile_id uuid
)
returns public.music_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.music_assignments;
begin
  if not public.has_admin_role() then
    raise exception 'No autorizado';
  end if;

  if not exists (
    select 1
      from public.profiles p
     where p.id = p_profile_id
       and p.activo = true
       and (p.rol = 'Componente' or p.es_componente = true)
  ) then
    raise exception 'La cuenta seleccionada no tiene acceso de Componente activo';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_voice_id::text, 0));

  insert into public.music_assignments (voice_id, profile_id, orden)
  select p_voice_id, p_profile_id, coalesce(max(a.orden), 0) + 1
    from public.music_assignments a
   where a.voice_id = p_voice_id
  returning * into result;

  return result;
end;
$$;

revoke all on function public.assign_component_to_voice(uuid, uuid) from public, anon;
grant execute on function public.assign_component_to_voice(uuid, uuid) to authenticated;

create or replace function public.reorder_music_assignments(
  p_voice_id uuid,
  p_assignment_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment_count integer;
begin
  if not public.has_admin_role() then
    raise exception 'No autorizado';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_voice_id::text, 0));

  select count(*) into assignment_count
    from public.music_assignments
   where voice_id = p_voice_id;

  if coalesce(cardinality(p_assignment_ids), 0) <> assignment_count
     or (
       select count(distinct supplied.id)
         from unnest(coalesce(p_assignment_ids, array[]::uuid[])) as supplied(id)
     ) <> assignment_count
     or exists (
       select 1
         from unnest(coalesce(p_assignment_ids, array[]::uuid[])) as supplied(id)
        where not exists (
          select 1
            from public.music_assignments a
           where a.voice_id = p_voice_id
             and a.id = supplied.id
        )
     ) then
    raise exception 'La lista de asignaciones no coincide con esta voz';
  end if;

  update public.music_assignments
     set orden = -orden,
         updated_at = now()
   where voice_id = p_voice_id;

  update public.music_assignments a
     set orden = supplied.position::integer,
         updated_at = now()
    from unnest(p_assignment_ids) with ordinality as supplied(id, position)
   where a.voice_id = p_voice_id
     and a.id = supplied.id;
end;
$$;

revoke all on function public.reorder_music_assignments(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_music_assignments(uuid, uuid[]) to authenticated;

create or replace function public.publish_music_resource(
  p_resource_group_id uuid,
  p_repertoire_id uuid,
  p_voice_id uuid,
  p_titulo text,
  p_tipo text,
  p_instrumento text,
  p_storage_path text,
  p_external_url text
)
returns public.music_resources
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_version integer;
  result public.music_resources;
begin
  if not public.has_admin_role() then
    raise exception 'No autorizado';
  end if;

  if p_tipo not in ('partitura', 'audio', 'video', 'documento', 'enlace') then
    raise exception 'Tipo de recurso no valido';
  end if;

  if (p_storage_path is null) = (p_external_url is null) then
    raise exception 'Indica un archivo o un enlace, pero no ambos';
  end if;

  if p_external_url is not null and p_external_url !~ '^https://' then
    raise exception 'El enlace debe utilizar HTTPS';
  end if;

  if p_voice_id is not null and not exists (
    select 1
      from public.music_voices v
     where v.id = p_voice_id
       and v.repertoire_id = p_repertoire_id
  ) then
    raise exception 'La voz no pertenece a la marcha seleccionada';
  end if;

  if exists (
    select 1
      from public.music_resources r
     where r.resource_group_id = p_resource_group_id
       and r.repertoire_id <> p_repertoire_id
  ) then
    raise exception 'El recurso no pertenece a esta marcha';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_resource_group_id::text, 0));

  select coalesce(max(r.version), 0) + 1
    into next_version
    from public.music_resources r
   where r.resource_group_id = p_resource_group_id;

  update public.music_resources
     set is_current = false
   where resource_group_id = p_resource_group_id
     and is_current = true;

  insert into public.music_resources (
    resource_group_id,
    repertoire_id,
    voice_id,
    titulo,
    tipo,
    instrumento,
    storage_path,
    external_url,
    version,
    is_current,
    created_by
  )
  values (
    p_resource_group_id,
    p_repertoire_id,
    p_voice_id,
    nullif(btrim(p_titulo), ''),
    p_tipo,
    nullif(btrim(p_instrumento), ''),
    p_storage_path,
    p_external_url,
    next_version,
    true,
    (select auth.uid())
  )
  returning * into result;

  return result;
end;
$$;

revoke all on function public.publish_music_resource(uuid, uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.publish_music_resource(uuid, uuid, uuid, text, text, text, text, text) to authenticated;

create or replace function public.can_access_music_storage_path(p_storage_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.music_resources r
     where r.storage_path = p_storage_path
       and (
         (select public.has_admin_role())
         or (
           r.is_current = true
           and (select public.has_music_resource_access(r.repertoire_id, r.voice_id))
         )
       )
  );
$$;

revoke all on function public.can_access_music_storage_path(text) from public, anon;
grant execute on function public.can_access_music_storage_path(text) to authenticated;

revoke all on function public.has_component_access() from public, anon;
revoke all on function public.has_music_voice_access(uuid) from public, anon;
revoke all on function public.has_music_resource_access(uuid, uuid) from public, anon;
grant execute on function public.has_component_access() to authenticated;
grant execute on function public.has_music_voice_access(uuid) to authenticated;
grant execute on function public.has_music_resource_access(uuid, uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'music-library',
  'music-library',
  false,
  26214400,
  array[
    'application/pdf',
    'audio/mpeg',
    'audio/mp4',
    'audio/wav',
    'audio/ogg',
    'audio/webm'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload music library files" on storage.objects;
create policy "Admins upload music library files"
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'music-library'
    and (select public.has_admin_role())
  );

drop policy if exists "Admins update music library files" on storage.objects;
create policy "Admins update music library files"
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'music-library'
    and (select public.has_admin_role())
  )
  with check (
    bucket_id = 'music-library'
    and (select public.has_admin_role())
  );

drop policy if exists "Admins delete music library files" on storage.objects;
create policy "Admins delete music library files"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'music-library'
    and (select public.has_admin_role())
  );

drop policy if exists "Components read authorized music library files" on storage.objects;
create policy "Components read authorized music library files"
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'music-library'
    and (select public.can_access_music_storage_path(name))
  );

commit;
