// The page's look-only mode (Adam 6:37 PM 12-25): opened with ?look=1, as an automated look sweep opens it, the page reads only. Every request it makes carries the header X-Look: 1, so the
// server answers as usual and writes nothing (server/lib/look-mode.js); a request that would write (any method but GET or HEAD, or a beacon) is never sent: it fails at once in the page, and the
// timers that save by themselves do not start (LOOK, read where each starts). board.js imports this file first, so the wrapper is in place before any other code of the page runs.
// Without ?look=1 nothing here does anything.

/** Whether this page was opened look-only. */
export const LOOK = (() => {
  try {
    return new URLSearchParams(globalThis.location?.search ?? "").get("look") === "1";
  } catch {
    return false; // no location to read (a test's import): an ordinary page
  }
})();

/** Requests the page did not send in look mode, as "METHOD url", for whoever looks (the console says each one too). */
export const refusedInLook = [];

if (LOOK) {
  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init = {}) => {
    const req = input instanceof Request ? input : null;
    const method = String(init.method ?? req?.method ?? "GET").toUpperCase();
    const url = req ? req.url : String(input);
    if (method !== "GET" && method !== "HEAD") {
      refusedInLook.push(`${method} ${url}`);
      console.warn(`look-only page: ${method} ${url} was not sent`);
      return Promise.reject(new Error(`look-only page: a ${method} is never sent`)); // not a TypeError: wait-fetch.js would read that as an app not yet up and send it again
    }
    const headers = new Headers(init.headers ?? req?.headers ?? undefined);
    headers.set("X-Look", "1");
    return realFetch(input, { ...init, headers });
  };
  if (globalThis.navigator?.sendBeacon)
    globalThis.navigator.sendBeacon = (url) => {
      refusedInLook.push(`BEACON ${url}`);
      console.warn(`look-only page: a beacon to ${url} was not sent`);
      return false;
    };
}
