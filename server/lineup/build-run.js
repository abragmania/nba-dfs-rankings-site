// One optimizer build in a worker thread, so a heavy GPP search never blocks the server (Adam, 11-02: "extend the time
// limits so it doesn't cut it off while it's thinking"). The worker posts each finished lineup as it goes; the server keeps
// them on the job, so a Stop or the safety ceiling ends the thread and answers with the finished lineups only. A lineup still
// being searched at that moment never reached the job, so it is dropped, never returned partly built.
import { Worker } from "../../site/shim/worker-threads.js?v=dda6e0ce46cf";
import { warn } from "../../site/shim/log.js?v=dda6e0ce46cf";
import { readExposure, limitMisses } from "./exposure.js?v=dda6e0ce46cf";
import { DEFAULT_COUNT } from "../../slots.js?v=dda6e0ce46cf";
import { NO_STEP_LIMIT, logicReport, ruleMisses } from "./optimize.js?v=dda6e0ce46cf";

/** The one hard limit on a build: a safety net for a search that would never end, not a limit a real build should meet. */
export const OPTIMIZE_CEILING_MS = 10 * 60 * 1000;
/** The step limit the app's server names on every build: none. A Cash build's only limit is then the clock above, so no lineup stops
 *  short while there is still time. A GPP build reads it as "no limit named" and runs its own fast budget (fast-search.js), so a
 *  GPP lineup can come back not proven best. A direct caller of optimize() naming no limit gets its default in Cash. */
export const APP_MAX_STEPS = NO_STEP_LIMIT;
// Browsers and Node's fetch can give up on a request whose answer has not started after about five minutes. A long build
// starts its 200 once the search is under way (every refusal has been sent by then) and keeps it alive with spaces, which
// JSON allows before the body. A quick build never reaches this and answers as one piece.
export const ANSWER_START_MS = 60_000;
export const ANSWER_KEEPALIVE_MS = 30_000;

// workerData.fn: the module's export to run, optimize unless named (the cash ranks' near-optimal lineups run lineup/near-optimal.js nearOptimal in this same worker: runInWorker below).
// { ready: true, at } is posted once the module is loaded and the run begins, and the answer carries `at` too: the worker's own moments (epoch ms), so the build's timing line splits worker start,
// search and the server's own wait to take the answer even while the server's thread is busy. The site's stand-in worker (site-src/opt-worker.js) sends neither.
const WORKER_SRC = `const { parentPort, workerData } = require("node:worker_threads");
const at = () => performance.timeOrigin + performance.now();
const failed = (e) => parentPort.postMessage({ ok: false, message: String((e && e.message) || e), at: at() });
import(workerData.url).then((m) => { parentPort.postMessage({ ready: true, at: at() }); const result = m[workerData.fn || "optimize"]({ ...workerData.args, onProgress: (progress) => parentPort.postMessage({ progress }) }); parentPort.postMessage({ ok: true, result, at: at() }); }, failed).catch(failed);`;
// The warm worker's source (createWarmWorker): the same run as WORKER_SRC, once per message { url, fn, args }, so the thread and its loaded optimizer are kept between builds.
const WARM_SRC = `const { parentPort } = require("node:worker_threads");
const at = () => performance.timeOrigin + performance.now();
parentPort.on("message", ({ url, fn, args }) => {
  const failed = (e) => parentPort.postMessage({ ok: false, message: String((e && e.message) || e), at: at() });
  import(url).then((m) => { parentPort.postMessage({ ready: true, at: at() }); const result = m[fn || "optimize"]({ ...args, onProgress: (progress) => parentPort.postMessage({ progress }) }); parentPort.postMessage({ ok: true, result, at: at() }); }, failed).catch(failed);
});`;

/**
 * One optimizer worker kept warm for the app's builds (the lead's optimizer speed job, 12-14: a fresh worker per build cost about 0.2 s of every build). take() hands the idle worker to one build
 * (null while another build holds it: that build then starts its own, as before); give() takes it back after a build it answered; drop() is told of a worker the build ended (Stop, the ceiling, a
 * dropped request, a crash or a failed search: ended, never reused) and starts a replacement, so the next build finds one warm. A worker that dies while idle is forgotten and the next take() starts
 * one. A failed build is never retried here: it fails with its reason, as before. make: the thread's constructor (tests). The app's server makes one (server.js); the tests and the site run without.
 */
