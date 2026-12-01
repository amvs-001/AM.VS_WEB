begin;

create table if not exists public.rehearsals (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  descripcion text not null default '' check (char_length(descripcion) <= 1000),
  starts_at timestamptz not null,
  lugar text not null check (char_length(btrim(lugar)) between 1 and 160),
  estado text not null default 'programado'
    check (estado in ('programado', 'cancelado')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rehearsals_starts_at
  on public.rehearsals (starts_at, estado);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in (
    'news',
    'event',
    'agenda_change',
    'rehearsal',
    'private',
    'music_assignment',
    'music_resource'
  )),
  titulo text not null check (char_length(titulo) between 1 and 160),
  mensaje text not null default '' check (char_length(mensaje) <= 1200),
  path text not null default '/zona-componente'
    check (path ~ '^/[A-Za-z0-9/%._-]*$' and path !~ '^//'),
  entity_id uuid,
  leida_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient_created
  on public.notifications (recipient_id, created_at desc);
create index if not exists idx_notifications_recipient_unread
  on public.notifications (recipient_id, created_at desc)
  where leida_at is null;

create table if not exists public.notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in (
    'news',
    'event',
    'agenda_change',
    'rehearsal',
    'private',
    'music_assignment',
    'music_resource'
  )),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, tipo)
);

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  accion text not null check (accion in ('insert', 'update', 'delete')),
  entidad text not null,
  entidad_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_log_created
  on public.activity_log (created_at desc);

create table if not exists public.site_analytics_daily (
  dia date not null default current_date,
  path text not null
    check (
      char_length(path) between 1 and 255
      and path ~ '^/[A-Za-z0-9/%._-]*$'
      and path !~ '^//'
       and path !~ '(^|/)\.\.?(/|$)'
      and path !~ '^/(admin|registro|zona-componente)(/|$)'
      and position('?' in path) = 0
      and position('#' in path) = 0
    ),
  dispositivo text not null check (dispositivo in ('mobile', 'tablet', 'desktop')),
  vistas bigint not null default 0 check (vistas >= 0),
  primary key (dia, path, dispositivo)
);

