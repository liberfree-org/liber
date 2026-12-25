-- "Enter a book" form on liberfree.org/award/enter/ (The Liber Award).
-- Insert-only for the public key: nobody can read, change or delete entries through the API.
create table public.award_entries (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  author_name text not null check (char_length(author_name) between 2 and 120),
  book_title text not null check (char_length(book_title) between 1 and 200),
  book_url text not null check (char_length(book_url) <= 500 and book_url ~* '^https?://'),
  judge_copy text check (judge_copy is null or char_length(judge_copy) <= 500),
  showcase text not null check (char_length(showcase) between 1 and 2000),
  ai_use text not null check (ai_use in ('none', 'some', 'text')),
  ai_note text check (ai_note is null or char_length(ai_note) <= 500),
  sideways_help text not null default 'no' check (sideways_help in ('no', 'wanted', 'had')),
  contact_email text not null check (char_length(contact_email) <= 254 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  rights_ok boolean not null check (rights_ok),
  rules_ok boolean not null check (rules_ok),
  status text not null default 'new',
  scores jsonb,
  judge_notes text,
  ip_hash text,
  check (ai_use = 'none' or ai_note is not null)
);
comment on table public.award_entries is 'Entries for The Liber Award, with the judges'' scores. Contains personal data (contact email).';
create index award_entries_ip_recent on public.award_entries (ip_hash, created_at);

alter table public.award_entries enable row level security;
revoke all on public.award_entries from anon, authenticated;
grant insert (author_name, book_title, book_url, judge_copy, showcase, ai_use, ai_note, sideways_help, contact_email, rights_ok, rules_ok) on public.award_entries to anon;
create policy "anyone can enter a book" on public.award_entries for insert to anon with check (true);

-- Rate limit: 3 per address per 10 minutes, 50 per hour overall. Stores a hash, never the address.
create or replace function public.award_entries_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; hourly int;
begin
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then ip := '';
  end;
  new.ip_hash := md5('liber-award:' || ip);
  new.created_at := now();
  new.status := 'new';
  select count(*) into recent from public.award_entries where ip_hash = new.ip_hash and created_at > now() - interval '10 minutes';
  if recent >= 3 then raise exception 'rate limited' using errcode = 'P0001'; end if;
  select count(*) into hourly from public.award_entries where created_at > now() - interval '1 hour';
  if hourly >= 50 then raise exception 'busy' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.award_entries_guard() from public, anon, authenticated;
create trigger award_entries_guard before insert on public.award_entries for each row execute function public.award_entries_guard();
