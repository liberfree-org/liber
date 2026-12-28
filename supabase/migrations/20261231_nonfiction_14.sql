-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('reflections-or-sentences-and-moral-maxims', 99),
  ('the-story-of-a-soul', 99),
  ('revelations-of-divine-love', 99),
  ('alarms-and-discursions', 99),
  ('the-characters-of-theophrastus', 99),
  ('human-all-too-human', 99),
  ('the-joyful-wisdom', 99),
  ('what-is-man-and-other-essays', 99),
  ('woman-and-labour', 99),
  ('woman-and-the-new-race', 99),
  ('the-naturalist-on-the-river-amazons', 99),
  ('leonardo-da-vinci', 99),
  ('the-school-and-society', 99),
  ('winds-of-doctrine', 99),
  ('political-ideals', 99),
  ('reconstruction-in-philosophy', 99),
  ('time-and-free-will', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
