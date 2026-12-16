// The store's Buy button posts here (book=<slug>); this sends the reader to the book's Stripe Checkout page.
const { paid, readBody } = require("./_pass.js");

module.exports = async (req, res) => {
  let slug = new URL(req.url, "https://x").searchParams.get("book");
  if (!slug && req.method === "POST") slug = new URLSearchParams(await readBody(req)).get("book");
  const b = paid(slug);
  if (!b || !b.checkoutUrl) { res.statusCode = 404; return res.end("That book is not for sale."); }
  res.statusCode = 303;
  res.setHeader("Location", b.checkoutUrl);
  res.setHeader("Cache-Control", "no-store");
  res.end();
};
