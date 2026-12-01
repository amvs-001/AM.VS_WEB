begin;

alter table public.profiles
  drop constraint if exists profiles_rol_check;

alter table public.profiles
  alter column rol set default 'Visitante';

alter table public.profiles
  add column if not exists es_componente boolean not null default false;

update public.profiles
  set rol = 'Visitante'
  where rol = 'Usuario';

update public.profiles
  set rol = 'Componente'
  where rol = 'Editor';

alter table public.profiles
  add constraint profiles_rol_check
  check (rol in ('Visitante', 'Componente', 'Administrador', 'Superadministrador'));

create table if not exists public.component_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'aprobada', 'rechazada')),
  motivo text,
  revisado_por uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revisado_at timestamptz
);

create index if not exists idx_component_requests_estado
  on public.component_requests(estado, created_at desc);

alter table public.component_requests enable row level security;

revoke all on public.component_requests from public, anon;
grant select, insert, update on public.component_requests to authenticated;

create or replace function public.has_admin_role()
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
       and p.rol in ('Administrador', 'Superadministrador')
  );
$$;

create or replace function public.has_superadmin_role()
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
       and p.rol = 'Superadministrador'
  );
$$;

revoke all on function public.has_admin_role() from public;
revoke all on function public.has_superadmin_role() from public;
grant execute on function public.has_admin_role() to authenticated;
grant execute on function public.has_superadmin_role() to authenticated;

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

drop policy if exists "Admins read profiles" on public.profiles;
create policy "Admins read profiles"
  on public.profiles
  for select
  to authenticated
  using ((select public.has_admin_role()));

drop policy if exists "Users cannot update own role" on public.profiles;
create policy "Users cannot update own role"
  on public.profiles
  for update
  to authenticated
  using (false)
  with check (false);

drop policy if exists "Superadmins manage profiles" on public.profiles;
create policy "Superadmins manage profiles"
  on public.profiles
  for all
  to authenticated
  using ((select public.has_superadmin_role()))
  with check ((select public.has_superadmin_role()));

grant select, update on public.profiles to authenticated;

drop policy if exists "Users read own component request" on public.component_requests;
create policy "Users read own component request"
  on public.component_requests
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Visitors create own component request" on public.component_requests;
create policy "Visitors create own component request"
  on public.component_requests
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
        from public.profiles p
       where p.id = (select auth.uid())
         and p.activo = true
         and p.rol = 'Visitante'
    )
  );

drop policy if exists "Admins manage component requests" on public.component_requests;
create policy "Admins manage component requests"
  on public.component_requests
  for all
  to authenticated
  using ((select public.has_admin_role()))
  with check ((select public.has_admin_role()));

create or replace function public.create_component_request(motivo text default null)
returns public.component_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.component_requests;
begin
  if not exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.activo = true
       and p.rol = 'Visitante'
  ) then
    raise exception 'Solo los visitantes pueden solicitar acceso como componentes';
  end if;

  insert into public.component_requests(user_id, motivo)
  values ((select auth.uid()), nullif(btrim(motivo), ''))
  on conflict (user_id) do update
    set motivo = case
          when public.component_requests.estado = 'rechazada'
          then excluded.motivo
          else public.component_requests.motivo
        end,
        estado = case
          when public.component_requests.estado = 'rechazada'
          then 'pendiente'
          else public.component_requests.estado
        end,
        updated_at = now(),
        revisado_por = null,
        revisado_at = null
  returning * into result;

  return result;
end;
$$;

revoke all on function public.create_component_request(text) from public, anon;
grant execute on function public.create_component_request(text) to authenticated;

create or replace function public.resolve_component_request(
  request_id uuid,
  nuevo_estado text,
  motivo_revision text default null
)
returns public.component_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.component_requests;
begin
  if not public.has_admin_role() then
    raise exception 'No autorizado';
  end if;

  if nuevo_estado not in ('aprobada', 'rechazada') then
    raise exception 'Estado no valido';
  end if;

  select *
    into request_row
    from public.component_requests
   where id = request_id
     and estado = 'pendiente';

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada';
  end if;

  update public.profiles
     set rol = case when nuevo_estado = 'aprobada' then 'Componente' else 'Visitante' end,
         es_componente = (nuevo_estado = 'aprobada')
   where id = request_row.user_id;

  update public.component_requests
     set estado = nuevo_estado,
         motivo = nullif(btrim(motivo_revision), ''),
         revisado_por = (select auth.uid()),
         revisado_at = now(),
         updated_at = now()
   where id = request_id
  returning * into request_row;

  return request_row;
end;
$$;

revoke all on function public.resolve_component_request(uuid, text, text) from public, anon;
grant execute on function public.resolve_component_request(uuid, text, text) to authenticated;

drop function if exists public.set_profile_role(uuid, text, boolean);

create or replace function public.set_profile_role(
  profile_id uuid,
  nuevo_rol text,
  activo_nuevo boolean,
  es_componente_nuevo boolean
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.profiles;
begin
  if not public.has_superadmin_role() then
    raise exception 'Solo el superadministrador puede cambiar roles';
  end if;

  if nuevo_rol not in ('Visitante', 'Componente', 'Administrador', 'Superadministrador') then
    raise exception 'Rol no valido';
  end if;

  if profile_id = (select auth.uid()) and nuevo_rol <> 'Superadministrador' then
    raise exception 'No puedes retirar tu propio rol de superadministrador';
  end if;

  update public.profiles
     set rol = nuevo_rol,
        es_componente = (nuevo_rol = 'Componente' or es_componente_nuevo),
         activo = activo_nuevo
   where id = profile_id
  returning * into result;

  if not found then
    raise exception 'Perfil no encontrado';
  end if;

  return result;
end;
$$;

revoke all on function public.set_profile_role(uuid, text, boolean, boolean) from public, anon;
grant execute on function public.set_profile_role(uuid, text, boolean, boolean) to authenticated;

create or replace function public.create_profile_for_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id, nombre, apellidos, telefono, apodo, rol_banda, correo, rol, activo
  )
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'first_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), nullif(new.raw_user_meta_data ->> 'full_name', ''), 'Visitante'),
    coalesce(new.raw_user_meta_data ->> 'surname', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    coalesce(new.raw_user_meta_data ->> 'nickname', ''),
    coalesce(new.raw_user_meta_data ->> 'band_role', ''),
    new.email,
    'Visitante',
    true
  )
  on conflict (correo) do update
    set id = excluded.id,
        nombre = excluded.nombre,
        apellidos = excluded.apellidos,
        telefono = excluded.telefono,
        apodo = excluded.apodo,
        rol_banda = excluded.rol_banda,
        rol = 'Visitante',
        es_componente = false,
        activo = true;
  return new;
end;
$$;

drop trigger if exists create_profile_after_auth_signup on auth.users;
create trigger create_profile_after_auth_signup
  after insert on auth.users
  for each row
  execute function public.create_profile_for_new_auth_user();

revoke all on function public.create_profile_for_new_auth_user() from public, anon, authenticated;

commit;
