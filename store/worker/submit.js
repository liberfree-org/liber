// A member sends us a book for review (site/submit.js, the page /submit/). The file goes to the private R2 bucket
// bookstream-submissions (binding SUBMISSIONS) as <id>.liber; the row is in Supabase (book_submissions). Nothing here
// publishes or sells a book, and no address serves the bucket.
// A request can carry 100 MB at most, so the file comes in parts:
//   POST /api/submit  { action: "start", access_token, title, author, note, rights, size } -> { token, part }
//   PUT  /api/submit?part=<n>  (x-upload-token) the bytes of part n, `part` bytes each, the last one shorter -> { etag }
//   POST /api/submit  { action: "finish", token, etags: [...] } -> { ok }: the book is in review, and our inbox hears of it
//   POST /api/submit  { action: "withdraw", access_token, id } -> { ok }: the row and the file are deleted
// The token names the book, the upload and the size, signed with PASS_SECRET, and holds for a day.
// Off (503) where a binding or secret is missing, as on Previews.
export const MAX = 400 * 1024 * 1024; // also in site/submit.js and the table's check
export const PART = 8 * 1024 * 1024; // R2 wants equal parts of 5 MB or more, except the last
const DAY = 24 * 3600;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// Bookstream's public Supabase key, the same one site/account.js ships.
const PUBLIC_KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const on = (env) => !!(env.SUBMISSIONS && env.PASS_SECRET && env.PASS_KEY && env.PURCHASES_URL);
const fileKey = (id) => `${id}.liber`;
const WHY = {
  signin: [401, "Sign in first."],
  waiting: [409, "You have 5 books waiting for our answer. Please send more after we've answered."],
  today: [429, "That's all we can take today. Please try again tomorrow."],
};

