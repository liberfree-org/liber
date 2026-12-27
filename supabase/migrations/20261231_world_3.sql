-- World and ancient classics at $0.99 (paid_books rows), batch 3.
insert into public.paid_books (slug, price_cents) values
  ('the-seagull', 99),
  ('uncle-vanya', 99),
  ('three-sisters', 99),
  ('the-rubaiyat-of-omar-khayyam', 99)
on conflict (slug) do nothing;
