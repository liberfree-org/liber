-- The Glass Key (Dashiell Hammett, 1931): $0.99, US only, the dedication and chapter I free.
insert into paid_books (slug, price_cents) values ('the-glass-key', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
