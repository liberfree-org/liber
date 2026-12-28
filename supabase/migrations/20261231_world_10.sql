-- World and ancient classics at $0.99 (paid_books rows), batch 10.
insert into public.paid_books (slug, price_cents) values
  ('all-quiet-on-the-western-front', 99),
  ('the-counterfeiters', 99),
  ('the-hollow-needle', 99),
  ('813', 99),
  ('el-filibusterismo', 99),
  ('the-home-and-the-world', 99),
  ('pan-tadeusz', 99),
  ('his-masterpiece', 99),
  ('the-blue-bird', 99)
on conflict (slug) do nothing;
