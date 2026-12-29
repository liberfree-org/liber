// Bookstream purchases (Supabase edge function, deployed with verify_jwt off).
//   POST /bookstream-purchases/stripe  Stripe webhook: records paid checkouts and refunds, and Sponsor plans (first
//        payment, renewals, cancellations). Stripe sends every event of the account here; what isn't ours is skipped.
//   POST /bookstream-purchases/pass    Called by the store's own API only (x-pass-key header):
//        { session_id } or { access_token } -> { email, slugs, purchases: [{ slug, country }] } the reader owns.
//        country is the billing country, so the store can hold back US-ONLY books (store/rights.json).
//        Both also answer passes: [{ slug, until }], the reader's passes to sets of books (until: null once refunded).
//        If the session paid for a pass, pass names it.
//        With { access_token } it also says sponsor_until (an ISO time) while the reader is a Sponsor, else null.
//   POST /bookstream-purchases/lightning  Called by the store's Worker only (x-pass-key header), for Lightning (Strike):
//        { receive_request_id } -> { slug } if that receive request is recorded, else 404.
//        { receive_request_id, receive_id, slug, email?, referrer?, amount_sats, amount_usd_cents } -> records it
//        (once; the Worker has already seen Strike report the receive COMPLETED) and answers { slug }.
//        { order: true, receive_request_id, slug, email?, referrer? } -> saves the unpaid order (lightning_orders) so the
//        Strike webhook can finish the sale if the buyer leaves early; a lookup of an unrecorded receive request then
//        answers 404 { pending, order: { slug, email, referrer, gift_code } }. An order or a recorded sale may carry
//        gift_code (a gift made with /gift): the sale is then that gift's, and a lookup answers { slug, gift }.
//   POST /bookstream-purchases/gift    Called by the store's Worker only (x-pass-key header), for gifts:
//        { create: true, slug, to_name?, from_name?, note? } -> { code } (unpaid until its sale is recorded).
//        { create: true, sponsor: true, access_token, slug, ... } -> { code } of a free gift, ready to send, if the
//        reader is a Sponsor (else 403). No limit on how many.
//        { code } -> { slug, to, from, note, paid, refunded, claimed, country } (country: the buyer's billing country).
//        { code, claim: true, access_token? } -> claims a paid gift once (to the signed-in reader's email, if any):
//        200 { ...view, ok: true }, or 409 { ...view } if unpaid or already claimed by someone else.
//   POST /bookstream-purchases/sponsor  Called by the store's Worker only (x-pass-key header):
//        { access_token, plan: "month" | "year" | "bitcoin" } -> { user, email, url? } if this reader can buy that plan now
//        (url: the Stripe Payment Link, with the reader on it), 401 not signed in, or 409 { reason: "closed" |
//        "subscribed" | "time" } (plans off, already paying, or more than 30 days of Sponsor time left).
//        A bitcoin year goes through /lightning with sponsor_user in place of slug; lookups then answer { sponsor: true }.
//   No-charge gifts (gifts.comp = true, from Sponsors or made by hand in SQL) have no purchase: they open like paid gifts and are not sales.
//   Gift sales: the Stripe client_reference_id is g_<code>_<slug>. A gift is never the buyer's own book: /pass leaves
//   gift purchases out of the buyer's books, adds claimed gifts to the claimer's, and lists the buyer's gifts as given.
// Secrets live in table public.bookstream_config (service role only): stripe_webhook_secret (whsec_...)
// pass_key (shared with the store's Worker as PASS_KEY), shared_payment_link (plink_... that sells every $0.99 book), shared_payment_link_299 (every $2.99 book, and so on), and
// the Sponsor plans' keys (supabase/migrations/20261228_sponsor_plans.sql).
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const enc = new TextEncoder();
let config: Record<string, string> | null = null;
async function secret(key: string) {
  if (!config || !config[key]) {
    const { data } = await db.from("bookstream_config").select("key,value");
    config = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  }
  return config[key] || "";
}

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Stripe signature: header "t=<ts>,v1=<hex>[,v1=...]", signed payload "<ts>.<raw body>", tolerance 5 minutes.
async function verifyStripe(raw: string, header: string | null) {
  const whsec = await secret("stripe_webhook_secret");
  if (!whsec || !header) return false;
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  const sigs = parts.filter((p) => p[0] === "v1").map((p) => p[1]);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const want = await hmacHex(whsec, `${t}.${raw}`);
  return sigs.some((s) => same(s, want));
}

