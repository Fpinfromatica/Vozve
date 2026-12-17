-- VozVe: reportes reales, confirmaciones, denuncias y filtro antifake en servidor.
-- Ejecutar una vez en Supabase SQL Editor. Es idempotente en lo razonable:
-- puede volver a ejecutarse sin duplicar tablas, políticas ni triggers.
--
-- Importante: este filtro NO demuestra que una noticia sea falsa. Solo retiene
-- para revisión los reportes con señales simples de riesgo (sensacionalismo,
-- muy poco detalle, enlaces sospechosos, duplicados o ráfagas de publicación).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Perfiles: el código actual ya asume esta tabla y estas columnas.
-- Se crea solo si no existe y se añaden columnas que falten, sin borrar datos.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  alias text,
  region text,
  phone text,
  is_verified boolean not null default false,
  is_banned boolean not null default false,
  ban_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists alias text;
alter table public.profiles add column if not exists region text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists is_verified boolean not null default false;
alter table public.profiles add column if not exists is_banned boolean not null default false;
alter table public.profiles add column if not exists ban_reason text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- El trigger de registro usa ON CONFLICT (id): necesita unicidad en id.
-- Si ya hubiera perfiles duplicados, la migración fallará aquí de forma
-- visible en vez de romper registros futuros.
create unique index if not exists profiles_id_unique_idx
  on public.profiles (id);

alter table public.profiles enable row level security;

drop policy if exists "vozve profiles select own" on public.profiles;
create policy "vozve profiles select own"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

grant select on public.profiles to authenticated;

-- Crea el perfil al registrarse. No se confía en is_verified/is_banned que
-- vengan en los metadatos del cliente: la verificación real es otro hito.
create or replace function public.vozve_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, alias, region, phone, is_verified, is_banned)
  values (
    new.id,
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'alias', '')), 60), ''),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'region', '')), 120), ''),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), 40), ''),
    false,
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists aaa_vozve_handle_new_user on auth.users;
create trigger aaa_vozve_handle_new_user
  after insert on auth.users
  for each row execute function public.vozve_handle_new_user();

create or replace function public.vozve_current_user_is_banned()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_banned from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

-- ---------------------------------------------------------------------------
-- Reportes
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  author_alias text not null default 'Ciudadano',
  author_is_verified boolean not null default false,
  category text not null check (
    category in ('luz', 'agua', 'gasolina', 'internet', 'vialidad', 'noticias', 'seguridad')
  ),
  title text not null check (char_length(trim(title)) between 3 and 140),
  description text not null check (char_length(trim(description)) between 10 and 2000),
  location text not null check (char_length(trim(location)) between 2 and 160),
  photo_url text check (
    photo_url is null
    or (char_length(photo_url) <= 1000 and photo_url ~ '^https://')
  ),
  status text not null default 'published' check (status in ('published', 'held', 'removed')),
  risk_score integer not null default 0 check (risk_score between 0 and 100),
  risk_reasons text[] not null default '{}'::text[],
  confirmations_count integer not null default 0 check (confirmations_count >= 0),
  flags_count integer not null default 0 check (flags_count >= 0),
  removed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reports_feed_idx
  on public.reports (status, created_at desc);
create index if not exists reports_category_feed_idx
  on public.reports (status, category, created_at desc);
create index if not exists reports_author_created_idx
  on public.reports (author_id, created_at desc);

