alter table stage4_grants enable row level security;
alter table stage4_access_events enable row level security;
alter table stage4_clarifications enable row level security;
alter table stage4_preparations enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname='anon') then
    revoke all on stage4_grants, stage4_access_events, stage4_clarifications, stage4_preparations from anon;
  end if;
  if exists (select 1 from pg_roles where rolname='authenticated') then
    revoke all on stage4_grants, stage4_access_events, stage4_clarifications, stage4_preparations from authenticated;
  end if;
end $$;
