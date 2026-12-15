# sideways.com

One-page site for Sideways, the publisher of Liber books. Static HTML, deployed by the Vercel project `sideways` (root directory `sideways/`).

The author signup posts to the `sideways_authors` table in the liber Supabase project (insert-only for the public key; see `supabase/migrations/20261215_sideways_authors.sql`). Read signups in the Supabase dashboard, Table Editor > sideways_authors.
