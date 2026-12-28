-- LibriVox titles, group 6: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('the-pursuit-of-god', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
