begin;

alter table public.contact_requests
  add column if not exists privacy_consent_at timestamptz;

create index if not exists idx_contact_requests_email_created_at
  on public.contact_requests (lower(btrim(email)), created_at desc);

create or replace function public.submit_contact_request(
  p_nombre text,
  p_entidad text,
  p_email text,
  p_telefono text,
  p_localidad text,
  p_fecha_evento date,
  p_tipo_evento text,
  p_mensaje text,
  p_privacy_accepted boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_entidad text := btrim(coalesce(p_entidad, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_telefono text := btrim(coalesce(p_telefono, ''));
  v_localidad text := btrim(coalesce(p_localidad, ''));
  v_tipo_evento text := btrim(coalesce(p_tipo_evento, ''));
  v_mensaje text := btrim(coalesce(p_mensaje, ''));
  request_id uuid;
begin
  if char_length(v_nombre) not between 1 and 120
     or char_length(v_entidad) not between 1 and 160
     or char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or char_length(v_telefono) not between 1 and 40
     or char_length(v_localidad) not between 1 and 120
     or p_fecha_evento is null
     or char_length(v_tipo_evento) not between 1 and 120
     or char_length(v_mensaje) not between 10 and 5000
     or p_privacy_accepted is not true then
    raise exception 'Revisa los datos obligatorios del formulario.'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_email, 0));

  if exists (
    select 1
      from public.contact_requests r
     where lower(btrim(r.email)) = v_email
       and r.created_at >= now() - interval '15 minutes'
  ) then
    raise exception 'Ya se recibió una solicitud reciente desde este correo. Inténtalo más tarde.'
      using errcode = 'P0001';
  end if;

  insert into public.contact_requests (
    nombre,
    entidad,
    email,
    telefono,
    localidad,
    fecha_evento,
    tipo_evento,
    mensaje,
    privacy_consent_at
  )
  values (
    v_nombre,
    v_entidad,
    v_email,
    v_telefono,
    v_localidad,
    p_fecha_evento,
    v_tipo_evento,
    v_mensaje,
    now()
  )
  returning id into request_id;

  return request_id;
end;
$$;

revoke all on function public.submit_contact_request(text, text, text, text, text, date, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.submit_contact_request(text, text, text, text, text, date, text, text, boolean)
  to anon, authenticated;

drop policy if exists "Public can insert contact requests" on public.contact_requests;

revoke insert on table public.contact_requests from public, anon, authenticated;
revoke insert (nombre, entidad, email, telefono, localidad, fecha_evento, tipo_evento, mensaje)
  on table public.contact_requests from public, anon, authenticated;
grant select, update, delete on public.contact_requests to authenticated;

commit;
