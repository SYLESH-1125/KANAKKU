alter table work_line_items
  add column unit_rate_paise bigint check (unit_rate_paise > 0);