// ---------- Sponsor plans by card (Stripe subscriptions) ----------
// Stripe's newer API versions moved some fields; the older places are read too.
// deno-lint-ignore no-explicit-any
type Obj = any;
const at = (s: unknown) => (typeof s === "number" && s > 0 ? new Date(s * 1000).toISOString() : null);
const idOf = (x: Obj) => (typeof x === "string" ? x : x?.id ?? null);
async function sponsorLink(link: unknown): Promise<"month" | "year" | null> {
  if (typeof link !== "string" || !link) return null;
  return link === (await secret("sponsor_month_link")) ? "month" : link === (await secret("sponsor_year_link")) ? "year" : null;
}
// The first payment: the checkout says who (client_reference_id s_<account id>, else the email they paid with).
async function sponsorStarted(ev: Obj, o: Obj, plan: "month" | "year") {
  const sub = idOf(o.subscription), email = (o.customer_details?.email || o.customer_email || "").trim().toLowerCase();
  if (!sub || !email) return json({ error: "no subscription or email" }, 400);
  const user = String(o.client_reference_id || "").match(/^s_([0-9a-f-]{36})$/i)?.[1] ?? null;
  const end = new Date(ev.created * 1000);
  end.setUTCMonth(end.getUTCMonth() + (plan === "year" ? 12 : 1)); // until Stripe says the exact time
  const months = plan === "year" ? 12 : 1;
  // Kept as it is if already there: a cancellation that came in first must not be undone.
  const { error } = await db.from("sponsor_subscriptions").upsert({
    stripe_subscription: sub, email, customer: idOf(o.customer), plan, current_period_end: end.toISOString(), livemode: !!ev.livemode, event_at: at(ev.created),
  }, { onConflict: "stripe_subscription", ignoreDuplicates: true });
  if (error) return json({ error: error.message }, 500);
  const { data, error: e2 } = await db.rpc("sponsor_pay", {
    p_ref: idOf(o.invoice) || o.id, p_provider: "stripe", p_user: user && UUID.test(user) ? user : null, p_email: email, p_months: months,
    p_subscription: sub, p_first: true, p_customer: idOf(o.customer), p_total: o.amount_total, p_tax: o.total_details?.amount_tax ?? null,
    p_currency: o.currency, p_livemode: !!ev.livemode,
  });
  if (e2) return json({ error: e2.message }, 500);
  if (data?.user) await db.from("sponsor_subscriptions").update({ user_id: data.user }).eq("stripe_subscription", sub).is("user_id", null);
  return json({ ok: true, sponsor: plan });
}
// A renewal. The first invoice is recorded from its checkout, above, which knows the reader.
async function sponsorRenewed(ev: Obj, o: Obj) {
  const id = idOf(o.parent?.subscription_details?.subscription ?? o.subscription);
  if (!id || o.billing_reason !== "subscription_cycle" || !(o.amount_paid > 0)) return json({ ok: true, skipped: "not a renewal" });
  const { data: sub } = await db.from("sponsor_subscriptions").select("*").eq("stripe_subscription", id).maybeSingle();
  if (!sub) return json({ ok: true, skipped: "not a Sponsor plan" });
  const { error } = await db.rpc("sponsor_pay", {
    p_ref: o.id, p_provider: "stripe", p_user: sub.user_id, p_email: sub.email, p_months: sub.plan === "year" ? 12 : 1,
    p_subscription: id, p_customer: idOf(o.customer), p_total: o.amount_paid,
    p_tax: Array.isArray(o.total_taxes) ? o.total_taxes.reduce((n: number, t: Obj) => n + (t.amount || 0), 0) : o.tax ?? null,
    p_currency: o.currency, p_livemode: !!ev.livemode,
  });
  return error ? json({ error: error.message }, 500) : json({ ok: true, renewed: sub.plan });
}
// Cancelled, uncancelled, past due, new period: keep what the account page shows. Events can come out of order.
async function sponsorChanged(ev: Obj, o: Obj) {
  const end = at(o.cancel_at ?? o.current_period_end ?? o.items?.data?.[0]?.current_period_end);
  const { data, error } = await db.from("sponsor_subscriptions").update({
    status: ev.type === "customer.subscription.deleted" ? "canceled" : o.status, cancel_at_period_end: !!(o.cancel_at_period_end || o.cancel_at),
    ...(end ? { current_period_end: end } : {}), event_at: at(ev.created),
  }).eq("stripe_subscription", o.id).lte("event_at", at(ev.created)).select("plan");
  if (error) return json({ error: error.message }, 500);
  return json(data?.length ? { ok: true, updated: data[0].plan } : { ok: true, skipped: "not a Sponsor plan, or old news" });
}

