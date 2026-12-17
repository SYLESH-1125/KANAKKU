-- Ensure a worker erasure removes every Stage 1 row without a dangling cross-table reference.
-- Direct worker ownership FKs make the deletion graph explicit, including rows whose immediate
-- parent may be deleted by the same worker-erasure statement.
alter table worker_services add constraint worker_services_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table source_observations add constraint source_observations_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table work_events add constraint work_events_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table work_line_items add constraint work_line_items_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table payment_claims add constraint payment_claims_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table allocation_claims add constraint allocation_claims_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table expense_claims add constraint expense_claims_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table money_movements add constraint money_movements_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table evidence_links add constraint evidence_links_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;
alter table confirmation_responses add constraint confirmation_responses_worker_fk
  foreign key (worker_id) references workers(id) on delete cascade;

-- Legacy timeline rows are projections. Their removal must not strand a Stage 1 claim.
alter table payment_claims
  drop constraint payment_claims_worker_id_legacy_transaction_id_fkey;
alter table payment_claims add constraint payment_claims_legacy_transaction_fk
  foreign key (worker_id, legacy_transaction_id) references transactions(worker_id, id)
  on delete cascade;
alter table expense_claims
  drop constraint expense_claims_worker_id_legacy_transaction_id_fkey;
alter table expense_claims add constraint expense_claims_legacy_transaction_fk
  foreign key (worker_id, legacy_transaction_id) references transactions(worker_id, id)
  on delete cascade;
