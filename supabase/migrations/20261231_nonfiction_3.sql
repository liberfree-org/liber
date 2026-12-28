-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-genealogy-of-morals', 99),
  ('philosophical-works', 99),
  ('the-autobiography-of-john-stuart-mill', 99),
  ('the-kingdom-of-god-is-within-you', 99),
  ('a-confession', 99),
  ('the-devils-dictionary', 99),
  ('an-enquiry-concerning-the-principles-of-morals', 99),
  ('the-theory-of-moral-sentiments', 99),
  ('tusculan-disputations', 99),
  ('discourses-on-livy', 99),
  ('women-and-economics', 99),
  ('mutual-aid', 99),
  ('the-conquest-of-bread', 99),
  ('democracy-and-education', 99),
  ('an-autobiography', 99),
  ('american-indian-stories', 99),
  ('what-is-art', 99),
  ('a-general-history-of-the-pirates', 99),
  ('my-reminiscences', 99),
  ('a-daughter-of-the-samurai', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