// The bookstream_config key of the Payment Link that sells every book at this price.
const sharedLink = (cents: number) => cents === 99 ? "shared_payment_link" : `shared_payment_link_${cents}`;

// ---------- passes: a set of books for some months (supabase/migrations/20270104_book_passes.sql) ----------
async function passSold(ev: Obj, o: Obj, slug: string) {
  const email = (o.customer_details?.email || o.customer_email || "").trim().toLowerCase();
  if (!email) return json({ error: "no email" }, 400);
  const { data, error } = await db.rpc("pass_pay", {
    p_session: o.id, p_pass: slug, p_email: email, p_at: at(ev.created), p_intent: idOf(o.payment_intent), p_total: o.amount_total,
    p_tax: o.total_details?.amount_tax ?? null, p_currency: o.currency, p_livemode: !!ev.livemode,
  });
  return error ? json({ error: error.message }, 500) : json({ ok: true, pass: slug, until: data });
}
// Not found out: an error here must not read as "no pass", so it is thrown and the store tries again.
async function passes(email: string): Promise<{ slug: string; until: string | null }[]> {
  const { data, error } = await db.rpc("pass_until", { p_email: email });
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function onStripe(req: Request) {
  const raw = await req.text();
  if (!(await verifyStripe(raw, req.headers.get("stripe-signature")))) return json({ error: "bad signature" }, 400);
  const ev = JSON.parse(raw);
  const o = ev.data?.object ?? {};
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    if (o.payment_status !== "paid") return json({ ok: true, skipped: "not paid yet" });
    const plan = await sponsorLink(o.payment_link);
    if (plan) return sponsorStarted(ev, o, plan);
    let { data: book } = await db.from("paid_books").select("slug,price_cents,currency").eq("payment_link", o.payment_link).maybeSingle();
    if (!book) {
      const { data: set } = await db.from("book_passes").select("slug").eq("payment_link", o.payment_link).maybeSingle();
      if (set) return passSold(ev, o, set.slug);
    }
    // One Payment Link sells every book at the same price: the store puts the book's slug in client_reference_id,
    // or g_<code>_<slug> for a gift. The buyer could change that id in the address, so the book's price must be the link's.
    const ref = typeof o.client_reference_id === "string" ? o.client_reference_id : "";
    const g = ref.match(/^g_([A-Za-z0-9]{16})_(.+)$/);
    if (!book && o.payment_link && ref) {
      const { data } = await db.from("paid_books").select("slug,price_cents,currency").eq("slug", g ? g[2] : ref).maybeSingle();
      if (data && o.payment_link === (await secret(sharedLink(data.price_cents)))) book = data;
      else if (data) console.log("paid on another price's link, not recorded", o.id, data.slug);
    }
    if (!book) return json({ ok: true, skipped: "not a book link" });
    // A gift that doesn't match (gone, or another book) is recorded as the buyer's own purchase: they paid for it.
    const gift = g ? await giftFor(g[1], book.slug, { stripe_session: o.id }) : null;
    const email = (o.customer_details?.email || o.customer_email || "").trim().toLowerCase();
    if (!email) return json({ error: "no email" }, 400);
    const country = String(o.customer_details?.address?.country || "").toUpperCase();
    const { error } = await db.from("purchases").upsert({
      slug: book.slug, email, billing_country: /^[A-Z]{2}$/.test(country) ? country : null, stripe_session: o.id, stripe_payment_intent: o.payment_intent,
      amount_total: o.amount_total, amount_tax: o.total_details?.amount_tax ?? null, currency: o.currency, livemode: !!ev.livemode,
      gift_code: gift,
    }, { onConflict: "stripe_session" });
    if (error) return json({ error: error.message }, 500);
    if (gift) await db.from("gifts").update({ paid_at: new Date().toISOString() }).eq("code", gift).is("paid_at", null);
    return json({ ok: true, recorded: book.slug, gift });
  }
  if (ev.type === "invoice.paid") return sponsorRenewed(ev, o);
  if (ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") return sponsorChanged(ev, o);
  if (ev.type === "charge.refunded" && o.refunded && o.payment_intent) {
    await db.from("purchases").update({ refunded_at: new Date().toISOString() }).eq("stripe_payment_intent", o.payment_intent).is("refunded_at", null);
    await db.from("pass_purchases").update({ refunded_at: new Date().toISOString() }).eq("stripe_payment_intent", o.payment_intent).is("refunded_at", null);
    // A Sponsor payment, if it is one. A full refund takes its time back; it doesn't cancel the plan.
    if (idOf(o.customer)) {
      const { data: ref, error } = await db.rpc("sponsor_refund_charge", { p_customer: idOf(o.customer), p_amount: o.amount, p_at: at(o.created) });
      if (error) return json({ error: error.message }, 500);
      if (ref) return json({ ok: true, refunded: ref });
    }
    return json({ ok: true, refunded: o.payment_intent });
  }
  return json({ ok: true, ignored: ev.type });
}

// The reader's books: bought for themselves (not gifts they gave) plus gifts they claimed while signed in.
// given: gifts they bought for others, so the account page can show each gift link again.
async function owned(email: string) {
  const like = email.replace(/[\\%_]/g, "\\$&");
  const { data } = await db.from("purchases").select("slug,billing_country,gift_code").ilike("email", like).is("refunded_at", null);
  const rows = data ?? [];
  const mine = rows.filter((r) => !r.gift_code);
  const { data: got } = await db.from("gifts").select("code,slug,comp").ilike("claimed_email", like);
  const codes = (got ?? []).filter((g) => !g.comp).map((g) => g.code);
  const { data: gifted } = codes.length
    ? await db.from("purchases").select("slug,billing_country").in("gift_code", codes).is("refunded_at", null)
    : { data: [] };
  const comps = (got ?? []).filter((g) => g.comp).map((g) => ({ slug: g.slug, billing_country: null }));
  const all = [...mine, ...(gifted ?? []), ...comps];
  const givenCodes = rows.filter((r) => r.gift_code).map((r) => r.gift_code);
  const { data: given } = givenCodes.length
    ? await db.from("gifts").select("code,slug,to_name,claimed_at,created_at").in("code", givenCodes).order("created_at")
    : { data: [] };
  return {
    slugs: [...new Set(all.map((r) => r.slug))], purchases: all.map((r) => ({ slug: r.slug, country: r.billing_country })),
    given: (given ?? []).map((g) => ({ code: g.code, slug: g.slug, to: g.to_name, claimed: !!g.claimed_at })),
  };
}

// A Sponsor (members.sponsor_until in the future) reads every $0.99 book and gives them away free.
async function sponsorUntil(userId: string): Promise<string | null> {
  const { data } = await db.from("members").select("sponsor_until").eq("user_id", userId).maybeSingle();
  return data?.sponsor_until && new Date(data.sponsor_until) > new Date() ? data.sponsor_until : null;
}
// Free gifts a Sponsor gave, newest first. They stay listed (and keep opening) after the Sponsor year ends.
async function sponsorGifts(userId: string) {
  const { data } = await db.from("gifts").select("code,slug,to_name,claimed_at").eq("given_by", userId).order("created_at", { ascending: false }).limit(200);
  return (data ?? []).map((g) => ({ code: g.code, slug: g.slug, to: g.to_name, claimed: !!g.claimed_at }));
}

async function onPass(req: Request) {
  const key = await secret("pass_key");
  if (!key || !same(req.headers.get("x-pass-key") || "", key)) return json({ error: "forbidden" }, 403);
  const body = await req.json().catch(() => ({}));
  let email = "", gift: string | null = null;
  if (typeof body.session_id === "string" && body.session_id.startsWith("cs_")) {
    const { data } = await db.from("purchases").select("email,refunded_at,gift_code").eq("stripe_session", body.session_id).maybeSingle();
    if (!data) {
      const { data: set } = await db.from("pass_purchases").select("email,pass").eq("stripe_session", body.session_id).maybeSingle();
      if (set) return json({ email: set.email, slugs: [], pass: set.pass, passes: await passes(set.email) });
      return json({ pending: true }, 404); // webhook not in yet: the store page retries
    }
    email = data.email;
    gift = data.gift_code; // a gift: the store shows the buyer the gift link instead of opening the book
  } else if (typeof body.access_token === "string") {
    const { data, error } = await db.auth.getUser(body.access_token);
    if (error || !data.user?.email) return json({ error: "not signed in" }, 401);
    email = data.user.email.toLowerCase();
    await db.rpc("sponsor_claim", { p_user: data.user.id }); // paid with this address before the account existed
    const [books, until, free, sets] = await Promise.all([owned(email), sponsorUntil(data.user.id), sponsorGifts(data.user.id), passes(email)]);
    return json({ email, ...books, given: [...books.given, ...free], sponsor_until: until, passes: sets });
  } else return json({ error: "bad request" }, 400);
  return json({ email, ...(await owned(email)), passes: await passes(email), ...(gift ? { gift } : {}) });
}

// ---------- gifts ----------
const CODE = /^[A-Za-z0-9]{16}$/;
const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function newCode() {
  let c = "";
  while (c.length < 16) for (const x of crypto.getRandomValues(new Uint8Array(24))) if (x < 248 && c.length < 16) c += B62[x % 62];
  return c;
}
// The gift's code, if it exists, is for this book, and no other sale has paid for it (else null).
// sale names this sale ({ stripe_session } or { strike_receive_request_id }), so a webhook retry keeps its gift.
async function giftFor(code: unknown, slug: string, sale?: Record<string, string>) {
  if (typeof code !== "string" || !CODE.test(code)) return null;
  const { data } = await db.from("gifts").select("code,slug").eq("code", code).maybeSingle();
  if (!data || data.slug !== slug) return null;
  const { data: p } = await db.from("purchases").select("stripe_session,strike_receive_request_id").eq("gift_code", code).maybeSingle();
  if (!p) return data.code;
  return sale && Object.entries(sale).some(([k, v]) => (p as Record<string, string | null>)[k] === v) ? data.code : null;
}
const clip = (v: unknown, n: number) => typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, n) || null : null;

