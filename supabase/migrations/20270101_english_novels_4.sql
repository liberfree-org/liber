-- English novels and mysteries 4 at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-forsyte-saga', 99),
  ('the-mysteries-of-udolpho', 99),
  ('new-grub-street', 99),
  ('the-history-of-henry-esmond', 99),
  ('the-luck-of-barry-lyndon', 99),
  ('lorna-doone', 99),
  ('the-dukes-children', 99),
  ('an-ideal-husband', 99),
  ('lady-windermeres-fan', 99),
  ('a-woman-of-no-importance', 99),
  ('the-italian', 99),
  ('the-haunted-hotel', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
