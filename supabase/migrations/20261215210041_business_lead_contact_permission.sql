-- Track why residential external contact details may be used.
-- Existing records remain unknown until an authorized staff member verifies
-- that contact details were posted for the service inquiry or shared with consent.
alter table public.business_leads
  add column if not exists contact_permission text not null default 'unknown';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'business_leads_contact_permission_check'
      and conrelid = 'public.business_leads'::regclass
  ) then
    alter table public.business_leads
      add constraint business_leads_contact_permission_check
      check (contact_permission in (
        'public_service_inquiry',
        'shared_with_consent',
        'platform_only',
        'unknown'
      ));
  end if;
end $$;
