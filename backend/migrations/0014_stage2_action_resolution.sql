create table income_inbox_action_responses (
  worker_id uuid not null,
  id uuid not null,
  action_id uuid not null,
  client_request_id uuid not null,
  related_version integer not null,
  choice text not null,
  note text,
  created_at timestamptz not null default now(),
  primary key(worker_id,id),
  unique(worker_id,client_request_id),
  foreign key(worker_id,action_id) references income_inbox_actions(worker_id,id)
);
alter table income_inbox_action_responses enable row level security;
alter table stage2_normalized_observations
  add column if not exists source_record_reference text;
