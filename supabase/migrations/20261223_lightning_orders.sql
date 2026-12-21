-- Lightning orders waiting for payment, so the Strike webhook can record a sale even when the buyer closed the page
-- before it confirmed. Written by the bookstream-purchases edge function (/lightning route) when the store's Worker
-- makes an invoice; removed once the sale is recorded, and after 2 days if it never is. Service role only.
create table if not exists public.lightning_orders (
  receive_request_id uuid primary key,
  slug text not null,
  email text check (length(email) <= 320),
  referrer text check (length(referrer) <= 40),
  created_at timestamptz not null default now()
);
alter table public.lightning_orders enable row level security;
comment on table public.lightning_orders is 'Unpaid Lightning invoices (book, optional email, share code) for the Strike webhook. Cleared on payment or after 2 days.';
