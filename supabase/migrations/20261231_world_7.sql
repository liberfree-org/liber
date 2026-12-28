-- World and ancient classics at $0.99 (paid_books rows), batch 7.
insert into public.paid_books (slug, price_cents) values
  ('the-mystery-of-the-yellow-room', 99),
  ('the-extraordinary-adventures-of-arsene-lupin-gentleman-burglar', 99),
  ('lost-illusions', 99),
  ('hadji-murad', 99),
  ('the-kalevala', 99),
  ('the-argonautica', 99),
  ('pierre-and-jean', 99),
  ('toilers-of-the-sea', 99)
on conflict (slug) do nothing;