create table if not exists public.report_confirmations (
  report_id uuid not null references public.reports (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

create index if not exists report_confirmations_user_idx
  on public.report_confirmations (user_id, created_at desc);

create table if not exists public.report_flags (
  report_id uuid not null references public.reports (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null default 'posible_noticia_falsa' check (
    reason in ('posible_noticia_falsa', 'spam', 'contenido_ofensivo', 'otro')
  ),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

create index if not exists report_flags_report_idx
  on public.report_flags (report_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Filtro antifake en servidor (antes de insertar).
-- El cliente no puede elegir estado, riesgo, alias verificado ni contadores.
-- ---------------------------------------------------------------------------
create or replace function public.vozve_moderate_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alias text;
  v_is_verified boolean := false;
  v_is_banned boolean := false;
  v_score integer := 0;
  v_reasons text[] := '{}'::text[];
  v_text text;
  v_letters text;
  v_upper text;
  v_link_count integer := 0;
  v_recent_count integer := 0;
  v_duplicate_count integer := 0;
begin
  select p.alias, coalesce(p.is_verified, false), coalesce(p.is_banned, false)
    into v_alias, v_is_verified, v_is_banned
    from public.profiles p
   where p.id = new.author_id;

  if coalesce(v_is_banned, false) then
    raise exception 'Tu cuenta está suspendida y no puede publicar reportes.'
      using errcode = '42501';
  end if;

  new.title := trim(new.title);
  new.description := trim(new.description);
  new.location := trim(new.location);
  new.author_alias := coalesce(nullif(trim(v_alias), ''), 'Ciudadano');
  new.author_is_verified := coalesce(v_is_verified, false);
  new.confirmations_count := 0;
  new.flags_count := 0;
  new.removed_reason := null;
  new.created_at := now();
  new.updated_at := now();

  v_text := lower(new.title || ' ' || new.description);

  if char_length(new.title) < 12 then
    v_score := v_score + 25;
    v_reasons := array_append(v_reasons, 'El título es demasiado corto para entender qué pasó.');
  end if;

  if char_length(new.description) < 30 then
    v_score := v_score + 20;
    v_reasons := array_append(v_reasons, 'La descripción tiene muy poco detalle.');
  end if;

  if char_length(new.location) < 3 then
    v_score := v_score + 20;
    v_reasons := array_append(v_reasons, 'Falta una ubicación clara.');
  end if;

  v_letters := regexp_replace(new.title, '[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]', '', 'g');
  v_upper := regexp_replace(new.title, '[^A-ZÁÉÍÓÚÜÑ]', '', 'g');
  if char_length(v_letters) >= 10
     and char_length(v_upper)::numeric / char_length(v_letters) > 0.7 then
    v_score := v_score + 25;
    v_reasons := array_append(v_reasons, 'El título está escrito casi todo en mayúsculas.');
  end if;

  if (char_length(new.title || new.description)
      - char_length(replace(new.title || new.description, '!', ''))) >= 3 then
    v_score := v_score + 15;
    v_reasons := array_append(v_reasons, 'Usa demasiados signos de exclamación.');
  end if;

  if v_text ~ '(no lo creerás|no lo creeras|escándalo|escandalo|milagro|secreto|conspiración|conspiracion|confirmado 100|difunde antes|comparte antes|urgente urgente|última hora!!!|ultima hora!!!)' then
    v_score := v_score + 25;
    v_reasons := array_append(v_reasons, 'Contiene expresiones sensacionalistas.');
  end if;

  select count(*) into v_link_count
    from regexp_matches(v_text, '(https?://|www\.)', 'g');

  if v_link_count >= 2 then
    v_score := v_score + 25;
    v_reasons := array_append(v_reasons, 'Contiene varios enlaces.');
  elsif v_link_count = 1 then
    v_score := v_score + 10;
    v_reasons := array_append(v_reasons, 'Contiene un enlace que conviene revisar.');
  end if;

  if v_text ~ '(bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|rb\.gy)' then
    v_score := v_score + 30;
    v_reasons := array_append(v_reasons, 'Contiene un enlace acortado sospechoso.');
  end if;

  select count(*) into v_duplicate_count
    from public.reports r
   where r.author_id = new.author_id
     and lower(trim(r.title)) = lower(new.title)
     and r.created_at > now() - interval '24 hours';

  if v_duplicate_count > 0 then
    v_score := v_score + 40;
    v_reasons := array_append(v_reasons, 'Parece un reporte duplicado de las últimas 24 horas.');
  end if;

  select count(*) into v_recent_count
    from public.reports r
   where r.author_id = new.author_id
     and r.created_at > now() - interval '1 hour';

  if v_recent_count >= 5 then
    v_score := v_score + 40;
    v_reasons := array_append(v_reasons, 'Se han publicado demasiados reportes en poco tiempo.');
  end if;

  new.risk_score := least(v_score, 100);
  new.risk_reasons := v_reasons;
  new.status := case when new.risk_score >= 50 then 'held' else 'published' end;

  return new;
end;
$$;

drop trigger if exists vozve_moderate_report_before_insert on public.reports;
create trigger vozve_moderate_report_before_insert
  before insert on public.reports
  for each row execute function public.vozve_moderate_report();

create or replace function public.vozve_touch_report()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists vozve_touch_report_before_update on public.reports;
create trigger vozve_touch_report_before_update
  before update on public.reports
  for each row execute function public.vozve_touch_report();

-- Contador de confirmaciones mantenido en servidor.
create or replace function public.vozve_sync_confirmation_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report_id uuid := coalesce(new.report_id, old.report_id);
begin
  update public.reports r
     set confirmations_count = (
       select count(*) from public.report_confirmations c where c.report_id = v_report_id
     )
   where r.id = v_report_id;
  return coalesce(new, old);
end;
$$;

drop trigger if exists vozve_sync_confirmation_count_after_change on public.report_confirmations;
create trigger vozve_sync_confirmation_count_after_change
  after insert or delete on public.report_confirmations
  for each row execute function public.vozve_sync_confirmation_count();

-- Tres denuncias de usuarios distintos retiran el reporte del feed.
-- No borra el registro: queda como removed para poder revisarlo/apelarlo.
create or replace function public.vozve_handle_report_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_flags integer;
begin
  select count(*) into v_flags
    from public.report_flags f
   where f.report_id = new.report_id;

  update public.reports r
     set flags_count = v_flags,
         status = case when v_flags >= 3 then 'removed' else r.status end,
         removed_reason = case
           when v_flags >= 3 then 'Retirado automáticamente tras 3 denuncias de la comunidad.'
           else r.removed_reason
         end
   where r.id = new.report_id;

  return new;
end;
$$;

drop trigger if exists vozve_handle_report_flag_after_insert on public.report_flags;
create trigger vozve_handle_report_flag_after_insert
  after insert on public.report_flags
  for each row execute function public.vozve_handle_report_flag();

-- Las funciones de trigger no deben poder llamarse como API pública.
revoke all on function public.vozve_handle_new_user() from public, anon, authenticated;
revoke all on function public.vozve_moderate_report() from public, anon, authenticated;
revoke all on function public.vozve_touch_report() from public, anon, authenticated;
revoke all on function public.vozve_sync_confirmation_count() from public, anon, authenticated;
revoke all on function public.vozve_handle_report_flag() from public, anon, authenticated;
revoke all on function public.vozve_current_user_is_banned() from public, anon;
grant execute on function public.vozve_current_user_is_banned() to authenticated;

-- ---------------------------------------------------------------------------
-- RLS y permisos
-- ---------------------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.report_confirmations enable row level security;
alter table public.report_flags enable row level security;

revoke all on public.reports from anon, authenticated;
revoke all on public.report_confirmations from anon, authenticated;
revoke all on public.report_flags from anon, authenticated;

grant select on public.reports to anon, authenticated;
grant insert on public.reports to authenticated;
grant select, insert, delete on public.report_confirmations to authenticated;
grant select, insert on public.report_flags to authenticated;

drop policy if exists "vozve reports select published or own" on public.reports;
create policy "vozve reports select published or own"
  on public.reports
  for select
  to anon, authenticated
  using (status = 'published' or author_id = auth.uid());

drop policy if exists "vozve reports insert own not banned" on public.reports;
create policy "vozve reports insert own not banned"
  on public.reports
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and not public.vozve_current_user_is_banned()
  );

-- Sin políticas de update/delete para clientes: nadie puede cambiar el estado,
-- el riesgo ni los contadores desde la app.

drop policy if exists "vozve confirmations select own" on public.report_confirmations;
create policy "vozve confirmations select own"
  on public.report_confirmations
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "vozve confirmations insert own" on public.report_confirmations;
create policy "vozve confirmations insert own"
  on public.report_confirmations
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and not public.vozve_current_user_is_banned()
    and exists (
      select 1
        from public.reports r
       where r.id = report_id
         and r.status = 'published'
         and r.author_id <> auth.uid()
    )
  );

drop policy if exists "vozve confirmations delete own" on public.report_confirmations;
create policy "vozve confirmations delete own"
  on public.report_confirmations
  for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "vozve flags select own" on public.report_flags;
create policy "vozve flags select own"
  on public.report_flags
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "vozve flags insert own" on public.report_flags;
create policy "vozve flags insert own"
  on public.report_flags
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and not public.vozve_current_user_is_banned()
    and exists (
      select 1
        from public.reports r
       where r.id = report_id
         and r.status = 'published'
         and r.author_id <> auth.uid()
    )
  );

-- Sin update/delete de denuncias para clientes: evita retirar denuncias para
-- manipular el umbral de retirada.

-- Realtime opcional para el feed, si la publicación existe en el proyecto.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
         from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'reports'
     ) then
    alter publication supabase_realtime add table public.reports;
  end if;
end;
$$;

comment on table public.reports is
  'Reportes ciudadanos de VozVe. status: published, held (retenido por riesgo) o removed.';
comment on table public.report_confirmations is
  'Confirmaciones «a mí también me pasa», una por usuario y reporte.';
comment on table public.report_flags is
  'Denuncias de la comunidad, una por usuario y reporte. Con 3, el reporte se retira.';
