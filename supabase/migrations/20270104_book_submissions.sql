-- Books that members send to Bookstream for review (bookstream.global/submit/, store/worker/submit.js).
-- The file is in the private R2 bucket bookstream-submissions, under <id>.liber. A row never publishes or sells anything.
-- A member reads their own rows. Rows are made by the store's Worker only, which proves itself with pass_key.
create table public.book_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  title text not null check (char_length(title) between 1 and 200),
  author text not null check (char_length(author) between 1 and 200),
  note text not null check (char_length(note) between 1 and 8000),
  rights_ok boolean not null check (rights_ok),
  size_bytes bigint not null check (size_bytes between 1 and 419430400),
  status text not null default 'uploading' check (status in ('uploading', 'review', 'question', 'accepted', 'declined')),
  message text check (message is null or char_length(message) <= 2000)
);
comment on table public.book_submissions is 'Books members sent for review; files in R2 bucket bookstream-submissions, <id>.liber. status and message are shown to the member on /submit/. Personal data.';
comment on column public.book_submissions.message is 'Our words to the member, shown on /submit/ under the state.';
create index book_submissions_user on public.book_submissions (user_id, created_at);
create index book_submissions_created on public.book_submissions (created_at);

alter table public.book_submissions enable row level security;
revoke all on public.book_submissions from public, anon, authenticated;
grant select (id, created_at, sent_at, title, author, note, size_bytes, status, message) on public.book_submissions to authenticated;
create policy "members read their own submissions" on public.book_submissions for select to authenticated using ((select auth.uid()) = user_id);

-- Files left behind by a deleted row (withdrawn, account deleted, upload never finished). The Worker empties this daily.
create table public.submission_trash (id uuid primary key, at timestamptz not null default now());
alter table public.submission_trash enable row level security;
revoke all on public.submission_trash from public, anon, authenticated;

create function public.book_submissions_trash() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.submission_trash (id) values (old.id) on conflict do nothing;
  return old;
end $$;
revoke execute on function public.book_submissions_trash() from public, anon, authenticated;
create trigger book_submissions_trash after delete on public.book_submissions for each row execute function public.book_submissions_trash();

create function public.submission_key_ok(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bookstream_config where key = 'pass_key' and value <> '' and value = p_key) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
revoke execute on function public.submission_key_ok(text) from public, anon, authenticated;

-- An upload begins. Called with the member's own sign-in and the Worker's key. Answers { id } or { error }.
-- Limits: 5 books waiting for us per member, 10 uploads begun per member a day, 200 a day in all.
create function public.start_submission(p_key text, p_title text, p_author text, p_note text, p_rights boolean, p_size bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  perform public.submission_key_ok(p_key);
  if me is null or not exists (select 1 from auth.users where id = me and email_confirmed_at is not null) then
    return jsonb_build_object('error', 'signin');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('book_submissions', 0));
  if (select count(*) from public.book_submissions where user_id = me and status in ('review', 'question')) >= 5 then
    return jsonb_build_object('error', 'waiting');
  end if;
  -- Counted apart from the books, because a withdrawn book leaves no row.
  if (select count(*) from public.submission_starts where user_id = me and at > now() - interval '1 day') >= 10
     or (select count(*) from public.submission_starts where at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('error', 'today');
  end if;
  insert into public.book_submissions (user_id, title, author, note, rights_ok, size_bytes)
  values (me, p_title, p_author, p_note, p_rights, p_size) returning id into new_id;
  insert into public.submission_starts (user_id) values (me);
  return jsonb_build_object('id', new_id);
end $$;
create table public.submission_starts (user_id uuid not null references auth.users (id) on delete cascade, at timestamptz not null default now());
comment on table public.submission_starts is 'When each member began an upload, for the daily limit only. Cleared after 2 days.';
create index submission_starts_user on public.submission_starts (user_id, at);
alter table public.submission_starts enable row level security;
revoke all on public.submission_starts from public, anon, authenticated;
revoke execute on function public.start_submission(text, text, text, text, boolean, bigint) from public, anon;
grant execute on function public.start_submission(text, text, text, text, boolean, bigint) to authenticated;

-- The whole file is in: the book is in review, and our inbox hears about it. Answers false if the book was withdrawn
-- meanwhile. Safe to call twice: only the first call sends the notice.
-- The notice goes through the edge function bookstream-upload-notify in the coworkers-global project, with the token the
-- Sideways notice uses (Vault, sideways_notify_token). It carries no name, email, author or cover note.
create function public.finish_submission(p_key text, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s public.book_submissions; tok text;
begin
  perform public.submission_key_ok(p_key);
  update public.book_submissions set status = 'review', sent_at = now() where id = p_id and status = 'uploading' returning * into s;
  if not found then return exists (select 1 from public.book_submissions where id = p_id); end if;
  begin
    select decrypted_secret into tok from vault.decrypted_secrets where name = 'sideways_notify_token';
    if tok is not null then
      perform net.http_post(
        url := 'https://uhqkhzxwouemlvylmiig.supabase.co/functions/v1/bookstream-upload-notify',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-token', tok),
        body := jsonb_build_object('id', s.id, 'title', s.title, 'size_bytes', s.size_bytes)
      );
    end if;
  exception when others then
    raise warning 'upload notice failed: %', sqlerrm; -- never lose a book because the email failed
  end;
  return true;
end $$;
revoke execute on function public.finish_submission(text, uuid) from public, authenticated;
grant execute on function public.finish_submission(text, uuid) to anon;

-- The member takes a book back. An accepted one is settled by email instead.
create function public.withdraw_submission(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.book_submissions where id = p_id and user_id = auth.uid() and status <> 'accepted';
  return found;
end $$;
revoke execute on function public.withdraw_submission(uuid) from public, anon;
grant execute on function public.withdraw_submission(uuid) to authenticated;

-- Daily, from the Worker: drops uploads that never finished, and answers the files to delete. Called again with
-- p_done, the ones it deleted.
create function public.submission_cleanup(p_key text, p_done uuid[] default '{}') returns uuid[]
language plpgsql security definer set search_path = '' as $$
begin
  perform public.submission_key_ok(p_key);
  delete from public.submission_trash where id = any (p_done);
  delete from public.submission_starts where at < now() - interval '2 days';
  delete from public.book_submissions where status = 'uploading' and created_at < now() - interval '2 days';
  return coalesce((select array_agg(id) from (select id from public.submission_trash order by at limit 500) t), '{}');
end $$;
revoke execute on function public.submission_cleanup(text, uuid[]) from public, authenticated;
grant execute on function public.submission_cleanup(text, uuid[]) to anon;
