-- World and ancient classics at $0.99 (paid_books rows), batch 13.
insert into public.paid_books (slug, price_cents) values
  ('the-peasants', 99),
  ('pan-michael', 99),
  ('the-story-of-gosta-berling', 99),
  ('the-teeth-of-the-tiger', 99),
  ('a-woman-of-thirty', 99),
  ('ivanov', 99),
  ('trafalgar', 99),
  ('saragossa', 99)
on conflict (slug) do nothing;
