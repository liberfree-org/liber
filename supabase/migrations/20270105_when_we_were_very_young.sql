-- When We Were Very Young (A. A. Milne, 1924): $0.99, the introduction and first two poems free.
insert into paid_books (slug, price_cents) values ('when-we-were-very-young', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
