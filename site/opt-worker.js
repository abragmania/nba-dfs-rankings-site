// One optimizer build in a browser module worker, started by shim/worker-threads.js: the same search as the app's worker thread
// (server/lineup/build-run.js WORKER_SRC), the same messages back. The message names the export to run as the app's worker does (fn: optimize unless named; the cash ranks' near-optimal
// lineups run nearOptimal, Adam's question Q90 12-08; the Entries page's new lineups run runRolls).
import { optimize } from "../server/lineup/optimize.js?v=5b33ff6366c6";
import { nearOptimal } from "../server/lineup/near-optimal.js?v=5b33ff6366c6";
import { runRolls } from "../server/lateswap/draft.js?v=5b33ff6366c6";

const RUNS = { optimize, nearOptimal, runRolls };

self.onmessage = (event) => {
  try {
    const { fn, args } = event.data,
      run = RUNS[fn || "optimize"];
    if (!run) throw new Error(`The browser's optimizer worker has no "${fn}".`);
    self.postMessage({ ok: true, result: run({ ...args, onProgress: (progress) => self.postMessage({ progress }) }) });
  } catch (e) {
    self.postMessage({ ok: false, message: String(e?.message ?? e) });
  }
};
