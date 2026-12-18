-- Persist signed, validated inbound messages before acknowledging Meta.
alter table whatsapp_messages
  add column payload jsonb,
  add column processing_status text not null default 'DONE'
    check (processing_status in ('PENDING','PROCESSING','FAILED','DONE')),
  add column attempts integer not null default 0,
  add column locked_at timestamptz,
  add column next_attempt_at timestamptz,
  add column last_error_code text;
create index whatsapp_messages_pending on whatsapp_messages (processing_status, next_attempt_at, received_at);
