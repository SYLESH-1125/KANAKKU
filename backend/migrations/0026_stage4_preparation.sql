create table stage4_preparations (
  worker_id uuid not null references workers(id) on delete cascade,
  opportunity_id text not null,
  progress jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (worker_id, opportunity_id)
);
