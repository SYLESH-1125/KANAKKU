-- Relational TrustGraph foundation. Original Stage 1 claims and observations remain immutable inputs.
alter table stage2_outbox_events
  add column if not exists locked_at timestamptz,
  add column if not exists last_error text,
  add column if not exists completed_schema_version integer;

create table stage2_normalized_observations (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  source_observation_id uuid,
  evidence_id uuid,
  source_provider text not null,
  source_type text not null,
  environment text not null check (environment in ('LIVE','SANDBOX','SIMULATED','USER_SUPPLIED')),
  source_reference text,
  derived_from uuid,
  issuer_context text,
  authentication_status text not null default 'UNAUTHENTICATED',
  amount_paise bigint check (amount_paise > 0),
  currency text not null default 'INR',
  direction text check (direction in ('IN','OUT')),
  settlement_status text,
  occurred_at timestamptz,
  captured_at timestamptz not null default now(),
  worker_beneficiary boolean,
  purpose text,
  reference_namespace text,
  consent_purpose text,
  limitations jsonb not null default '[]',
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (worker_id,id),
  unique (worker_id,source_observation_id),
  unique (worker_id,evidence_id)
);

create table stage2_evidence_observations (
  worker_id uuid not null,
  id uuid not null,
  evidence_id uuid not null,
  evidence_link_id uuid not null,
  claim_type text not null,
  claim_id uuid not null,
  claim_version integer not null,
  engine text not null,
  engine_version text not null,
  raw_text text,
  amount_paise bigint check (amount_paise > 0),
  direction text check (direction in ('IN','OUT')),
  payment_method text,
  payment_status text,
  transaction_reference text,
  observed_payer text,
  observed_payee text,
  occurred_at timestamptz,
  uncertainty jsonb not null default '[]',
  discrepancies jsonb not null default '[]',
  created_at timestamptz not null default now(),
  primary key (worker_id,id),
  unique (worker_id,evidence_link_id,engine_version),
  foreign key (worker_id,evidence_id) references evidence_items(worker_id,id),
  foreign key (worker_id,evidence_link_id) references evidence_links(worker_id,id)
);

create table stage2_payment_identities (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  status text not null check (status in ('ESTABLISHED','CANDIDATE','UNRESOLVED')),
  matching_basis text not null,
  reference_namespace text,
  reference_value text,
  amount_paise bigint,
  currency text not null default 'INR',
  direction text,
  first_occurred_at timestamptz,
  assessment_version integer not null default 1,
  created_at timestamptz not null default now(),
  primary key(worker_id,id)
);

create table stage2_payment_observation_links (
  worker_id uuid not null,
  payment_identity_id uuid not null,
  normalized_observation_id uuid not null,
  relationship text not null check (relationship in ('REPRESENTS','POSSIBLY_SAME_AS','DERIVED_FROM','CONTRADICTS')),
  basis jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key(worker_id,payment_identity_id,normalized_observation_id,relationship),
  foreign key(worker_id,payment_identity_id) references stage2_payment_identities(worker_id,id),
  foreign key(worker_id,normalized_observation_id) references stage2_normalized_observations(worker_id,id)
);

create table stage2_relationships (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  from_type text not null,
  from_id uuid not null,
  relationship text not null,
  to_type text not null,
  to_id uuid not null,
  status text not null default 'ASSERTED',
  provenance jsonb not null default '{}',
  valid_from timestamptz,
  valid_to timestamptz,
  created_at timestamptz not null default now(),
  primary key(worker_id,id),
  unique(worker_id,from_type,from_id,relationship,to_type,to_id)
);

create table stage2_integrity_findings (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  aggregate_version integer not null,
  category text not null check (category in ('INVARIANT_FAILURE','CONTRADICTION','CONTEXTUAL_ANOMALY','EVIDENCE_GAP')),
  reason_code text not null,
  explanation text not null,
  record_ids jsonb not null default '[]',
  source_relationships jsonb not null default '[]',
  limitations jsonb not null default '[]',
  created_at timestamptz not null default now(),
  primary key(worker_id,id),
  unique(worker_id,aggregate_type,aggregate_id,aggregate_version,reason_code)
);

