-- Draft only: generate a proper Supabase migration with `supabase migration new`
-- after confirming the repository's linked project and CLI are available.
-- This adds separate business leads; it does not alter customer accounts.

create table if not exists public.business_leads (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'Manual',
  lead_type text not null check (lead_type in ('residential','commercial')),
  customer_name text not null default '' check (char_length(customer_name) <= 180),
  opportunity_type text not null default 'service_request' check (opportunity_type in ('service_request','vendor_registration','public_solicitation','discussion','employment','unverified')),
  service text not null check (char_length(trim(service)) between 2 and 180),
  location text not null check (char_length(trim(location)) between 2 and 180),
  phone text check (phone is null or (char_length(phone) between 7 and 40 and phone !~ '[^+0-9() .-]')),
  email text check (email is null or (email=lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and char_length(email) between 5 and 320)),
  phone_verified boolean not null default false,
  email_verified boolean not null default false,
  business_name_verified boolean not null default false,
  original_url text not null check (original_url ~ '^https://[^[:space:]]+$'),
  contact_method text not null default '' check (char_length(contact_method) <= 1000),
  posted_at date,
  availability_status text not null default 'Unverified' check (char_length(availability_status) <= 240),
  last_verified_at date,
  source_key text generated always as (lower(trim(original_url))) stored unique,
  discovered_at date not null default current_date,
  deadline date,
  frequency text not null default '' check (char_length(frequency) <= 120),
  response text not null default '' check (char_length(response) <= 2000),
  notes text not null default '' check (char_length(notes) <= 4000),
  status text not null default 'new' check (status in ('new','contacted','awaiting_response','walkthrough_scheduled','estimate_sent','job_won','job_lost','payment_received')),
  assigned_employee_id uuid references auth.users(id) on delete set null,
  follow_up_at date,
  quote_cents bigint check (quote_cents is null or quote_cents >= 0),
  job_value_cents bigint check (job_value_cents is null or job_value_cents >= 0),
  won_amount_cents bigint check (won_amount_cents is null or won_amount_cents >= 0),
  amount_paid_cents bigint not null default 0 check (amount_paid_cents >= 0),
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified','expired','paid_access')),
  access_requirement text not null default 'unknown' check (access_requirement in ('free','paid','unknown')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not phone_verified or phone is not null),
  check (not email_verified or email is not null),
  check (not business_name_verified or char_length(trim(customer_name)) > 1)
);
create index if not exists business_leads_follow_up_idx on public.business_leads(follow_up_at) where follow_up_at is not null;
create index if not exists business_leads_status_idx on public.business_leads(status, lead_type, discovered_at desc);
create index if not exists business_leads_assigned_idx on public.business_leads(assigned_employee_id) where assigned_employee_id is not null;

