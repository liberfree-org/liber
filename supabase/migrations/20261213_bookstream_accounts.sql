-- Bookstream accounts (Free tier, with one free year of Premium). Private to each reader via RLS.
-- Applied to the "liber" Supabase project on 13 Dec 2026.
create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  premium_until timestamptz not null default (now() + interval '1 year'),
  plan text not null default 'free' check (plan in ('free','premium'))
);
comment on table public.members is 'Bookstream reader accounts: tier and premium-until date (every account gets one free year of Premium). Personal data.';
alter table public.members enable row level security;
create policy "read own membership" on public.members for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.handle_new_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.members (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created_member after insert on auth.users
  for each row execute function public.handle_new_member();

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id text not null check (length(book_id) <= 200),
  book_slug text check (length(book_slug) <= 120),
  book_title text check (length(book_title) <= 300),
  author text check (length(author) <= 300),
  at text not null check (length(at) <= 80),
  quote text not null check (length(quote) between 1 and 2000),
  note text check (length(note) <= 4000),
  url text check (length(url) <= 1000),
  created_at timestamptz not null default now()
);
comment on table public.quotes is 'Save to my quotes: a reader''s personal quote collection. Personal data.';
create index quotes_user_created on public.quotes (user_id, created_at desc);
alter table public.quotes enable row level security;
create policy "own quotes select" on public.quotes for select to authenticated using (user_id = (select auth.uid()));
create policy "own quotes insert" on public.quotes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own quotes update" on public.quotes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own quotes delete" on public.quotes for delete to authenticated using (user_id = (select auth.uid()));

create table public.book_notes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_slug text not null check (length(book_slug) <= 120),
  book_id text check (length(book_id) <= 200),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and pg_column_size(items) < 500000),
  updated_at timestamptz not null default now(),
  share_id uuid unique,
  primary key (user_id, book_slug)
);
comment on table public.book_notes is 'My notes, backed up and synced per book (latest wins). share_id set = readable by link. Personal data.';
alter table public.book_notes enable row level security;
create policy "own notes select" on public.book_notes for select to authenticated using (user_id = (select auth.uid()));
create policy "own notes insert" on public.book_notes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own notes update" on public.book_notes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own notes delete" on public.book_notes for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.share_notes(p_book_slug text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  update public.book_notes set share_id = coalesce(share_id, gen_random_uuid())
    where user_id = auth.uid() and book_slug = p_book_slug returning share_id into sid;
  return sid;
end $$;
create or replace function public.unshare_notes(p_book_slug text) returns void
language sql security definer set search_path = '' as $$
  update public.book_notes set share_id = null where user_id = auth.uid() and book_slug = p_book_slug;
$$;
create or replace function public.shared_notes(p_share_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('book_slug', book_slug, 'book_id', book_id, 'items', items, 'updated_at', updated_at)
  from public.book_notes where share_id = p_share_id;
$$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.share_notes(text), public.unshare_notes(text), public.delete_my_account() from public, anon;
grant execute on function public.share_notes(text), public.unshare_notes(text), public.delete_my_account() to authenticated;
revoke all on function public.shared_notes(uuid) from public;
grant execute on function public.shared_notes(uuid) to anon, authenticated;
revoke all on function public.handle_new_member() from public, anon, authenticated;
