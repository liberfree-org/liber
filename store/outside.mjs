// Books by other authors: sold for a living author, at the author's price (approved 2026-12-27).
// A catalog.json entry is one when it has "outside"; store/README.md, "Books by other authors", lists its fields.
// The build, the Worker and the tests share these rules, so this file uses nothing from Node.

export const MIN_PRICE = 299; // cents, from the author agreement
const PLACE = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/; // "US", or "US-WA" for one state
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const isOutside = (b) => !!(b && b.outside);

// What stops these books from going on sale, as a list of sentences (empty = fine).
// launch: outside.json. has(slug): is there a store/outside/<slug>.json? isPublic(slug): is there a books/<slug>/ folder?
export function problems(books, launch, { has = () => true, isPublic = () => false } = {}) {
  const out = [], mine = books.filter(isOutside);
  if (!mine.length) return out;
  if (!DAY.test(launch.taxReady || "")) out.push('outside.json: set "taxReady" to the day sales tax was confirmed ready for these books.');
  if (!/^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(launch.termsEffective || "")) out.push('outside.json: set "termsEffective" to the day the first author book goes on sale, like "February 1, 2027".');
  for (const b of mine) {
    const o = b.outside, bad = (t) => out.push(`${b.slug}: ${t}`);
    if (typeof o.publisher !== "string" || !o.publisher.trim()) bad('"outside.publisher" must be the author name to show as publisher.');
    if (!Number.isInteger(b.price) || b.price < MIN_PRICE) bad("the price must be $2.99 or more.");
    if (typeof b.sponsor !== "boolean") bad('set "sponsor" to false, or to true if the author included the book for Sponsors.');
    if (b.rights) bad('"rights" is for public-domain books. Use "outside.only" to limit where this one is sold.');
    if (!/^https:\/\/buy\.stripe\.com\/\w+$/.test(b.checkoutUrl || "")) bad("it needs its own Stripe Payment Link in checkoutUrl.");
    else if (books.some((x) => x !== b && x.checkoutUrl === b.checkoutUrl)) bad("its Payment Link is used by another book, so it would sell at that book's price.");
    if (!Array.isArray(b.preview) || !b.preview.length) bad("it needs a preview list.");
    if (o.ai !== undefined && (typeof o.ai !== "string" || !o.ai.trim())) bad('"outside.ai" must say what was made with AI. Leave it out if nothing was.');
    for (const k of ["only", "hold"]) if (o[k] !== undefined && !(Array.isArray(o[k]) && o[k].length && o[k].every((p) => PLACE.test(p)))) bad(`"outside.${k}" must list places like "US" or "US-WA".`);
    if ((o.only || o.hold) && !(typeof o.places === "string" && o.places.trim())) bad('"outside.places" must tell readers where the book is sold, such as "Not sold in Washington State for now."');
    if (!has(b.slug)) bad(`store/outside/${b.slug}.json (a copy of its book.json) is missing.`);
    if (isPublic(b.slug)) bad(`books/${b.slug}/ is in this public repository. A book under copyright must stay in the private one.`);
  }
  return out;
}

// Can the book be bought from this place? country and region come from Cloudflare's lookup of the internet address
// ("US" and "WA"). A place the lookup can't name is refused (sure = false on a local run, which has no lookup).
// This decides sales only: a copy already bought or given opens everywhere.
export function soldIn(b, country, region, sure = true) {
  if (!isOutside(b)) return true;
  const { only, hold } = b.outside;
  if (!only && !hold) return true;
  if (!country) return !sure;
  const at = (list) => list.some((p) => p === country || p === `${country}-${region}`);
  const unsure = (list) => !region && list.some((p) => p.startsWith(`${country}-`));
  if (only && !at(only)) return false;
  return !(hold && (at(hold) || unsure(hold)));
}

// Swap approved wording into a page. Each old text must be there exactly once, so an edit elsewhere can't quietly drop one.
export function reword(text, swaps) {
  for (const [from, to] of swaps) {
    if (text.split(from).length !== 2) throw new Error(`author-book wording: expected this text once: ${JSON.stringify(from.slice(0, 80))}`);
    text = text.replace(from, () => to);
  }
  return text;
}
