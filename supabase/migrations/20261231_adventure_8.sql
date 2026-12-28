-- 20261231_adventure_8: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('topsy-turvy', 99),
  ('theodore-savage', 99),
  ('lost-face', 99),
  ('styrbiorn-the-strong', 99),
  ('allan-quatermain-stories', 99),
  ('the-well-at-the-worlds-end', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
