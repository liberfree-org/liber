-- Joining again with an address that never pressed its email's button.
-- Supabase's /signup re-sends the email for such an account but keeps its first password, or none, and drops the one just
-- typed. The store calls this first, so the account carries the password typed with the email about to go out.
--
-- A password belongs to one email link:
--   * Saving a password here kills every link sent before it, so an older email can't confirm someone else's password.
--   * Each join has a random tag. The tag travels only in that join's own link (?j=); the account keeps its SHA-256. The
--     Account page compares the two when the link is pressed, and has the owner choose a new password if they differ
--     (store/site/account.js, ownPassword).
-- Confirmed accounts are never touched. Within a minute of the last email nothing changes ('wait'), like Supabase's own limit.
create function public.join_again(p_email text, p_password text, p_tag text, p_gift boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare mail text := lower(trim(p_email)); uid uuid;
begin
  if octet_length(p_password) not between 8 and 72 or length(p_tag) < 32 then return 'ok'; end if;   -- /signup says what's wrong
  update auth.users set
      encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
      confirmation_token = '', recovery_token = '', updated_at = now(),
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('has_password', true,
        'gift', coalesce(p_gift, false), 'join', encode(extensions.digest(p_tag, 'sha256'), 'hex'))
    where email = mail and email_confirmed_at is null and not is_sso_user
      and coalesce(confirmation_sent_at, '-infinity') < now() - interval '60 seconds'
    returning id into uid;
  if uid is not null then
    delete from auth.one_time_tokens where user_id = uid;
    return 'ok';
  end if;
  if exists (select 1 from auth.users where email = mail and email_confirmed_at is null and not is_sso_user) then return 'wait'; end if;
  return 'ok';
end $$;
revoke execute on function public.join_again(text, text, text, boolean) from public;
grant execute on function public.join_again(text, text, text, boolean) to anon, authenticated;
