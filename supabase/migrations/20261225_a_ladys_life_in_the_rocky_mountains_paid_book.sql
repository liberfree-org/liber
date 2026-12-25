-- A Lady's Life in the Rocky Mountains (Isabella Bird): $0.99, travel path.
insert into paid_books (slug, price_cents) values ('a-ladys-life-in-the-rocky-mountains', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
