-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-origin-of-species', 99),
  ('the-communist-manifesto', 99),
  ('beyond-good-and-evil', 99),
  ('thus-spake-zarathustra', 99),
  ('discourses-of-epictetus', 99),
  ('the-enchiridion', 99),
  ('tao-te-ching', 99),
  ('the-analects', 99),
  ('nicomachean-ethics', 99),
  ('the-imitation-of-christ', 99),
  ('incidents-in-the-life-of-a-slave-girl', 99),
  ('twenty-years-at-hull-house', 99),
  ('ten-days-that-shook-the-world', 99),
  ('the-varieties-of-religious-experience', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
