create table stage4_grants (
  id uuid primary key,
  worker_id uuid not null references workers(id) on delete cascade,
  token_digest text not null unique,
  recipient text not null,
  purpose text not null,
  sections jsonb not null,
  period_start date not null,
  period_end date not null,
  snapshot_version text not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint stage4_grant_period check (period_start <= period_end),
  constraint stage4_grant_expiry check (expires_at > created_at)
);
create index stage4_grants_worker on stage4_grants(worker_id, created_at desc);

create table stage4_access_events (
  id uuid primary key,
  grant_id uuid not null references stage4_grants(id) on delete cascade,
  action text not null check (action in ('VIEW', 'PDF', 'CLARIFICATION', 'REVOKED')),
  created_at timestamptz not null default now()
);
create index stage4_access_events_grant on stage4_access_events(grant_id, created_at desc);