create table if not exists public.business_lead_staff_access (
  employee_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_lead_activity (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.business_leads(id) on delete cascade,
  actor_id uuid default auth.uid() references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('created','status_changed','contacted','note','follow_up_scheduled','updated')),
  summary text not null default '' check (char_length(summary) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists business_lead_activity_timeline_idx on public.business_lead_activity(lead_id, created_at desc);

create table if not exists public.business_lead_sync_runs (
  id uuid primary key default gen_random_uuid(),
  initiated_by uuid default auth.uid() references auth.users(id) on delete set null,
  source text not null check (char_length(trim(source)) between 1 and 180),
  inserted_count integer not null default 0 check (inserted_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  error_count integer not null default 0 check (error_count >= 0),
  status text not null check (status in ('complete','partial','error')),
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  created_at timestamptz not null default now()
);

alter table public.business_leads enable row level security;
alter table public.business_lead_staff_access enable row level security;
alter table public.business_lead_activity enable row level security;
alter table public.business_lead_sync_runs enable row level security;
revoke all on table public.business_leads, public.business_lead_staff_access, public.business_lead_activity, public.business_lead_sync_runs from public, anon;
revoke all on table public.business_lead_staff_access from authenticated;
grant select, insert, update on table public.business_leads to authenticated;
grant select, insert on table public.business_lead_activity to authenticated;
grant select, insert on table public.business_lead_sync_runs to authenticated;
grant select on table public.business_lead_staff_access to authenticated;
-- Trusted scheduled sync workers use the server-side service role; never expose this key to browsers.
grant select, insert, update on table public.business_leads to service_role;
grant select, insert on table public.business_lead_activity, public.business_lead_sync_runs to service_role;

create or replace function private.has_business_lead_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public.is_ogreena_owner()), false) or exists (
    select 1 from public.business_lead_staff_access access_row
    join public.user_roles roles on roles.user_id=access_row.employee_id and roles.role='employee'
    where access_row.employee_id=(select auth.uid()) and access_row.active
  );
$$;
revoke all on function private.has_business_lead_access() from public, anon;
revoke all on function private.has_business_lead_access() from authenticated;

create or replace function public.has_business_lead_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_business_lead_access();
$$;
revoke all on function public.has_business_lead_access() from public, anon;
grant execute on function public.has_business_lead_access() to authenticated;

create or replace function public.set_business_lead_staff_access(target_employee_id uuid, allow_access boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_ogreena_owner()),false) then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.user_roles where user_id=target_employee_id and role='employee') then raise exception 'Active Ogreena worker not found'; end if;
  insert into public.business_lead_staff_access(employee_id,granted_by,active,updated_at)
  values(target_employee_id,(select auth.uid()),allow_access,now())
  on conflict(employee_id) do update set active=excluded.active,granted_by=excluded.granted_by,updated_at=now();
end $$;
revoke all on function public.set_business_lead_staff_access(uuid,boolean) from public, anon;
grant execute on function public.set_business_lead_staff_access(uuid,boolean) to authenticated;

create policy business_leads_read_authorized on public.business_leads for select to authenticated using ((select public.has_business_lead_access()));
create policy business_leads_insert_authorized on public.business_leads for insert to authenticated with check ((select public.has_business_lead_access()) and created_by=(select auth.uid()));
create policy business_leads_update_authorized on public.business_leads for update to authenticated using ((select public.has_business_lead_access())) with check ((select public.has_business_lead_access()));
create policy business_lead_staff_access_owner_read on public.business_lead_staff_access for select to authenticated using ((select public.is_ogreena_owner()));
create policy business_lead_activity_read_authorized on public.business_lead_activity for select to authenticated using ((select public.has_business_lead_access()));
create policy business_lead_activity_insert_authorized on public.business_lead_activity for insert to authenticated with check ((select public.has_business_lead_access()) and actor_id=(select auth.uid()));
create policy business_lead_sync_runs_read_authorized on public.business_lead_sync_runs for select to authenticated using ((select public.has_business_lead_access()));
create policy business_lead_sync_runs_insert_authorized on public.business_lead_sync_runs for insert to authenticated with check ((select public.has_business_lead_access()) and initiated_by=(select auth.uid()));

create or replace function private.log_business_lead_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := coalesce((select auth.uid()),new.created_by);
begin
  if tg_op='INSERT' then
    insert into public.business_lead_activity(lead_id,actor_id,event_type,summary)
    values(new.id,actor,'created','Lead added to the private business tracker');
  elsif old.status is distinct from new.status then
    insert into public.business_lead_activity(lead_id,actor_id,event_type,summary)
    values(new.id,actor,'status_changed','Status changed from '||old.status||' to '||new.status);
  end if;
  return new;
end $$;
revoke all on function private.log_business_lead_status() from public, anon, authenticated;
drop trigger if exists business_leads_log_status on public.business_leads;
create trigger business_leads_log_status after insert or update of status on public.business_leads
for each row execute function private.log_business_lead_status();

-- This draft provides authenticated CSV import only. No daily discovery source or
-- scheduled worker is configured in the current repository.
