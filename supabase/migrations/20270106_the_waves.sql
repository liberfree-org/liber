-- The Waves (Virginia Woolf, 1931): $0.99, the prologue, first chapter, and first interlude free.
insert into paid_books (slug, price_cents) values ('the-waves', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
