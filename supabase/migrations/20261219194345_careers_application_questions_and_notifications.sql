-- Extend the current private application flow. Keep the existing RLS policy and
-- account relationships in place. This migration does not create employee roles.
alter table public.job_applications
  add column if not exists form_responses jsonb not null default '{}'::jsonb;

create or replace function private.valid_job_application_responses(p_responses jsonb)
returns boolean language sql immutable set search_path='' as $$
  select case when jsonb_typeof(p_responses)='object' then
    pg_column_size(p_responses)<=16000
    and (select count(*)<=12 from jsonb_object_keys(p_responses))
    and not exists (
      select 1 from jsonb_each(p_responses) as response(key,value)
      where response.key <> all(array[
        'home_address','driver_license_status','vehicle_access','vehicle_insurance',
        'languages','availability_details','team_motivation','equipment_lifting',
        'prior_cleaning_experience','available_start_date','environmental_interests',
        'additional_information'
      ]::text[])
      or case when response.key='languages' then
        case when jsonb_typeof(response.value)='array' then
          jsonb_array_length(response.value)>20 or exists(
            select 1 from jsonb_array_elements(response.value) as language(value)
            where jsonb_typeof(language.value)<>'string'
              or char_length(language.value #>> '{}') not between 1 and 60
          )
        else true end
      else jsonb_typeof(response.value)<>'string'
        or char_length(response.value #>> '{}')>2000
      end
    )
  else false end;
$$;
revoke all on function private.valid_job_application_responses(jsonb) from public,anon,authenticated;

alter table public.job_applications
  drop constraint if exists job_applications_service_categories_allowed;
alter table public.job_applications
  add constraint job_applications_service_categories_allowed check (
    cardinality(service_categories) between 1 and 18
    and service_categories <@ array[
      'carpet-cleaning','commercial-cleaning','deep-cleaning','electrical-services',
      'facilities-maintenance','house-cleaning','janitorial-services','move-in-move-out-cleaning',
      'pressure-washing','tile-grout-cleaning','upholstery-cleaning','window-cleaning',
      'landscaping','hauling','mattress-cleaning','floor-polishing','water-restoration',
      'hvac-contractor-connections'
    ]::text[]
  );
alter table public.job_applications
  drop constraint if exists job_applications_form_responses_object;
alter table public.job_applications
  add constraint job_applications_form_responses_object
  check (private.valid_job_application_responses(form_responses));

create table if not exists private.job_application_notification_outbox (
  application_id uuid primary key references public.job_applications(id) on delete cascade,
  status text not null default 'queued' check(status in ('queued','sending','sent','failed')),
  attempt_count integer not null default 0 check(attempt_count between 0 and 1),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table private.job_application_notification_outbox enable row level security;
revoke all on table private.job_application_notification_outbox from public,anon,authenticated;
grant usage on schema private to service_role;
grant select,insert,update on table private.job_application_notification_outbox to service_role;

create or replace function public.submit_job_application(
  applicant_name text, applicant_phone text, requested_position text,
  requested_availability text, applicant_experience text,
  requested_service_categories text[], requested_specialties text[],
  requested_service_area text, requested_license_details text,
  requested_job_key text, requested_form_responses jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  actor_email text;
  email_confirmed_at timestamptz;
  application_id uuid;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if exists(select 1 from public.user_roles where user_id=actor and role='employee') then
    raise exception 'Current employees do not submit provider applications';
  end if;
  if requested_service_categories is null
    or cardinality(requested_service_categories) not between 1 and 18
    or cardinality(requested_service_categories)<>(select count(distinct category) from unnest(requested_service_categories) as items(category))
    or not (requested_service_categories <@ array[
      'carpet-cleaning','commercial-cleaning','deep-cleaning','electrical-services',
      'facilities-maintenance','house-cleaning','janitorial-services','move-in-move-out-cleaning',
      'pressure-washing','tile-grout-cleaning','upholstery-cleaning','window-cleaning',
      'landscaping','hauling','mattress-cleaning','floor-polishing','water-restoration',
      'hvac-contractor-connections'
    ]::text[]) then raise exception 'Invalid Ogreena service category';
  end if;
  if not (coalesce(requested_specialties,'{}') <@ array['hvac-installation']::text[]) then
    raise exception 'Invalid professional specialty';
  end if;
  if requested_service_area is null or char_length(trim(requested_service_area)) not between 2 and 1000 then
    raise exception 'Service area is required';
  end if;
  if char_length(trim(coalesce(requested_license_details,'')))>2000 then
    raise exception 'License details are too long';
  end if;
  if requested_job_key is not null and requested_job_key<>'hvac-installer' then
    raise exception 'Invalid job opening';
  end if;
  if not private.valid_job_application_responses(requested_form_responses) then
    raise exception 'Invalid application responses';
  end if;
  select lower(email),confirmed_at into actor_email,email_confirmed_at
    from auth.users where id=actor;
  if email_confirmed_at is null then raise exception 'Verify your account email before applying'; end if;

  insert into public.account_relationships(user_id,relationship)
  values(actor,'service_provider') on conflict do nothing;
  insert into public.job_applications(
    user_id,full_name,phone,contact_email,position_interest,availability,experience,
    service_categories,specialties,service_area,license_details,job_key,form_responses
  ) values(
    actor,trim(applicant_name),trim(applicant_phone),actor_email,trim(requested_position),
    trim(requested_availability),trim(applicant_experience),requested_service_categories,
    coalesce(requested_specialties,'{}'),trim(requested_service_area),
    trim(coalesce(requested_license_details,'')),requested_job_key,requested_form_responses
  ) on conflict(user_id) do update set
    full_name=excluded.full_name,phone=excluded.phone,contact_email=excluded.contact_email,
    position_interest=excluded.position_interest,availability=excluded.availability,
    experience=excluded.experience,service_categories=excluded.service_categories,
    specialties=excluded.specialties,service_area=excluded.service_area,
    license_details=excluded.license_details,job_key=excluded.job_key,
    form_responses=excluded.form_responses,updated_at=now()
  where public.job_applications.status in ('submitted','reviewing','approved')
  returning id into application_id;
  if application_id is null then raise exception 'This application has already received a final decision'; end if;

  insert into private.job_application_notification_outbox(application_id)
  values(application_id) on conflict on constraint job_application_notification_outbox_pkey do nothing;
  return application_id;
end;
$$;

-- Preserve compatibility with open browser tabs using the two previous RPC signatures.
create or replace function public.submit_job_application(
  applicant_name text, applicant_phone text, requested_position text,
  requested_availability text, applicant_experience text,
  requested_service_categories text[], requested_specialties text[],
  requested_service_area text, requested_license_details text,
  requested_job_key text
) returns uuid language sql security definer set search_path='' as $$
  select public.submit_job_application(applicant_name,applicant_phone,requested_position,
    requested_availability,applicant_experience,requested_service_categories,
    requested_specialties,requested_service_area,requested_license_details,requested_job_key,'{}'::jsonb);
$$;
create or replace function public.submit_job_application(
  applicant_name text, applicant_phone text, requested_position text,
  requested_availability text, applicant_experience text,
  requested_service_categories text[], requested_specialties text[],
  requested_job_key text default null
) returns uuid language sql security definer set search_path='' as $$
  select public.submit_job_application(applicant_name,applicant_phone,requested_position,
    requested_availability,applicant_experience,requested_service_categories,
    requested_specialties,'Not provided (legacy client)','',requested_job_key,'{}'::jsonb);
$$;

revoke all on function public.submit_job_application(text,text,text,text,text,text[],text[],text,text,text,jsonb) from public,anon;
grant execute on function public.submit_job_application(text,text,text,text,text,text[],text[],text,text,text,jsonb) to authenticated;
revoke all on function public.submit_job_application(text,text,text,text,text,text[],text[],text,text,text) from public,anon;
grant execute on function public.submit_job_application(text,text,text,text,text,text[],text[],text,text,text) to authenticated;
revoke all on function public.submit_job_application(text,text,text,text,text,text[],text[],text) from public,anon;
grant execute on function public.submit_job_application(text,text,text,text,text,text[],text[],text) to authenticated;

create or replace function public.claim_job_application_notification(p_application_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare claimed uuid;
begin
  update private.job_application_notification_outbox
    set status='sending',attempt_count=1,updated_at=now()
    where application_id=p_application_id and status='queued'
    returning application_id into claimed;
  return claimed is not null;
end;
$$;
create or replace function public.finish_job_application_notification(
  p_application_id uuid,p_status text,p_provider_message_id text default null,p_error text default null
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_status not in ('sent','failed') then raise exception 'Invalid notification status'; end if;
  update private.job_application_notification_outbox
    set status=p_status,provider_message_id=left(p_provider_message_id,300),
        last_error=left(p_error,500),sent_at=case when p_status='sent' then now() else null end,
        updated_at=now()
    where application_id=p_application_id and status='sending';
end;
$$;
revoke all on function public.claim_job_application_notification(uuid) from public,anon,authenticated;
grant execute on function public.claim_job_application_notification(uuid) to service_role;
revoke all on function public.finish_job_application_notification(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_job_application_notification(uuid,text,text,text) to service_role;
