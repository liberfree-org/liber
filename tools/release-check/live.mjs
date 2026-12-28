#!/usr/bin/env node
// After a release: is each book really on sale? Reads the live site only; changes nothing.
//   node tools/release-check/live.mjs <slug>…
// A merged book shows "Coming soon" until "Publish books" has uploaded its files (store/ready.mjs), so a book that is
// still waiting is not a fault. Run this again after that workflow and "Store on Cloudflare" finish.
// Exit code: 0 on sale and opening, 1 a problem, 2 usage error, 3 still waiting, or the site can't be reached from here.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO } from "./books.mjs";
import { pool } from "./epubcheck.mjs";

export const STORE = "https://bookstream.global", FILES = "https://files.bookstream.cloud";

/** What each address of a live book should answer: [url, status, text the page must have]. `opens`: sold in this country. */
export function wanted(book, chapters, opens) {
  const { slug } = book, paid = book.price > 0;
  const locked = paid && chapters.find((f) => /^ch-\d+\.html$/.test(f) && !(book.preview || []).includes(f));
  return [
    [`${STORE}/books/${slug}/`, 200, paid ? 'action="/api/checkout"' : `${slug}.liber" download`],
    [`${STORE}/${slug}/`, opens ? 200 : 451],
    paid && (book.preview || []).length && [`${STORE}/${slug}/${book.preview[0]}`, opens ? 200 : 451],
    locked && [`${STORE}/${slug}/${locked}`, opens ? 402 : 451],
    // The public copy: a paid book's pages are blocked there, or they would go around the paywall.
    [`${FILES}/${slug}/book.json`, 200],
    ...[`${slug}/index.html`, `${slug}.liber`, `${slug}.epub`].map((p) => [`${FILES}/${p}`, paid ? 403 : 200]),
  ].filter(Boolean);
}

/** One book's state: { state: "on sale" | "waiting" | "problem", problems }. */
export async function liveState(book, chapters, { published, opens, get }) {
  if (!published.has(book.slug)) return { state: "waiting", problems: [] };
  const problems = [];
  for (const [url, status, text] of wanted(book, chapters, opens)) {
    const r = await get(url);
    if (r.status !== status) problems.push(`${url} answered ${r.status}, not ${status}`);
    else if (text && !r.body.includes(text)) problems.push(`${url} has no ${book.price > 0 ? "Buy" : "download"} button`);
  }
  return { state: problems.length ? "problem" : "on sale", problems };
}

async function get(url) {
  const r = await fetch(`${url}?v=${Date.now()}`, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
  return { status: r.status, body: await r.text() };
}

async function main() {
  const slugs = [...new Set(process.argv.slice(2).map((a) => a.replace(/^books\//, "").replace(/\/+$/, "")))];
  if (!slugs.length || slugs.some((s) => s.startsWith("--"))) { console.error("usage: node tools/release-check/live.mjs <slug>…"); process.exitCode = 2; return; }
  const read = (f) => JSON.parse(readFileSync(join(REPO, f), "utf8"));
  const catalog = new Map(read("store/catalog.json").books.map((b) => [b.slug, b])), rights = read("store/rights.json").rights;
  const unknown = slugs.filter((s) => !catalog.has(s) || catalog.get(s).outside);
  if (unknown.length) { console.error(`Not one of our books in store/catalog.json: ${unknown.join(", ")}`); process.exitCode = 2; return; }
  let published, country;
  try {
    published = new Set(JSON.parse((await get(`${FILES}/published.json`)).body).books);
    country = ((await get(`${STORE}/cdn-cgi/trace`)).body.match(/^loc=([A-Z]{2})$/m) || [])[1] || "US";
  } catch (e) { console.error(`NOT RUN: can't reach the live site from here (${e.cause?.code || e.message}).`); process.exitCode = 3; return; }
  const states = new Map();
  await pool(slugs, 6, async (s) => {
    const b = catalog.get(s), chapters = read(`books/${s}/book.json`).chapters.map((c) => c.file);
    states.set(s, await liveState(b, chapters, { published, opens: !b.rights || rights[b.rights].includes(country), get }).catch((e) => ({ state: "problem", problems: [e.message] })));
  });
  for (const s of slugs) {
    const { state, problems } = states.get(s);
    console.log(`${{ "on sale": "ON SALE", waiting: "WAITING", problem: "PROBLEM" }[state]}  ${s}${state === "waiting" ? ": Coming soon until its files are uploaded" : ""}`);
    for (const p of problems) console.log(`         ${p}`);
  }
  const has = (x) => [...states.values()].some((r) => r.state === x);
  process.exitCode = has("problem") ? 1 : has("waiting") ? 3 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
