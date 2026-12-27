-- 20261231_adventure_5: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('tono-bungay', 99),
  ('almayers-folly', 99),
  ('the-three-hostages', 99),
  ('the-light-that-failed', 99),
  ('off-on-a-comet', 99),
  ('the-monster-men', 99),
  ('the-arrow-of-gold', 99),
  ('the-shadow-line', 99),
  ('armageddon-2419-a-d', 99),
  ('the-powerhouse', 99),
  ('king-of-the-khyber-rifles', 99),
  ('in-the-days-of-the-comet', 99),
  ('tarzan-the-untamed', 99),
  ('the-lost-continent', 99),
  ('when-the-world-shook', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
