-- English novels and mysteries 5 at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('romola', 99),
  ('the-benson-murder-case', 99),
  ('the-canary-murder-case', 99),
  ('the-greene-murder-case', 99),
  ('partners-in-crime', 99),
  ('the-poisoned-chocolates-case', 99),
  ('leave-it-to-psmith', 99),
  ('the-circular-staircase', 99),
  ('the-chinese-parrot', 99),
  ('behind-that-curtain', 99),
  ('anna-of-the-five-towns', 99),
  ('vathek', 99),
  ('cakes-and-ale', 99),
  ('the-red-thumbmark', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
