-- 20261231_adventure_7: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('lord-tonys-wife', 99),
  ('the-triumph-of-the-scarlet-pimpernel', 99),
  ('the-laughing-cavalier', 99),
  ('midwinter', 99),
  ('prince-otto', 99),
  ('the-outlaw-of-torn', 99),
  ('the-absolute-at-large', 99),
  ('a-strange-manuscript-found-in-a-copper-cylinder', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
