-- Manually recorded inbound phone inquiries are kept separate from
-- discovered online opportunities. This does not modify customer/Auth records.

create table if not exists public.incoming_customer_phone_calls (
  id uuid primary key default gen_random_uuid(),
  contact_name text not null default 'Name not provided'
    check (char_length(contact_name) <= 180),
  phone text
    check (phone is null or (char_length(phone) between 7 and 40 and phone !~ '[^+0-9() .-]')),
  email text
    check (email is null or (email=lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and char_length(email) between 5 and 320)),
  service text not null check (char_length(trim(service)) between 2 and 180),
  location text not null default '' check (char_length(location) <= 180),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'new'
    check (status in ('new','contacted','awaiting_response','walkthrough_scheduled','estimate_sent','job_won','job_lost','payment_received')),
  follow_up_at date,
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (phone is not null or email is not null)
);

create index if not exists incoming_customer_phone_calls_received_idx
  on public.incoming_customer_phone_calls(received_at desc);
create index if not exists incoming_customer_phone_calls_follow_up_idx
  on public.incoming_customer_phone_calls(follow_up_at)
  where follow_up_at is not null;

alter table public.incoming_customer_phone_calls enable row level security;
revoke all on table public.incoming_customer_phone_calls from public, anon;
revoke all on table public.incoming_customer_phone_calls from authenticated;
grant select, insert, update on table public.incoming_customer_phone_calls to authenticated;

create policy incoming_phone_calls_owner_read
  on public.incoming_customer_phone_calls for select to authenticated
  using ((select public.is_ogreena_owner()));
create policy incoming_phone_calls_owner_insert
  on public.incoming_customer_phone_calls for insert to authenticated
  with check ((select public.is_ogreena_owner()) and created_by=(select auth.uid()));
create policy incoming_phone_calls_owner_update
  on public.incoming_customer_phone_calls for update to authenticated
  using ((select public.is_ogreena_owner()))
  with check ((select public.is_ogreena_owner()));
