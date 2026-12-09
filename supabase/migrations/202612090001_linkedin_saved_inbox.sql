begin;
create table if not exists public.linkedin_saved_inbox (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_url text not null check (job_url ~ '^https://www[.]linkedin[.]com/jobs/view/[0-9]+/$'),
  role text not null check (length(role) <= 200),
  organization text not null check (length(organization) <= 200),
  saved_on text not null check (length(saved_on) <= 80),
  imported_at timestamptz not null default now(),
  dismissed_at timestamptz,
  primary key(user_id, job_url)
);
create index if not exists linkedin_saved_inbox_active
  on public.linkedin_saved_inbox(user_id, imported_at desc, job_url)
  where dismissed_at is null;
create table if not exists public.linkedin_saved_sync_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_success_at timestamptz,
  last_attempt_at timestamptz not null default now(),
  status text not null check (status in ('ok', 'authorization', 'source', 'format'))
);
alter table public.linkedin_saved_inbox enable row level security;
alter table public.linkedin_saved_sync_state enable row level security;
create policy linkedin_inbox_read on public.linkedin_saved_inbox
  for select to authenticated using (user_id = (select auth.uid()));
create policy linkedin_inbox_dismiss on public.linkedin_saved_inbox
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and dismissed_at is not null);
create policy linkedin_sync_state_read on public.linkedin_saved_sync_state
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.linkedin_saved_inbox, public.linkedin_saved_sync_state from public, anon, authenticated;
grant select on public.linkedin_saved_inbox, public.linkedin_saved_sync_state to authenticated;
grant update(dismissed_at) on public.linkedin_saved_inbox to authenticated;
grant all on public.linkedin_saved_inbox, public.linkedin_saved_sync_state to service_role;
create or replace function public.ingest_linkedin_saved_jobs(p_user uuid, p_jobs jsonb)
returns integer language plpgsql set search_path = public, pg_temp as $$
declare added integer;
begin
  insert into public.linkedin_saved_inbox(user_id, job_url, role, organization, saved_on)
  select p_user, job_url, role, organization, saved_on
  from jsonb_to_recordset(p_jobs) as job(job_url text, role text, organization text, saved_on text)
  on conflict (user_id, job_url) do nothing;
  get diagnostics added = row_count;
  insert into public.linkedin_saved_sync_state(user_id, last_success_at, last_attempt_at, status)
    values(p_user, now(), now(), 'ok')
    on conflict(user_id) do update set last_success_at = now(), last_attempt_at = now(), status = 'ok';
  return added;
end $$;
revoke all on function public.ingest_linkedin_saved_jobs(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.ingest_linkedin_saved_jobs(uuid,jsonb) to service_role;
commit;
