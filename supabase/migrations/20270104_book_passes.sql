-- Passes: one payment opens every book in a set for some months (store/prices.json). Which books are in a set is the
-- store's business (catalog.json "pass"); here is only who paid and until when. Nothing is for sale until a pass has its
-- Payment Link in book_passes and in store/prices.json.
create table public.book_passes (
  slug text primary key,
  months integer not null check (months > 0),
  price_cents integer not null check (price_cents > 0),
  payment_link text unique
);
comment on table public.book_passes is 'Passes the store sells. payment_link = the Stripe plink_ id that sells it; the webhook knows a pass sale by it.';
alter table public.book_passes enable row level security;

create table public.pass_purchases (
  stripe_session text primary key,
  created_at timestamptz not null default now(),
  pass text not null references public.book_passes(slug),
  email text not null check (length(email) <= 320),
  stripe_payment_intent text,
  amount_total integer,
  amount_tax integer,
  currency text,
  livemode boolean not null default true,
  ends_at timestamptz not null,
  refunded_at timestamptz
);
comment on table public.pass_purchases is 'Sold passes, one row per Stripe checkout. ends_at = when it stops opening the books. Written by the bookstream-purchases edge function only. Personal data.';
create index pass_purchases_email on public.pass_purchases (lower(email));
create index pass_purchases_payment_intent on public.pass_purchases (stripe_payment_intent);
alter table public.pass_purchases enable row level security;

-- Record a sale (again for the same checkout: nothing happens). Bought while the same reader's pass is still running, the
-- new time starts when that ends. p_at: when it was paid, so a late webhook doesn't move the end.
create function public.pass_pay(p_session text, p_pass text, p_email text, p_at timestamptz, p_intent text default null,
  p_total integer default null, p_tax integer default null, p_currency text default 'usd', p_livemode boolean default true) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare mail text := lower(trim(p_email)); start timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('pass_pay ' || p_pass || ' ' || mail)); -- two checkouts at once must not overlap
  select greatest(p_at, max(ends_at)) into start from public.pass_purchases
    where pass = p_pass and lower(email) = mail and refunded_at is null and stripe_session <> p_session;
  insert into public.pass_purchases (stripe_session, pass, email, stripe_payment_intent, amount_total, amount_tax, currency, livemode, ends_at)
  select p_session, b.slug, mail, p_intent, p_total, p_tax, p_currency, p_livemode, start + make_interval(months => b.months)
  from public.book_passes b where b.slug = p_pass
  on conflict (stripe_session) do nothing;
  return (select ends_at from public.pass_purchases where stripe_session = p_session);
end $$;

-- Every pass this address ever bought: until when it runs, or null if all of its payments were refunded.
create function public.pass_until(p_email text) returns table (slug text, until timestamptz)
language sql stable security definer set search_path = '' as $$
  select pass, max(ends_at) filter (where refunded_at is null)
  from public.pass_purchases where lower(email) = lower(trim(p_email)) group by pass
$$;

revoke execute on function public.pass_pay(text, text, text, timestamptz, text, integer, integer, text, boolean),
  public.pass_until(text) from public, anon, authenticated;
grant execute on function public.pass_pay(text, text, text, timestamptz, text, integer, integer, text, boolean),
  public.pass_until(text) to service_role;

insert into public.book_passes (slug, months, price_cents) values ('mastering-claude', 12, 1999);
