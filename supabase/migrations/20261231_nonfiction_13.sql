-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('memorabilia', 99),
  ('hellenica', 99),
  ('philebus', 99),
  ('statesman', 99),
  ('rural-rides', 99),
  ('why-men-fight', 99),
  ('our-knowledge-of-the-external-world', 99),
  ('eugenics-and-other-evils', 99),
  ('tremendous-trifles', 99),
  ('all-things-considered', 99),
  ('twelve-types', 99),
  ('books-and-characters', 99),
  ('the-montessori-method', 99),
  ('in-ghostly-japan', 99),
  ('on-the-sublime', 99),
  ('southern-horrors', 99),
  ('fighting-france', 99),
  ('birds-and-poets', 99),
  ('the-life-of-st-teresa', 99),
  ('the-bible-in-spain', 99),
  ('pictures-from-italy', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
