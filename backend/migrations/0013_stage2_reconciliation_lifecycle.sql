alter table stage2_outbox_events drop constraint if exists stage2_outbox_events_event_type_check;
alter table stage2_outbox_events add constraint stage2_outbox_events_event_type_check check (event_type in (
  'financial.claim.committed','financial.claim.corrected','evidence.attached','counterparty.responded',
  'source.observation.imported','payment.allocation.proposed','financial.reconciliation.updated','cash.origin.proposed'
));

alter table stage2_integrity_findings
  add column status text not null default 'OPEN' check(status in ('OPEN','RESOLVED','SUPERSEDED')),
  add column resolved_at timestamptz;

create table stage2_cash_origin_proposals (
  worker_id uuid not null references workers(id) on delete cascade,
  id uuid not null,
  deposit_movement_id uuid not null,
  client_request_id uuid not null,
  request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key(worker_id,id),
  unique(worker_id,client_request_id),
  foreign key(worker_id,deposit_movement_id) references money_movements(worker_id,id)
);

create table stage2_cash_origin_allocations (
  worker_id uuid not null,
  id uuid not null,
  proposal_id uuid not null,
  source_payment_claim_id uuid not null,
  amount_paise bigint not null check(amount_paise > 0),
  status text not null default 'PROPOSED' check(status in ('PROPOSED','CONFIRMED','REJECTED')),
  created_at timestamptz not null default now(),
  primary key(worker_id,id),
  foreign key(worker_id,proposal_id) references stage2_cash_origin_proposals(worker_id,id) on delete cascade,
  foreign key(worker_id,source_payment_claim_id) references payment_claims(worker_id,id)
);
create index stage2_cash_proposals_deposit on stage2_cash_origin_proposals(worker_id,deposit_movement_id);
create index stage2_cash_allocations_payment on stage2_cash_origin_allocations(worker_id,source_payment_claim_id);
alter table stage2_cash_origin_proposals enable row level security;
alter table stage2_cash_origin_allocations enable row level security;
