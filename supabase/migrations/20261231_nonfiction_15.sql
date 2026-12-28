-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-critique-of-judgement', 99),
  ('the-sense-of-beauty', 99),
  ('unspoken-sermons', 99),
  ('pushing-to-the-front', 99),
  ('curious-myths-of-the-middle-ages', 99),
  ('delusion-and-dream', 99),
  ('the-case-of-wagner', 99),
  ('dreams', 99),
  ('nature', 99),
  ('a-vindication-of-the-rights-of-men', 99),
  ('the-origin-of-the-family', 99),
  ('on-the-principles-of-political-economy', 99),
  ('god-and-the-state', 99),
  ('counsels-and-maxims', 99),
  ('beyond-the-pleasure-principle', 99),
  ('the-mind-of-primitive-man', 99),
  ('the-dance-of-life', 99),
  ('mans-place-in-nature', 99),
  ('the-note-books-of-samuel-butler', 99),
  ('the-theory-of-psychoanalysis', 99),
  ('argonauts-of-the-western-pacific', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
