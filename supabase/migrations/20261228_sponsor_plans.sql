-- Paid Sponsor plans: $5 a month or $50 a year by card (Stripe subscriptions), $40 a year in bitcoin (Lightning, no renewal).
-- Every payment adds its time to members.sponsor_until, once. Nothing is for sale until bookstream_config has
-- sponsor_open = 'true'; the other keys are sponsor_month_url, sponsor_year_url (the Stripe Payment Links) and
-- sponsor_month_link, sponsor_year_link (their plink_ ids). Turning the switch off stops new sales only: renewals,
-- cancellations and refunds are still recorded.
create table public.sponsor_subscriptions (
  stripe_subscription text primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  customer text,
  plan text not null check (plan in ('month', 'year')),
  status text not null default 'active',
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  livemode boolean not null default true,
  event_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
comment on table public.sponsor_subscriptions is 'Card Sponsor plans, as Stripe last described them (event_at = that event''s time). Written by the bookstream-purchases edge function only. Personal data.';
create index sponsor_subscriptions_user on public.sponsor_subscriptions (user_id);
alter table public.sponsor_subscriptions enable row level security;

create table public.sponsor_payments (
  ref text primary key,
  provider text not null check (provider in ('stripe', 'strike')),
  user_id uuid references auth.users(id) on delete set null,
  email text,
  months integer not null check (months in (1, 12)),
  grace boolean not null default false,
  stripe_subscription text references public.sponsor_subscriptions(stripe_subscription),
  customer text,
  amount_total integer,
  amount_tax integer,
  amount_sats bigint,
  currency text not null default 'usd',
  livemode boolean not null default true,
  paid_at timestamptz not null default now(),
  granted_at timestamptz,
  refunded_at timestamptz
);
comment on table public.sponsor_payments is 'Payments for Sponsor time. ref = Stripe invoice id or Strike receive request id; granted_at = when its time was added to a member (null: paid by an address with no account yet). Personal data.';
create index sponsor_payments_user on public.sponsor_payments (user_id);
create index sponsor_payments_subscription on public.sponsor_payments (stripe_subscription);
create index sponsor_payments_customer on public.sponsor_payments (customer);
create index sponsor_payments_waiting on public.sponsor_payments (lower(email)) where granted_at is null;
alter table public.sponsor_payments enable row level security;

-- A Lightning order is for a book or for a Sponsor year.
alter table public.lightning_orders alter column slug drop not null,
  add column sponsor_user uuid references auth.users(id) on delete cascade,
  add constraint lightning_orders_book_or_sponsor check (slug is not null or sponsor_user is not null);

-- The time a payment buys. A subscription's first payment adds 3 more days, so a renewal that Stripe collects an hour
-- (or a retry) after the period ends never locks a paying Sponsor out.
create function public.sponsor_span(p public.sponsor_payments) returns interval
language sql immutable set search_path = '' as $$
  select make_interval(months => p.months, days => case when p.grace then 3 else 0 end)
$$;

-- Give a recorded payment's time to its member, once.
create function public.sponsor_grant(p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.sponsor_payments;
begin
  select * into p from public.sponsor_payments where ref = p_ref for update;
  if p.user_id is null or p.granted_at is not null or p.refunded_at is not null then return; end if;
  insert into public.members (user_id) values (p.user_id) on conflict (user_id) do nothing;
  update public.members set
    sponsor_until = greatest(now(), sponsor_until) + public.sponsor_span(p),
    sponsor_source = case p.provider when 'stripe' then 'card' else 'bitcoin' end
  where user_id = p.user_id;
  update public.sponsor_payments set granted_at = now() where ref = p_ref;
end $$;

-- Record a payment (again for the same ref: nothing happens). The member is p_user, else whoever has the verified email.
create function public.sponsor_pay(p_ref text, p_provider text, p_user uuid, p_email text, p_months integer,
  p_subscription text default null, p_first boolean default false, p_customer text default null, p_total integer default null,
  p_tax integer default null, p_sats bigint default null, p_currency text default 'usd', p_livemode boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid; mail text := lower(trim(p_email));
begin
  select id into uid from auth.users where id = p_user;
  if uid is null then select id into uid from auth.users where lower(email) = mail and email_confirmed_at is not null; end if;
  insert into public.sponsor_payments (ref, provider, user_id, email, months, grace, stripe_subscription, customer, amount_total, amount_tax, amount_sats, currency, livemode)
  values (p_ref, p_provider, uid, mail, p_months, p_first and p_subscription is not null, p_subscription, p_customer, p_total, p_tax, p_sats, p_currency, p_livemode)
  on conflict (ref) do nothing;
  perform public.sponsor_grant(p_ref);
  return (select jsonb_build_object('user', p.user_id, 'sponsor_until', m.sponsor_until)
    from public.sponsor_payments p left join public.members m on m.user_id = p.user_id where p.ref = p_ref);
end $$;

-- Money went back: take the payment's time away again.
create function public.sponsor_refund(p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare p public.sponsor_payments;
begin
  update public.sponsor_payments set refunded_at = now() where ref = p_ref and refunded_at is null returning * into p;
  if not found then return false; end if;
  if p.granted_at is not null then
    update public.members set sponsor_until = sponsor_until - public.sponsor_span(p) where user_id = p.user_id;
  end if;
  return true;
end $$;

-- A refunded Stripe charge names its customer but not its invoice: the payment is that customer's, of that amount,
-- recorded within 3 days of the charge (Stripe retries webhooks that long).
create function public.sponsor_refund_charge(p_customer text, p_amount integer, p_at timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare r text;
begin
  select ref into r from public.sponsor_payments
  where provider = 'stripe' and customer = p_customer and amount_total = p_amount and paid_at between p_at - interval '1 hour' and p_at + interval '3 days'
  order by abs(extract(epoch from paid_at - p_at)) limit 1;
  if r is not null then perform public.sponsor_refund(r); end if;
  return r;
end $$;

-- Paid before there was an account for that address: the time starts when the reader signs in with it.
create function public.sponsor_claim(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare r text; n integer := 0; mail text;
begin
  select lower(email) into mail from auth.users where id = p_user and email_confirmed_at is not null;
  for r in select ref from public.sponsor_payments where lower(email) = mail and granted_at is null and refunded_at is null and user_id is null loop
    update public.sponsor_payments set user_id = p_user where ref = r;
    update public.sponsor_subscriptions s set user_id = p_user from public.sponsor_payments p where p.ref = r and s.stripe_subscription = p.stripe_subscription and s.user_id is null;
    perform public.sponsor_grant(r);
    n := n + 1;
  end loop;
  return n;
end $$;

-- The reader's card plan, if it can still charge or is still running.
create function public.sponsor_plan(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('plan', plan, 'status', status, 'ends', cancel_at_period_end, 'date', current_period_end, 'email', email)
  from public.sponsor_subscriptions
  where user_id = p_user and status not in ('canceled', 'incomplete_expired')
  order by created_at desc limit 1
$$;

revoke execute on function public.sponsor_span(public.sponsor_payments), public.sponsor_grant(text),
  public.sponsor_pay(text, text, uuid, text, integer, text, boolean, text, integer, integer, bigint, text, boolean),
  public.sponsor_refund(text), public.sponsor_refund_charge(text, integer, timestamptz), public.sponsor_claim(uuid),
  public.sponsor_plan(uuid) from public, anon, authenticated;
grant execute on function public.sponsor_span(public.sponsor_payments), public.sponsor_grant(text),
  public.sponsor_pay(text, text, uuid, text, integer, text, boolean, text, integer, integer, bigint, text, boolean),
  public.sponsor_refund(text), public.sponsor_refund_charge(text, integer, timestamptz), public.sponsor_claim(uuid),
  public.sponsor_plan(uuid) to service_role;

-- As before, plus paid: whether the paid plans are open.
create or replace function public.sponsor_offer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('open', true, 'code', c.code, 'months', c.months)
    from public.sponsor_coupons c
    -- A signed-in reader is already one of the counted accounts.
    where c.closed_at is null and public.verified_accounts() - (case when auth.uid() is null then 0 else 1 end) < c.max_accounts
    order by c.created_at limit 1), jsonb_build_object('open', false))
    || jsonb_build_object('paid', exists (select 1 from public.bookstream_config where key = 'sponsor_open' and value = 'true'))
$$;

-- As before, plus the card plan (null without one).
create or replace function public.my_membership() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'created_at', m.created_at,
    'verified', u.email_confirmed_at is not null,
    'has_password', coalesce(u.raw_user_meta_data ->> 'has_password', '') = 'true',
    'sponsor', coalesce(m.sponsor_until > now(), false),
    'sponsor_until', m.sponsor_until,
    'sponsor_source', m.sponsor_source,
    'coupon_used', exists (select 1 from public.sponsor_redemptions r where r.user_id = u.id),
    'plan', public.sponsor_plan(u.id))
  from auth.users u left join public.members m on m.user_id = u.id
  where u.id = auth.uid()
$$;

-- An account with a card plan that would charge again can't be deleted: the reader would keep paying for nothing.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if exists (select 1 from public.sponsor_subscriptions where user_id = auth.uid() and not cancel_at_period_end
      and status not in ('canceled', 'incomplete_expired')) then
    raise exception 'Cancel your Sponsor plan first, then delete your account.';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
