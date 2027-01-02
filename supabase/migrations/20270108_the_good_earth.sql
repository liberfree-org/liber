-- The Good Earth (Pearl S. Buck, 1931): $0.99, US only, the epigraph and chapters I to III free.
insert into paid_books (slug, price_cents) values ('the-good-earth', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
