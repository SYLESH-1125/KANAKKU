-- Accounts, records and customer links. Never edit this file once it has run anywhere real:
-- add the next number instead.

create table workers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+91[6-9][0-9]{9}$'),
  profile jsonb,
  profile_updated_at timestamptz,
  created_at timestamptz not null default now()
);

-- Login codes. Only a keyed hash is kept, and old rows are removed as new codes are asked for.
create table login_codes (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  client_hash bytea not null,
  code_hash bytea not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index login_codes_phone on login_codes (phone, created_at);
create index login_codes_client on login_codes (client_hash, created_at);

create table sessions (
  token_hash bytea primary key,
  worker_id uuid not null references workers (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_worker on sessions (worker_id);

create table consents (
  id bigint generated always as identity primary key,
  worker_id uuid not null references workers (id) on delete cascade,
  purpose text not null,
  notice_version text not null,
  given_at timestamptz not null default now()
);
create index consents_worker on consents (worker_id);

-- Records keep the ids made on the phone. The worker is part of every key, so an id from one
-- worker can never reach, or clash with, another's.
create table transactions (
  worker_id uuid not null references workers (id) on delete cascade,
  id uuid not null,
  public_id text not null,
  direction text not null check (direction in ('IN', 'OUT')),
  currency text not null default 'INR' check (currency = 'INR'),
  source text not null check (source in ('MANUAL', 'RECEIPT')),
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (worker_id, id)
);

create table transaction_versions (
  worker_id uuid not null,
  transaction_id uuid not null,
  version integer not null check (version >= 1),
  amount_paise bigint not null check (amount_paise > 0),
  occurred_on date not null,
  description text not null check (length(description) > 0),
  payment_method text not null check (payment_method in ('CASH', 'UPI', 'BANK', 'OTHER')),
  category text not null check (category in (
    'WORK_INCOME', 'OTHER_INCOME', 'LOAN_RECEIVED', 'LOAN_REPAYMENT', 'PERSONAL_TRANSFER',
    'REIMBURSEMENT', 'BUSINESS_EXPENSE', 'HOUSEHOLD_EXPENSE'
  )),
  customer_name text,
  customer_phone text,
  work_type text,
  ordered_on date,
  completed_on date,
  repeat_customer boolean,
  part_payment boolean not null default false,
  notes text,
  cancelled boolean not null default false,
  reason text,
  created_at timestamptz not null,
  primary key (worker_id, transaction_id, version),
  foreign key (worker_id, transaction_id) references transactions (worker_id, id) on delete cascade
);

create table acknowledgements (
  id bigint generated always as identity primary key,
  worker_id uuid not null,
  transaction_id uuid not null,
  version integer not null,
  method text not null check (method in ('WORKER_PHONE_TAP', 'WORKER_PHONE_SIGNATURE', 'CUSTOMER_LINK')),
  outcome text not null check (outcome in ('AGREED', 'DISAGREED')),
  language text not null,
  signature text,
  work_done boolean,
  amount_right boolean,
  paid boolean,
  paid_paise bigint check (paid_paise >= 0),
  answered_at timestamptz not null,
  unique (worker_id, transaction_id, answered_at, method),
  foreign key (worker_id, transaction_id, version)
    references transaction_versions (worker_id, transaction_id, version) on delete cascade
);

create table receipts (
  worker_id uuid not null,
  transaction_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  file_name text not null,
  read_amount_paise bigint,
  read_paid_on date,
  read_reference text,
  read_outcome text not null check (read_outcome in ('SUCCESS', 'UNKNOWN')),
  added_at timestamptz not null,
  primary key (worker_id, transaction_id),
  unique (worker_id, fingerprint),
  unique (worker_id, read_reference),
  foreign key (worker_id, transaction_id) references transactions (worker_id, id) on delete cascade
);

create table bills (
  worker_id uuid not null,
  transaction_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  file_name text not null,
  added_at timestamptz not null,
  primary key (worker_id, transaction_id),
  unique (worker_id, fingerprint),
  foreign key (worker_id, transaction_id) references transactions (worker_id, id) on delete cascade
);

-- Which photos have arrived. The photos themselves are in the files folder.
create table files (
  worker_id uuid not null references workers (id) on delete cascade,
  fingerprint text not null,
  size integer not null,
  added_at timestamptz not null default now(),
  primary key (worker_id, fingerprint)
);

-- The newest change to each record, so a phone can ask for everything after the last one it has.
create sequence record_change_seq;
create table record_changes (
  worker_id uuid not null,
  transaction_id uuid not null,
  seq bigint not null default nextval('record_change_seq'),
  primary key (worker_id, transaction_id),
  foreign key (worker_id, transaction_id) references transactions (worker_id, id) on delete cascade
);
create index record_changes_order on record_changes (worker_id, seq);

create table customer_links (
  token_hash bytea primary key,
  worker_id uuid not null,
  transaction_id uuid not null,
  version integer not null,
  language text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  answered_at timestamptz,
  foreign key (worker_id, transaction_id, version)
    references transaction_versions (worker_id, transaction_id, version) on delete cascade
);
create index customer_links_record on customer_links (worker_id, transaction_id);

-- Saved records are add-only. The one exception is a worker erasing their whole account.
create function keep_records() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('kanakku.erasing', true) = 'on' then
    return old;
  end if;
  raise exception 'Saved records cannot be changed';
end $$;

do $$
declare name text;
begin
  foreach name in array array['transactions', 'transaction_versions', 'acknowledgements', 'receipts', 'bills'] loop
    execute format(
      'create trigger keep_records before update or delete on %I for each row execute function keep_records()',
      name
    );
  end loop;
end $$;
