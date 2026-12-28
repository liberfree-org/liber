-- Rate-limit rows (a hash of the caller's address) are only needed for 10 minutes and were meant to go after an hour, but
-- they were cleared only when someone paired a device. Now every sync request clears the old ones.
create index if not exists sync_attempts_at on public.sync_attempts (at);
create or replace function public.sync_limit(what text, most int) returns void
language plpgsql security definer set search_path = '' as $$
declare ip text := public.sync_ip(); n int;
begin
  delete from public.sync_attempts where at < now() - interval '1 hour';
  select count(*) into n from public.sync_attempts where ip_hash = ip and kind = what and at > now() - interval '10 minutes';
  if n >= most then raise exception 'rate limited' using errcode = 'P0001'; end if;
  insert into public.sync_attempts (ip_hash, kind) values (ip, what);
end $$;
revoke execute on function public.sync_limit(text, int) from public, anon, authenticated;
