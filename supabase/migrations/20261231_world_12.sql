-- World and ancient classics at $0.99 (paid_books rows), batch 12.
insert into public.paid_books (slug, price_cents) values
  ('jean-christophe', 99),
  ('gil-blas', 99),
  ('the-deluge', 99),
  ('maria-chapdelaine', 99),
  ('niels-lyhne', 99),
  ('the-crystal-stopper', 99),
  ('the-power-of-darkness', 99)
on conflict (slug) do nothing;
