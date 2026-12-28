-- One more daily total, for reading paths: path = a path's page opened, under the path's slug. Totals only, as in
-- 20270101_book_counts.sql: never who. Run before the store deploys.
alter table public.book_counts drop constraint book_counts_kind_check;
alter table public.book_counts add constraint book_counts_kind_check
  check (kind in ('read', 'store', 'share_quote', 'share_paragraph', 'home', 'home_continue', 'path'));
comment on table public.book_counts is 'Daily totals per book (Eastern days): read = book pages opened, store = its /books/ page opened, share_quote and share_paragraph = shared links opened. Slug "(home)": home = home page opened, home_continue = its Keep reading link used. path = a reading path''s page opened, slug = the path. No personal data.';
