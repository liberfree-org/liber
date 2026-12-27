-- American and children's classics, group 3: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('kate-chopin-short-stories', 99),
  ('behind-a-mask', 99),
  ('the-wings-of-the-dove', 99),
  ('the-turmoil', 99),
  ('the-sport-of-the-gods', 99),
  ('the-quest-of-the-silver-fleece', 99),
  ('not-without-laughter', 99),
  ('so-big', 99),
  ('home-to-harlem', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
