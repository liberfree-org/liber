-- Bookmarks, backed up and synced per book (latest change wins), like book_notes.
-- Each item: { at: paragraph/line/picture id, file: chapter file, label, text: first words, t: ms }.
create table if not exists public.book_bookmarks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_slug text not null check (length(book_slug) <= 120),
  book_id text check (length(book_id) <= 200),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and pg_column_size(items) < 200000),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_slug)
);
comment on table public.book_bookmarks is 'Reader bookmarks, backed up and synced per book (latest wins). Personal data; never shared.';
alter table public.book_bookmarks enable row level security;
create policy "own bookmarks select" on public.book_bookmarks for select to authenticated using (user_id = (select auth.uid()));
create policy "own bookmarks insert" on public.book_bookmarks for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own bookmarks update" on public.book_bookmarks for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own bookmarks delete" on public.book_bookmarks for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.book_bookmarks from anon;
