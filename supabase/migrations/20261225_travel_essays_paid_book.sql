-- Travel Essays (Robert Louis Stevenson): $0.99, An Inland Voyage free.
insert into paid_books (slug, price_cents) values ('travel-essays', 99)
on conflict (slug) do update set price_cents = excluded.price_cents;
