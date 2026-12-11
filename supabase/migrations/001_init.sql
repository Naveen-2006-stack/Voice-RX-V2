-- Voice RX V2 initial schema.
-- Apply with the Supabase SQL editor, `supabase db push`, or `psql -f`.
-- The backend writes with the service-role key (bypasses RLS) and sets doctor_id
-- to the doctor's auth.users id (a UUID); RLS protects direct client access.

create extension if not exists "pgcrypto";

create table if not exists public.patients (
    id          uuid primary key default gen_random_uuid(),
    doctor_id   uuid not null references auth.users (id) on delete cascade,
    resource    jsonb not null,          -- full FHIR Patient
    identifier  jsonb,                   -- Patient.identifier
    name        jsonb,                   -- Patient.name
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

create table if not exists public.medication_requests (
    id          uuid primary key default gen_random_uuid(),
    doctor_id   uuid not null references auth.users (id) on delete cascade,
    patient_id  uuid not null references public.patients (id) on delete cascade,
    resource    jsonb not null,          -- full FHIR MedicationRequest
    status      text not null,
    medication  jsonb,                   -- medicationCodeableConcept
    authored_on timestamptz,
    created_at  timestamptz not null default now()
);

create table if not exists public.observations (
    id             uuid primary key default gen_random_uuid(),
    doctor_id      uuid not null references auth.users (id) on delete cascade,
    patient_id     uuid not null references public.patients (id) on delete cascade,
    resource       jsonb not null,       -- full FHIR Observation
    code           jsonb not null,
    status         text not null,
    effective_date timestamptz,
    created_at     timestamptz not null default now()
);

create index if not exists idx_patients_doctor on public.patients (doctor_id);
create index if not exists idx_meds_doctor     on public.medication_requests (doctor_id);
create index if not exists idx_meds_patient    on public.medication_requests (patient_id);
create index if not exists idx_obs_doctor      on public.observations (doctor_id);
create index if not exists idx_obs_patient     on public.observations (patient_id);

alter table public.patients            enable row level security;
alter table public.medication_requests enable row level security;
alter table public.observations        enable row level security;

-- A doctor can only see and modify their own rows.
drop policy if exists doctor_isolation_patients on public.patients;
create policy doctor_isolation_patients on public.patients
    for all to authenticated
    using (doctor_id = (select auth.uid()))
    with check (doctor_id = (select auth.uid()));

drop policy if exists doctor_isolation_meds on public.medication_requests;
create policy doctor_isolation_meds on public.medication_requests
    for all to authenticated
    using (doctor_id = (select auth.uid()))
    with check (doctor_id = (select auth.uid()));

drop policy if exists doctor_isolation_obs on public.observations;
create policy doctor_isolation_obs on public.observations
    for all to authenticated
    using (doctor_id = (select auth.uid()))
    with check (doctor_id = (select auth.uid()));
