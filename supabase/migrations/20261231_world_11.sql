-- World and ancient classics at $0.99 (paid_books rows), batch 11.
insert into public.paid_books (slug, price_cents) values
  ('the-red-and-the-black', 99),
  ('faust', 99),
  ('cyrano-de-bergerac', 99),
  ('the-song-of-roland', 99),
  ('a-hero-of-our-time', 99),
  ('an-enemy-of-the-people', 99),
  ('the-master-builder', 99),
  ('oblomov', 99),
  ('therese-raquin', 99)
on conflict (slug) do nothing;
