-- Liber reader "Send a note" feedback (no GitHub account needed).
-- Insert-only for the public key: nobody can read, change or delete notes through the API.
create table public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('bug','idea')),
  message text not null check (char_length(message) between 3 and 4000),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  page text check (char_length(page) <= 500),
  device text check (char_length(device) <= 400),
  ip_hash text
);
comment on table public.feedback is 'Reader notes from the Liber reader (no-GitHub feedback). Contains personal data (optional email).';
create index feedback_ip_recent on public.feedback (ip_hash, created_at);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant insert (kind, message, email, page, device) on public.feedback to anon;
create policy "anyone can send a note" on public.feedback for insert to anon with check (true);

-- Rate limit: 5 notes per address per 10 minutes, 200 per hour overall. Stores a hash, never the address.
create or replace function public.feedback_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text; recent int; hourly int;
begin
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then ip := '';
  end;
  new.ip_hash := md5('liber-feedback:' || ip);
  new.created_at := now();
  select count(*) into recent from public.feedback where ip_hash = new.ip_hash and created_at > now() - interval '10 minutes';
  if recent >= 5 then raise exception 'rate limited' using errcode = 'P0001'; end if;
  select count(*) into hourly from public.feedback where created_at > now() - interval '1 hour';
  if hourly >= 200 then raise exception 'busy' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.feedback_guard() from public, anon, authenticated;
create trigger feedback_guard before insert on public.feedback for each row execute function public.feedback_guard();

-- Keep-alive: a harmless call the weekly GitHub Action makes so the free project never pauses.
create or replace function public.ping() returns int language sql stable set search_path = '' as $$ select 1 $$;
revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon;
