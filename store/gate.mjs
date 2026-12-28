// The libercheck gate for the store build: packs every book's .liber into dist/ and checks the folder and the packed
// file against the Liber spec. It is most of the "Publish books" run, so it uses every processor (worker threads).
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { join } from "node:path";
import { checkBook } from "../tools/libercheck/node.mjs";
import { formatText } from "../tools/libercheck/libercheck.mjs";
import { packTo } from "../tools/liber-pack.mjs";

/** Pack and check one book. Returns the text of each failed report. */
async function gateBook(slug, { booksDir, idsDir, dist }) {
  const liber = join(dist, slug + ".liber");
  packTo(join(booksDir, slug), liber);
  const { reports } = await checkBook(join(booksDir, slug), { liber, lock: join(idsDir, slug + ".ids.json") });
  return reports.filter((r) => r.status === "fail").map(formatText);
}

/** Pack and check every book. Returns the failed reports in the order of `slugs`; throws if a book can't be packed or checked. */
export async function gate(slugs, dirs, threads = availableParallelism()) {
  const out = new Array(slugs.length);
  let next = 0, done = 0;
  const workers = [];
  try {
    await Promise.all(Array.from({ length: Math.min(threads, slugs.length) }, () => new Promise((resolve, reject) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { gate: dirs } });
      workers.push(w);
      const give = () => (next < slugs.length ? w.postMessage({ i: next, slug: slugs[next++] }) : resolve());
      w.on("message", ({ i, failed, error }) => {
        if (error) return reject(new Error(error));
        out[i] = failed;
        done++;
        give();
      });
      w.on("error", reject);
      w.on("exit", (code) => reject(new Error(`a libercheck worker stopped early (code ${code})`)));
      give();
    })));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  if (done !== slugs.length) throw new Error(`libercheck checked ${done} of ${slugs.length} books`);
  return out.flat();
}

if (!isMainThread && workerData?.gate) {
  parentPort.on("message", async ({ i, slug }) => {
    try { parentPort.postMessage({ i, failed: await gateBook(slug, workerData.gate) }); }
    catch (e) { parentPort.postMessage({ i, error: `${slug}: ${e.stack || e}` }); }
  });
}
