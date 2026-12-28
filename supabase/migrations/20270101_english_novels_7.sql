-- English novels and mysteries 7 at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('under-the-greenwood-tree', 99),
  ('the-beetle', 99),
  ('trents-last-case', 99),
  ('mike', 99),
  ('psmith-in-the-city', 99),
  ('a-damsel-in-distress', 99),
  ('jeeves-stories', 99),
  ('the-dead-secret', 99),
  ('man-and-wife', 99),
  ('basil', 99),
  ('hypatia', 99),
  ('the-diary-of-a-nobody', 99),
  ('the-room-in-the-dragon-volant', 99),
  ('the-wyvern-mystery', 99),
  ('the-prussian-officer', 99),
  ('carmilla', 99),
  ('mary-barton', 99),
  ('the-professor', 99),
  ('the-longest-journey', 99),
  ('the-odd-women', 99),
  ('the-jewel-of-seven-stars', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
