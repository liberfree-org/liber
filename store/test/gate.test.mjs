// The libercheck gate in worker threads: it must report a bad book, and never pass a book it couldn't check.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gate } from "../gate.mjs";

const setup = (slugs) => {
  const root = mkdtempSync(join(tmpdir(), "gate-"));
  const dirs = { booksDir: join(root, "books"), idsDir: join(root, "ids"), dist: join(root, "dist") };
  for (const d of Object.values(dirs)) mkdirSync(d);
  for (const s of slugs) { mkdirSync(join(dirs.booksDir, s)); writeFileSync(join(dirs.booksDir, s, "book.json"), "{}"); }
  return dirs;
};

test("reports every bad book, in catalog order, and packs each one", async () => {
  const slugs = ["a", "b", "c", "d", "e"];
  const dirs = setup(slugs);
  const failed = await gate(slugs, dirs, 3);
  assert.deepEqual([...new Set(failed.map((t) => /books\/(\w)\b|dist\/(\w)\.liber/.exec(t)).map((m) => m[1] || m[2]))], slugs);
  for (const s of slugs) assert.ok(existsSync(join(dirs.dist, s + ".liber")));
});

test("a book that can't be packed stops the build", async () => {
  await assert.rejects(gate(["a", "missing"], setup(["a"]), 2), /missing/);
});