async function onGift(req: Request) {
  const key = await secret("pass_key");
  if (!key || !same(req.headers.get("x-pass-key") || "", key)) return json({ error: "forbidden" }, 403);
  const b = await req.json().catch(() => ({}));
  if (b.create === true) {
    const { data: book } = typeof b.slug === "string" ? await db.from("paid_books").select("slug").eq("slug", b.slug).maybeSingle() : { data: null };
    if (!book) return json({ error: "not a paid book" }, 400);
    await db.from("gifts").delete().is("paid_at", null).lt("created_at", new Date(Date.now() - 7 * 86400e3).toISOString());
    // A Sponsor's gift costs nothing: it is ready at once, with no sale behind it.
    let free = {};
    if (b.sponsor === true) {
      const { data } = typeof b.access_token === "string" ? await db.auth.getUser(b.access_token) : { data: null };
      if (!data?.user) return json({ error: "not signed in" }, 401);
      if (!(await sponsorUntil(data.user.id))) return json({ error: "not a sponsor" }, 403);
      free = { comp: true, given_by: data.user.id, paid_at: new Date().toISOString() };
    }
    const row = { ...free, slug: book.slug, to_name: clip(b.to_name, 80), from_name: clip(b.from_name, 80), note: clip(b.note, 500) };
    for (let i = 0; i < 3; i++) {
      const code = newCode();
      const { error } = await db.from("gifts").insert({ code, ...row });
      if (!error) return json({ code });
      if (error.code !== "23505") return json({ error: error.message }, 500);
    }
    return json({ error: "could not make a gift code" }, 500);
  }
  if (typeof b.code !== "string" || !CODE.test(b.code)) return json({ error: "bad request" }, 400);
  const { data: g } = await db.from("gifts").select("*").eq("code", b.code).maybeSingle();
  if (!g) return json({ error: "no such gift" }, 404);
  const { data: p } = await db.from("purchases").select("billing_country,refunded_at").eq("gift_code", g.code).maybeSingle();
  const view = {
    slug: g.slug, to: g.to_name, from: g.from_name, note: g.note,
    paid: g.comp ? true : !!p && !p.refunded_at, refunded: !g.comp && !!p?.refunded_at, claimed: !!g.claimed_at, country: p?.billing_country ?? null,
  };
  if (b.claim !== true) return json(view);
  if (!view.paid) return json(view, 409);
  let email: string | null = null;
  if (typeof b.access_token === "string" && b.access_token) {
    const { data } = await db.auth.getUser(b.access_token);
    email = data?.user?.email?.toLowerCase() ?? null;
  }
  // Already claimed: fine again for the same signed-in reader (a new device), else it's someone else's now.
  if (g.claimed_at) return email && g.claimed_email && g.claimed_email.toLowerCase() === email ? json({ ...view, ok: true }) : json(view, 409);
  const { data: won } = await db.from("gifts").update({ claimed_at: new Date().toISOString(), claimed_email: email })
    .eq("code", g.code).is("claimed_at", null).select("code").maybeSingle();
  return won ? json({ ...view, claimed: true, ok: true }) : json({ ...view, claimed: true }, 409);
}

