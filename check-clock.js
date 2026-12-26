// When the open page looks for new numbers (Adam 3:27 PM 12-16: what the Cash ranks say goes stale quickly leading up to lock; and what he did on his other computer should show here soon): every 15
// seconds while the page is in view, all day, as one look is a few small reads; once a minute while it is not. One timer for the whole board. It looks at the clock every few seconds and runs the check when one is due by the time itself, so a computer that slept, or a browser that held a
// hidden tab's timers back, checks within seconds of waking; a tab he comes back to checks at once. The times are pure and tested in node; createCheckClock takes the page as arguments.
import { tipMs, slateRefMs } from "./board-util.js?v=9f95b61df855";
import { CHECK_MS } from "./slate-refresh.js?v=9f95b61df855";

/** Between checks of a page in view. */
export const CHECK_SEEN_MS = 15_000;
/** How often the timer looks at the clock. */
export const LOOK_MS = 5_000;

/** A slate's first and last tip: { first, last } in ms, null each when no game has a readable one. name: the slate's, which settles the year. Pure. */
export function tipSpan(name, games) {
  const ref = slateRefMs(name) ?? Date.now(),
    tips = (games ?? []).map((g) => tipMs(g?.tip, ref)).filter(Number.isFinite);
  return tips.length ? { first: Math.min(...tips), last: Math.max(...tips) } : { first: null, last: null };
}

/** How long between two checks, the page in view unless `hidden`. Pure. */
export const checkEvery = (hidden = false) => (hidden ? CHECK_MS : CHECK_SEEN_MS);

/**
 * The timer. check(): one look for new numbers (board-sync.js checkAll, which never rejects and joins one already out); doc and win: the page.
 * Returns { look } for the tests.
 */
export function createCheckClock({ check, doc, win, now = Date.now, setTimer = setInterval }) {
  let last = now(); // the slate was read as this starts
  const run = () => {
    last = now();
    check();
  };
  const look = () => {
    if (now() - last >= checkEvery(doc.visibilityState === "hidden") - 500) run(); // half a second's grace: a timer a moment early must not cost a whole look
  };
  const back = () => {
    if (doc.visibilityState !== "hidden" && now() - last > 1000) run();
  };
  doc.addEventListener("visibilitychange", back);
  win.addEventListener("pageshow", back); // a page the browser had put away whole and brought back
  setTimer(look, LOOK_MS);
  return { look };
}
