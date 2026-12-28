-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-book-of-tea', 99),
  ('bulfinchs-mythology', 99),
  ('seven-pillars-of-wisdom', 99),
  ('the-english-constitution', 99),
  ('whats-wrong-with-the-world', 99),
  ('what-is-property', 99),
  ('darkwater', 99),
  ('religion-and-the-rise-of-capitalism', 99),
  ('the-storm-of-steel', 99),
  ('the-enormous-room', 99),
  ('you-cant-win', 99),
  ('the-autobiography-of-black-hawk', 99),
  ('the-life-of-buffalo-bill', 99),
  ('struggles-and-triumphs', 99),
  ('the-house-of-the-dead', 99),
  ('some-thoughts-concerning-education', 99),
  ('the-lives-and-opinions-of-eminent-philosophers', 99),
  ('democracy-and-social-ethics', 99),
  ('my-disillusionment-in-russia', 99),
  ('the-path-to-rome', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
