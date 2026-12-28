-- LibriVox titles, group 4: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('beautiful-stories-from-shakespeare', 99),
  ('the-clue-of-the-twisted-candle', 99),
  ('just-william', 99),
  ('sunshine-sketches-of-a-little-town', 99),
  ('indian-summer', 99),
  ('pointed-roofs', 99),
  ('practical-mysticism', 99),
  ('the-getting-of-wisdom', 99),
  ('a-strange-disappearance', 99),
  ('that-affair-next-door', 99),
  ('wet-magic', 99),
  ('the-ponson-case', 99),
  ('the-secret-of-father-brown', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