// May this reader buy that plan now? The switch is read fresh, so turning it off works at once.
async function onSponsor(req: Request) {
  const key = await secret("pass_key");
  if (!key || !same(req.headers.get("x-pass-key") || "", key)) return json({ error: "forbidden" }, 403);
  const b = await req.json().catch(() => ({}));
  if (!["month", "year", "bitcoin"].includes(b.plan)) return json({ error: "bad request" }, 400);
  const { data } = typeof b.access_token === "string" ? await db.auth.getUser(b.access_token) : { data: null };
  const user = data?.user;
  if (!user?.email || !user.email_confirmed_at) return json({ error: "not signed in" }, 401);
  const { data: rows } = await db.from("bookstream_config").select("key,value").in("key", ["sponsor_open", "sponsor_month_url", "sponsor_year_url"]);
  const cfg = Object.fromEntries((rows ?? []).map((r) => [r.key, r.value]));
  if (cfg.sponsor_open !== "true") return json({ reason: "closed" }, 409);
  const { data: plan, error } = await db.rpc("sponsor_plan", { p_user: user.id });
  if (error) return json({ error: error.message }, 500);
  if (plan && !plan.ends) return json({ reason: "subscribed" }, 409);
  const until = await sponsorUntil(user.id);
  if (until && new Date(until).getTime() > Date.now() + 30 * 86400e3) return json({ reason: "time", until }, 409);
  if (b.plan === "bitcoin") return json({ user: user.id, email: user.email });
  const link = cfg[`sponsor_${b.plan}_url`];
  if (!link) return json({ reason: "closed" }, 409);
  const to = new URL(link);
  // s_ in front: other webhooks on this Stripe account read a bare account id as one of theirs.
  to.searchParams.set("client_reference_id", "s_" + user.id);
  to.searchParams.set("prefilled_email", user.email);
  return json({ user: user.id, email: user.email, url: to.toString() });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function onLightning(req: Request) {
  const key = await secret("pass_key");
  if (!key || !same(req.headers.get("x-pass-key") || "", key)) return json({ error: "forbidden" }, 403);
  const b = await req.json().catch(() => ({}));
  if (typeof b.receive_request_id !== "string" || !UUID.test(b.receive_request_id)) return json({ error: "bad request" }, 400);
  const find = () => db.from("purchases").select("slug,gift_code").eq("strike_receive_request_id", b.receive_request_id).maybeSingle();
  const answer = (row: { slug: string; gift_code: string | null }) => json(row.gift_code ? { slug: row.slug, gift: row.gift_code } : { slug: row.slug });
  const { data: seen } = await find();
  if (seen) return answer(seen);
  const { data: year } = await db.from("sponsor_payments").select("ref").eq("ref", b.receive_request_id).maybeSingle();
  if (year) return json({ sponsor: true });
  if (typeof b.sponsor_user === "string") return sponsorLightning(b);
  if (typeof b.slug !== "string") {
    const { data: order } = await db.from("lightning_orders").select("slug,email,referrer,gift_code,sponsor_user").eq("receive_request_id", b.receive_request_id).maybeSingle();
    return json({ pending: true, order }, 404);
  }
  const { data: book } = await db.from("paid_books").select("slug").eq("slug", b.slug).maybeSingle();
  if (!book) return json({ error: "not a paid book" }, 400);
  const email = typeof b.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) && b.email.length <= 320 ? b.email.trim().toLowerCase() : null;
  const referrer = typeof b.referrer === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.referrer) ? b.referrer : null;
  const gift = await giftFor(b.gift_code, book.slug, { strike_receive_request_id: b.receive_request_id });
  if (b.order === true) {
    await db.from("lightning_orders").delete().lt("created_at", new Date(Date.now() - 2 * 86400e3).toISOString());
    const { error } = await db.from("lightning_orders").upsert({ receive_request_id: b.receive_request_id, slug: book.slug, email, referrer, gift_code: gift });
    return error ? json({ error: error.message }, 500) : json({ ok: true, order: book.slug });
  }
  const int = (x: unknown) => (Number.isInteger(x) && (x as number) > 0 ? x : null);
  const { error } = await db.from("purchases").upsert({
    provider: "strike", slug: book.slug, email, strike_receive_request_id: b.receive_request_id,
    strike_receive_id: typeof b.receive_id === "string" && UUID.test(b.receive_id) ? b.receive_id : null,
    amount_sats: int(b.amount_sats), amount_total: int(b.amount_usd_cents), currency: "usd", livemode: true,
    referrer, gift_code: gift,
  }, { onConflict: "strike_receive_request_id", ignoreDuplicates: true });
  if (error) return json({ error: error.message }, 500);
  await db.from("lightning_orders").delete().eq("receive_request_id", b.receive_request_id);
  const { data: row } = await find();
  if (row?.gift_code) await db.from("gifts").update({ paid_at: new Date().toISOString() }).eq("code", row.gift_code).is("paid_at", null);
  return row ? answer(row) : json({ error: "not recorded" }, 500);
}

