// TEMPORARY: one-invoice live test of Strike Lightning payments (Charlie's yes, 2026-12-20).
// Hidden and unlinked: no Buy button, nothing in the store links here, and every request needs
// ?k=<STRIKE_TEST_TOKEN>. It creates one 2,000-sat invoice in Charlie's own Strike account, shows it
// as a QR code, and polls Strike until the invoice reads PAID.
// Env (Production only): STRIKE_API_KEY (never sent to the browser or logged), STRIKE_TEST_TOKEN.
// To remove: delete this file and _qrcode.js, then the STRIKE_TEST_TOKEN env var.
const crypto = require("crypto");
const qrcode = require("./_qrcode.js");

const STRIKE = "https://api.strike.me/v1";
const SATS = 2000;
const BTC = (SATS / 1e8).toFixed(8); // "0.00002000"

function allowed(req) {
  const want = process.env.STRIKE_TEST_TOKEN || "";
  const got = new URL(req.url, "https://x").searchParams.get("k") || "";
  if (want.length < 16 || got.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

async function strike(method, path, body) {
  const r = await fetch(STRIKE + path, {
    method,
    headers: {
      authorization: "Bearer " + (process.env.STRIKE_API_KEY || ""),
      "content-type": "application/json",
      accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data = {};
  try { data = JSON.parse(text); } catch (e) { data = { raw: text.slice(0, 300) }; }
  return { status: r.status, data };
}

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
};
// What Strike said when it refused, without anything secret: status, code, message.
const refusal = (step, r) => ({ ok: false, step, status: r.status, error: (r.data && (r.data.data || r.data)) || null });

function svg(text) {
  const q = qrcode(0, "M");
  q.addData(text.toUpperCase(), "Alphanumeric"); // bolt11 is case-insensitive; upper case packs smaller
  q.make();
  return q.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
}

async function create(res) {
  if (!process.env.STRIKE_API_KEY) return json(res, 500, { ok: false, step: "config", error: "STRIKE_API_KEY is not set for this deployment" });
  const inv = await strike("POST", "/invoices", {
    correlationId: "bs-test-" + crypto.randomBytes(12).toString("hex"), // Strike allows 40 characters at most
    description: "Bookstream test: 2,000 sats",
    amount: { currency: "BTC", amount: BTC },
  });
  if (inv.status < 200 || inv.status >= 300 || !inv.data.invoiceId) return json(res, 502, refusal("create invoice", inv));
  const id = inv.data.invoiceId;
  const quote = await strike("POST", `/invoices/${id}/quote`);
  const ln = quote.data && (quote.data.lnInvoice || quote.data.lightningInvoice || quote.data.bolt11);
  if (quote.status < 200 || quote.status >= 300 || !ln) return json(res, 502, { ...refusal("quote invoice", quote), invoiceId: id });
  return json(res, 200, { ok: true, invoiceId: id, lnInvoice: ln, expiresInSec: quote.data.expirationInSec || null, qr: svg(ln) });
}

async function status(res, id) {
  if (!/^[0-9a-fA-F-]{36}$/.test(id || "")) return json(res, 400, { ok: false, error: "bad id" });
  const r = await strike("GET", `/invoices/${id}`);
  if (r.status !== 200) return json(res, 502, refusal("read invoice", r));
  return json(res, 200, { ok: true, state: r.data.state, amount: r.data.amount || null });
}

// Read-only: the last few invoices this test made (state, amount, times), to confirm a payment
// from Strike's side without the payer's browser. Never returns the invoice text.
async function recent(res) {
  const r = await strike("GET", "/invoices?%24top=10&%24orderby=created%20desc");
  if (r.status !== 200) return json(res, 502, refusal("list invoices", r));
  const items = (r.data.items || []).filter((i) => String(i.correlationId || "").startsWith("bs-test-") || /Bookstream test/.test(i.description || ""));
  return json(res, 200, { ok: true, invoices: items.map((i) => ({ invoiceId: i.invoiceId, state: i.state, amount: i.amount, created: i.created, updated: i.updated || i.paidAt || null })) });
}

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer"><title>Strike test · Bookstream</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:2rem auto;padding:0 1rem}
button,a.btn{font:inherit;padding:.7rem 1.2rem;border-radius:.5rem;border:1px solid #333;background:#111;color:#fff;cursor:pointer;text-decoration:none;display:inline-block}
#qr svg{width:100%;max-width:20rem;height:auto;display:block;margin:1rem 0}
textarea{width:100%;font:12px monospace;height:6rem}#state{font-weight:700;font-size:1.3rem}</style></head>
<body><h1>Strike test: 2,000 sats</h1>
<p>Private test page. It creates one Lightning invoice for 2,000 sats in your own Strike account. Pay it from a Lightning wallet; this page shows PAID when Strike confirms.</p>
<p><button id="go">Create invoice</button></p>
<div id="out" hidden><div id="qr"></div>
<p><a class="btn" id="open" href="#">Open in wallet</a></p>
<p><label>Invoice text<br><textarea id="inv" readonly></textarea></label></p>
<p>Status: <span id="state">waiting</span></p></div>
<pre id="err" hidden></pre>
<script>
var k=new URLSearchParams(location.search).get("k")||"",id="",timer=0;
function err(x){var e=document.getElementById("err");e.hidden=false;e.textContent=JSON.stringify(x,null,2);}
document.getElementById("go").onclick=async function(){this.disabled=true;
 var r=await fetch("?do=new&k="+encodeURIComponent(k),{method:"POST"});var d=await r.json();
 if(!d.ok){err(d);this.disabled=false;return;}
 id=d.invoiceId;document.getElementById("qr").innerHTML=d.qr;document.getElementById("inv").value=d.lnInvoice;
 document.getElementById("open").href="lightning:"+d.lnInvoice;document.getElementById("out").hidden=false;
 timer=setInterval(check,3000);};
async function check(){var r=await fetch("?do=status&id="+id+"&k="+encodeURIComponent(k));var d=await r.json();
 if(!d.ok){err(d);return;}document.getElementById("state").textContent=d.state;
 if(d.state==="PAID"||d.state==="CANCELLED"){clearInterval(timer);}}
</script></body></html>`;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!allowed(req)) { res.statusCode = 404; res.setHeader("Content-Type", "text/plain"); return res.end("Not found"); }
  const url = new URL(req.url, "https://x");
  const act = url.searchParams.get("do");
  try {
    if (act === "new" && req.method === "POST") return await create(res);
    if (act === "status") return await status(res, url.searchParams.get("id"));
    if (act === "recent") return await recent(res);
  } catch (e) {
    return json(res, 502, { ok: false, step: act, error: "could not reach Strike" });
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(PAGE);
};
