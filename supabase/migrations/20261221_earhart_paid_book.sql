-- 20 Hrs. 40 Min. (Earhart) joins the store at $0.99 like every other book (Charlie, 20 Dec 2026; see 20261220_price_every_book.sql).
insert into public.paid_books (slug, price_cents) values
  ('20-hrs-40-min', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
