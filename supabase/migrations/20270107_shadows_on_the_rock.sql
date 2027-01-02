-- Shadows on the Rock (Willa Cather, 1931): $0.99, the epigraph and Book I free.
insert into paid_books (slug, price_cents) values ('shadows-on-the-rock', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
