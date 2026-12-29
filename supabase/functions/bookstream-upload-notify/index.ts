// bookstream-upload-notify: tells cs@coworkers.global that a member sent Bookstream a book to review.
// Lives in the coworkers-global Supabase project, which holds the Gmail secrets; called by public.finish_submission in the
// liber project (20270104_book_submissions.sql). It sends from the mailbox behind GMAIL_REFRESH_TOKEN, which is another
// address, so the inbox is named here.
// Only the book's title, size and id: no name, email, author or cover note. Those stay in Supabase.
// Auth: the same shared token as sideways-signup-notify, in the x-notify-token header.
import { createClient } from "npm:@supabase/supabase-js@2";

const TO = "cs@coworkers.global";
const enc = (s: string) => { const b = new TextEncoder().encode(s); let x = ""; for (const c of b) x += String.fromCharCode(c); return btoa(x); };
const b64url = (s: string) => enc(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hdr = (s: string) => "=?UTF-8?B?" + enc(s) + "?=";

async function accessToken(): Promise<string> {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: Deno.env.get("GMAIL_CLIENT_ID") ?? "", client_secret: Deno.env.get("GMAIL_CLIENT_SECRET") ?? "",
      refresh_token: Deno.env.get("GMAIL_REFRESH_TOKEN") ?? "", grant_type: "refresh_token" }) });
  const j = await r.json(); if (!r.ok || !j.access_token) throw new Error("token mint failed: " + r.status); return j.access_token;
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
  const { data: cfg } = await sb.from("sideways_notify_config").select("token").eq("id", 1).single();
  if (!cfg?.token || req.headers.get("x-notify-token") !== cfg.token) return new Response("unauthorized", { status: 401 });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const s = await req.json().catch(() => ({}));
  const id = String(s.id ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("bad id", { status: 400 });
  const title = String(s.title ?? "").replace(/\s+/g, " ").slice(0, 200);
  const text = [
    "A member sent Bookstream a book to review.",
    "",
    "Title: " + title,
    "Size: " + (Number(s.size_bytes) / 1048576).toFixed(1) + " MB",
    "Submission: " + id,
    "",
    "It is private: not published, and not for sale. How to review it: store/README.md, \"Books members send us\".",
    "File: https://dash.cloudflare.com/fb4c97deeeb4e2a03559b7bb1655f3fc/r2/default/buckets/bookstream-submissions",
    "Cover note: https://supabase.com/dashboard/project/hxoagtvagflcnkedhasl/editor (table book_submissions)",
  ].join("\n");
  const raw = ["To: " + TO, "Subject: " + hdr("Bookstream upload: " + title), "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", enc(text).replace(/(.{76})/g, "$1\r\n")].join("\r\n");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST",
    headers: { Authorization: "Bearer " + await accessToken(), "Content-Type": "application/json" }, body: JSON.stringify({ raw: b64url(raw) }) });
  if (!r.ok) console.error("send failed", r.status);
  return Response.json({ ok: r.ok }, { status: r.ok ? 200 : 502 });
});
