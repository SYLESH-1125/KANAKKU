-- A due date is a separate worker-reported obligation field, not an inferred payment date.
alter table work_events add column if not exists due_date date;
