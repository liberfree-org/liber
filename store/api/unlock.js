// Stripe Checkout sends the buyer here: /api/unlock?session_id=cs_...
// Once the webhook has recorded the purchase, the reader gets their pass and lands on the book's page.
// If the webhook is a moment behind, a small page waits and tries again.
const { passCookies, lookup, deliverable, book } = require("./_pass.js");

const page = (title, msg, refresh) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${refresh ? `<meta http-equiv="refresh" content="2">` : ""}
<title>${title} · Bookstream</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/store.css"></head>
<body><main id="main" class="narrow"><h1>${title}</h1><p>${msg}</p></main></body></html>`;

module.exports = async (req, res) => {
  const url = new URL(req.url, "https://x");
  const id = url.searchParams.get("session_id") || "";
  const tries = +url.searchParams.get("try") || 0;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) { res.statusCode = 400; return res.end(page("Something went wrong", "That link is missing its order number. If you paid, sign in on <a href=\"/account/\">your account page</a> with the email you used, and your books will open.")); }
  const { status, data } = await lookup({ session_id: id }).catch(() => ({ status: 0, data: {} }));
  if (status === 200 && data.slugs && data.slugs.length) {
    // US-ONLY books are delivered only in the US, to a US billing address (rights.json).
    const { ok, held } = deliverable(req, data);
    if (!ok.length) {
      const b = book(held[held.length - 1]);
      res.statusCode = 451;
      return res.end(page("Available in the United States only", `${b ? b.title.replace(/[&<>"]/g, "") : "This book"} is in the public domain in the United States, but still under copyright in many other countries, so Bookstream can deliver it only to readers in the US who pay with a US billing address. Reply to your Stripe receipt and we'll sort it out.`));
    }
    res.setHeader("Set-Cookie", passCookies(ok, req));
    const slug = ok.includes(url.searchParams.get("book")) ? url.searchParams.get("book") : ok[ok.length - 1];
    res.statusCode = 303;
    res.setHeader("Location", `/books/${slug}/?bought=1`);
    return res.end();
  }
  if (tries < 10) {
    res.setHeader("Refresh", `2; url=/api/unlock?session_id=${id}&try=${tries + 1}`);
    return res.end(page("Thank you!", "Your payment went through. Opening your book…", false));
  }
  res.statusCode = 202;
  res.end(page("Thank you!", "Your payment went through, and your receipt is on its way by email. Your book is taking longer than usual to open: <a href=\"/api/unlock?session_id=" + id + "\">try again</a> in a minute, or sign in on <a href=\"/account/\">your account page</a> with the email you used."));
};
