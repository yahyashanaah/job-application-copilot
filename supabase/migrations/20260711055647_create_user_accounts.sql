create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.user_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_accounts enable row level security;
grant select, insert, update, delete on public.user_accounts to authenticated;

create policy user_accounts_select_own
on public.user_accounts for select
to authenticated
using ((select auth.uid()) = user_id);

create policy user_accounts_insert_own
on public.user_accounts for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy user_accounts_update_own
on public.user_accounts for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy user_accounts_delete_own
on public.user_accounts for delete
to authenticated
using ((select auth.uid()) = user_id);

create trigger set_user_accounts_updated_at
before update on public.user_accounts
for each row execute function public.set_updated_at();

create or replace function private.create_user_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_accounts (user_id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'username',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    )
  )
  on conflict (user_id) do update set
    email = excluded.email,
    display_name = excluded.display_name,
    avatar_url = excluded.avatar_url,
    updated_at = now();
  return new;
end;
$$;

revoke all on function private.create_user_account() from public, anon, authenticated;

drop trigger if exists create_user_account_after_signup on auth.users;
create trigger create_user_account_after_signup
after insert or update of email, raw_user_meta_data on auth.users
for each row execute function private.create_user_account();

insert into public.user_accounts (user_id, email, display_name, avatar_url)
select
  id,
  email,
  coalesce(
    raw_user_meta_data ->> 'username',
    raw_user_meta_data ->> 'full_name',
    raw_user_meta_data ->> 'name'
  ),
  coalesce(
    raw_user_meta_data ->> 'avatar_url',
    raw_user_meta_data ->> 'picture'
  )
from auth.users
on conflict (user_id) do nothing;
