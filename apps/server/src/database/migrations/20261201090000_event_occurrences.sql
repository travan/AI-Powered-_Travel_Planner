-- Source observations are server-only; model suggestions never enter this table.
create table public.event_occurrences (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_event_id text not null,
  source_url text not null check (source_url ~ '^https://'),
  license_url text not null check (license_url ~ '^https://'),
  title text not null,
  city_slug text not null references public.cities(slug),
  local_start_date date not null,
  local_end_date date not null,
  timezone text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null check (status in ('scheduled','cancelled','postponed')),
  observed_at timestamptz not null,
  verified_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_occurrence_dates_check check (local_end_date >= local_start_date),
  constraint event_occurrence_source_check check (source <> '' and source_event_id <> '' and title <> ''),
  unique (source, source_event_id, city_slug, local_start_date)
);
create index event_occurrences_city_date_idx
  on public.event_occurrences(city_slug, local_start_date, local_end_date, verified_at desc)
  where status = 'scheduled';
alter table public.event_occurrences enable row level security;
revoke all on public.event_occurrences from public;
do $$ declare role_name text; begin
  foreach role_name in array array['anon','authenticated'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('revoke all on public.event_occurrences from %I',role_name);
    end if;
  end loop;
end $$;
