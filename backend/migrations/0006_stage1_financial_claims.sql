-- Stage 1 financial claims. Existing flat transactions remain untouched and readable.
-- A legacy receipt is not backfilled into a work obligation because its agreed value is unknown.

create table occupation_templates (
  code text not null,
  version integer not null check (version > 0),
  label text not null,
  config jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (code, version)
);

insert into occupation_templates (code, version, label, config) values
  ('TAILOR', 1, 'Tailor', '{"services":[{"code":"BLOUSE_STITCHING","label":"Blouse stitching","aliases":["blouse","ravikkai"]},{"code":"ALTERATION","label":"Alteration","aliases":["alteration"]},{"code":"SAREE_FALL","label":"Saree fall stitching","aliases":["saree fall","pico"]},{"code":"CUSTOM_TAILORING","label":"Custom tailoring","aliases":["custom tailoring"]}]}'),
  ('DELIVERY', 1, 'Delivery rider', '{"services":[{"code":"FOOD_DELIVERY","label":"Food delivery","aliases":["food delivery"]},{"code":"GROCERY_DELIVERY","label":"Grocery delivery","aliases":["grocery delivery"]},{"code":"PARCEL_DELIVERY","label":"Parcel delivery","aliases":["parcel delivery"]},{"code":"PRIVATE_DELIVERY","label":"Private delivery","aliases":["private delivery"]},{"code":"PLATFORM_INCENTIVE","label":"Platform incentive","aliases":["incentive","bonus"]}]}'),
  ('DAIRY', 1, 'Dairy farmer', '{"services":[{"code":"MORNING_MILK","label":"Morning milk supply","aliases":["morning milk"]},{"code":"EVENING_MILK","label":"Evening milk supply","aliases":["evening milk"]},{"code":"DIRECT_MILK","label":"Direct milk sale","aliases":["direct milk"]},{"code":"PRODUCE_SALE","label":"Other produce sale","aliases":["produce"]}]}'),
  ('TUTOR', 1, 'Tutor', '{"services":[{"code":"HOME_TUITION","label":"Home tuition","aliases":["tuition","tutoring"]},{"code":"GROUP_CLASS","label":"Group class","aliases":["class"]}]}'),
  ('FREELANCER', 1, 'Freelancer', '{"services":[{"code":"PROJECT","label":"Project work","aliases":["project"]},{"code":"CONSULTING","label":"Consulting","aliases":["consulting"]}]}'),
  ('SHG', 1, 'Self-help group member', '{"services":[{"code":"GROUP_WORK","label":"Group work","aliases":["shg work"]},{"code":"PRODUCT_SALE","label":"Product sale","aliases":["sale"]}]}'),
  ('OTHER_WORK', 1, 'Other work', '{"services":[{"code":"CUSTOM_WORK","label":"Custom work","aliases":["work"]}]}');

create table income_streams (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  occupation_code text not null,
  occupation_version integer not null,
  label text not null check (length(label) between 1 and 80),
  currency text not null default 'INR' check (currency = 'INR'),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  primary key (worker_id, id),
  foreign key (occupation_code, occupation_version)
    references occupation_templates(code, version)
);

create table counterparties (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  display_name text not null check (length(display_name) between 1 and 120),
  phone text,
  created_at timestamptz not null default now(),
  primary key (worker_id, id)
);

create table worker_services (
  worker_id uuid not null,
  income_stream_id uuid not null,
  id uuid not null,
  template_code text,
  label text not null check (length(label) between 1 and 100),
  aliases text[] not null default '{}',
  default_rate_paise bigint check (default_rate_paise > 0),
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, income_stream_id) references income_streams(worker_id, id) on delete cascade
);

create table capture_sessions (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  actor_id uuid,
  source_type text not null check (source_type in ('MANUAL','VOICE','OCR','MESSAGE','CSV','ORGANIZATION','WHATSAPP','UNKNOWN')),
  source_record_reference text,
  income_stream_id uuid,
  captured_at timestamptz not null,
  language text,
  client_request_id uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  processing_status text not null check (processing_status in ('DRAFT','NEEDS_CLARIFICATION','REVIEW','COMMITTED','FAILED')),
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  unique (worker_id, client_request_id),
  foreign key (worker_id, income_stream_id) references income_streams(worker_id, id)
);

