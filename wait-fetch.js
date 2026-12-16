// A page opened while the app restarts (down a few seconds, then slow to answer) used to show "Failed to fetch" and stay dead. A read that asks for it (opts.wait) is tried again
// by itself until it reaches the server, for at most WAIT_LIMIT_MS, and only when the request never reached the server (fetch rejected with a network error). An answer of any
// HTTP status is never tried again, and neither is a write: his saves are never repeated, a failed save is said as it always was. Pure: the fetch, the clock and the sleep are passed in.
export const WAIT_LIMIT_MS = 45000;
export const WAIT_STEP_MS = 1500;

/** What the waiting line says (one copy for every tab). */
export const WAIT_LINE = "The app is restarting, this loads by itself.";

const isRead = (opts) => !opts?.method || String(opts.method).toUpperCase() === "GET";
// fetch rejects with a TypeError when nothing answered; an abort is a DOMException and is the caller's own doing
const neverReached = (e) => e instanceof TypeError;

/**
 * fetchFn(url, opts) as fetch does, except that opts.wait = { current() -> whether the caller still wants the answer, say() -> called once when the first try found the app unreachable }
 * makes a GET wait for the app. `wait` is never sent to fetch. deps: { now, sleep(ms), limitMs, stepMs, off (true on the public site, whose reads are its own and never wait) }.
 * Gives up with the last network error when `current()` turns false or the limit passes.
 */
export async function fetchWhenUp(fetchFn, url, opts, deps = {}) {
  const {
    now = () => Date.now(),
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    limitMs = WAIT_LIMIT_MS,
    stepMs = WAIT_STEP_MS,
    off = false,
  } = deps;
  const wait = opts?.wait;
  if (!wait) return fetchFn(url, opts);
  const { wait: _, ...init } = opts;
  if (off || !isRead(init)) return fetchFn(url, init);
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
