// POST /api/count { slug, kind }: adds one to a book's total for the day (public.book_counts in Supabase), for the weekly
// adoption report. Sent by the small script in every book page and /books/ page (COUNT in store/build.mjs).
// A reading path's page sends the path's slug and "path" (pathCount in store/build.mjs).
// The home page (site/keep-reading.js) sends the slug "(home)": a visit, or its "Keep reading" link used. Never which book.
// Only the book and the kind are passed on. Never the reader's address, cookies, browser, country or the page they were on:
// the privacy page (store/legal.mjs) promises totals that don't say who opened a book.
import catalog from "../catalog.json";
import pathsData from "../paths.json";

const KINDS = new Set(["read", "store", "share_quote", "share_paragraph"]);
const HOME = "(home)", HOME_KINDS = new Set(["home", "home_continue"]);
const live = new Set(catalog.books.map((b) => b.slug));
const paths = new Set(pathsData.paths.map((p) => p.slug));
// A path and a book may share a slug, so the kind says which list to look in.
const known = (slug, kind) => slug === HOME ? HOME_KINDS.has(kind) : kind === "path" ? paths.has(slug) : live.has(slug) && KINDS.has(kind);
// Crawlers that run scripts. The browser's name is looked at here and dropped.
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit/i;
// Bookstream's public Supabase key, the same one store/site/account.js ships. PASS_KEY is what allows the write.
const PUBLIC_KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";

async function add(env, slug, kind) {
  const r = await fetch(new URL("/rest/v1/rpc/count_book", env.PURCHASES_URL), {
    method: "POST",
    headers: { apikey: PUBLIC_KEY, "content-type": "application/json" },
    body: JSON.stringify({ p_key: env.PASS_KEY, p_slug: slug, p_kind: kind }),
  });
  if (!r.ok) console.error(`count: ${r.status}`);
}

export async function count(request, env, url, ctx) {
  const headers = { "cache-control": "no-store" };
  if (request.method !== "POST") return new Response("Method not allowed.\n", { status: 405, headers: { ...headers, allow: "POST" } });
  // The answer is always the same, and never waits for the count: a page must not depend on it.
  const done = new Response(null, { status: 204, headers });
  // Previews and local runs have no PASS_KEY, so they never add to the real totals.
  if (!env.PASS_KEY || !env.PURCHASES_URL) return done;
  if (request.headers.get("origin") !== url.origin || BOT.test(request.headers.get("user-agent") || "bot")) return done;
  let body = null;
  try { body = JSON.parse((await request.text()).slice(0, 300)); } catch (e) {}
  if (!body || !known(body.slug, body.kind)) return done;
  ctx.waitUntil(add(env, body.slug, body.kind).catch(() => console.error("count: no answer")));
  return done;
}
