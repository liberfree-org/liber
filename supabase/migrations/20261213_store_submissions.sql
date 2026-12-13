-- "Add your Liber store" form on liberfree.org/stores/.
-- Insert-only for the public key: nobody can read, change or delete submissions through the API.
create table public.store_submissions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  store_name text not null check (char_length(store_name) between 2 and 120),
  store_url text not null check (char_length(store_url) <= 500 and store_url ~* '^https?://'),
  contact_email text not null check (char_length(contact_email) <= 254 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  opds_url text check (opds_url is null or (char_length(opds_url) <= 500 and opds_url ~* '^https?://')),
  about text check (about is null or char_length(about) <= 2000),
  certified boolean not null check (certified),
  status text not null default 'new',
  ip_hash text
);
comment on table public.store_submissions is 'Stores asking to be listed on liberfree.org. Contains personal data (contact email).';
create index store_submissions_ip_recent on public.store_submissions (ip_hash, created_at);

alter table public.store_submissions enable row level security;
revoke all on public.store_submissions from anon, authenticated;
grant insert (store_name, store_url, contact_email, opds_url, about, certified) on public.store_submissions to anon;
create policy "anyone can submit a store" on public.store_submissions for insert to anon with check (true);

-- Rate limit: 3 per address per 10 minutes, 50 per hour overall. Stores a hash, never the address.
create or replace function public.store_submissions_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; hourly int;
begin
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then ip := '';
  end;
  new.ip_hash := md5('liber-stores:' || ip);
  new.created_at := now();
  new.status := 'new';
  select count(*) into recent from public.store_submissions where ip_hash = new.ip_hash and created_at > now() - interval '10 minutes';
  if recent >= 3 then raise exception 'rate limited' using errcode = 'P0001'; end if;
  select count(*) into hourly from public.store_submissions where created_at > now() - interval '1 hour';
  if hourly >= 50 then raise exception 'busy' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.store_submissions_guard() from public, anon, authenticated;
create trigger store_submissions_guard before insert on public.store_submissions for each row execute function public.store_submissions_guard();
