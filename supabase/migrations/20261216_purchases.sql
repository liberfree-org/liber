-- Bookstream purchases: paid books and who bought them.
-- Written only by the bookstream-purchases edge function (service role), from Stripe's signed webhook.
-- No policies: readers never query these tables directly; the store asks the edge function for a pass.
create table public.paid_books (
  slug text primary key,
  payment_link text not null unique,          -- Stripe Payment Link id (plink_...)
  price_cents integer not null check (price_cents > 0),
  currency text not null default 'usd'
);
comment on table public.paid_books is 'Bookstream books that are sold, and the Stripe Payment Link that sells each.';

create table public.purchases (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  slug text not null references public.paid_books(slug),
  email text not null check (length(email) <= 320),
  stripe_session text not null unique,
  stripe_payment_intent text,
  amount_total integer,
  amount_tax integer,
  currency text,
  livemode boolean not null default true,
  refunded_at timestamptz
);
comment on table public.purchases is 'Bookstream book purchases from Stripe Checkout. Personal data (buyer email).';
create index purchases_email on public.purchases (lower(email));
create index purchases_payment_intent on public.purchases (stripe_payment_intent);

alter table public.paid_books enable row level security;
alter table public.purchases enable row level security;

-- Secrets for the edge function (Stripe webhook signing secret, the store's pass key). Service role only.
create table public.bookstream_config (key text primary key, value text not null);
alter table public.bookstream_config enable row level security;
