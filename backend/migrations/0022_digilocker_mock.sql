-- Development-only DigiLocker simulation. No government credential or full UAN is stored.
create table digilocker_mock_sessions (
  id uuid primary key,
  worker_id uuid not null references workers(id) on delete cascade,
  state_hash bytea not null,
  identity_key text,
  status text not null check (status in ('INITIATED','OTP_SENT','AUTHENTICATED','CONSENTED','VERIFIED','FAILED','DENIED','EXPIRED','CANCELLED')),
  otp_sent_at timestamptz,
  otp_expires_at timestamptz,
  otp_attempts integer not null default 0,
  otp_sends integer not null default 0,
  authenticated_at timestamptz,
  consent_at timestamptz,
  code_hash bytea,
  code_expires_at timestamptz,
  code_used_at timestamptz,
  expires_at timestamptz not null,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index digilocker_mock_sessions_worker on digilocker_mock_sessions(worker_id, created_at desc);

create table digilocker_mock_verifications (
  id uuid primary key,
  worker_id uuid not null references workers(id) on delete cascade,
  session_id uuid not null unique references digilocker_mock_sessions(id) on delete cascade,
  status text not null check (status in ('VERIFIED_DEMO','FAILED')),
  reference_id text not null unique,
  masked_uan text,
  uan_fingerprint bytea unique,
  verified_name text,
  occupation text,
  state text,
  document_type text,
  consent_granted_at timestamptz,
  verified_at timestamptz,
  failure_reason text,
  is_mock boolean not null default true check (is_mock),
  created_at timestamptz not null default now()
);
create index digilocker_mock_verifications_worker on digilocker_mock_verifications(worker_id, created_at desc);
