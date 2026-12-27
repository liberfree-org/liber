-- Two more daily totals, for the home page, under the slug "(home)": home = opened, home_continue = its "Keep reading"
-- link used. Totals only, as in 20270101_book_counts.sql: never which book, or who. Run before the store deploys.
alter table public.book_counts drop constraint book_counts_kind_check;
alter table public.book_counts add constraint book_counts_kind_check
  check (kind in ('read', 'store', 'share_quote', 'share_paragraph', 'home', 'home_continue'));
comment on table public.book_counts is 'Daily totals per book (Eastern days): read = book pages opened, store = its /books/ page opened, share_quote and share_paragraph = shared links opened. Slug "(home)": home = home page opened, home_continue = its Keep reading link used. No personal data.';
