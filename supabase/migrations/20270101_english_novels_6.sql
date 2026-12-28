-- English novels and mysteries 6 at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('some-do-not', 99),
  ('a-man-could-stand-up', 99),
  ('the-cask', 99),
  ('the-viaduct-murder', 99),
  ('sybil', 99),
  ('the-black-mask', 99),
  ('ashenden', 99),
  ('tess-of-the-durbervilles', 99),
  ('adam-bede', 99),
  ('wives-and-daughters', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
