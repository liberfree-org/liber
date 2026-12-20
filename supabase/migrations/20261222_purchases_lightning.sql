-- Lightning purchases through Strike (Stage 1 of the Lightning plan): a second door into the same purchases table.
-- Written only by the bookstream-purchases edge function (/lightning route), after the store's Worker has seen
-- the Strike receive complete. A Lightning buyer may give no email: the signed claim link is their receipt.
alter table public.purchases alter column email drop not null;
alter table public.purchases alter column stripe_session drop not null;
alter table public.purchases add column if not exists provider text not null default 'stripe' check (provider in ('stripe', 'strike'));
alter table public.purchases add column if not exists strike_receive_request_id uuid unique;
alter table public.purchases add column if not exists strike_receive_id uuid;
alter table public.purchases add column if not exists amount_sats bigint check (amount_sats > 0);
alter table public.purchases add column if not exists referrer text check (length(referrer) <= 40);
alter table public.purchases drop constraint if exists purchases_one_order;
alter table public.purchases add constraint purchases_one_order check (
  (provider = 'stripe' and stripe_session is not null and email is not null)
  or (provider = 'strike' and strike_receive_request_id is not null));
comment on column public.purchases.provider is 'stripe (card, Payment Link) or strike (Lightning receive request).';
comment on column public.purchases.strike_receive_request_id is 'Strike receive request the buyer paid (Lightning purchases).';
comment on column public.purchases.amount_sats is 'Sats received for a Lightning purchase.';
comment on column public.purchases.referrer is 'Share code that brought the sale (sats back for shares, paid in Stage 2).';
