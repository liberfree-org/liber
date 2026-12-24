-- Around the World in Seventy-Two Days (Nellie Bly) joins the store at $0.99 like every other book (Charlie, 20 Dec 2026; see 20261220_price_every_book.sql).
insert into public.paid_books (slug, price_cents) values
  ('around-the-world-in-seventy-two-days', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
