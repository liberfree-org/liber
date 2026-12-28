-- 20261231_adventure_12: adventure and science fiction shelf, 99 cents each, like every book.
insert into public.paid_books (slug, price_cents) values
  ('rob-roy', 99),
  ('the-heart-of-midlothian', 99),
  ('old-mortality', 99),
  ('the-antiquary', 99),
  ('guy-mannering', 99),
  ('redgauntlet', 99),
  ('woodstock', 99),
  ('moonfleet', 99),
  ('peter-simple', 99),
  ('masterman-ready', 99),
  ('desert-gold', 99),
  ('the-border-legion', 99),
  ('smoke-bellew', 99),
  ('the-mysterious-rider', 99),
  ('the-new-machiavelli', 99),
  ('count-hannibal', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
