// Books members send for review: the Worker's half (store/worker/submit.js), with a stand-in for R2 and Supabase.
import test from "node:test";
import assert from "node:assert/strict";
import { submit, cleanUp, PART, MAX } from "../worker/submit.js";

const ID = "11111111-2222-4333-8444-555555555555";
const HEAD = "PK\x03\x04" + "\0".repeat(26) + "mimetypeapplication/vnd.liber+zip";

function world({ start = { id: ID }, finish = true, withdraw = true, trash = [] } = {}) {
  const files = new Map(), ups = new Map(), calls = [];
  const SUBMISSIONS = {
    createMultipartUpload: async (key) => { ups.set("up1", { key, parts: new Map() }); return { uploadId: "up1" }; },
    resumeMultipartUpload: (key, id) => ({
      uploadPart: async (n, body) => { ups.get(id).parts.set(n, new Uint8Array(await new Response(body).arrayBuffer())); return { etag: "e" + n }; },
      complete: async (list) => { const u = ups.get(id); if (!u) throw new Error("no such upload"); files.set(key, Buffer.concat(list.map((p) => u.parts.get(p.partNumber)))); ups.delete(id); },
    }),
    head: async (key) => (files.has(key) ? { size: files.get(key).length } : null),
    get: async (key, { range }) => files.has(key) ? { size: files.get(key).length, arrayBuffer: async () => new Uint8Array(files.get(key).subarray(0, range.length)).buffer } : null,
    delete: async (keys) => { for (const k of [keys].flat()) files.delete(k); },
  };
  const env = { SUBMISSIONS, PASS_SECRET: "s", PASS_KEY: "k", PURCHASES_URL: "https://db.test/functions/v1/x" };
  globalThis.fetch = async (url, o) => {
    const name = String(url).split("/rpc/")[1], body = JSON.parse(o.body);
    calls.push({ name, body, auth: o.headers.authorization });
    const out = { start_submission: start, finish_submission: finish, withdraw_submission: withdraw, submission_cleanup: body.p_done ? [] : trash }[name];
    return typeof out === "number" ? new Response("{}", { status: out }) : Response.json(out);
  };
  const post = (b) => submit(new Request("https://b.test/api/submit", { method: "POST", body: JSON.stringify(b) }), env, new URL("https://b.test/api/submit"));
  const put = (n, bytes, token) => { const u = `https://b.test/api/submit?part=${n}`; return submit(new Request(u, { method: "PUT", body: bytes, headers: { "x-upload-token": token, "content-length": String(bytes.length) } }), env, new URL(u)); };
  return { env, files, calls, post, put };
}
const form = (size) => ({ action: "start", access_token: "t", title: "T", author: "A", note: "N", rights: true, size });
const book = (size) => { const b = Buffer.alloc(size, 7); b.write(HEAD, 0, "latin1"); return b; };

test("a file in two parts arrives whole and goes to review", async () => {
  const w = world(), b = book(PART + 10);
  const { token, part } = await (await w.post(form(b.length))).json();
  assert.equal(part, PART);
  const e1 = (await (await w.put(1, b.subarray(0, PART), token)).json()).etag, e2 = (await (await w.put(2, b.subarray(PART), token)).json()).etag;
  const done = () => w.post({ action: "finish", token, etags: [e1, e2] });
  assert.equal((await done()).status, 200);
  assert.ok(b.equals(w.files.get(ID + ".liber")));
  assert.equal(w.calls[0].auth, "Bearer t");
  assert.equal((await done()).status, 200, "asked twice is fine");
});

test("wrong sizes, parts and tokens are refused", async () => {
  const w = world(), { token } = await (await w.post(form(100))).json();
  assert.equal((await w.put(1, Buffer.alloc(99), token)).status, 400);
  assert.equal((await w.put(2, Buffer.alloc(100), token)).status, 400);
  assert.equal((await w.put(1, Buffer.alloc(100), "x" + token)).status, 403);
  assert.equal((await w.post({ action: "finish", token: token.slice(0, -1) + (token.endsWith("0") ? "1" : "0"), etags: ["e1"] })).status, 403);
  assert.equal((await w.post({ action: "finish", token, etags: [] })).status, 400);
});

test("a start needs every field, the rights, a size within the limit and a sign-in", async () => {
  const w = world();
  for (const [bad, status] of [[{ title: " " }, 400], [{ note: "" }, 400], [{ rights: "yes" }, 400], [{ size: MAX + 1 }, 413], [{ size: 1.5 }, 413], [{ access_token: "" }, 401]])
    assert.equal((await w.post({ ...form(10), ...bad })).status, status, JSON.stringify(bad));
  assert.equal(w.calls.length, 0);
  assert.equal((await world({ start: 401 }).post(form(10))).status, 401);
  assert.equal((await world({ start: { error: "waiting" } }).post(form(10))).status, 409);
  assert.equal((await world({ start: { error: "today" } }).post(form(10))).status, 429);
});

test("a file that isn't a .liber, or a withdrawn book, isn't kept", async () => {
  for (const [w, bytes, status] of [[world(), Buffer.alloc(300, 1), 422], [world({ finish: false }), book(300), 410]]) {
    const { token } = await (await w.post(form(300))).json();
    const { etag } = await (await w.put(1, bytes, token)).json();
    assert.equal((await w.post({ action: "finish", token, etags: [etag] })).status, status);
    assert.equal(w.files.size, 0);
  }
});

test("withdrawing deletes the file, unless the database says no", async () => {
  for (const [withdraw, status, left] of [[true, 200, 0], [false, 409, 1]]) {
    const w = world({ withdraw }); w.files.set(ID + ".liber", book(300));
    assert.equal((await w.post({ action: "withdraw", access_token: "t", id: ID })).status, status);
    assert.equal(w.files.size, left);
  }
  assert.equal((await world().post({ action: "withdraw", access_token: "t", id: "../x" })).status, 400);
});

test("the daily run deletes what was left and says so", async () => {
  const w = world({ trash: [ID] }); w.files.set(ID + ".liber", book(300));
  await cleanUp(w.env);
  assert.equal(w.files.size, 0);
  assert.deepEqual(w.calls[1].body.p_done, [ID]);
});

test("off without its bucket, as on Previews", async () => {
  const w = world(); delete w.env.SUBMISSIONS;
  assert.equal((await w.post(form(10))).status, 503);
  await cleanUp(w.env);
  assert.equal(w.calls.length, 0);
});
