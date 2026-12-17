-- Retain the original source match while allowing a worker to reject its use.
alter table stage2_payment_observation_links
  add column if not exists decision_state text not null default 'ACTIVE'
    check (decision_state in ('ACTIVE','REJECTED'));
