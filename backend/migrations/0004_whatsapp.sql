-- Records sent through WhatsApp. A message becomes a draft first; only a draft the worker saves
-- becomes a record, with the source WHATSAPP.

alter table transactions drop constraint transactions_source_check;
alter table transactions add constraint transactions_source_check
  check (source in ('MANUAL', 'RECEIPT', 'WHATSAPP'));

-- The WhatsApp number a worker linked. It is always the account's own number.
create table whatsapp_links (
  worker_id uuid primary key references workers (id) on delete cascade,
  wa_id text not null unique check (wa_id ~ '^91[6-9][0-9]{9}$'),
  language text not null check (language in ('en', 'ta', 'hi')),
  linked_at timestamptz not null default now()
);

-- The code the app shows, to be sent from WhatsApp. Only a keyed hash is kept.
create table whatsapp_link_codes (
  worker_id uuid primary key references workers (id) on delete cascade,
  code_hash bytea not null,
  language text not null check (language in ('en', 'ta', 'hi')),
  attempts integer not null default 0,
  expires_at timestamptz not null
);

-- Meta can deliver the same message more than once. Each id is handled once. Only the id and the
-- time are kept, not who sent it or what it said.
create table whatsapp_messages (
  id text primary key check (length(id) <= 200),
  received_at timestamptz not null default now()
);
create index whatsapp_messages_age on whatsapp_messages (received_at);

create table whatsapp_drafts (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references workers (id) on delete cascade,
  status text not null check (status in ('OPEN', 'SAVED', 'DROPPED')),
  -- Where it came from.
  message_id text not null,
  received_at timestamptz not null,
  -- What the worker said, or the photo showed. Each is empty until known.
  direction text check (direction in ('IN', 'OUT')),
  amount_paise bigint check (amount_paise > 0),
  occurred_on date,
  description text check (length(description) between 1 and 120),
  payment_method text check (payment_method in ('CASH', 'UPI', 'BANK', 'OTHER')),
  category text,
  customer_name text check (length(customer_name) <= 60),
  part_payment boolean not null default false,
  -- Two different answers for the same thing, which the worker must settle before saving.
  conflict text check (conflict in ('AMOUNT', 'DATE')),
  conflict_paise bigint,
  conflict_on date,
  -- The photo, and what was read from it.
  fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$'),
  file_name text,
  read_amount_paise bigint,
  read_paid_on date,
  read_reference text,
  read_outcome text check (read_outcome in ('SUCCESS', 'UNKNOWN')),
  transaction_id uuid,
  updated_at timestamptz not null default now()
);
create unique index whatsapp_one_open_draft on whatsapp_drafts (worker_id) where status = 'OPEN';
