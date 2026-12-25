// The Liber Award: turns books/award/winners.json into the winner on /award/, the list on /award/winners/ and a badge
// for each winner. tools/site/build.mjs calls this. Each winner also needs a share picture, books/award/<month>.png,
// made by tools/site/award-share.mjs. Licence: MIT, The Liber contributors.
import { readFileSync } from "node:fs";

export const AWARD = "The Liber Award";
export const WINNERS = JSON.parse(readFileSync(new URL("../../books/award/winners.json", import.meta.url), "utf8")).winners;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export const monthName = (m) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

const entry = (w, level) => `<article class="book" id="${w.month}">
<a href="${esc(w.read)}"><img src="${esc(w.cover)}" alt="${esc(w.title)} cover" width="120" height="180"></a>
<div>
<p class="when">${monthName(w.month)} · ${esc(w.kind)}</p>
<${level}>${esc(w.title)}</${level}>
<p class="by">${esc(w.author)}</p>
<p>${esc(w.why)}</p>
${w.disclosure ? `<p class="small">${esc(w.disclosure)}</p>\n` : ""}<p class="links"><a href="${esc(w.read)}">Read it</a> · <a href="/award/badge-${w.month}.svg" download>Badge</a></p>
</div>
</article>`;

export const awardParts = {
  "award/": { winner: entry(WINNERS[0], "h2") },
  "award/winners/": { winners: WINNERS.map((w) => entry(w, "h2")).join("\n") },
};
/** The picture a shared link shows, for the pages about the current winner. */
const picture = { src: `award/${WINNERS[0].month}.png`, alt: `${AWARD}, ${monthName(WINNERS[0].month)}: ${WINNERS[0].title}` };
export const awardShare = { "award/": picture, "award/winners/": picture };

export const badge = (w) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="72" viewBox="0 0 200 72" role="img" aria-label="${AWARD}, ${monthName(w.month)}: ${esc(w.kind)}">
  <title>${AWARD}, ${monthName(w.month)}: ${esc(w.kind)}</title>
  <rect x="1" y="1" width="198" height="70" rx="10" fill="#7a2e2a"/>
  <rect x="5" y="5" width="190" height="62" rx="7" fill="none" stroke="#e8c98f"/>
  <text x="100" y="21" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="9" letter-spacing="2" fill="#e8c98f">${esc(w.badge)}</text>
  <text x="100" y="43" text-anchor="middle" font-family="Iowan Old Style, Palatino, Georgia, serif" font-size="18" letter-spacing="2" fill="#fbf8f2">LIBER AWARD</text>
  <text x="100" y="60" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="9" letter-spacing="2" fill="#f3e6dc">${monthName(w.month).toUpperCase()}</text>
</svg>
`;
