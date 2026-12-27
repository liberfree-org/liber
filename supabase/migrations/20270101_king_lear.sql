-- King Lear at $0.99 (paid_books row).
insert into public.paid_books (slug, price_cents) values
  ('king-lear', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
