// Bookstream purchases (Supabase edge function, deployed with verify_jwt off).
//   POST /bookstream-purchases/stripe  Stripe webhook: records paid checkouts and refunds.
//   POST /bookstream-purchases/pass    Called by the store's own API only (x-pass-key header):
//        { session_id } or { access_token } -> { email, slugs, purchases: [{ slug, country }] } the reader owns.
//        country is the billing country, so the store can hold back US-ONLY books (store/rights.json).
//   POST /bookstream-purchases/lightning  Called by the store's Worker only (x-pass-key header), for Lightning (Strike):
//        { receive_request_id } -> { slug } if that receive request is recorded, else 404.
//        { receive_request_id, receive_id, slug, email?, referrer?, amount_sats, amount_usd_cents } -> records it
//        (once; the Worker has already seen Strike report the receive COMPLETED) and answers { slug }.
//        { order: true, receive_request_id, slug, email?, referrer? } -> saves the unpaid order (lightning_orders) so the
//        Strike webhook can finish the sale if the buyer leaves early; a lookup of an unrecorded receive request then
//        answers 404 { pending, order: { slug, email, referrer } }.
// Secrets live in table public.bookstream_config (service role only): stripe_webhook_secret (whsec_...)
// pass_key (shared with the store's Worker as PASS_KEY) and shared_payment_link (plink_... that sells every $0.99 book).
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

async function onStripe(req: Request) {
  const raw = await req.text();
  if (!(await verifyStripe(raw, req.headers.get("stripe-signature")))) return json({ error: "bad signature" }, 400);
  const ev = JSON.parse(raw);
  const o = ev.data?.object ?? {};
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    if (o.payment_status !== "paid") return json({ ok: true, skipped: "not paid yet" });
    let { data: book } = await db.from("paid_books").select("slug,price_cents,currency").eq("payment_link", o.payment_link).maybeSingle();
    // The shared $0.99 Payment Link sells every book: the store puts the book's slug in client_reference_id.
    if (!book && o.payment_link && o.payment_link === (await secret("shared_payment_link")) && typeof o.client_reference_id === "string") {
      ({ data: book } = await db.from("paid_books").select("slug,price_cents,currency").eq("slug", o.client_reference_id).maybeSingle());
    }
    if (!book) return json({ ok: true, skipped: "not a book link" });
    const email = (o.customer_details?.email || o.customer_email || "").trim().toLowerCase();
    if (!email) return json({ error: "no email" }, 400);
    const country = String(o.customer_details?.address?.country || "").toUpperCase();
    const { error } = await db.from("purchases").upsert({
      slug: book.slug, email, billing_country: /^[A-Z]{2}$/.test(country) ? country : null, stripe_session: o.id, stripe_payment_intent: o.payment_intent,
      amount_total: o.amount_total, amount_tax: o.total_details?.amount_tax ?? null, currency: o.currency, livemode: !!ev.livemode,
    }, { onConflict: "stripe_session" });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, recorded: book.slug });
  }
  if (ev.type === "charge.refunded" && o.refunded && o.payment_intent) {
    await db.from("purchases").update({ refunded_at: new Date().toISOString() }).eq("stripe_payment_intent", o.payment_intent).is("refunded_at", null);
    return json({ ok: true, refunded: o.payment_intent });
  }
  return json({ ok: true, ignored: ev.type });
}

async function owned(email: string) {
  const { data } = await db.from("purchases").select("slug,billing_country").ilike("email", email.replace(/[\\%_]/g, "\\$&")).is("refunded_at", null);
  const rows = data ?? [];
  return { slugs: [...new Set(rows.map((r) => r.slug))], purchases: rows.map((r) => ({ slug: r.slug, country: r.billing_country })) };
}

async function onPass(req: Request) {
  const key = await secret("pass_key");
  if (!key || !same(req.headers.get("x-pass-key") || "", key)) return json({ error: "forbidden" }, 403);
  const body = await req.json().catch(() => ({}));
  let email = "";
  if (typeof body.session_id === "string" && body.session_id.startsWith("cs_")) {
    const { data } = await db.from("purchases").select("email,refunded_at").eq("stripe_session", body.session_id).maybeSingle();
    if (!data) return json({ pending: true }, 404); // webhook not in yet: the store page retries
    email = data.email;
  } else if (typeof body.access_token === "string") {
    const { data, error } = await db.auth.getUser(body.access_token);
    if (error || !data.user?.email) return json({ error: "not signed in" }, 401);
    email = data.user.email.toLowerCase();
  } else return json({ error: "bad request" }, 400);
  return json({ email, ...(await owned(email)) });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function onLightning(req: Request) {
  const key = await secret("pass_key");
  if (!key || !same(req.headers.get("x-pass-key") || "", key)) return json({ error: "forbidden" }, 403);
  const b = await req.json().catch(() => ({}));
  if (typeof b.receive_request_id !== "string" || !UUID.test(b.receive_request_id)) return json({ error: "bad request" }, 400);
  const find = () => db.from("purchases").select("slug").eq("strike_receive_request_id", b.receive_request_id).maybeSingle();
  const { data: seen } = await find();
  if (seen) return json({ slug: seen.slug });
  if (typeof b.slug !== "string") {
    const { data: order } = await db.from("lightning_orders").select("slug,email,referrer").eq("receive_request_id", b.receive_request_id).maybeSingle();
    return json({ pending: true, order }, 404);
  }
  const { data: book } = await db.from("paid_books").select("slug").eq("slug", b.slug).maybeSingle();
  if (!book) return json({ error: "not a paid book" }, 400);
  const email = typeof b.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) && b.email.length <= 320 ? b.email.trim().toLowerCase() : null;
  const referrer = typeof b.referrer === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.referrer) ? b.referrer : null;
  if (b.order === true) {
    await db.from("lightning_orders").delete().lt("created_at", new Date(Date.now() - 2 * 86400e3).toISOString());
    const { error } = await db.from("lightning_orders").upsert({ receive_request_id: b.receive_request_id, slug: book.slug, email, referrer });
    return error ? json({ error: error.message }, 500) : json({ ok: true, order: book.slug });
  }
  const int = (x: unknown) => (Number.isInteger(x) && (x as number) > 0 ? x : null);
  const { error } = await db.from("purchases").upsert({
    provider: "strike", slug: book.slug, email, strike_receive_request_id: b.receive_request_id,
    strike_receive_id: typeof b.receive_id === "string" && UUID.test(b.receive_id) ? b.receive_id : null,
    amount_sats: int(b.amount_sats), amount_total: int(b.amount_usd_cents), currency: "usd", livemode: true,
    referrer,
  }, { onConflict: "strike_receive_request_id", ignoreDuplicates: true });
  if (error) return json({ error: error.message }, 500);
  await db.from("lightning_orders").delete().eq("receive_request_id", b.receive_request_id);
  const { data: row } = await find();
  return row ? json({ slug: row.slug }) : json({ error: "not recorded" }, 500);
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (path.endsWith("/stripe")) return onStripe(req);
  if (path.endsWith("/pass")) return onPass(req);
  if (path.endsWith("/lightning")) return onLightning(req);
  return json({ error: "not found" }, 404);
});
