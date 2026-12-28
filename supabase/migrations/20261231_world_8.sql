-- World and ancient classics at $0.99 (paid_books rows), batch 8.
insert into public.paid_books (slug, price_cents) values
  ('noli-me-tangere', 99),
  ('the-golden-ass', 99),
  ('ghosts', 99),
  ('six-characters-in-search-of-an-author', 99),
  ('gitanjali', 99),
  ('ajax', 99),
  ('philoctetes', 99),
  ('poor-folk', 99)
on conflict (slug) do nothing;
