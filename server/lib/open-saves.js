// How many of his saves the app is in the middle of, so a planned restart never ends it during one (on 12-16 at 6:34 PM one did, and the page said his change had not reached the board). The restart
// (tools/app_swap.mjs savesDone) asks POST /api/ending: the answer is the count, and the app is ended only on a zero. The app turns this on (server.js); the public site has no restart.
import { refuseNonJsonPost } from "./origin.js?v=cfa9f2fc1dde";

export const ENDING_PATH = "/api/ending";
/** How long after a zero the app takes no new save: the watcher ends it at once and gives up after 3 s. If the app is still here then, it takes saves again. */
export const ENDING_HOLD_MS = 5000;

const WRITES = new Set(["POST", "PUT", "DELETE"]);
// Writes that keep nothing of his: a build and its stop, the cash ranks' search, a pull (its own process), a closed player card. A build or a pull can run for minutes and must not hold a restart.
// Every other write counts, so a save route added later is counted without being named here.
const NOT_SAVES = [/^\/api\/slate\/[^/]+\/(optimize(\/stop)?|cash-share)$/, /^\/api\/(pull-now|player-usage|ending)$/];

/** Whether a request is a save of his that a restart waits for. Pure. */
export const isSave = (method, pathname) =>
  WRITES.has(method) && pathname.startsWith("/api/") && !NOT_SAVES.some((re) => re.test(pathname));

/** How long the answer waits for the last save to end: while he clicks on, each save starts as the one before it ends, and a count read now and then never meets the moment between two. */
export const ZERO_WAIT_MS = 2000;

/** The app's count: { watch(req, res, handle) runs a request's handler, counted when it is a save; answerEnding(req, res, { send, fail }) the route above }. */
export function createOpenSaves({ now = Date.now, holdMs = ENDING_HOLD_MS, waitMs = ZERO_WAIT_MS } = {}) {
  let open = 0,
    endingUntil = 0;
  const asking = new Set(); // the answers waiting for a zero, each called at that moment, before another save can be read
  const ended = () => {
    open--;
    if (open === 0) for (const answer of [...asking]) answer();
  };
  return {
    async watch(req, res, handle) {
      if (!isSave(req.method, String(req.url).split("?")[0])) return handle();
      if (now() < endingUntil) return req.socket.destroy(); // nothing of it is read or written: the page sees no answer and sends it again, to the new app (board/wait-fetch.js)
      open++;
      const answered = new Promise((done) => res.once("close", done)); // sent whole, or the page is gone
      try {
        return await handle(); // with a page that has gone away, the write still has to end
      } finally {
        answered.then(() => setImmediate(ended)); // the change log writes its line on the turn after the answer (slate/change-log-hook.js)
      }
    },
    answerEnding(req, res, { send, fail }) {
      if (req.method !== "POST") return fail(res, 405, "METHOD", "POST only.");
      const refused = refuseNonJsonPost(req.headers, "Send it as application/json.");
      if (refused) return fail(res, refused.status, refused.code, refused.message);
      const drop = () => {
        clearTimeout(late);
        asking.delete(answer);
      };
      const answer = () => {
        drop();
        if (open === 0) endingUntil = now() + holdMs; // a save that came between this answer and the app's end would be cut off
        send(res, 200, { open });
      };
      const late = open === 0 ? null : setTimeout(answer, waitMs);
      if (open === 0) return answer();
      asking.add(answer);
      res.once("close", drop); // whoever asked is gone: nobody is about to end the app, so it goes on taking saves
    },
  };
}
