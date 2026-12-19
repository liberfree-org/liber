// Restore purchases on a new device: a signed-in reader posts their Bookstream sign-in token here,
// and gets a pass for every book bought with that email.
const { passCookies, lookup, readBody, deliverable } = require("./_pass.js");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  if (req.method !== "POST") { res.statusCode = 405; return res.end("{}"); }
  let token = "";
  try { token = JSON.parse(await readBody(req)).access_token || ""; } catch (e) {}
  const { status, data } = await lookup({ access_token: token }).catch(() => ({ status: 0, data: {} }));
  if (status !== 200) { res.statusCode = status === 401 ? 401 : 502; return res.end(JSON.stringify({ slugs: [] })); }
  // US-ONLY books go on the pass only for a US reader who paid with a US billing address.
  const { ok, held } = deliverable(req, data);
  if (ok.length) res.setHeader("Set-Cookie", passCookies(ok, req));
  res.end(JSON.stringify({ slugs: ok, unavailable: held, email: data.email }));
};
