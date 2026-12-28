-- 20261231_adventure_13: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('the-exploits-of-brigadier-gerard', 99),
  ('the-adventures-of-gerard', 99),
  ('uncle-bernac', 99),
  ('benita', 99),
  ('westward-ho', 99),
  ('the-purple-land', 99),
  ('the-power-house', 99),
  ('love-at-arms', 99),
  ('the-shame-of-motley', 99),
  ('wildfire', 99),
  ('the-man-of-the-forest', 99),
  ('to-the-last-man', 99),
  ('to-have-and-to-hold', 99),
  ('tales-of-space-and-time', 99),
  ('the-country-of-the-blind', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