export function createWarmWorker({ make = () => new Worker(WARM_SRC, { eval: true }) } = {}) {
  let idle = null,
    busy = null,
    closed = false;
  const counts = { started: 0, reused: 0 };
  const spawn = () => {
    if (closed) return null;
    const w = make();
    counts.started++;
    w.on("error", () => {
      if (idle === w) idle = null;
    }); // an idle worker's fault: forgotten (a build's own handlers say a running one's)
    w.on("exit", () => {
      if (idle === w) idle = null;
      if (busy === w) busy = null;
    });
    return w;
  };
  return {
    warm() {
      if (!idle && !busy) {
        idle = spawn();
        idle?.unref?.();
      }
    },
    take() {
      if (busy || closed) return null;
      const w = idle ?? spawn();
      if (idle) counts.reused++;
      idle = null;
      busy = w;
      w?.ref?.();
      return w;
    },
    give(w) {
      if (busy !== w) return;
      busy = null;
      if (closed) {
        w.terminate();
        return;
      }
      idle = w;
      w.unref?.();
    },
    drop(w) {
      if (busy === w) busy = null;
      if (idle === w) idle = null;
      if (!closed && !idle && !busy) {
        try {
          idle = spawn();
          idle?.unref?.();
        } catch (e) {
          idle = null;
          warn("the warm optimizer worker could not be replaced; the next build starts its own", {
            message: e?.message,
          });
        }
      }
    },
    close() {
      closed = true;
      const w = idle;
      idle = null;
      return w ? w.terminate() : Promise.resolve();
    },
    counts: () => ({ ...counts }),
  };
}

/** A new build's job: what the progress and stop routes read while it runs. */
export const newJob = (slate) => ({ slate, done: 0, of: null, skipped: [], lineups: [], started: false, stop: null });

/** The sentence for a build that ended early; `reason` is "stopped", "failed" or "ceiling" (Standard D16: an amber notice, never red). */
export function partialNote(reason, done, of, ceilingMs = OPTIMIZE_CEILING_MS) {
  const finished =
    done === 0
      ? `0 of ${of} lineups were finished.`
      : done === 1
        ? `1 of ${of} lineups was finished and is here.`
        : `${done} of ${of} lineups were finished and are here.`;
  if (reason === "stopped") return `Stopped: ${finished}`;
  if (reason === "failed")
    return `Failed: ${done} of ${of} lineups built; ${of - done} missing because the optimizer failed.`;
  const minutes = Math.round(ceilingMs / 60000);
  const limit = minutes >= 1 ? `${minutes} minute` : `${Math.round(ceilingMs / 1000)} second`;
  return `This build reached its ${limit} limit. ${finished} Fewer lineups or looser settings take less time.`;
}

/** The answer for a build that ended early: an optimize() result holding the finished lineups, with the sentence, then what those
 *  lineups do to any Min % and Max % (B10). args: the build's { mode, settings, players }. A GPP build finishes its lineups in no
 *  order, so they come back best real projection first, with how many are not proven; under variance none is, by design. */
export function partialResult(reason, job, asked, ceilingMs, args = {}) {
  const of = job.of ?? asked,
    done = job.lineups.length,
    gpp = args.mode === "GPP";
  // Under his raises and cuts a lineup's adjusted total is what the build chose it on (optimize.js finishFast sorts the same way).
  const lineups = gpp
    ? [...job.lineups].sort((a, b) => (b.adjusted ?? b.projection) - (a.adjusted ?? a.projection))
    : job.lineups;
  const open = gpp && !(args.settings?.variancePct > 0) ? job.lineups.filter((l) => !l.proven).length : 0;
  const openNote = open ? `${open} of ${done} lineups are the best found, not proven best.` : "";
  const logic = job.logic ? logicReport(job.logic, lineups) : null; // his logic rules on the lineups that finished
  const missed = logic ? ruleMisses(job.logic, logic, done) : ""; // and what those lineups are short of his shared rules and limits over the build
  const base = {
    lineups,
    skipped: job.skipped,
    note: [openNote, missed].filter(Boolean).join(" ") || null,
    error: null,
    ...(logic ? { logic } : {}),
  };
  if (done >= of) return base; // the last lineup had just come in: the batch is whole
  const exposure = readExposure(args.settings?.exposure).exposure ?? {};
  const name = (id) => (args.players ?? []).find((p) => p.dk_id === id)?.name ?? id;
  const note = [
    partialNote(reason, done, of, ceilingMs),
    openNote,
    limitMisses(exposure, of, job.lineups, name),
    missed,
  ]
    .filter(Boolean)
    .join(" ");
  return { ...base, note, partial: { reason, done, of, missing: of - done } };
}

