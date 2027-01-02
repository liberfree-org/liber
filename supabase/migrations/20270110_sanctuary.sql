-- Sanctuary (William Faulkner, 1931): $0.99, US only, chapters I to IV free.
insert into paid_books (slug, price_cents) values ('sanctuary', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
