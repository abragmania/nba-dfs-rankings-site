// The time line of the Cash ranks' live lineup (Adam 3:27 PM 12-16): one clock, the moment the lineup on show was last worked out or confirmed (a press, a check, a Re-run), and how long ago that was;
// under it, apart, the age of the news, since a fresh lineup on old news is not current. Each turns amber when it is older than it should be. Pure; cash-view.js writes the words on the page once a second.
import { etClock } from "./pull-now.js?v=e6df9413eb7c";
import { ageWords } from "./pull-now-fresh.js?v=e6df9413eb7c";
import { checkEvery } from "./check-clock.js?v=e6df9413eb7c";

/** The lineup is late once three checks in a row have not come (45 seconds; a page out of view checks less often, and at once when he looks at it again). */
export const CHECKS_MISSED = 3;
// The news limits, each two reads missed and a minute over for the read itself. The app reads every 5 minutes from 2 hours before the first tip to the last tip (server/pullnow/lineup-sync.js) and every 15
// minutes from 10 AM to 11 PM Eastern (tools/board_day.mjs lightCheckDue). A read that changes nothing reaches the public site at least every half hour (server/slate/news-stamp.js NEWS_PUSH_MS).
const NEWS_NEAR_FROM_MS = 2 * 3_600_000;
export const NEWS_LATE = Object.freeze({ near: 11 * 60_000, day: 31 * 60_000, site: 45 * 60_000 });
const DAY_FROM_H = 10,
  DAY_UNTIL_H = 23;

const etHour = (ms) =>
  Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(
      new Date(ms),
    ),
  );
/** How old the news may be at nowMs before it is late; Infinity when no read is due (the night's games have all started, or it is the middle of the night). span: the slate's tips. Pure. */
export function newsLimit(nowMs, { first, last }, site = false) {
  if (last !== null && nowMs > last) return Infinity;
  const near = first !== null && nowMs >= first - NEWS_NEAR_FROM_MS,
    h = etHour(nowMs);
  if (!near && (h < DAY_FROM_H || h >= DAY_UNTIL_H)) return Infinity;
  return site ? NEWS_LATE.site : near ? NEWS_LATE.near : NEWS_LATE.day;
}

/** "just now", "40 sec ago", then minutes and hours. Pure. */
export const agoWords = (ms) =>
  ms < 3_000 ? "just now" : ms < 60_000 ? `${Math.floor(ms / 1000)} sec ago` : ageWords(ms);
const clock = (ms) => etClock(ms).replace(/ ET$/, "");

/** The panel's sentence when a check, a Re-run or a press got no answer, so the lineup on show is an older one: "Could not reach the app. This is the 4:18 PM lineup." why: the failure's own words, never
 *  shown for an app out of reach; asOfMs: that lineup's moment, null with none on show. Pure. */
export function keptWords(why, asOfMs) {
  const said = OUT_OF_REACH.test(why ?? "")
    ? "Could not reach the app."
    : `The lineup could not be checked: ${String(why ?? "no reason given").replace(/\.$/, "")}.`;
  return asOfMs === null ? said : `${said} This is the ${clock(asOfMs)} lineup.`;
}
/** What each browser says when nothing answered. */
export const OUT_OF_REACH = /failed to fetch|networkerror|load failed|fetch failed|could not be reached/i;

/**
 * The two lines. s: { nowMs, span (the slate's tips), asOfMs (when the lineup on show was last worked out or confirmed; null before the first), working (a newer one is on its way), failed (the last check
 * failed: the panel's sentence says so, keptWords), waiting (new numbers are held back while he builds or types), nothingNew (a Re-run has just found the same), newsMs (null when not known), site }.
 * Returns { now: { text, late }, news: { text, late } }. Pure.
 */
export function timeWords({
  nowMs,
  span,
  asOfMs = null,
  working = false,
  failed = false,
  waiting = false,
  nothingNew = false,
  newsMs = null,
  site = false,
}) {
  const age = asOfMs === null ? null : Math.max(0, nowMs - asOfMs),
    late = failed || waiting || (age !== null && age > CHECKS_MISSED * checkEvery()),
    tail = waiting ? "new numbers waiting" : nothingNew ? "nothing changed" : null;
  const now = [
    age === null ? "Not worked out yet" : `Lineup as of ${clock(asOfMs)}`, // names the lineup: the header's age is the numbers', not this
    age === null ? null : agoWords(age),
    tail,
  ]
    .filter(Boolean)
    .join(" · ");
  const old = newsMs === null ? null : Math.max(0, nowMs - newsMs);
  return {
    now: { text: now, late },
    news:
      old === null
        ? { text: "When the news was read is not known", late: true }
        : { text: `News read ${clock(newsMs)} · ${agoWords(old)}`, late: old > newsLimit(nowMs, span, site) },
  };
}
