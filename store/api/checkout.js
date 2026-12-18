// The store's Buy button posts here (book=<slug>); this sends the reader to the book's Stripe Checkout page.
const { paid, readBody } = require("./_pass.js");

module.exports = async (req, res) => {
  let slug = new URL(req.url, "https://x").searchParams.get("book");
  let email = "";
  if (req.method === "POST") { const f = new URLSearchParams(await readBody(req)); slug = slug || f.get("book"); email = (f.get("email") || "").trim(); }
  const b = paid(slug);
  if (!b || !b.checkoutUrl) { res.statusCode = 404; return res.end("That book is not for sale."); }
  res.statusCode = 303;
  // A signed-in reader's email goes on the Stripe page, so the purchase is tied to their account.
  const to = new URL(b.checkoutUrl);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254) to.searchParams.set("prefilled_email", email);
  res.setHeader("Location", to.toString());
  res.setHeader("Cache-Control", "no-store");
  res.end();
};
