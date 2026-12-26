-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('common-sense', 99),
  ('utopia', 99),
  ('the-confessions-of-saint-augustine', 99),
  ('poetics', 99),
  ('utilitarianism', 99),
  ('pensees', 99),
  ('the-interpretation-of-dreams', 99),
  ('as-a-man-thinketh', 99),
  ('how-to-live-on-24-hours-a-day', 99),
  ('de-profundis', 99),
  ('the-autobiography-of-charles-darwin', 99),
  ('the-crowd', 99),
  ('my-bondage-and-my-freedom', 99),
  ('the-narrative-of-sojourner-truth', 99),
  ('the-science-of-getting-rich', 99),
  ('areopagitica', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
