# Bookstream sign-in emails

The two emails Supabase sends for Bookstream (project hxoagtvagflcnkedhasl, Authentication > Emails). Supabase keeps its own
copy: after a change here, paste the file into the dashboard.

| File | Supabase template | Subject |
| --- | --- | --- |
| confirm.html | Confirm sign up | `{{ if .Data.gift }}Your free year of books: one button to press{{ else }}Confirm your email for Bookstream{{ end }}` |
| magic-link.html | Magic link | `Sign in to Bookstream` |

The button goes to the account page with a one-time `token_hash`, which the page trades for a session (site/account.js).
A mail scanner that opens the link therefore can't use it up. The address always has a `?` already (`backTo` in account.js),
which is why the templates add `&token_hash=`.
