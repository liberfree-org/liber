// Shared by the purchase endpoints: the reader's pass (a signed cookie naming the books they own)
// and the call to the bookstream-purchases edge function that knows who bought what.
// Env: PASS_SECRET (signs the cookie; the middleware checks it), PASS_KEY and PURCHASES_URL (edge function).
const crypto = require("crypto");
const catalog = require("../catalog.json");

const YEAR = 365 * 24 * 3600;
const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (body) => crypto.createHmac("sha256", process.env.PASS_SECRET || "").update(body).digest("hex");

function passCookies(slugs) {
  const body = b64(JSON.stringify({ s: slugs, t: Math.floor(Date.now() / 1000) }));
  return [
    `bs_pass=${body}.${sign(body)}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`,
    // Readable by the store pages, only to show "Purchased" instead of "Buy". It unlocks nothing.
    `bs_owned=${encodeURIComponent(slugs.join(","))}; Path=/; Max-Age=${YEAR}; Secure; SameSite=Lax`,
  ];
}

async function lookup(body) {
  const r = await fetch(process.env.PURCHASES_URL + "/pass", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pass-key": process.env.PASS_KEY || "" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

const paid = (slug) => catalog.books.find((b) => b.slug === slug && b.price > 0) || null;
const readBody = (req) => new Promise((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => ok(s)); });

module.exports = { passCookies, lookup, paid, readBody };
