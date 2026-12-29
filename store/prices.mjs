// Prices of our own books, and passes: one payment that opens a set of books for some months (prices.json).
// The build, the Worker and the tests share these rules, so this file uses nothing from Node.
import { isOutside } from "./outside.mjs";

const LINK = /^https:\/\/buy\.stripe\.com\/\w+$/;
const DATE = /^[A-Z][a-z]+ \d{1,2}, \d{4}$/;

// Our own book under copyright: "copyright" in catalog.json names who holds it.
export const isOurs = (b) => !!(b && b.copyright && !b.outside);
// Under copyright, so its files stay out of this public repository: books by other authors, and ours with "copyright".
export const isPrivate = (b) => isOutside(b) || isOurs(b);
// Sold at another price than the usual $0.99.
export const otherPrice = (b) => isOutside(b) || (!!b && b.price > 0 && b.price !== 99);

// The books a pass opens now, and the pass itself while it's on sale (null: unknown, no checkout yet, or no book out).
export const passBooks = (books, slug) => books.filter((b) => b.pass === slug);
export function passOnSale(books, prices, slug) {
  const p = prices.passes.find((x) => x.slug === slug);
  return p && p.checkoutUrl && passBooks(books, slug).length ? p : null;
}

// What stops the store from being published, as a list of sentences (empty = fine).
// paths: the slugs of the reading paths. has, isPublic: as in outside.mjs problems().
export function problems(books, prices, { paths = [], has = () => true, isPublic = () => false } = {}) {
  const out = [], links = prices.links;
  for (const [cents, url] of Object.entries(links)) if (url !== null && !LINK.test(url)) out.push(`prices.json: the link for ${cents} must be a Stripe Payment Link, or null.`);
  const urls = [...Object.values(links), ...prices.passes.map((p) => p.checkoutUrl)].filter(Boolean);
  if (new Set(urls).size < urls.length) out.push("prices.json: two prices use the same Payment Link, so one would sell at the other's price.");
  for (const p of prices.passes) {
    const bad = (t) => out.push(`prices.json, pass ${p.slug}: ${t}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug || "")) bad("the slug must be lower-case words with hyphens.");
    if (!p.title || !p.books) bad('it needs a "title" and "books" (the name of the set).');
    if (!Number.isInteger(p.price) || p.price <= 0) bad("the price must be in cents.");
    if (!Number.isInteger(p.months) || p.months <= 0) bad('"months" must be a whole number.');
    if (!paths.includes(p.path)) bad('"path" must be a reading path: its page sells the pass.');
    if (p.checkoutUrl && !LINK.test(p.checkoutUrl)) bad("checkoutUrl must be a Stripe Payment Link, or null.");
  }
  let dated = prices.passes.some((p) => p.checkoutUrl);
  for (const b of books) {
    const bad = (t) => out.push(`${b.slug}: ${t}`);
    if (b.pass !== undefined) {
      if (!prices.passes.some((p) => p.slug === b.pass)) bad(`"pass" is ${JSON.stringify(b.pass)}, which isn't in prices.json.`);
      if (!(b.price > 0)) bad("a free book needs no pass.");
      if (isOutside(b) || b.rights) bad("a pass holds only our own books that are sold everywhere.");
    }
    if (isOutside(b) || !(b.price > 0)) continue;
    if (!links[b.price]) bad(`prices.json has no Payment Link for ${b.price} cents.`);
    else if (b.checkoutUrl !== links[b.price]) bad(`checkoutUrl must be the ${b.price}-cent link in prices.json, or the book sells at another price.`);
    if (otherPrice(b)) {
      dated = true;
      if (!isOurs(b)) bad('set "copyright" to the name of who holds it. Only public-domain books, at $0.99, go without.');
    }
    if (!isOurs(b)) continue;
    if (!Array.isArray(b.preview) || !b.preview.length) bad("it needs a preview list.");
    if (!has(b.slug)) bad(`store/outside/${b.slug}.json (a copy of its book.json) is missing.`);
    if (isPublic(b.slug)) bad(`books/${b.slug}/ is in this public repository, where anyone can read it free. A book under copyright must stay in the private one.`);
  }
  if (dated && !DATE.test(prices.termsEffective || "")) out.push('prices.json: set "termsEffective" to the day the first of these goes on sale, like "January 8, 2027".');
  return out;
}
