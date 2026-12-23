-- No-charge gifts: a gift Bookstream gives away (a thank-you, a review copy), made by hand in SQL with comp = true.
-- It has no sale behind it (no purchases row, so it is never counted as revenue), opens like a paid gift, and is
-- claimed once like any gift. There is no store or API path that makes one: insert it with the service role, e.g.
--   insert into public.gifts (code, slug, to_name, from_name, note, comp, paid_at)
--   values ('<16 letters/digits>', 'the-iliad', 'David', 'Charlie at Bookstream', '...', true, now());
alter table public.gifts add column if not exists comp boolean not null default false;
comment on column public.gifts.comp is 'No-charge gift given by Bookstream (no purchase behind it; not a sale).';
