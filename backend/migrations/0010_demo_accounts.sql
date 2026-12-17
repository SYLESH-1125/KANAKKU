-- Explicit marker for fictional accounts used by the finale walkthrough.
alter table workers add column if not exists demo_synthetic boolean not null default false;
create index if not exists workers_demo_synthetic on workers(demo_synthetic) where demo_synthetic;
