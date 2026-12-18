// Restore purchases on a new device: a signed-in reader posts their Bookstream sign-in token here,
// and gets a pass for every book bought with that email.
const { passCookies, lookup, readBody } = require("./_pass.js");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  if (req.method !== "POST") { res.statusCode = 405; return res.end("{}"); }
  let token = "";
  try { token = JSON.parse(await readBody(req)).access_token || ""; } catch (e) {}
  const { status, data } = await lookup({ access_token: token }).catch(() => ({ status: 0, data: {} }));
  if (status !== 200) { res.statusCode = status === 401 ? 401 : 502; return res.end(JSON.stringify({ slugs: [] })); }
  if (data.slugs.length) res.setHeader("Set-Cookie", passCookies(data.slugs, req));
  res.end(JSON.stringify({ slugs: data.slugs, email: data.email }));
};
