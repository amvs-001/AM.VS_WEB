begin;

alter table public.profiles
  add column if not exists es_componente boolean not null default false;

update public.profiles
   set es_componente = true
 where rol = 'Componente'
   and es_componente = false;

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
         activo = activo_nuevo,
         es_componente = (nuevo_rol = 'Componente' or es_componente_nuevo)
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

revoke all on function public.create_profile_for_new_auth_user() from public, anon, authenticated;

commit;
