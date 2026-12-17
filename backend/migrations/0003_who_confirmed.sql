-- Who answered a customer link, as codes that cannot be turned back into a number or a device.
-- Each code is made with the worker's id, so codes cannot be matched across workers.
alter table acknowledgements add column confirmer text check (length(confirmer) <= 32);
alter table acknowledgements add column device text check (length(device) <= 32);
