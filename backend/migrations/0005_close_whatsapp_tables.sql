-- 0002 closed the tables that existed then. The WhatsApp tables came later in 0004, so close them
-- the same way: row level security with no policies, and no grants to Supabase's web API roles.
-- Every later migration that adds a table must do the same; a test checks it.
do $$
declare
  name text;
begin
  for name in select tablename from pg_tables where schemaname = 'public' and not rowsecurity loop
    execute format('alter table public.%I enable row level security', name);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
  end if;
end $$;
