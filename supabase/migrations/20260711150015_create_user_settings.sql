create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferred_language text not null default 'English',
  timezone text not null default 'Asia/Dubai',
  default_location text not null default '',
  posted_within_days integer check (posted_within_days in (1, 3, 7, 14, 30) or posted_within_days is null),
  min_match_score integer not null default 60 check (min_match_score between 0 and 100),
  save_limit integer not null default 10 check (save_limit between 1 and 50),
  work_mode text not null default 'any' check (work_mode in ('any', 'onsite', 'remote', 'hybrid')),
  default_sources text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

grant select, insert, update, delete on public.user_settings to authenticated;

create policy user_settings_select_own
on public.user_settings for select
to authenticated
using ((select auth.uid()) = user_id);

create policy user_settings_insert_own
on public.user_settings for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy user_settings_update_own
on public.user_settings for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy user_settings_delete_own
on public.user_settings for delete
to authenticated
using ((select auth.uid()) = user_id);

drop trigger if exists set_user_settings_updated_at on public.user_settings;
create trigger set_user_settings_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();
