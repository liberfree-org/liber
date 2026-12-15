-- "Publish your book in Liber" signup on sideways.com.
-- Insert-only for the public key: nobody can read, change or delete signups through the API.
create table public.sideways_authors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name text check (name is null or char_length(name) <= 120),
  book text check (book is null or char_length(book) <= 2000),
  status text not null default 'new',
  ip_hash text
);
comment on table public.sideways_authors is 'Authors on sideways.com asking about publishing their book in the Liber format. Contains personal data (email).';
create index sideways_authors_ip_recent on public.sideways_authors (ip_hash, created_at);

alter table public.sideways_authors enable row level security;
revoke all on public.sideways_authors from anon, authenticated;
grant insert (email, name, book) on public.sideways_authors to anon;
create policy "anyone can sign up" on public.sideways_authors for insert to anon with check (true);

-- Rate limit: 3 per address per 10 minutes, 50 per hour overall. Stores a hash, never the address.
create or replace function public.sideways_authors_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; hourly int;
begin
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then ip := '';
  end;
  new.ip_hash := md5('sideways-authors:' || ip);
  new.created_at := now();
  new.status := 'new';
  select count(*) into recent from public.sideways_authors where ip_hash = new.ip_hash and created_at > now() - interval '10 minutes';
  if recent >= 3 then raise exception 'rate limited' using errcode = 'P0001'; end if;
  select count(*) into hourly from public.sideways_authors where created_at > now() - interval '1 hour';
  if hourly >= 50 then raise exception 'busy' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.sideways_authors_guard() from public, anon, authenticated;
create trigger sideways_authors_guard before insert on public.sideways_authors for each row execute function public.sideways_authors_guard();