create table source_observations (
  worker_id uuid not null,
  id uuid not null,
  capture_id uuid not null,
  source_type text not null check (source_type in ('MANUAL','VOICE','OCR','MESSAGE','CSV','ORGANIZATION','WHATSAPP','UNKNOWN')),
  source_record_reference text,
  raw_content_reference text,
  content_text text,
  parsed_candidate jsonb not null default '{}',
  captured_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, capture_id) references capture_sessions(worker_id, id) on delete cascade
);

create table work_events (
  worker_id uuid not null,
  id uuid not null,
  income_stream_id uuid not null,
  counterparty_id uuid,
  work_date date,
  due_date date,
  completion_status text not null check (completion_status in ('PLANNED','IN_PROGRESS','COMPLETED','CANCELLED','UNKNOWN')),
  capture_status text not null check (capture_status in ('DRAFT','NEEDS_CLARIFICATION','CONFIRMED','CORRECTED')),
  source_observation_id uuid,
  capture_id uuid not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, income_stream_id) references income_streams(worker_id, id),
  foreign key (worker_id, counterparty_id) references counterparties(worker_id, id),
  foreign key (worker_id, source_observation_id) references source_observations(worker_id, id),
  foreign key (worker_id, capture_id) references capture_sessions(worker_id, id)
);

create table work_line_items (
  worker_id uuid not null,
  id uuid not null,
  work_event_id uuid not null,
  service_id uuid,
  description text not null check (length(description) between 1 and 240),
  quantity numeric(14,3) check (quantity > 0),
  unit text,
  agreed_amount_paise bigint check (agreed_amount_paise >= 0),
  field_origin text not null check (field_origin in ('EXPLICIT','EXTRACTED','DEFAULTED','DERIVED')),
  primary key (worker_id, id),
  foreign key (worker_id, work_event_id) references work_events(worker_id, id) on delete cascade,
  foreign key (worker_id, service_id) references worker_services(worker_id, id)
);

create table payment_claims (
  worker_id uuid not null,
  id uuid not null,
  counterparty_id uuid,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_method text not null check (payment_method in ('CASH','UPI','BANK','PLATFORM','OTHER','UNKNOWN')),
  claim_kind text not null check (claim_kind in ('RECEIPT','ADVANCE','PLATFORM_GROSS','INCENTIVE','DEDUCTION','REFUND','OTHER')),
  financial_class text not null check (financial_class in ('WORK_INCOME','OTHER_INCOME','LOAN_RECEIVED','PERSONAL_TRANSFER','REIMBURSEMENT','UNCLASSIFIED')),
  reported_status text not null check (reported_status in ('REPORTED_RECEIVED','PENDING','FAILED','UNKNOWN')),
  paid_at timestamptz,
  reference text,
  capture_id uuid not null,
  source_observation_id uuid,
  legacy_transaction_id uuid,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, counterparty_id) references counterparties(worker_id, id),
  foreign key (worker_id, capture_id) references capture_sessions(worker_id, id),
  foreign key (worker_id, source_observation_id) references source_observations(worker_id, id),
  foreign key (worker_id, legacy_transaction_id) references transactions(worker_id, id)
);

create table allocation_claims (
  worker_id uuid not null,
  id uuid not null,
  payment_claim_id uuid not null,
  work_event_id uuid not null,
  work_line_item_id uuid,
  allocated_paise bigint not null check (allocated_paise > 0),
  capture_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, payment_claim_id) references payment_claims(worker_id, id),
  foreign key (worker_id, work_event_id) references work_events(worker_id, id),
  foreign key (worker_id, work_line_item_id) references work_line_items(worker_id, id),
  foreign key (worker_id, capture_id) references capture_sessions(worker_id, id)
);
create index allocation_claims_work on allocation_claims(worker_id, work_event_id);
create index allocation_claims_payment on allocation_claims(worker_id, payment_claim_id);

create table expense_claims (
  worker_id uuid not null,
  id uuid not null,
  income_stream_id uuid,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  category text not null,
  description text not null check (length(description) between 1 and 240),
  paid_at timestamptz,
  payment_method text check (payment_method in ('CASH','UPI','BANK','OTHER','UNKNOWN')),
  capture_id uuid not null,
  source_observation_id uuid,
  legacy_transaction_id uuid,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, income_stream_id) references income_streams(worker_id, id),
  foreign key (worker_id, capture_id) references capture_sessions(worker_id, id),
  foreign key (worker_id, source_observation_id) references source_observations(worker_id, id),
  foreign key (worker_id, legacy_transaction_id) references transactions(worker_id, id)
);

