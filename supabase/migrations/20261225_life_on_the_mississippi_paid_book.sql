-- Life on the Mississippi (Mark Twain): $0.99, chapters 1-5 free.
insert into paid_books (slug, price_cents) values ('life-on-the-mississippi', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
