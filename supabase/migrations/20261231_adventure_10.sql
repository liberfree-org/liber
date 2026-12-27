-- 20261231_adventure_10: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('kenilworth', 99),
  ('the-bride-of-lammermoor', 99),
  ('the-children-of-the-new-forest', 99),
  ('burning-daylight', 99),
  ('south-sea-tales', 99),
  ('allan-and-the-holy-flower', 99),
  ('the-brethren', 99),
  ('under-the-red-robe', 99),
  ('micah-clarke', 99),
  ('the-rainbow-trail', 99),
  ('the-spirit-of-the-border', 99),
  ('ann-veronica', 99),
  ('bardelys-the-magnificent', 99),
  ('stalky-and-co', 99),
  ('the-mad-king', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
