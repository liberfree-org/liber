-- 20261231_adventure_14: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('the-secret-sharer', 99),
  ('the-game', 99),
  ('the-cruise-of-the-dazzler', 99),
  ('the-castle-inn', 99),
  ('the-house-of-the-wolf', 99),
  ('finished', 99),
  ('the-tavern-knight', 99),
  ('mistress-wilding', 99),
  ('the-desert-of-wheat', 99),
  ('the-call-of-the-canyon', 99),
  ('lysbeth', 99),
  ('morning-star', 99),
  ('tales-of-unrest', 99),
  ('graustark', 99),
  ('a-set-of-six', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
