-- 20261231_adventure_3: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('erewhon', 99),
  ('cleopatra', 99),
  ('ayesha', 99),
  ('brigadier-gerard-stories', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
