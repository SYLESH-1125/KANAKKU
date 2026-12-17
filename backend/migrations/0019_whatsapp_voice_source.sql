-- Preserve a worker-reviewed WhatsApp text or locally transcribed voice source with its draft.
-- This is the worker's input, not an independently verified financial record.
alter table whatsapp_drafts
  add column source_text text check (length(source_text) <= 12000);
