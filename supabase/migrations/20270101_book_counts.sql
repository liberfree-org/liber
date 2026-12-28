-- Daily totals per book for the weekly adoption report: how often its pages and shared lines were opened on Bookstream.
-- A total and nothing else: no reader, address, cookie, device or time of day. Days are Eastern.
-- Written by the store's Worker only (store/worker/count.js), which proves itself with pass_key (public.bookstream_config).
create table public.book_counts (
  day date not null,
  slug text not null check (length(slug) <= 120),
  kind text not null check (kind in ('read', 'store', 'share_quote', 'share_paragraph')),
  n integer not null default 1,
  primary key (day, slug, kind)
);
comment on table public.book_counts is 'Daily totals per book (Eastern days): read = book pages opened, store = its /books/ page opened, share_quote and share_paragraph = shared links opened. No personal data.';
alter table public.book_counts enable row level security;
revoke all on public.book_counts from public, anon, authenticated;

create function public.count_book(p_key text, p_slug text, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bookstream_config where key = 'pass_key' and value <> '' and value = p_key) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.book_counts as c (day, slug, kind) values ((now() at time zone 'America/New_York')::date, p_slug, p_kind)
  on conflict (day, slug, kind) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_book(text, text, text) from public, authenticated;
grant execute on function public.count_book(text, text, text) to anon;
