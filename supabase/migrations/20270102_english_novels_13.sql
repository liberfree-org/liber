-- English novels and mysteries 13 at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('joseph-andrews', 99),
  ('jonathan-wild', 99),
  ('amelia', 99),
  ('caleb-williams', 99),
  ('belinda', 99),
  ('the-newcomes', 99),
  ('the-three-clerks', 99),
  ('the-belton-estate', 99),
  ('diana-of-the-crossways', 99),
  ('clayhanger', 99),
  ('the-white-peacock', 99),
  ('a-sentimental-journey', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
