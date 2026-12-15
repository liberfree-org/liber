// sideways-signup-notify: emails Charlie (the Gmail account behind GMAIL_REFRESH_TOKEN, sent to itself)
// each time someone signs up on sideways.com. Lives in the coworkers-global Supabase project, which holds
// the Gmail secrets; called by a pg_net trigger on public.sideways_authors in the liber project.
// Auth: shared token in the x-notify-token header; the token lives in coworkers-global table sideways_notify_config (id 1)
// and in the liber project's Vault as sideways_notify_token. Never commit it.
import { createClient } from "npm:@supabase/supabase-js@2";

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
  if (req.method === "GET") { // whoami: which inbox the alerts go to
    const H = { Authorization: "Bearer " + await accessToken() };
    const p = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: H })).json();
    return Response.json({ sends_to: p.emailAddress });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const s = await req.json().catch(() => ({}));
  const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\r\n]+/g, " ").slice(0, n);
  const email = clip(s.email, 254), name = clip(s.name, 120), book = String(s.book ?? "").slice(0, 2000);
  const at = await accessToken(); const H = { Authorization: "Bearer " + at };
  const me = (await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: H })).json()).emailAddress;
  const text = [
    "New author signup on sideways.com:",
    "",
    "Email: " + email,
    "Name: " + (name || "(not given)"),
    "About their book: " + (book || "(not given)"),
    "Signed up: " + clip(s.created_at, 40),
    "",
    "All signups: https://supabase.com/dashboard/project/hxoagtvagflcnkedhasl/editor (table sideways_authors)",
  ].join("\n");
  const raw = ["To: " + me, "Reply-To: " + email, "Subject: " + hdr("Sideways signup: " + (name || email)), "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", enc(text).replace(/(.{76})/g, "$1\r\n")].join("\r\n");
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { ...H, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: b64url(raw) }) });
  return new Response(JSON.stringify({ ok: r.ok }), { status: r.ok ? 200 : 502, headers: { "Content-Type": "application/json" } });
});
