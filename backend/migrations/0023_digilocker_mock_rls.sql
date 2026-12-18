-- Additive security correction for development databases that already applied 0022.
alter table digilocker_mock_sessions enable row level security;
alter table digilocker_mock_verifications enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on digilocker_mock_sessions, digilocker_mock_verifications from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on digilocker_mock_sessions, digilocker_mock_verifications from authenticated;
  end if;
end $$;
