-- Alexandre Dumas, group 2: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('twenty-years-after', 99),
  ('the-vicomte-de-bragelonne', 99),
  ('louise-de-la-valliere', 99),
  ('the-man-in-the-iron-mask', 99),
  ('the-black-tulip', 99),
  ('the-wolf-leader', 99),
  ('the-corsican-brothers', 99),
  ('marguerite-de-valois', 99),
  ('chicot-the-jester', 99),
  ('the-forty-five-guardsmen', 99),
  ('balsamo-the-magician', 99),
  ('the-mesmerists-victim', 99),
  ('the-countess-of-charny', 99),
  ('the-count-of-monte-cristo', 99),
  ('the-queens-necklace', 99),
  ('taking-the-bastile', 99),
  ('celebrated-crimes', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
