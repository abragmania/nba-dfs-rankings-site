// When the open page looks for new numbers (Adam 3:27 PM 12-16: what the Cash ranks say goes stale quickly leading up to lock): once a minute, and every 15 seconds from an hour before the slate's first
// tip to its last tip. One timer for the whole board. It looks at the clock every few seconds and runs the check when one is due by the time itself, so a computer that slept, or a browser that held a
// hidden tab's timers back, checks within seconds of waking; a tab he comes back to checks at once. The times are pure and tested in node; createCheckClock takes the page as arguments.
import { tipMs, slateRefMs } from "./board-util.js";
import { CHECK_MS } from "./slate-refresh.js";

/** Between checks from NEAR_FROM_MS before the first tip to the last tip. */
export const CHECK_NEAR_MS = 15_000;
export const NEAR_FROM_MS = 60 * 60_000;
/** How often the timer looks at the clock. */
export const LOOK_MS = 5_000;

/** A slate's first and last tip: { first, last } in ms, null each when no game has a readable one. name: the slate's, which settles the year. Pure. */
export function tipSpan(name, games) {
  const ref = slateRefMs(name) ?? Date.now(),
    tips = (games ?? []).map((g) => tipMs(g?.tip, ref)).filter(Number.isFinite);
  return tips.length ? { first: Math.min(...tips), last: Math.max(...tips) } : { first: null, last: null };
}

/** How long between two checks at nowMs. Pure. */
export const checkEvery = (nowMs, { first, last }) =>
  first !== null && nowMs >= first - NEAR_FROM_MS && nowMs <= last ? CHECK_NEAR_MS : CHECK_MS;

/**
 * The timer. check(): one look for new numbers (board-sync.js checkAll, which never rejects and joins one already out); span() -> tipSpan of the slate on show; doc and win: the page.
 * Returns { look } for the tests.
 */
export function createCheckClock({ check, span, doc, win, now = Date.now, setTimer = setInterval }) {
  let last = now(); // the slate was read as this starts
  const run = () => {
    last = now();
    check();
  };
  const look = () => {
    if (now() - last >= checkEvery(now(), span()) - 500) run(); // half a second's grace: a timer a moment early must not cost a whole look
  };
  const back = () => {
    if (doc.visibilityState !== "hidden" && now() - last > 1000) run();
  };
  doc.addEventListener("visibilitychange", back);
  win.addEventListener("pageshow", back); // a page the browser had put away whole and brought back
  setTimer(look, LOOK_MS);
  return { look };
}