/**
 * Runs optimize(args) from the module at `url` in a worker. Resolves { result } (a finished run, or the finished lineups after
 * job.stop() or the ceiling) or { cancelled: true } when the browser dropped the request; rejects when the search throws.
 * `onEnd` runs once the worker has been told to stop, whatever the outcome. `setTimer` is setTimeout unless a test replaces it. pool: the app's warm worker (createWarmWorker), or null for a
 * thread of this build's own; a warm worker that answered is given back, one ended any other way is never reused (the pool starts a replacement). job.timing: { warm, posted_ms, ready_ms,
 * answered_ms (the worker's own moments), received_ms (when this thread took the answer) } on this thread's performance.now() clock, null when not reached, for the build's timing line.
 */
export function runOptimize({ url, args, job, timeoutMs, gone, onEnd, setTimer = setTimeout, pool = null }) {
  return new Promise((resolve, reject) => {
    if (gone.aborted) {
      onEnd();
      return resolve({ cancelled: true });
    }
    let worker,
      warm = false;
    try {
      worker = pool?.take() ?? null;
      warm = worker !== null;
      if (warm) worker.postMessage({ url, args });
      else worker = new Worker(WORKER_SRC, { eval: true, workerData: { url, args } });
    } catch (e) {
      if (warm) {
        worker.terminate();
        pool.drop(worker);
      }
      onEnd(); // no thread ever ran, so the slot frees now
      return reject(e);
    }
    job.timing = { warm, posted_ms: performance.now(), ready_ms: null, answered_ms: null, received_ms: null };
    let settled = false;
    const handlers = []; // [event, listener]: taken off a warm worker before it goes back to the pool
    // Ends this build's hold on the thread: a warm worker that answered its search goes back to the pool; any other thread is ended (and a warm one replaced).
    const release = (keep) => {
      for (const [ev, fn] of handlers) worker.off?.(ev, fn); // the site's stand-in Worker has no off(); its thread is ended below
      if (warm && keep) {
        pool.give(worker);
        return Promise.resolve();
      }
      const ended = worker.terminate();
      if (warm) pool.drop(worker);
      return ended;
    };
    // A worker that answered has finished its search, so the slot frees at once; one stopped mid-search (dropped request,
    // crash) frees it only once the thread has actually ended.
    const finish = (fn, v, answered = false, ok = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      gone.removeEventListener("abort", onGone);
      const ended = release(answered && ok);
      if (answered) onEnd();
      else ended.then(onEnd, onEnd);
      fn(v);
    };
    // Stop and the ceiling answer only after the thread has ended, so the next Build finds the slot free, never a 409.
    const endEarly = (reason) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      gone.removeEventListener("abort", onGone);
      const answer = () => {
        onEnd();
        resolve({ result: partialResult(reason, job, args.settings?.count ?? DEFAULT_COUNT, timeoutMs, args) });
      };
      release(false).then(answer, answer);
    };
    job.stop = () => endEarly("stopped");
    const timer = setTimer(() => endEarly("ceiling"), timeoutMs);
    const onGone = () => finish(resolve, { cancelled: true });
    gone.addEventListener("abort", onGone);
    const onProgress = (p) => {
      if (settled) return; // arrived after the end: the answer is already fixed
      job.started = true;
      job.of = p.of;
      job.done = p.done;
      if (p.skipped) job.skipped = p.skipped;
      if (p.logic) job.logic = p.logic;
      if (p.lineup) job.lineups.push(p.lineup);
    };
    handlers.push(
      [
        "message",
        (m) => {
          if (m.progress) return onProgress(m.progress);
          const took = performance.now(),
            atWorker = Number.isFinite(m.at) ? m.at - performance.timeOrigin : took; // the worker's moment on this thread's clock; the moment taken when it sent none
          if (m.ready) {
            job.timing.ready_ms = atWorker;
            return undefined;
          }
          Object.assign(job.timing, { answered_ms: atWorker, received_ms: took });
          return m.ok ? finish(resolve, { result: m.result }, true, true) : finish(reject, new Error(m.message), true);
        },
      ],
      ["error", (e) => finish(reject, e)],
      ["exit", (code) => finish(reject, new Error(`The optimizer stopped without an answer (exit ${code}).`))],
    );
    for (const [ev, fn] of handlers) worker.on(ev, fn);
  });
}

