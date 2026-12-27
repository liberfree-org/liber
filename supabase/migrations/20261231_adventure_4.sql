-- 20261231_adventure_4: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('dick-sands-the-boy-captain', 99),
  ('nada-the-lily', 99),
  ('montezumas-daughter', 99),
  ('mr-midshipman-easy', 99),
  ('the-people-of-the-mist', 99),
  ('eric-brighteyes', 99),
  ('the-ebb-tide', 99),
  ('an-antarctic-mystery', 99),
  ('the-fur-country', 99),
  ('the-survivors-of-the-chancellor', 99),
  ('the-ghost-pirates', 99),
  ('the-boats-of-the-glen-carrig', 99),
  ('beyond-thirty', 99),
  ('maiwas-revenge', 99),
  ('phantastes', 99),
  ('the-purple-cloud', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
