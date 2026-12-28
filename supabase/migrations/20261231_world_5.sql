-- World and ancient classics at $0.99 (paid_books rows), batch 5.
insert into public.paid_books (slug, price_cents) values
  ('resurrection', 99),
  ('the-charterhouse-of-parma', 99),
  ('the-sorrows-of-young-werther', 99),
  ('bel-ami', 99),
  ('eugenie-grandet', 99),
  ('quo-vadis', 99),
  ('agamemnon', 99),
  ('steppenwolf', 99)
on conflict (slug) do nothing;
