alter table import_batches
  add column client_request_id uuid,
  add column request_hash text,
  add column source_filename text,
  add column row_count integer not null default 0 check (row_count >= 0);

create unique index import_batches_client_request
  on import_batches(worker_id, client_request_id)
  where client_request_id is not null;
