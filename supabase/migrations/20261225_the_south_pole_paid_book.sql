-- The South Pole (Roald Amundsen): $0.99, first account, introduction and chapter I free.
insert into paid_books (slug, price_cents) values ('the-south-pole', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
