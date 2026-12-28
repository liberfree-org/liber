-- 20261231_adventure_11: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('quentin-durward', 99),
  ('rodney-stone', 99),
  ('the-refugees', 99),
  ('the-valley-of-the-moon', 99),
  ('tales-of-the-fish-patrol', 99),
  ('queen-shebas-ring', 99),
  ('pearl-maiden', 99),
  ('red-eve', 99),
  ('the-last-trail', 99),
  ('the-heritage-of-the-desert', 99),
  ('the-u-p-trail', 99),
  ('the-lair-of-the-white-worm', 99),
  ('salute-to-adventurers', 99),
  ('a-gentleman-of-france', 99),
  ('the-sea-lady', 99),
  ('the-phantom-ship', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
