-- World and ancient classics at $0.99 (paid_books rows), batch 4.
insert into public.paid_books (slug, price_cents) values
  ('demons', 99)
on conflict (slug) do nothing;
