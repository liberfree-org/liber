-- English novels and mysteries at $0.99 (paid_books rows).
insert into public.paid_books (slug, price_cents) values
  ('the-tenant-of-wildfell-hall', 99),
  ('shirley', 99),
  ('the-return-of-the-native', 99),
  ('three-men-in-a-boat', 99),
  ('the-murder-of-roger-ackroyd', 99),
  ('the-secret-adversary', 99),
  ('poirot-investigates', 99),
  ('the-man-in-the-brown-suit', 99),
  ('lady-audleys-secret', 99),
  ('the-old-wives-tale', 99),
  ('hard-times', 99),
  ('the-murder-on-the-links', 99),
  ('the-secret-of-chimneys', 99),
  ('the-seven-dials-mystery', 99),
  ('the-mystery-of-the-blue-train', 99),
  ('the-big-four', 99),
  ('the-murder-at-the-vicarage', 99),
  ('uncle-silas', 99),
  ('no-name', 99),
  ('lady-chatterleys-lover', 99),
  ('jacobs-room', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
