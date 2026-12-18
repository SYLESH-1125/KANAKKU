-- A linking code proves control of the selected WhatsApp number, not the login number.
alter table whatsapp_link_codes
  add column intended_wa_id text check (intended_wa_id ~ '^91[6-9][0-9]{9}$'),
  add column created_at timestamptz not null default now();

update whatsapp_link_codes c set intended_wa_id = substring(w.phone from 2)
from workers w where w.id=c.worker_id and c.intended_wa_id is null;

alter table whatsapp_link_codes alter column intended_wa_id set not null;
create index whatsapp_link_codes_sender on whatsapp_link_codes (intended_wa_id, expires_at);
