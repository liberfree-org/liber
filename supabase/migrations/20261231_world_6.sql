-- World and ancient classics at $0.99 (paid_books rows), batch 6.
insert into public.paid_books (slug, price_cents) values
  ('the-castle', 99),
  ('the-magic-mountain', 99),
  ('hunger', 99),
  ('growth-of-the-soil', 99),
  ('the-inspector-general', 99),
  ('sentimental-education', 99),
  ('the-libation-bearers', 99),
  ('the-eumenides', 99)
on conflict (slug) do nothing;
