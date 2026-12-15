-- Email Charlie on each sideways.com signup: after insert, pg_net POSTs the row to the
-- sideways-signup-notify edge function in the coworkers-global project (it holds the Gmail secrets).
-- The shared token is in Vault as 'sideways_notify_token' (set separately; never committed).
create extension if not exists pg_net with schema extensions;

create or replace function public.sideways_authors_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'sideways_notify_token';
  if tok is not null then
    perform net.http_post(
      url := 'https://uhqkhzxwouemlvylmiig.supabase.co/functions/v1/sideways-signup-notify',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-token', tok),
      body := jsonb_build_object('email', new.email, 'name', new.name, 'book', new.book, 'created_at', new.created_at)
    );
  end if;
  return new;
exception when others then
  return new; -- never block a signup because the email failed
end $$;
revoke execute on function public.sideways_authors_notify() from public, anon, authenticated;
create trigger sideways_authors_notify after insert on public.sideways_authors for each row execute function public.sideways_authors_notify();