create table stage2_assessments (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  aggregate_version integer not null,
  schema_version integer not null default 1,
  rubric_version text not null,
  assessment_period_start date,
  assessment_period_end date,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  primary key(worker_id,id),
  unique(worker_id,aggregate_type,aggregate_id,aggregate_version)
);

create table income_inbox_actions (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  source_stage text not null,
  related_type text not null,
  related_id uuid not null,
  related_version integer not null,
  action_type text not null,
  reason_code text not null,
  explanation text not null,
  resolutions jsonb not null default '[]',
  status text not null default 'OPEN' check (status in ('OPEN','IN_PROGRESS','RESOLVED','DISMISSED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(worker_id,id),
  unique(worker_id,related_type,related_id,related_version,reason_code)
);

create table household_profiles (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  profile_version integer not null default 1,
  consent_status text not null default 'SELF_ONLY' check(consent_status in ('SELF_ONLY','CONSENTED_SCOPE','REVOKED')),
  assessment_period_start date,
  assessment_period_end date,
  declared_at timestamptz not null default now(),
  attributes jsonb not null default '{}',
  primary key(worker_id,id)
);

create table household_members (
  worker_id uuid not null,
  household_id uuid not null,
  id uuid not null,
  linked_worker_id uuid references workers(id),
  relationship text not null,
  earning_status text not null check(earning_status in ('EARNING','NON_EARNING','UNKNOWN')),
  consent_status text not null check(consent_status in ('SELF','CONSENTED','NOT_CONSENTED','UNKNOWN')),
  attributes jsonb not null default '{}',
  primary key(worker_id,household_id,id),
  foreign key(worker_id,household_id) references household_profiles(worker_id,id) on delete cascade
);

create table household_income_declarations (
  worker_id uuid not null,
  household_id uuid not null,
  member_id uuid not null,
  id uuid not null,
  category text not null,
  occupation text,
  sector text,
  employment_nature text,
  frequency text,
  active_months integer check(active_months between 0 and 12),
  active_days integer check(active_days between 0 and 366),
  historical_monthly_amount_paise bigint check(historical_monthly_amount_paise >= 0),
  known_status text not null check(known_status in ('KNOWN','UNKNOWN')),
  internal_transfer_group text,
  future_financed_activity boolean not null default false,
  source_claim_ids jsonb not null default '[]',
  primary key(worker_id,household_id,member_id,id),
  foreign key(worker_id,household_id,member_id) references household_members(worker_id,household_id,id) on delete cascade
);

create table household_debt_declarations (
  worker_id uuid not null,
  household_id uuid not null,
  id uuid not null,
  status text not null check(status in ('KNOWN','UNKNOWN')),
  monthly_principal_paise bigint check(monthly_principal_paise >= 0),
  monthly_interest_paise bigint check(monthly_interest_paise >= 0),
  secured boolean,
  source_reference text,
  primary key(worker_id,household_id,id),
  foreign key(worker_id,household_id) references household_profiles(worker_id,id) on delete cascade
);

create table household_expense_declarations (
  worker_id uuid not null,
  household_id uuid not null,
  id uuid not null,
  category text not null,
  regular_monthly_paise bigint check(regular_monthly_paise >= 0),
  irregular_annual_paise bigint check(irregular_annual_paise >= 0),
  primary key(worker_id,household_id,id),
  foreign key(worker_id,household_id) references household_profiles(worker_id,id) on delete cascade
);

create index stage2_observation_reference on stage2_normalized_observations(worker_id,reference_namespace,source_reference);
create index stage2_actions_open on income_inbox_actions(worker_id,created_at desc) where status in ('OPEN','IN_PROGRESS');

do $$ declare name text; begin
  for name in select tablename from pg_tables where schemaname='public' and not rowsecurity loop
    execute format('alter table public.%I enable row level security',name);
  end loop;
  if exists(select 1 from pg_roles where rolname='anon') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
  end if;
end $$;
