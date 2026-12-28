-- Egypt reading path at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('discoveries-in-egypt-and-nubia', 99),
  ('the-tomb-of-tut-ankh-amen', 99),
  ('a-thousand-miles-up-the-nile', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
