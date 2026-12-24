// Paid Sponsor plans: $5 a month or $50 a year by card (Stripe subscriptions, renewing until cancelled), or $40 for a
// year in bitcoin (Lightning, no renewal).
//   POST /api/sponsor  access_token=&plan=month|year   -> { url }: the plan's Stripe page, tied to the reader's account
//   POST /api/sponsor  access_token=&plan=bitcoin      -> an invoice, as POST /api/lightning gives; poll it the same way
// The edge function (bookstream-purchases, /sponsor route) checks the reader and the on/off switch
// (bookstream_config.sponsor_open), so opening or closing sales needs no deploy.
import { sponsorInvoice } from "./lightning.js";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const WHY = {
  closed: "Paid plans aren't open yet.",
  subscribed: "You already have a Sponsor plan.",
  time: "You're already a Sponsor. You can pay for more time in the last 30 days.",
};

export async function sponsor(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed.\n", { status: 405, headers: { allow: "POST" } });
  const f = new URLSearchParams(await request.text());
  const plan = f.get("plan"), token = (f.get("access_token") || "").slice(0, 4096);
  if (!["month", "year", "bitcoin"].includes(plan)) return json(400, { error: "Choose a plan." });
  if (!token) return json(401, { error: "Sign in first." });
  const { status, data } = await fetch(env.PURCHASES_URL + "/sponsor", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pass-key": env.PASS_KEY || "" },
    body: JSON.stringify({ access_token: token, plan }),
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) })).catch((e) => ({ status: 0, data: String(e) }));
  if (status === 401) return json(401, { error: "Sign in first." });
  if (status === 409) return json(409, { error: WHY[data.reason] || WHY.closed });
  if (status === 200 && plan === "bitcoin" && data.user) return sponsorInvoice(env, data);
  if (status === 200 && /^https:\/\/buy\.stripe\.com\//.test(data.url || "")) return json(200, { url: data.url });
  console.log("sponsor plan failed", status, JSON.stringify(data).slice(0, 200));
  return json(502, { error: "Paying is not available right now. Please try again in a minute." });
}