async function rpc(env, name, body, token) {
  const headers = { apikey: PUBLIC_KEY, "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  const r = await fetch(new URL("/rest/v1/rpc/" + name, env.PURCHASES_URL), { method: "POST", headers, body: JSON.stringify(body) });
  if (!r.ok) { const e = new Error(`${name}: ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

// The signed text starts with "upload.", so no other signature made with PASS_SECRET fits here.
const enc = new TextEncoder();
const hmac = (env, use) => crypto.subtle.importKey("raw", enc.encode(env.PASS_SECRET), { name: "HMAC", hash: "SHA-256" }, false, [use]);
async function seal(env, o) {
  const body = btoa(JSON.stringify(o));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmac(env, "sign"), enc.encode("upload." + body)));
  return body + "." + [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function unseal(env, token) {
  const m = /^([A-Za-z0-9+/=]{1,4000})\.([0-9a-f]{64})$/.exec(token || "");
  if (!m) return null;
  const sig = new Uint8Array(m[2].match(/../g).map((h) => parseInt(h, 16)));
  if (!(await crypto.subtle.verify("HMAC", await hmac(env, "verify"), sig, enc.encode("upload." + m[1])))) return null;
  const o = JSON.parse(atob(m[1]));
  return o.exp > Date.now() / 1000 ? o : null;
}

const text = (v, max) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

async function start(env, b) {
  const title = text(b.title, 200), author = text(b.author, 200), note = text(b.note, 8000);
  if (!title || !author || !note) return json(400, { error: "Please fill in the title, the author and the cover note." });
  if (b.rights !== true) return json(400, { error: "Please confirm that you have the right to publish this book." });
  if (!Number.isSafeInteger(b.size) || b.size < 1 || b.size > MAX) return json(413, { error: "The file can be up to 400 MB." });
  if (typeof b.access_token !== "string" || !b.access_token) return json(...signIn());
  let got;
  try { got = await rpc(env, "start_submission", { p_key: env.PASS_KEY, p_title: title, p_author: author, p_note: note, p_rights: true, p_size: b.size }, b.access_token); }
  catch (e) { if (e.status === 401) return json(...signIn()); throw e; }
  if (got.error) { const [status, error] = WHY[got.error]; return json(status, { error }); }
  const up = await env.SUBMISSIONS.createMultipartUpload(fileKey(got.id), { httpMetadata: { contentType: "application/vnd.liber+zip" } });
  return json(200, { part: PART, token: await seal(env, { id: got.id, up: up.uploadId, size: b.size, exp: Math.floor(Date.now() / 1000) + DAY }) });
}
const signIn = () => [401, { error: WHY.signin[1] }];

async function part(request, env, url) {
  const t = await unseal(env, request.headers.get("x-upload-token"));
  if (!t) return json(403, { error: "This upload has expired. Please start again." });
  const n = Number(url.searchParams.get("part")), last = Math.ceil(t.size / PART);
  if (!Number.isInteger(n) || n < 1 || n > last) return json(400, { error: "No such part." });
  const want = n < last ? PART : t.size - PART * (last - 1);
  if (Number(request.headers.get("content-length")) !== want || !request.body) return json(400, { error: "That part has the wrong size." });
  const p = await env.SUBMISSIONS.resumeMultipartUpload(fileKey(t.id), t.up).uploadPart(n, request.body);
  return json(200, { etag: p.etag });
}

// A .liber file is a zip whose first entry is "mimetype", stored as it is (the Liber spec, "The .liber file").
export const isLiber = (head) => head.startsWith("PK\x03\x04") && head.includes("mimetype") && head.includes("application/vnd.liber+zip");

async function finish(env, b) {
  const t = await unseal(env, b.token), key = t && fileKey(t.id);
  if (!t) return json(403, { error: "This upload has expired. Please start again." });
  const last = Math.ceil(t.size / PART);
  if (!Array.isArray(b.etags) || b.etags.length !== last || !b.etags.every((e) => typeof e === "string" && e.length < 200)) return json(400, { error: "Some of the file is missing. Please try again." });
  // Asked twice (the first answer got lost): the file is already whole, so completing it fails, and that is fine.
  try { await env.SUBMISSIONS.resumeMultipartUpload(key, t.up).complete(b.etags.map((etag, i) => ({ partNumber: i + 1, etag }))); }
  catch (e) { if (!(await env.SUBMISSIONS.head(key))) return json(502, { error: "The upload didn't finish. Please try again." }); }
  const file = await env.SUBMISSIONS.get(key, { range: { offset: 0, length: Math.min(200, t.size) } });
  const head = file ? String.fromCharCode(...new Uint8Array(await file.arrayBuffer())) : "";
  if (!file || file.size !== t.size || !isLiber(head)) {
    await env.SUBMISSIONS.delete(key);
    return json(422, { error: "That isn't a .liber file. Please choose the .liber file itself." });
  }
  if (!(await rpc(env, "finish_submission", { p_key: env.PASS_KEY, p_id: t.id }))) {
    await env.SUBMISSIONS.delete(key); // withdrawn, or the account was deleted, while it was on its way
    return json(410, { error: "This book was withdrawn." });
  }
  return json(200, { ok: true });
}

async function withdraw(env, b) {
  if (!UUID.test(b.id || "")) return json(400, { error: "No such book." });
  if (typeof b.access_token !== "string" || !b.access_token) return json(...signIn());
  let gone;
  try { gone = await rpc(env, "withdraw_submission", { p_id: b.id }, b.access_token); }
  catch (e) { if (e.status === 401) return json(...signIn()); throw e; }
  if (!gone) return json(409, { error: "We couldn't withdraw this book. Email cs@coworkers.global and we'll sort it out." });
  // If this fails, the daily cleanup deletes the file.
  await env.SUBMISSIONS.delete(fileKey(b.id)).catch(() => console.error("submit: file left for the cleanup"));
  return json(200, { ok: true });
}

export async function submit(request, env, url) {
  if (request.method !== "POST" && request.method !== "PUT") return new Response("Method not allowed.\n", { status: 405, headers: { allow: "POST, PUT" } });
  if (!on(env)) return json(503, { error: "Uploads are closed right now." });
  try {
    if (request.method === "PUT") return await part(request, env, url);
    let b = null;
    try { b = JSON.parse(await request.text()); } catch (e) {}
    const act = b && { start, finish, withdraw }[b.action];
    return act ? await act(env, b) : json(400, { error: "Something was missing. Please try again." });
  } catch (e) {
    console.error("submit:", e.message); // never the member's details
    return json(502, { error: "We couldn't reach our storage. Please try again in a minute." });
  }
}

// Once a day: the files of books withdrawn or left half-sent, and of deleted accounts. R2 drops unfinished uploads itself
// after 7 days.
export async function cleanUp(env) {
  if (!on(env)) return;
  const ids = await rpc(env, "submission_cleanup", { p_key: env.PASS_KEY });
  if (!ids.length) return;
  await env.SUBMISSIONS.delete(ids.map(fileKey));
  await rpc(env, "submission_cleanup", { p_key: env.PASS_KEY, p_done: ids });
  console.log(`submit: ${ids.length} files deleted`);
}
