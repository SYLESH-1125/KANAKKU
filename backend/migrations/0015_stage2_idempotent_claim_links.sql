alter table stage2_outbox_events drop constraint if exists stage2_outbox_events_event_type_check;
alter table stage2_outbox_events add constraint stage2_outbox_events_event_type_check check (event_type in (
  'financial.claim.committed','financial.claim.corrected','financial.claim.voided','evidence.attached',
  'counterparty.responded','source.observation.imported','payment.allocation.proposed',
  'financial.reconciliation.updated','cash.origin.proposed'
));

create table stage2_payment_claim_links (
  worker_id uuid not null,
  payment_claim_id uuid not null,
  payment_identity_id uuid not null,
  primary key(worker_id,payment_claim_id),
  foreign key(worker_id,payment_claim_id) references payment_claims(worker_id,id) on delete cascade,
  foreign key(worker_id,payment_identity_id) references stage2_payment_identities(worker_id,id)
);
alter table stage2_payment_claim_links enable row level security;
