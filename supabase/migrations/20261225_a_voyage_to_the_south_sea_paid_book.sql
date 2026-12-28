-- A Voyage to the South Sea (William Bligh): $0.99, the Advertisement and first two chapters free.
insert into paid_books (slug, price_cents) values ('a-voyage-to-the-south-sea', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
