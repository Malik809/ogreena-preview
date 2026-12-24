-- Owner-only financial workspace. Bank data starts in Plaid Sandbox and is
-- read-only. Plaid access tokens are stored only after application-layer
-- AES-GCM encryption, in a table with no authenticated/anon API grants.
begin;

create table if not exists public.accounting_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_role text not null default 'accountant' check (access_role = 'accountant'),
  active boolean not null default true,
  granted_by uuid not null references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check ((active and revoked_at is null) or (not active))
);
create index if not exists accounting_access_active_idx on public.accounting_access(user_id) where active;

create table if not exists public.accounting_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  plaid_item_id uuid not null,
  plaid_account_id text not null,
  institution_name text not null default '',
  selected_account_ids text[] not null default '{}',
  account_name text not null,
  official_name text not null default '',
  account_type text not null check (account_type in ('depository','credit','investment','loan','other')),
  account_subtype text not null default '',
  mask text not null default '',
  currency_code text not null default 'USD',
  current_balance_cents bigint,
  available_balance_cents bigint,
  credit_limit_cents bigint,
  balance_updated_at timestamptz,
  selected boolean not null default true,
  connection_status text not null default 'connected' check (connection_status in ('connected','needs_reauth','disconnected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(plaid_item_id,plaid_account_id)
);
create index if not exists accounting_bank_accounts_status_idx on public.accounting_bank_accounts(connection_status, institution_name);

create table if not exists public.accounting_transactions (
  id uuid primary key default gen_random_uuid(),
  bank_account_id uuid not null references public.accounting_bank_accounts(id) on delete cascade,
  plaid_transaction_id text not null,
  pending_transaction_id text,
  amount_cents bigint not null,
  currency_code text not null default 'USD',
  merchant_name text not null default '',
  description text not null default '',
  authorized_at date,
  posted_at date,
  pending boolean not null default false,
  category text not null default 'uncategorized' check (category in ('income','equipment','cleaning_supplies','fuel_transportation','employee_expenses','contractor_expenses','advertising_marketing','insurance','bank_fees','other_operating','uncategorized','transfer','personal_review')),
  category_source text not null default 'automatic' check (category_source in ('automatic','owner_override','accountant_override')),
  is_business boolean not null default true,
  stripe_payment_transaction_id uuid references public.payment_transactions(id) on delete set null,
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(bank_account_id,plaid_transaction_id)
);
create index if not exists accounting_transactions_date_idx on public.accounting_transactions(posted_at desc,bank_account_id);
create unique index if not exists accounting_transactions_stripe_reconcile_idx on public.accounting_transactions(stripe_payment_transaction_id) where stripe_payment_transaction_id is not null;

create table if not exists public.accounting_expenses (
  id uuid primary key default gen_random_uuid(),
  description text not null check (char_length(trim(description)) between 2 and 240),
  category text not null check (category in ('equipment','cleaning_supplies','fuel_transportation','employee_expenses','contractor_expenses','advertising_marketing','insurance','bank_fees','other_operating')),
  amount_cents bigint not null check (amount_cents > 0),
  expense_date date not null,
  vendor text not null default '',
  source_key text unique,
  notes text not null default '',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.accounting_expenses add column if not exists bank_transaction_id uuid references public.accounting_transactions(id) on delete set null;
create unique index if not exists accounting_expenses_bank_transaction_idx on public.accounting_expenses(bank_transaction_id) where bank_transaction_id is not null;
create index if not exists accounting_expenses_date_idx on public.accounting_expenses(expense_date desc,category);

create table if not exists public.accounting_receipts (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references public.accounting_transactions(id) on delete cascade,
  expense_id uuid references public.accounting_expenses(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null,
  content_type text not null check (content_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  file_size_bytes integer not null check (file_size_bytes between 1 and 10485760),
  receipt_date date,
  category text,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((transaction_id is not null)::integer + (expense_id is not null)::integer = 1)
);
create index if not exists accounting_receipts_date_idx on public.accounting_receipts(receipt_date desc);

create table if not exists public.accounting_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  record_type text not null,
  record_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists accounting_audit_log_created_idx on public.accounting_audit_log(created_at desc);

-- Encrypted tokens are not readable through the Data API. The service role is
-- used only by authenticated server-side Edge Functions after access checks.
create table if not exists public.accounting_plaid_items (
  id uuid primary key default gen_random_uuid(),
  plaid_item_id text not null unique,
  encrypted_access_token text not null,
  institution_name text not null default '',
  sync_cursor text,
  environment text not null default 'sandbox' check (environment = 'sandbox'),
  status text not null default 'connected' check (status in ('connected','needs_reauth','disconnected')),
  connected_by uuid not null references auth.users(id) on delete restrict,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.accounting_bank_accounts drop constraint if exists accounting_bank_accounts_plaid_item_id_fkey;
alter table public.accounting_bank_accounts add constraint accounting_bank_accounts_plaid_item_id_fkey
  foreign key(plaid_item_id) references public.accounting_plaid_items(id) on delete cascade;

alter table public.accounting_access enable row level security;
alter table public.accounting_bank_accounts enable row level security;
alter table public.accounting_transactions enable row level security;
alter table public.accounting_expenses enable row level security;
alter table public.accounting_receipts enable row level security;
alter table public.accounting_audit_log enable row level security;
alter table public.accounting_plaid_items enable row level security;

revoke all on table public.accounting_access,public.accounting_bank_accounts,public.accounting_transactions,
  public.accounting_expenses,public.accounting_receipts,public.accounting_audit_log,public.accounting_plaid_items
  from public,anon,authenticated;
grant select on table public.accounting_access,public.accounting_bank_accounts,public.accounting_transactions,
  public.accounting_expenses,public.accounting_receipts,public.accounting_audit_log to authenticated;
grant all on table public.accounting_access,public.accounting_bank_accounts,public.accounting_transactions,
  public.accounting_expenses,public.accounting_receipts,public.accounting_audit_log,public.accounting_plaid_items to service_role;
grant usage,select on sequence public.accounting_audit_log_id_seq to service_role;

create or replace function private.has_accounting_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public.is_ogreena_owner()),false) or exists(
    select 1 from public.accounting_access a
    where a.user_id=(select auth.uid()) and a.active and a.access_role='accountant'
  );
$$;
revoke all on function private.has_accounting_access() from public,anon,authenticated;

create or replace function public.has_accounting_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_accounting_access();
$$;
revoke all on function public.has_accounting_access() from public,anon;
grant execute on function public.has_accounting_access() to authenticated;

create or replace function public.set_accounting_access(target_user_id uuid, allow_access boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_ogreena_owner()),false) then raise exception 'Owner access required'; end if;
  if target_user_id is null or target_user_id=(select auth.uid()) then raise exception 'Choose a separate registered accountant account'; end if;
  if allow_access then
    insert into public.accounting_access(user_id,access_role,active,granted_by,granted_at,revoked_at)
    values(target_user_id,'accountant',true,(select auth.uid()),now(),null)
    on conflict(user_id) do update set active=true,granted_by=(select auth.uid()),granted_at=now(),revoked_at=null;
    insert into public.accounting_audit_log(actor_id,action,record_type,record_id)
    values((select auth.uid()),'accountant_access_granted','accounting_access',target_user_id::text);
  else
    update public.accounting_access set active=false,revoked_at=now() where user_id=target_user_id;
    insert into public.accounting_audit_log(actor_id,action,record_type,record_id)
    values((select auth.uid()),'accountant_access_revoked','accounting_access',target_user_id::text);
  end if;
end $$;
revoke all on function public.set_accounting_access(uuid,boolean) from public,anon;
grant execute on function public.set_accounting_access(uuid,boolean) to authenticated;

create policy accounting_access_owner_read on public.accounting_access for select to authenticated
using ((select public.is_ogreena_owner()));
create policy accounting_bank_accounts_finance_read on public.accounting_bank_accounts for select to authenticated
using ((select public.has_accounting_access()));
create policy accounting_transactions_finance_read on public.accounting_transactions for select to authenticated
using ((select public.has_accounting_access()));
create policy accounting_expenses_finance_read on public.accounting_expenses for select to authenticated
using ((select public.has_accounting_access()));
create policy accounting_receipts_finance_read on public.accounting_receipts for select to authenticated
using ((select public.has_accounting_access()));
create policy accounting_audit_owner_read on public.accounting_audit_log for select to authenticated
using ((select public.is_ogreena_owner()));

-- Private receipt storage. No public read or customer access.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('accounting-receipts','accounting-receipts',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy accounting_receipts_read_finance on storage.objects for select to authenticated
using (bucket_id='accounting-receipts' and (select public.has_accounting_access()));
create policy accounting_receipts_insert_finance on storage.objects for insert to authenticated
with check (bucket_id='accounting-receipts' and (select public.has_accounting_access()));
create policy accounting_receipts_delete_finance on storage.objects for delete to authenticated
using (bucket_id='accounting-receipts' and (select public.has_accounting_access()));

commit;
