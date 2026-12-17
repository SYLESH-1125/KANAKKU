alter table work_events
  add column platform_base_earnings_paise bigint check(platform_base_earnings_paise >= 0),
  add column platform_incentives_paise bigint check(platform_incentives_paise >= 0),
  add column platform_gross_earnings_paise bigint check(platform_gross_earnings_paise >= 0),
  add column platform_deductions_paise bigint check(platform_deductions_paise >= 0),
  add column platform_net_settlement_paise bigint check(platform_net_settlement_paise >= 0),
  add constraint platform_settlement_math check (
    platform_gross_earnings_paise is null or platform_base_earnings_paise + platform_incentives_paise = platform_gross_earnings_paise
  ),
  add constraint platform_settlement_net_math check (
    platform_net_settlement_paise is null or platform_gross_earnings_paise - platform_deductions_paise = platform_net_settlement_paise
  );