create table money_movements (
  worker_id uuid not null,
  id uuid not null,
  counterparty_id uuid,
  direction text not null check (direction in ('IN','OUT')),
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  category text not null check (category in ('PERSONAL_TRANSFER','OWN_TRANSFER','CASH_DEPOSIT','CASH_WITHDRAWAL','LOAN','REFUND','COLLECTED_FOR_OTHER','UNKNOWN')),
  occurred_at timestamptz,
  description text,
  capture_id uuid not null,
  source_observation_id uuid,
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, counterparty_id) references counterparties(worker_id, id),
  foreign key (worker_id, capture_id) references capture_sessions(worker_id, id),
  foreign key (worker_id, source_observation_id) references source_observations(worker_id, id)
);

create table evidence_items (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  file_name text not null,
  content_type text not null,
  byte_size bigint not null check (byte_size between 1 and 20000000),
  submitted_by uuid,
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  unique (worker_id, fingerprint)
);

create table evidence_links (
  worker_id uuid not null,
  id uuid not null,
  evidence_id uuid not null,
  target_type text not null check (target_type in ('WORK_EVENT','PAYMENT_CLAIM','EXPENSE_CLAIM','MOVEMENT','LINE_ITEM')),
  target_id uuid not null,
  assertion text,
  claim_version integer,
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, evidence_id) references evidence_items(worker_id, id)
);

create table confirmation_requests (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  token_hash bytea not null unique,
  target_type text not null check (target_type in ('WORK_EVENT','PAYMENT_CLAIM')),
  target_id uuid not null,
  claim_version integer not null check (claim_version > 0),
  language text not null check (language in ('ta','hi','en')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  answered_at timestamptz,
  primary key (worker_id, id)
);

create table confirmation_responses (
  worker_id uuid not null,
  id uuid not null,
  request_id uuid not null,
  response text not null check (response in ('CONFIRMED','DISPUTED','NOT_PAID','NOT_COMPLETED')),
  answers jsonb not null,
  confirmer_reference text,
  answered_at timestamptz not null default now(),
  primary key (worker_id, id),
  foreign key (worker_id, request_id) references confirmation_requests(worker_id, id)
);

create table import_batches (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  source_type text not null check (source_type in ('CSV','STATEMENT','PLATFORM','COOPERATIVE','OTHER')),
  source_name text,
  coverage_start date,
  coverage_end date,
  imported_at timestamptz not null default now(),
  primary key (worker_id, id)
);

create table claim_revisions (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  target_type text not null check (target_type in ('WORK_EVENT','WORK_LINE_ITEM','PAYMENT_CLAIM','ALLOCATION','EXPENSE_CLAIM','MOVEMENT')),
  target_id uuid not null,
  version integer not null check (version > 0),
  snapshot jsonb not null,
  reason text,
  actor_id uuid,
  created_at timestamptz not null default now(),
  primary key (worker_id, id),
  unique (worker_id, target_type, target_id, version)
);

create table stage2_outbox_events (
  event_id uuid primary key,
  worker_id uuid not null references workers(id) on delete cascade,
  event_type text not null check (event_type in ('financial.claim.committed','financial.claim.corrected','evidence.attached','counterparty.responded','source.observation.imported','payment.allocation.proposed')),
  schema_version integer not null default 1 check (schema_version > 0),
  aggregate_type text not null,
  aggregate_id uuid not null,
  payload jsonb not null,
  status text not null default 'PENDING' check (status in ('PENDING','PROCESSING','DELIVERED','FAILED')),
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  delivered_at timestamptz,
  last_error_code text
);
create index stage2_outbox_pending on stage2_outbox_events(available_at, created_at) where status in ('PENDING','FAILED');

-- The FastAPI server is the only database actor. Apply the same closed-by-default rule to tables
-- introduced in this migration when the server points at Supabase PostgreSQL.
do $$
declare name text;
begin
  for name in select tablename from pg_tables where schemaname = 'public' and not rowsecurity loop
    execute format('alter table public.%I enable row level security', name);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
  end if;
end $$;
