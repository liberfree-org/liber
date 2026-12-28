-- World and ancient classics at $0.99 (paid_books rows), batch 9.
insert into public.paid_books (slug, price_cents) values
  ('orlando-furioso', 99),
  ('the-birds', 99),
  ('with-fire-and-sword', 99),
  ('the-duel-anton-chekhov', 99),
  ('a-house-of-gentlefolk', 99),
  ('on-the-eve', 99),
  ('the-georgics', 99),
  ('the-eclogues', 99),
  ('the-trachiniae', 99)
on conflict (slug) do nothing;
