-- American and children's classics, group 1: 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('alices-adventures-in-wonderland', 99),
  ('the-red-badge-of-courage', 99),
  ('uncle-toms-cabin', 99),
  ('grimms-fairy-tales', 99),
  ('my-antonia', 99),
  ('the-emerald-city-of-oz', 99),
  ('the-tale-of-peter-rabbit-and-other-stories', 99),
  ('poe-short-stories', 99),
  ('winesburg-ohio', 99),
  ('sister-carrie', 99),
  ('the-magnificent-ambersons', 99),
  ('the-sketch-book', 99),
  ('the-house-of-arden', 99),
  ('hardings-luck', 99),
  ('the-swiss-family-robinson', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
