-- 20261231_adventure_2: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('flatland', 99),
  ('we-yevgeny-zamyatin', 99),
  ('herland', 99),
  ('prester-john', 99),
  ('when-the-sleeper-wakes', 99),
  ('in-search-of-the-castaways', 99),
  ('robur-the-conqueror', 99),
  ('the-narrative-of-arthur-gordon-pym-of-nantucket', 99),
  ('typhoon', 99),
  ('the-scarlet-plague', 99),
  ('the-war-in-the-air', 99),
  ('after-london', 99),
  ('the-four-feathers', 99),
  ('the-poison-belt', 99),
  ('the-master-of-the-world', 99),
  ('the-star-rover', 99),
  ('the-riddle-of-the-sands', 99),
  ('tarzan-of-the-apes', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
