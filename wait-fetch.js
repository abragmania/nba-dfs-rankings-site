// A page opened while the app restarts (down a few seconds, then slow to answer) used to show "Failed to fetch" and stay dead. A read that asks for it (opts.wait) is tried again
// by itself until it reaches the server, for at most WAIT_LIMIT_MS, and only when no HTTP answer came (fetch rejected with a network error). An answer of any HTTP status is never tried again.
// A save of his that meets the same moment (on 12-16 one did, and the page said his change had not reached the board) is sent again by itself for a few seconds, quietly, before anything is said:
// only on the routes below, where a save that did land and is sent once more leaves the same thing saved. Every other write fails at once. Pure: the fetch, the clock and the sleep are passed in.
export const WAIT_LIMIT_MS = 45000;
export const WAIT_STEP_MS = 1500;
/** How long after its first failure a save goes on being sent: the port is empty for about 0.3 s in a planned restart, a few seconds in a plain one. */
export const RESEND_LIMIT_MS = 6000;
export const RESEND_STEP_MS = 250;
/** Late Optimize's marks: their own wait ends at 4 s (late-keep.js) and a newer save may go then, which an older one must not land after. */
export const MARKS_RESEND_LIMIT_MS = 3000;

/** What the waiting line says (one copy for every tab). */
export const WAIT_LINE = "The app is restarting, this loads by itself.";

// Safe to send twice. The whole state, or one man's or one spot's: overrides, minutes, what-ifs, late marks, builds (by id), names, deletes by id. Checked against what it was made on (base, seen, basis,
// expect), so a repeat is refused and the page reads again: picks, NO, working lineup, scenarios, the Console's send, role marks, Assign in order. A saved lineup is never stored twice (store.js addLineups).
// Not here: late swap's actions (an undo sent twice would undo two), the salary upload, Pull now, a build.
const RESENT = [
  /^\/api\/slate\/[^/]+\/(picks|no|working|overrides|lineups|spots|builds|opt-settings|rule-sets|late-marks|scenarios|console\/apply)$/,
  /^\/api\/slate\/[^/]+\/whatifs(\/arm|\/delete)?$/,
  /^\/api\/minutes\/[^/]+\/team\/[A-Z]{2,4}$/,
];

const isRead = (opts) => !opts?.method || String(opts.method).toUpperCase() === "GET";
// fetch rejects with a TypeError when nothing answered; an abort is a DOMException and is the caller's own doing
const neverReached = (e) => e instanceof TypeError;

/** How long this request is sent again for, 0 for not at all. opts.resend: a read that a save of his is waiting on (what it goes on is read first). */
function resendLimit(url, opts) {
  if (isRead(opts)) return opts?.resend ? RESEND_LIMIT_MS : 0;
  if (String(opts.method).toUpperCase() !== "POST" || !RESENT.some((re) => re.test(url))) return 0;
  return url.endsWith("/late-marks") ? MARKS_RESEND_LIMIT_MS : RESEND_LIMIT_MS;
}

/** fetchFn(url, init), again every RESEND_STEP_MS while nothing answers, until limitMs after the first failure; then that last error. */
async function fetchAgain(fetchFn, url, init, limitMs, { now, sleep }) {
  let failedAt = null;
  for (;;) {
    try {
      return await fetchFn(url, init);
    } catch (e) {
      failedAt ??= now();
      if (!neverReached(e) || now() - failedAt >= limitMs) throw e;
      await sleep(RESEND_STEP_MS);
    }
  }
}

/**
 * fetchFn(url, opts) as fetch does, except that opts.wait = { current() -> whether the caller still wants the answer, say() -> called once when the first try found the app unreachable }
 * makes a GET wait for the app, and a save on a RESENT route (or a GET with opts.resend) goes again for a few seconds. Neither `wait` nor `resend` is sent to fetch. deps: { now, sleep(ms), limitMs,
 * stepMs, off (true on the public site, whose reads and saves are its own and never wait) }. Gives up with the last network error when `current()` turns false or the limit passes.
 */
export async function fetchWhenUp(fetchFn, url, opts, deps = {}) {
  const {
    now = () => Date.now(),
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    limitMs = WAIT_LIMIT_MS,
    stepMs = WAIT_STEP_MS,
    off = false,
  } = deps;
  const again = off ? 0 : resendLimit(url, opts);
  if (!opts?.wait && !opts?.resend)
    return again ? fetchAgain(fetchFn, url, opts, again, { now, sleep }) : fetchFn(url, opts);
  const { wait, resend: _, ...init } = opts;
  if (again) return fetchAgain(fetchFn, url, init, again, { now, sleep });
  if (off || !wait || !isRead(init)) return fetchFn(url, init);
  const began = now();
  let said = false;
  for (;;) {
    try {
      return await fetchFn(url, init);
    } catch (e) {
      if (!neverReached(e) || !wait.current() || now() - began >= limitMs) throw e;
      if (!said) {
        said = true;
        wait.say?.();
      }
      await sleep(stepMs);
      if (!wait.current()) throw e;
    }
  }
}
