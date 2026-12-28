-- Bookstream membership levels: Anon (no account), Member (free account), Sponsor (every $0.99 book free, unlimited gifts).
-- A member is a Sponsor while members.sponsor_until is in the future. It replaces "Premium" (plan, premium_until), which
-- stays in place so the store that is live while this is applied keeps working; new accounts no longer get a free year.
-- Launch offer: a $50 coupon, a free Sponsor year with no card. It closes for good once there are 500 verified
-- accounts. Sponsors who already used it keep their year.
alter table public.members
  add column sponsor_until timestamptz,
  add column sponsor_source text check (sponsor_source in ('coupon', 'legacy', 'card', 'bitcoin', 'comp'));
comment on column public.members.sponsor_until is 'Sponsor while in the future; null = Member.';
comment on column public.members.sponsor_source is 'How the latest Sponsor time was got. legacy = the free Premium year every early account was promised.';
comment on table public.members is 'Bookstream reader accounts: Member, or Sponsor until sponsor_until. Personal data.';
-- Early accounts were promised a free Premium year: it becomes Sponsor time.
update public.members set sponsor_until = premium_until, sponsor_source = 'legacy' where premium_until > now();
alter table public.members alter column premium_until drop not null, alter column premium_until drop default;

create table public.sponsor_coupons (
  code text primary key check (code ~ '^[A-Z0-9]{4,24}$'),
  months integer not null default 12 check (months between 1 and 24),
  max_accounts integer not null default 500 check (max_accounts > 0),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.sponsor_coupons is 'Coupons for free Sponsor time. Closes by itself when verified accounts reach max_accounts. Reached only through the functions below.';
alter table public.sponsor_coupons enable row level security;
insert into public.sponsor_coupons (code) values ('SPONSOR50');

create table public.sponsor_redemptions (
  code text not null references public.sponsor_coupons(code),
  user_id uuid not null references auth.users(id) on delete cascade,
  via_gift boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (code, user_id)
);
comment on table public.sponsor_redemptions is 'Who used which coupon (once each); via_gift = they came from a gift page. Personal data.';
create index sponsor_redemptions_user on public.sponsor_redemptions (user_id);
alter table public.sponsor_redemptions enable row level security;

-- Free gifts from Sponsors: comp gifts (no sale) that remember who gave them, for "Gifts you gave".
alter table public.gifts add column given_by uuid references auth.users(id) on delete set null;
create index gifts_given_by on public.gifts (given_by, created_at desc) where given_by is not null;

create function public.verified_accounts() returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from auth.users where email_confirmed_at is not null
$$;
revoke execute on function public.verified_accounts() from public, anon, authenticated;

-- The open launch offer, for the membership, gift and account pages: { open, code, months }.
create function public.sponsor_offer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('open', true, 'code', c.code, 'months', c.months)
    from public.sponsor_coupons c
    -- A signed-in reader is already one of the counted accounts.
    where c.closed_at is null and public.verified_accounts() - (case when auth.uid() is null then 0 else 1 end) < c.max_accounts
    order by c.created_at limit 1), jsonb_build_object('open', false))
$$;

-- The signed-in reader's level.
create function public.my_membership() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'created_at', m.created_at,
    'verified', u.email_confirmed_at is not null,
    'has_password', coalesce(u.raw_user_meta_data ->> 'has_password', '') = 'true',
    'sponsor', coalesce(m.sponsor_until > now(), false),
    'sponsor_until', m.sponsor_until,
    'sponsor_source', m.sponsor_source,
    'coupon_used', exists (select 1 from public.sponsor_redemptions r where r.user_id = u.id))
  from auth.users u left join public.members m on m.user_id = u.id
  where u.id = auth.uid()
$$;

-- Use a coupon: { ok: true, sponsor_until } or { ok: false, reason: signin | unverified | unknown | used | closed }.
-- The coupon's row is locked, so the 500 limit holds when many people press the button at once.
create function public.redeem_sponsor_coupon(p_code text, p_via_gift boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c public.sponsor_coupons; until timestamptz;
begin
  if uid is null then return jsonb_build_object('ok', false, 'reason', 'signin'); end if;
  if not exists (select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    return jsonb_build_object('ok', false, 'reason', 'unverified');
  end if;
  select * into c from public.sponsor_coupons where code = upper(trim(p_code)) for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if exists (select 1 from public.sponsor_redemptions where code = c.code and user_id = uid) then
    return jsonb_build_object('ok', false, 'reason', 'used');
  end if;
  -- The caller is one of the counted accounts, so account number 500 still gets in and number 501 closes the coupon.
  if c.closed_at is null and public.verified_accounts() > c.max_accounts then
    update public.sponsor_coupons set closed_at = now() where code = c.code;
    c.closed_at := now();
  end if;
  if c.closed_at is not null then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  insert into public.sponsor_redemptions (code, user_id, via_gift) values (c.code, uid, coalesce(p_via_gift, false));
  insert into public.members (user_id) values (uid) on conflict do nothing;
  update public.members set sponsor_source = case when sponsor_until > now() + make_interval(months => c.months) then sponsor_source else 'coupon' end,
      sponsor_until = greatest(sponsor_until, now() + make_interval(months => c.months))
    where user_id = uid returning sponsor_until into until;
  -- Critical mass: once the limit is reached the coupon stays closed, even if accounts are deleted later.
  if public.verified_accounts() >= c.max_accounts then update public.sponsor_coupons set closed_at = now() where code = c.code; end if;
  return jsonb_build_object('ok', true, 'sponsor_until', until);
end $$;

revoke execute on function public.sponsor_offer() from public;
revoke execute on function public.my_membership() from public, anon;
revoke execute on function public.redeem_sponsor_coupon(text, boolean) from public, anon;
grant execute on function public.sponsor_offer() to anon, authenticated;
grant execute on function public.my_membership() to authenticated;
grant execute on function public.redeem_sponsor_coupon(text, boolean) to authenticated;
