-- Keep each model dispatch durable when the shared composer runs under a V2 job.
-- A calling or unknown row is never dispatched again after a worker restart.
create table public.planning_generation_ai_stages (
  generation_id uuid not null references public.planning_generations(id) on delete cascade,
  stage text not null check (stage ~ '^(overview|detail|repair|(detail|repair)/[0-9]{3})$'),
  fingerprint text not null,
  state text not null check (state in ('calling','received','unknown','failed')),
  response jsonb,
  error_code text,
  usage jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (generation_id, stage)
);

alter table public.planning_ai_attempts
  drop constraint if exists planning_ai_attempts_strategy_check;
alter table public.planning_ai_attempts
  add constraint planning_ai_attempts_strategy_check
  check (strategy in ('legacy','catalog','catalog_v2','shared_ai_v2'));

alter table public.planning_generation_ai_stages enable row level security;
revoke all on public.planning_generation_ai_stages from public;
do $$ declare role_name text; begin
  foreach role_name in array array['anon','authenticated'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('revoke all on public.planning_generation_ai_stages from %I',role_name);
    end if;
  end loop;
end $$;
