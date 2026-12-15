-- "Show us your book" form on liberfree.org/authors/ (founding-author gallery).
-- Insert-only for the public key: nobody can read, change or delete submissions through the API.
create table public.author_books (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  author_name text not null check (char_length(author_name) between 2 and 120),
  book_title text not null check (char_length(book_title) between 1 and 200),
  book_url text not null check (char_length(book_url) <= 500 and book_url ~* '^https?://'),
  where_sold text check (where_sold is null or char_length(where_sold) <= 500),
  contact_email text not null check (char_length(contact_email) <= 254 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  about text check (about is null or char_length(about) <= 2000),
  rights_ok boolean not null check (rights_ok),
  status text not null default 'new',
  ip_hash text
);
comment on table public.author_books is 'Authors asking for their Liber book to be listed in the liberfree.org/authors gallery. Contains personal data (contact email).';
create index author_books_ip_recent on public.author_books (ip_hash, created_at);

alter table public.author_books enable row level security;
revoke all on public.author_books from anon, authenticated;
grant insert (author_name, book_title, book_url, where_sold, contact_email, about, rights_ok) on public.author_books to anon;
create policy "anyone can submit a book" on public.author_books for insert to anon with check (true);

-- Rate limit: 3 per address per 10 minutes, 50 per hour overall. Stores a hash, never the address.
create or replace function public.author_books_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; hourly int;
begin
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then ip := '';
  end;
  new.ip_hash := md5('liber-authors:' || ip);
  new.created_at := now();
  new.status := 'new';
  select count(*) into recent from public.author_books where ip_hash = new.ip_hash and created_at > now() - interval '10 minutes';
  if recent >= 3 then raise exception 'rate limited' using errcode = 'P0001'; end if;
  select count(*) into hourly from public.author_books where created_at > now() - interval '1 hour';
  if hourly >= 50 then raise exception 'busy' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.author_books_guard() from public, anon, authenticated;
create trigger author_books_guard before insert on public.author_books for each row execute function public.author_books_guard();
