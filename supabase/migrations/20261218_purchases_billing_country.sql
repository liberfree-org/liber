-- Billing country of each purchase (Stripe customer_details.address.country, ISO 3166 code), so the store
-- can deliver a US-ONLY book (store/rights.json) only to buyers who paid with a US billing address.
alter table public.purchases add column if not exists billing_country text check (billing_country ~ '^[A-Z]{2}$');
comment on column public.purchases.billing_country is 'Billing address country from Stripe Checkout. Null for purchases recorded before 2026-12-18.';
