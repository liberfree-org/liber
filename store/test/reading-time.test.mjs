// House rule (Charlie): no reading-time estimates anywhere on Bookstream.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const AMOUNT = String.raw`(?:[\d½¼¾.,–-]+|an?|one|two|three|four|five|six|seven|eight|nine|ten|half an|a few)`;
const TIME = String.raw`${AMOUNT}[\s-]*(?:hours?|hrs?|minutes?|mins?)`;
const ESTIMATE = new RegExp([
  String.raw`^about ${TIME}\b`,
  String.raw`\b${TIME}[\s-]+(?:to |of )?read(?:ing)?\b`,
  String.raw`\b(?:read|finish)\b[^.]{0,20}\bin (?:about |under )?${TIME}\b`,
  String.raw`\beach under ${TIME}\b`,
  String.raw`\bwords a minute\b`,
  String.raw`\breading time\b`,
].join("|"), "i");

function* strings(value, at) {
  if (typeof value === "string") yield [at, value];
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) yield* strings(v, `${at}.${v?.slug || k}`);
}

test("the check knows an estimate from an ordinary hour", () => {
  for (const s of ["About 7½ hours. Two clever people.", "It takes an hour to read.", "stories you can read in a few minutes each", "A 5-minute read", "Times assume 275 words a minute."]) assert.match(s, ESTIMATE);
  for (const s of ["How to Live on 24 Hours a Day", "flew to Paris in 33½ hours", "Ten minutes in Settings makes every later chat better"]) assert.doesNotMatch(s, ESTIMATE);
});

for (const file of ["paths", "catalog", "notes", "descriptions", "upcoming", "series"]) {
  test(`no reading-time estimates in ${file}.json`, () => {
    const data = JSON.parse(readFileSync(new URL(`../${file}.json`, import.meta.url), "utf8"));
    assert.deepEqual([...strings(data, file)].filter(([, s]) => ESTIMATE.test(s)), []);
  });
}
