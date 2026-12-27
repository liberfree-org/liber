-- American and children's classics, group 2: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('the-song-of-the-lark', 99),
  ('puddnhead-wilson', 99),
  ('freckles', 99),
  ('the-rise-of-silas-lapham', 99),
  ('the-professors-house', 99),
  ('in-the-midst-of-life', 99),
  ('melville-short-stories', 99),
  ('spoon-river-anthology', 99),
  ('understood-betsy', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
