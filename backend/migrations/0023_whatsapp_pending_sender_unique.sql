delete from whatsapp_link_codes where expires_at <= now();
create unique index whatsapp_link_codes_intended_wa_id on whatsapp_link_codes (intended_wa_id);