// A Sponsor year paid in bitcoin: the order, then (once the Worker has seen Strike report it COMPLETED) the payment.
async function sponsorLightning(b: Obj) {
  if (!UUID.test(b.sponsor_user)) return json({ error: "bad request" }, 400);
  const email = typeof b.email === "string" ? b.email.slice(0, 320) : null;
  if (b.order === true) {
    await db.from("lightning_orders").delete().lt("created_at", new Date(Date.now() - 2 * 86400e3).toISOString());
    const { error } = await db.from("lightning_orders").upsert({ receive_request_id: b.receive_request_id, sponsor_user: b.sponsor_user, email });
    return error ? json({ error: error.message }, 500) : json({ ok: true, order: "sponsor" });
  }
  const { error } = await db.rpc("sponsor_pay", {
    p_ref: b.receive_request_id, p_provider: "strike", p_user: b.sponsor_user, p_email: email, p_months: 12,
    p_sats: Number.isInteger(b.amount_sats) && b.amount_sats > 0 ? b.amount_sats : null, p_total: 4000,
  });
  if (error) return json({ error: error.message }, 500);
  await db.from("lightning_orders").delete().eq("receive_request_id", b.receive_request_id);
  return json({ sponsor: true });
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (path.endsWith("/stripe")) return onStripe(req);
  if (path.endsWith("/pass")) return onPass(req);
  if (path.endsWith("/lightning")) return onLightning(req);
  if (path.endsWith("/gift")) return onGift(req);
  if (path.endsWith("/sponsor")) return onSponsor(req);
  return json({ error: "not found" }, 404);
});
