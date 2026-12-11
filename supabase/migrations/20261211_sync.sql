-- Liber sync across devices (M4b). No account: devices that share a secret share one "sync group".
-- Privacy: the reader encrypts everything on the device (AES-GCM) before it is sent. This database
-- only ever holds a random group id, scrambled bytes, a version number and a date. Nobody here can
-- read anyone's books, places or settings. Groups unused for 400 days are deleted.
-- Access only through the functions below; the tables are closed to the public key.

create table public.sync_groups (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{43}$'),          -- sha-256 of the device secret, base64url
  data text not null check (char_length(data) <= 300000),           -- encrypted, base64
  version int not null default 1,
  updated_at timestamptz not null default now()
);
comment on table public.sync_groups is 'Liber reader sync: end-to-end encrypted blobs, no personal data readable by the server.';

create table public.sync_pairs (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),  -- sha-256 of the 8-digit pairing code
  payload text not null check (char_length(payload) <= 400),        -- the group secret, encrypted with the code
  expires_at timestamptz not null
);
comment on table public.sync_pairs is 'Liber reader pairing codes, valid 10 minutes.';

create table public.sync_attempts (
  ip_hash text not null,
  kind text not null,
  at timestamptz not null default now()
);
create index sync_attempts_recent on public.sync_attempts (ip_hash, kind, at);

alter table public.sync_groups enable row level security;
alter table public.sync_pairs enable row level security;
alter table public.sync_attempts enable row level security;
revoke all on public.sync_groups, public.sync_pairs, public.sync_attempts from anon, authenticated;

-- Hash of the caller's address (never stored in the clear), for rate limits.
create or replace function public.sync_ip() returns text language plpgsql stable set search_path = '' as $$
declare ip text;
begin
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then ip := '';
  end;
  return md5('liber-sync:' || ip);
end $$;
revoke execute on function public.sync_ip() from public, anon, authenticated;

create or replace function public.sync_limit(what text, most int) returns void
language plpgsql security definer set search_path = '' as $$
declare ip text := public.sync_ip(); n int;
begin
  select count(*) into n from public.sync_attempts where ip_hash = ip and kind = what and at > now() - interval '10 minutes';
  if n >= most then raise exception 'rate limited' using errcode = 'P0001'; end if;
  insert into public.sync_attempts (ip_hash, kind) values (ip, what);
end $$;
revoke execute on function public.sync_limit(text, int) from public, anon, authenticated;

-- Read a group: { data, version } or null.
create or replace function public.sync_get(gid text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('data', data, 'version', version) from public.sync_groups where id = gid
$$;

-- Write a group if nobody else wrote since `expected` (0 = create). Returns the new version, or -1 on conflict.
create or replace function public.sync_put(gid text, body text, expected int) returns int
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  perform public.sync_limit('put', 300);
  if expected = 0 then
    insert into public.sync_groups (id, data) values (gid, body) on conflict (id) do nothing;
    if found then return 1; end if;
    return -1;
  end if;
  update public.sync_groups set data = body, version = version + 1, updated_at = now()
    where id = gid and version = expected returning version into v;
  return coalesce(v, -1);
end $$;

-- Erase a group (the "Erase synced data" button).
create or replace function public.sync_drop(gid text) returns void
language sql security definer set search_path = '' as $$
  delete from public.sync_groups where id = gid
$$;

-- Offer a pairing code for 10 minutes. Also tidies old rows.
create or replace function public.sync_pair_offer(code_hash text, payload text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.sync_limit('offer', 30);
  delete from public.sync_pairs where expires_at < now();
  delete from public.sync_attempts where at < now() - interval '1 hour';
  delete from public.sync_groups where updated_at < now() - interval '400 days';
  insert into public.sync_pairs (code_hash, payload, expires_at) values (code_hash, payload, now() + interval '10 minutes')
    on conflict on constraint sync_pairs_pkey do update set payload = excluded.payload, expires_at = excluded.expires_at;
end $$;

-- Redeem a pairing code: the encrypted secret, or null. 20 tries per address per 10 minutes.
create or replace function public.sync_pair_take(code_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare p text;
begin
  perform public.sync_limit('take', 20);
  select s.payload into p from public.sync_pairs s where s.code_hash = sync_pair_take.code_hash and s.expires_at > now();
  return p;
end $$;

revoke execute on function public.sync_get(text), public.sync_put(text, text, int), public.sync_drop(text),
  public.sync_pair_offer(text, text), public.sync_pair_take(text) from public;
grant execute on function public.sync_get(text), public.sync_put(text, text, int), public.sync_drop(text),
  public.sync_pair_offer(text, text), public.sync_pair_take(text) to anon;