create table if not exists public.backup_runs (
  workflow_run_id text primary key,
  estado text not null check (estado in ('running', 'succeeded', 'failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  artifact_name text,
  error_summary text
);

alter table public.rehearsals enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.activity_log enable row level security;
alter table public.site_analytics_daily enable row level security;
alter table public.backup_runs enable row level security;

revoke all on public.rehearsals, public.notifications, public.notification_preferences,
  public.activity_log, public.site_analytics_daily, public.backup_runs
  from public, anon, authenticated;

grant select, insert, update on public.rehearsals to authenticated;
grant select on public.notifications to authenticated;
grant update (leida_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
grant select on public.activity_log, public.site_analytics_daily, public.backup_runs to authenticated;

drop policy if exists "Admins manage rehearsals" on public.rehearsals;
create policy "Admins manage rehearsals"
  on public.rehearsals
  for all to authenticated
  using ((select public.has_admin_role()))
  with check ((select public.has_admin_role()));

drop policy if exists "Components read rehearsals" on public.rehearsals;
create policy "Components read rehearsals"
  on public.rehearsals
  for select to authenticated
  using ((select public.has_component_access()));

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications"
  on public.notifications
  for select to authenticated
  using (recipient_id = (select auth.uid()));

drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read"
  on public.notifications
  for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

drop policy if exists "Users manage own notification preferences" on public.notification_preferences;
create policy "Users manage own notification preferences"
  on public.notification_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Admins read activity log" on public.activity_log;
create policy "Admins read activity log"
  on public.activity_log
  for select to authenticated
  using ((select public.has_admin_role()));

drop policy if exists "Superadmins read analytics" on public.site_analytics_daily;
create policy "Superadmins read analytics"
  on public.site_analytics_daily
  for select to authenticated
  using ((select public.has_superadmin_role()));

drop policy if exists "Superadmins read backup history" on public.backup_runs;
create policy "Superadmins read backup history"
  on public.backup_runs
  for select to authenticated
  using ((select public.has_superadmin_role()));

insert into public.site_settings (clave, valor)
values
  ('maintenance_mode', 'false'),
  ('maintenance_message', 'Estamos realizando tareas de mantenimiento. Volveremos pronto.')
on conflict (clave) do nothing;

create or replace function public.enqueue_notification(
  p_user_id uuid,
  p_tipo text,
  p_titulo text,
  p_mensaje text,
  p_path text,
  p_entity_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null
     or p_tipo not in (
       'news', 'event', 'agenda_change', 'rehearsal',
       'private', 'music_assignment', 'music_resource'
     )
     or p_titulo is null
     or char_length(btrim(p_titulo)) = 0
     or char_length(p_titulo) > 160
     or char_length(coalesce(p_mensaje, '')) > 1200
     or p_path is null
     or p_path !~ '^/[A-Za-z0-9/%._-]*$'
     or p_path ~ '^//'
     or p_path ~ '(^|/)\.\.?(/|$)'
     or position('?' in p_path) > 0
     or position('#' in p_path) > 0
     then
    return false;
  end if;

  if not exists (
    select 1
      from public.profiles p
     where p.id = p_user_id
       and p.activo = true
  ) then
    return false;
  end if;

  if exists (
    select 1
      from public.notification_preferences np
     where np.user_id = p_user_id
       and np.tipo = p_tipo
       and np.enabled = false
  ) then
    return false;
  end if;

  insert into public.notifications (recipient_id, tipo, titulo, mensaje, path, entity_id)
  values (
    p_user_id,
    p_tipo,
    btrim(p_titulo),
    coalesce(p_mensaje, ''),
    p_path,
    p_entity_id
  );
  return true;
end;
$$;

revoke all on function public.enqueue_notification(uuid, text, text, text, text, uuid)
  from public, anon, authenticated;

create or replace function public.notify_component_profiles(
  p_tipo text,
  p_titulo text,
  p_mensaje text,
  p_path text,
  p_entity_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  component_user record;
begin
  for component_user in
    select p.id
      from public.profiles p
     where p.activo = true
       and (p.rol = 'Componente' or p.es_componente = true)
  loop
    perform public.enqueue_notification(
      component_user.id,
      p_tipo,
      p_titulo,
      p_mensaje,
      p_path,
      p_entity_id
    );
  end loop;
end;
$$;

revoke all on function public.notify_component_profiles(text, text, text, text, uuid)
  from public, anon, authenticated;

create or replace function public.notify_rehearsal_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  notification_title text;
  notification_body text;
begin
  if tg_op = 'UPDATE'
     and new.titulo is not distinct from old.titulo
     and new.descripcion is not distinct from old.descripcion
     and new.starts_at is not distinct from old.starts_at
     and new.lugar is not distinct from old.lugar
     and new.estado is not distinct from old.estado then
    return new;
  end if;

  notification_title := case
    when new.estado = 'cancelado' then 'Ensayo cancelado: ' || new.titulo
    when tg_op = 'INSERT' then 'Nuevo ensayo: ' || new.titulo
    else 'Ensayo actualizado: ' || new.titulo
  end;
  notification_body := concat_ws(
    ' · ',
    to_char(new.starts_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'),
    nullif(btrim(new.lugar), ''),
    nullif(btrim(new.descripcion), '')
  );

  perform public.notify_component_profiles(
    'rehearsal',
    notification_title,
    notification_body,
    '/zona-componente',
    new.id
  );
  return new;
end;
$$;

drop trigger if exists notify_rehearsal_changes on public.rehearsals;
create trigger notify_rehearsal_changes
  after insert or update on public.rehearsals
  for each row execute function public.notify_rehearsal_changes();
revoke all on function public.notify_rehearsal_changes() from public, anon, authenticated;

create or replace function public.notify_public_content_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_path text;
  current_title text;
  current_body text;
  notification_type text;
begin
  if tg_table_name = 'news' then
    if new.estado <> 'publicada'
       or (new.programada_para is not null and new.programada_para > now())
       or (
         tg_op = 'UPDATE'
         and old.estado = 'publicada'
         and old.programada_para is not distinct from new.programada_para
         and old.titulo is not distinct from new.titulo
         and old.resumen is not distinct from new.resumen
       ) then
      return new;
    end if;
    event_path := '/noticias/' || new.slug;
    current_title := 'Nueva noticia: ' || new.titulo;
    current_body := coalesce(nullif(btrim(new.resumen), ''), 'Ya puedes consultar la nueva noticia.');
    notification_type := 'news';
  else
    if new.estado <> 'proxima'
       and not (
         tg_op = 'UPDATE'
         and new.estado = 'cancelada'
         and old.estado is distinct from new.estado
       ) then
      return new;
    end if;

    if tg_op = 'UPDATE'
       and new.titulo is not distinct from old.titulo
       and new.descripcion is not distinct from old.descripcion
       and new.fecha is not distinct from old.fecha
       and new.hora is not distinct from old.hora
       and new.lugar is not distinct from old.lugar
       and new.localidad is not distinct from old.localidad
       and new.estado is not distinct from old.estado then
      return new;
    end if;

    event_path := '/actuaciones/' || new.id::text;
    notification_type := case when tg_op = 'INSERT' then 'event' else 'agenda_change' end;
    current_title := case
      when new.estado = 'cancelada' then 'Actuación cancelada: ' || new.titulo
      when tg_op = 'INSERT' then 'Nueva actuación: ' || new.titulo
      else 'Cambio en la agenda: ' || new.titulo
    end;
    current_body := concat_ws(
      ' · ',
      case when new.fecha is null then null else to_char(new.fecha, 'DD/MM/YYYY') end,
      nullif(btrim(new.hora::text), ''),
      nullif(btrim(new.lugar), ''),
      nullif(btrim(new.localidad), '')
    );
  end if;

  perform public.notify_component_profiles(
    notification_type,
    current_title,
    current_body,
    event_path,
    new.id
  );
  return new;
end;
$$;

drop trigger if exists notify_news_changes on public.news;
create trigger notify_news_changes
  after insert or update on public.news
  for each row execute function public.notify_public_content_changes();

drop trigger if exists notify_event_changes on public.events;
create trigger notify_event_changes
  after insert or update on public.events
  for each row execute function public.notify_public_content_changes();
revoke all on function public.notify_public_content_changes() from public, anon, authenticated;

create or replace function public.notify_music_assignment_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_assignment public.music_assignments;
  voice_name text;
  march_title text;
begin
  if tg_op = 'DELETE' then
    target_assignment := old;
  else
    target_assignment := new;
  end if;

  select v.nombre, r.titulo
    into voice_name, march_title
    from public.music_voices v
    join public.repertoire r on r.id = v.repertoire_id
   where v.id = target_assignment.voice_id;

  perform public.enqueue_notification(
    target_assignment.profile_id,
    'music_assignment',
    case when tg_op = 'DELETE' then 'Asignación musical retirada' else 'Nueva asignación musical' end,
    concat_ws(' · ', nullif(march_title, ''), nullif(voice_name, '')),
    '/zona-componente',
    target_assignment.voice_id
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_music_assignment_changes on public.music_assignments;
create trigger notify_music_assignment_changes
  after insert or delete on public.music_assignments
  for each row execute function public.notify_music_assignment_changes();
revoke all on function public.notify_music_assignment_changes() from public, anon, authenticated;

create or replace function public.notify_music_resource_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user record;
  march_title text;
begin
  if new.is_current is not true then
    return new;
  end if;

  select r.titulo into march_title
    from public.repertoire r
   where r.id = new.repertoire_id;

  for target_user in
    select distinct a.profile_id
      from public.music_assignments a
      join public.music_voices v on v.id = a.voice_id
     where v.repertoire_id = new.repertoire_id
       and (new.voice_id is null or v.id = new.voice_id)
  loop
    perform public.enqueue_notification(
      target_user.profile_id,
      'music_resource',
      'Nuevo recurso musical: ' || new.titulo,
      concat_ws(' · ', nullif(march_title, ''), new.tipo),
      '/zona-componente',
      new.id
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists notify_music_resource_changes on public.music_resources;
create trigger notify_music_resource_changes
  after insert on public.music_resources
  for each row execute function public.notify_music_resource_changes();
revoke all on function public.notify_music_resource_changes() from public, anon, authenticated;

create or replace function public.send_private_notice(
  p_titulo text,
  p_mensaje text,
  p_recipient_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user record;
  sent_count integer := 0;
begin
  if not public.has_admin_role() then
    raise exception 'No autorizado';
  end if;
  if nullif(btrim(p_titulo), '') is null or char_length(p_titulo) > 160 then
    raise exception 'El título es obligatorio y no puede superar 160 caracteres';
  end if;
  if char_length(coalesce(p_mensaje, '')) > 1200 then
    raise exception 'El aviso no puede superar 1200 caracteres';
  end if;

  if p_recipient_id is not null then
    if not exists (
      select 1 from public.profiles p
       where p.id = p_recipient_id
         and p.activo = true
         and (p.rol = 'Componente' or p.es_componente = true)
    ) then
      raise exception 'El destinatario no es un componente activo';
    end if;
    if public.enqueue_notification(
      p_recipient_id, 'private', btrim(p_titulo), coalesce(p_mensaje, ''),
      '/zona-componente', null
    ) then
      return 1;
    end if;
    return 0;
  end if;

  for target_user in
    select p.id
      from public.profiles p
     where p.activo = true
       and (p.rol = 'Componente' or p.es_componente = true)
  loop
    if public.enqueue_notification(
      target_user.id, 'private', btrim(p_titulo), coalesce(p_mensaje, ''),
      '/zona-componente', null
    ) then
      sent_count := sent_count + 1;
    end if;
  end loop;
  return sent_count;
end;
$$;

revoke all on function public.send_private_notice(text, text, uuid) from public, anon;
grant execute on function public.send_private_notice(text, text, uuid) to authenticated;

create or replace function public.record_admin_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed_row jsonb;
  changed_action text;
  target_id text;
begin
  if (select auth.uid()) is null or not public.has_admin_role() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  changed_action := lower(tg_op);
  if tg_op = 'DELETE' then
    changed_row := to_jsonb(old);
  else
    changed_row := to_jsonb(new);
  end if;
  target_id := coalesce(
    changed_row ->> 'id',
    changed_row ->> 'clave',
    changed_row ->> 'slug',
    changed_row ->> 'user_id'
  );

  insert into public.activity_log (actor_id, accion, entidad, entidad_id)
  values ((select auth.uid()), changed_action, tg_table_name, target_id);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.record_admin_activity() from public, anon, authenticated;

do $$
declare
  target_table text;
begin
  foreach target_table in array array[
    'news',
    'events',
    'repertoire',
    'gallery_albums',
    'gallery_items',
    'members',
    'sponsors',
    'timeline',
    'site_settings',
    'custom_pages',
    'profiles',
    'music_voices',
    'music_assignments',
    'music_resources',
    'rehearsals'
  ]
  loop
    execute format('drop trigger if exists audit_admin_changes on public.%I', target_table);
    execute format(
      'create trigger audit_admin_changes after insert or update or delete on public.%I for each row execute function public.record_admin_activity()',
      target_table
    );
  end loop;
end;
$$;

create or replace function public.record_public_page_view(
  p_path text,
  p_device text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_path is null
     or char_length(p_path) > 255
     or p_path !~ '^/[A-Za-z0-9/%._-]*$'
     or p_path ~ '^//'
     or p_path ~ '(^|/)\.\.?(/|$)'
     or p_path ~ '^/(admin|registro|zona-componente)(/|$)'
     or position('?' in p_path) > 0
     or position('#' in p_path) > 0 then
    raise exception 'Ruta pública no válida';
  end if;
  if p_device not in ('mobile', 'tablet', 'desktop') then
    raise exception 'Tipo de dispositivo no válido';
  end if;

  insert into public.site_analytics_daily as current_day (dia, path, dispositivo, vistas)
  values (current_date, p_path, p_device, 1)
  on conflict (dia, path, dispositivo)
  do update set vistas = least(current_day.vistas + 1, 10000000);
end;
$$;

revoke all on function public.record_public_page_view(text, text) from public;
grant execute on function public.record_public_page_view(text, text) to anon, authenticated;

create or replace function public.get_site_analytics(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
  start_day date;
begin
  if not public.has_superadmin_role() then
    raise exception 'Solo el superadministrador puede consultar las estadísticas';
  end if;
  if p_days is null or p_days not in (7, 30, 90, 365) then
    raise exception 'El periodo debe ser 7, 30, 90 o 365 días';
  end if;
  start_day := current_date - (p_days - 1);

  select jsonb_build_object(
    'days', p_days,
    'totalViews', coalesce((
      select sum(a.vistas) from public.site_analytics_daily a where a.dia >= start_day
    ), 0),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', daily.dia, 'views', daily.views) order by daily.dia)
        from (
          select a.dia, sum(a.vistas) as views
            from public.site_analytics_daily a
           where a.dia >= start_day
           group by a.dia
        ) daily
    ), '[]'::jsonb),
    'topPages', coalesce((
      select jsonb_agg(jsonb_build_object('path', top.path, 'views', top.views) order by top.views desc, top.path)
        from (
          select a.path, sum(a.vistas) as views
            from public.site_analytics_daily a
           where a.dia >= start_day
           group by a.path
           order by sum(a.vistas) desc, a.path
           limit 10
        ) top
    ), '[]'::jsonb),
    'topNews', coalesce((
      select jsonb_agg(jsonb_build_object('path', top.path, 'views', top.views) order by top.views desc, top.path)
        from (
          select a.path, sum(a.vistas) as views
            from public.site_analytics_daily a
           where a.dia >= start_day and a.path like '/noticias/%'
           group by a.path
           order by sum(a.vistas) desc, a.path
           limit 10
        ) top
    ), '[]'::jsonb),
    'topRepertoire', coalesce((
      select jsonb_agg(jsonb_build_object('path', top.path, 'views', top.views) order by top.views desc, top.path)
        from (
          select a.path, sum(a.vistas) as views
            from public.site_analytics_daily a
           where a.dia >= start_day and a.path like '/repertorio/%'
           group by a.path
           order by sum(a.vistas) desc, a.path
           limit 10
        ) top
    ), '[]'::jsonb),
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('device', device.dispositivo, 'views', device.views) order by device.dispositivo)
        from (
          select a.dispositivo, sum(a.vistas) as views
            from public.site_analytics_daily a
           where a.dia >= start_day
           group by a.dispositivo
        ) device
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.get_site_analytics(integer) from public, anon;
grant execute on function public.get_site_analytics(integer) to authenticated;

commit;
