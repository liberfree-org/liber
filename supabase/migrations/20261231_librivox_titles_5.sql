-- LibriVox titles, group 5: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('a-negro-explorer-at-the-north-pole', 99),
  ('geronimos-story-of-his-life', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
