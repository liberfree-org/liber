-- 20261231_adventure_9: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('marie', 99),
  ('child-of-storm', 99),
  ('the-ivory-child', 99),
  ('she-and-allan', 99),
  ('the-people-of-the-abyss', 99),
  ('john-barleycorn', 99),
  ('new-arabian-nights', 99),
  ('green-mansions', 99),
  ('the-talisman', 99),
  ('the-lone-star-ranger', 99),
  ('the-jewel-of-seven-stars', 99),
  ('the-son-of-the-wolf', 99),
  ('suspense', 99),
  ('the-first-sir-percy', 99),
  ('the-king-of-elflands-daughter', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
