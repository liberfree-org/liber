-- Nonfiction classics at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-humbugs-of-the-world', 99),
  ('roads-to-freedom', 99),
  ('passages-from-the-life-of-a-philosopher', 99),
  ('table-talk', 99),
  ('no-treason', 99),
  ('the-story-of-utopias', 99),
  ('the-acquisitive-society', 99),
  ('human-nature-and-conduct', 99),
  ('the-public-and-its-problems', 99),
  ('disenchantment', 99),
  ('legends-of-vancouver', 99),
  ('liberalism', 99),
  ('the-great-illusion', 99),
  ('the-hashish-eater', 99),
  ('letters-written-during-a-short-residence-in-sweden-norway-and-denmark', 99),
  ('a-voice-from-the-south', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
