-- Lightweight work template; all occupations use the same Stage 1 financial model.
insert into occupation_templates(code,version,label,config)
values ('CONSTRUCTION',1,'Construction worker',
  '{"services":[{"code":"DAILY_LABOUR","label":"Daily labour","aliases":["day work","daily wage"]},{"code":"MASONRY","label":"Masonry","aliases":["mason work"]},{"code":"PAINTING","label":"Painting","aliases":["paint work"]},{"code":"SITE_HELPER","label":"Site helper","aliases":["helper work"]}]}')
on conflict(code,version) do nothing;
