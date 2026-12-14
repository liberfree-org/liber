-- Bookstream reader page (/account/): the reader's book lists and the devices they sign in on.
-- Private to each reader via RLS, like quotes and book_notes. Applied to the "liber" Supabase project on 14 Dec 2026.
create table public.reading_list (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_slug text not null check (length(book_slug) <= 120),
  status text not null check (status in ('want','reading','read','none')),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_slug)
);
comment on table public.reading_list is 'Want to read / Reading / Read per book (none = removed; latest change wins across devices). Personal data.';
alter table public.reading_list enable row level security;
create policy "own list select" on public.reading_list for select to authenticated using (user_id = (select auth.uid()));
create policy "own list insert" on public.reading_list for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own list update" on public.reading_list for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own list delete" on public.reading_list for delete to authenticated using (user_id = (select auth.uid()));

create table public.member_devices (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  device_id text not null check (length(device_id) <= 64),
  name text not null check (length(name) <= 80),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, device_id)
);
comment on table public.member_devices is 'Devices a reader has used while signed in (kind of device and browser only, set by the page). Personal data.';
alter table public.member_devices enable row level security;
create policy "own devices select" on public.member_devices for select to authenticated using (user_id = (select auth.uid()));
create policy "own devices insert" on public.member_devices for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own devices update" on public.member_devices for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own devices delete" on public.member_devices for delete to authenticated using (user_id = (select auth.uid()));
