-- 20261231_adventure_6: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('betty-zane', 99),
  ('the-wrecker', 99),
  ('the-child-of-the-cavern', 99),
  ('facing-the-flag', 99),
  ('the-wheels-of-chance', 99),
  ('el-dorado', 99),
  ('the-league-of-the-scarlet-pimpernel', 99),
  ('edisons-conquest-of-mars', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