/**
 * Runs one named export of the module at `url` on `args` in the optimizer's worker (WORKER_SRC, fn), outside the Build's job and slot: the cash ranks' near-optimal lineups (lineup/cash-share-route.js).
 * Resolves { result } or { cancelled: true } (gone aborted, or stop() called); rejects when the run throws or passes timeoutMs. Returns { done (the promise), stop() }. pool: a warm worker of the
 * caller's own (createWarmWorker), or null for a thread of this run's own, which a run also starts when the warm one is busy; a warm worker that answered is given back, one that was stopped, failed or
 * passed its limit is ended and replaced, never reused. onProgress: called with each progress the run posts, until it ends.
 */
export function runInWorker({
  url,
  fn,
  args,
  timeoutMs,
  gone = null,
  setTimer = setTimeout,
  pool = null,
  onProgress = null,
}) {
  let stop = () => {};
  const done = new Promise((resolve, reject) => {
    if (gone?.aborted) return resolve({ cancelled: true });
    let worker = null,
      warm = false;
    const endThread = () => {
      worker.terminate();
      if (warm) pool.drop(worker);
    };
    try {
      worker = pool?.take() ?? null;
      warm = worker !== null;
      if (warm) worker.postMessage({ url, fn, args });
      else worker = new Worker(WORKER_SRC, { eval: true, workerData: { url, fn, args } });
    } catch (e) {
      if (worker) endThread();
      return reject(e);
    }
    let settled = false;
    const finish = (settle, v, answered = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      gone?.removeEventListener("abort", onGone);
      if (warm) for (const [event, listener] of listeners) worker.off(event, listener);
      if (warm && answered) pool.give(worker);
      else endThread();
      settle(v);
    };
    const timer = setTimer(
      () => finish(reject, new Error(`it ran past its ${Math.round(timeoutMs / 1000)} second limit`)),
      timeoutMs,
    );
    const onGone = () => finish(resolve, { cancelled: true });
    stop = onGone;
    gone?.addEventListener("abort", onGone);
    const listeners = [
      [
        "message",
        (m) => {
          if (m.progress && !settled) onProgress?.(m.progress);
          if (m.progress || m.ready) return;
          if (m.ok) finish(resolve, { result: m.result }, true);
          else finish(reject, new Error(m.message));
        },
      ],
      ["error", (e) => finish(reject, e)],
      ["exit", (code) => finish(reject, new Error(`the worker stopped without an answer (exit ${code})`))],
    ];
    for (const [event, listener] of listeners) worker.on(event, listener);
  });
  return { done, stop: () => stop() };
}

/** Starts a long build's 200 and keeps it alive (see ANSWER_START_MS); returns the function that ends the keepalive. */
export function keepAnswerOpen({ res, job, afterMs, everyMs, setTimer = setTimeout }) {
  let timer = null,
    ended = false;
  const tick = () => {
    if (ended) return;
    if (job.started) {
      if (!res.headersSent)
        res.writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "x-content-type-options": "nosniff",
          "cache-control": "no-store",
        });
      res.write(" ");
    }
    timer = setTimer(tick, everyMs);
  };
  timer = setTimer(tick, afterMs);
  return () => {
    ended = true;
    clearTimeout(timer);
  };
}
