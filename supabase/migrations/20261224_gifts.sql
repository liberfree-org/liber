-- Bookstream gifts: a reader buys a book for someone else (card or Lightning) and gets a gift link to send them.
-- The gift is made (unpaid) when the buyer starts checkout, marked paid when the sale is recorded, and claimed once,
-- by whoever opens the link and presses "Open my gift": the book then goes on their device's pass, and on their
-- account too if they are signed in. A gift purchase never counts as the buyer's own book.
-- Written only by the bookstream-purchases edge function (service role). Unpaid gifts are cleared after 2 days.
create table if not exists public.gifts (
  code text primary key check (code ~ '^[A-Za-z0-9]{16}$'),
  slug text not null references public.paid_books(slug),
  to_name text check (length(to_name) <= 80),
  from_name text check (length(from_name) <= 80),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  claimed_at timestamptz,
  claimed_email text check (length(claimed_email) <= 320)
);
alter table public.gifts enable row level security;
comment on table public.gifts is 'Bookstream gifts: book, optional to/from names and note, paid and claimed times. Personal data (names, note, claimer email).';
create index if not exists gifts_claimed_email on public.gifts (lower(claimed_email));

alter table public.purchases add column if not exists gift_code text unique references public.gifts(code);
comment on column public.purchases.gift_code is 'Set when the purchase was a gift: the book belongs to whoever claims the gift, not the buyer.';

alter table public.lightning_orders add column if not exists gift_code text check (gift_code ~ '^[A-Za-z0-9]{16}$');
