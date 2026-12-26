-- 20261231_adventure_1: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('twenty-thousand-leagues-under-the-sea', 99),
  ('heart-of-darkness', 99),
  ('the-sea-wolf', 99),
  ('the-mysterious-island', 99),
  ('ivanhoe', 99),
  ('michael-strogoff', 99),
  ('the-adventures-of-captain-hatteras', 99),
  ('five-weeks-in-a-balloon', 99),
  ('the-food-of-the-gods', 99),
  ('at-the-earths-core', 99),
  ('the-sea-hawk', 99),
  ('rupert-of-hentzau', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
