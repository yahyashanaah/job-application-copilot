create extension if not exists pgcrypto;

create table if not exists public.candidate_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text,
  headline text,
  summary text,
  years_experience numeric,
  target_roles text[] not null default '{}',
  locations text[] not null default '{}',
  skills text[] not null default '{}',
  skill_groups jsonb not null default '{}'::jsonb,
  education jsonb not null default '[]'::jsonb,
  experience jsonb not null default '[]'::jsonb,
  projects jsonb not null default '[]'::jsonb,
  certifications jsonb not null default '[]'::jsonb,
  languages text[] not null default '{}',
  raw_profile jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.private_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  candidate_profile_id uuid references public.candidate_profiles(id) on delete cascade,
  email text,
  phone text,
  linkedin text,
  address text,
  website text,
  github text,
  raw_contact jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  candidate_profile_id uuid references public.candidate_profiles(id) on delete set null,
  original_filename text,
  file_type text,
  storage_bucket text,
  storage_path text,
  extracted_text text,
  extraction_status text not null default 'pending'
    check (extraction_status in ('pending', 'extracting', 'structured', 'needs_review', 'failed')),
  warnings text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.discovery_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  query text not null,
  location text,
  sources text[] not null default '{}',
  posted_within_days integer,
  raw_limit integer not null default 50,
  save_limit integer not null default 10,
  min_score integer not null default 60,
  status text not null default 'pending'
    check (status in ('pending', 'running', 'completed', 'partial', 'failed')),
  warnings jsonb not null default '[]'::jsonb,
  stats jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.saved_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  discovery_run_id uuid references public.discovery_runs(id) on delete set null,
  external_id text,
  title text not null,
  company text,
  location text,
  platform text not null default 'Other',
  link text,
  source_url text,
  description text,
  posted_at date,
  posted_age text,
  salary text,
  status text not null default 'saved'
    check (status in ('saved', 'needs_review', 'shortlisted', 'applied', 'interview', 'rejected', 'archived', 'skipped')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, link)
);

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  saved_job_id uuid not null references public.saved_jobs(id) on delete cascade,
  candidate_profile_id uuid references public.candidate_profiles(id) on delete set null,
  score integer not null check (score >= 0 and score <= 100),
  recommendation text,
  matched_role text,
  matched_roles text[] not null default '{}',
  matched_skills text[] not null default '{}',
  missing_skills text[] not null default '{}',
  matched_skill_groups jsonb not null default '{}'::jsonb,
  seniority_fit text,
  location_fit text,
  reason text,
  score_breakdown jsonb not null default '{}'::jsonb,
  model_provider text,
  model_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.application_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  saved_job_id uuid not null references public.saved_jobs(id) on delete cascade,
  event_type text not null,
  from_status text,
  to_status text,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_candidate_profiles_user_active on public.candidate_profiles(user_id, is_active);
create index if not exists idx_private_contacts_user on public.private_contacts(user_id);
create index if not exists idx_resumes_user on public.resumes(user_id);
create index if not exists idx_discovery_runs_user_created on public.discovery_runs(user_id, created_at desc);
create index if not exists idx_saved_jobs_user_status on public.saved_jobs(user_id, status);
create index if not exists idx_saved_jobs_user_platform on public.saved_jobs(user_id, platform);
create index if not exists idx_saved_jobs_user_created on public.saved_jobs(user_id, created_at desc);
create index if not exists idx_match_results_user_job on public.match_results(user_id, saved_job_id);
create index if not exists idx_application_events_user_job_created on public.application_events(user_id, saved_job_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_candidate_profiles_updated_at on public.candidate_profiles;
create trigger set_candidate_profiles_updated_at
before update on public.candidate_profiles
for each row execute function public.set_updated_at();

drop trigger if exists set_private_contacts_updated_at on public.private_contacts;
create trigger set_private_contacts_updated_at
before update on public.private_contacts
for each row execute function public.set_updated_at();

drop trigger if exists set_resumes_updated_at on public.resumes;
create trigger set_resumes_updated_at
before update on public.resumes
for each row execute function public.set_updated_at();

drop trigger if exists set_discovery_runs_updated_at on public.discovery_runs;
create trigger set_discovery_runs_updated_at
before update on public.discovery_runs
for each row execute function public.set_updated_at();

drop trigger if exists set_saved_jobs_updated_at on public.saved_jobs;
create trigger set_saved_jobs_updated_at
before update on public.saved_jobs
for each row execute function public.set_updated_at();

drop trigger if exists set_match_results_updated_at on public.match_results;
create trigger set_match_results_updated_at
before update on public.match_results
for each row execute function public.set_updated_at();

alter table public.candidate_profiles enable row level security;
alter table public.private_contacts enable row level security;
alter table public.resumes enable row level security;
alter table public.discovery_runs enable row level security;
alter table public.saved_jobs enable row level security;
alter table public.match_results enable row level security;
alter table public.application_events enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.candidate_profiles to authenticated;
grant select, insert, update, delete on public.private_contacts to authenticated;
grant select, insert, update, delete on public.resumes to authenticated;
grant select, insert, update, delete on public.discovery_runs to authenticated;
grant select, insert, update, delete on public.saved_jobs to authenticated;
grant select, insert, update, delete on public.match_results to authenticated;
grant select, insert, update, delete on public.application_events to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'candidate_profiles',
    'private_contacts',
    'resumes',
    'discovery_runs',
    'saved_jobs',
    'match_results',
    'application_events'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', table_name || '_select_own', table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      table_name || '_select_own',
      table_name
    );

    execute format('drop policy if exists %I on public.%I', table_name || '_insert_own', table_name);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      table_name || '_insert_own',
      table_name
    );

    execute format('drop policy if exists %I on public.%I', table_name || '_update_own', table_name);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      table_name || '_update_own',
      table_name
    );

    execute format('drop policy if exists %I on public.%I', table_name || '_delete_own', table_name);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      table_name || '_delete_own',
      table_name
    );
  end loop;
end;
$$;
