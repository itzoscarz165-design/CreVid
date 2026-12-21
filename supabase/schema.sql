-- CreVid optional cloud library. Run in the Supabase SQL Editor before enabling sync.
-- No service-role key is needed or accepted by the browser app.

create table if not exists public.crevid_projects (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 128),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.crevid_project_tombstones (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 128),
  deleted_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.crevid_projects enable row level security;
alter table public.crevid_project_tombstones enable row level security;

-- Default public-schema grants can be broad. Revoke them explicitly, then grant
-- only the operations CreVid uses to the authenticated role.
revoke all on table public.crevid_projects from public;
revoke all on table public.crevid_project_tombstones from public;
revoke all on table public.crevid_projects from anon, authenticated;
revoke all on table public.crevid_project_tombstones from anon, authenticated;
grant select, insert, update, delete on table public.crevid_projects to authenticated;
grant select, insert, update, delete on table public.crevid_project_tombstones to authenticated;

drop policy if exists "CreVid projects select own" on public.crevid_projects;
create policy "CreVid projects select own" on public.crevid_projects
for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "CreVid projects insert own" on public.crevid_projects;
create policy "CreVid projects insert own" on public.crevid_projects
for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "CreVid projects update own" on public.crevid_projects;
create policy "CreVid projects update own" on public.crevid_projects
for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "CreVid projects delete own" on public.crevid_projects;
create policy "CreVid projects delete own" on public.crevid_projects
for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "CreVid tombstones select own" on public.crevid_project_tombstones;
create policy "CreVid tombstones select own" on public.crevid_project_tombstones
for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "CreVid tombstones insert own" on public.crevid_project_tombstones;
create policy "CreVid tombstones insert own" on public.crevid_project_tombstones
for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "CreVid tombstones update own" on public.crevid_project_tombstones;
create policy "CreVid tombstones update own" on public.crevid_project_tombstones
for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "CreVid tombstones delete own" on public.crevid_project_tombstones;
create policy "CreVid tombstones delete own" on public.crevid_project_tombstones
for delete to authenticated using ((select auth.uid()) = user_id);

create index if not exists crevid_projects_user_updated_idx
  on public.crevid_projects (user_id, updated_at desc);
create index if not exists crevid_tombstones_user_deleted_idx
  on public.crevid_project_tombstones (user_id, deleted_at desc);
