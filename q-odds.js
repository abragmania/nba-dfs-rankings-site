// A Questionable man's odds of playing (Adam 1:13 PM 12-16): how often men tagged Questionable in the same spot have played this season, with the reason in one short line. The counts are measured
// (board/q-odds-data.js, made by tools/q_odds.mjs from the saved NBA reports and the stored box scores), never set by hand; a man the facts cannot place, or a group too small to say anything,
// shows that in words and no number. Shown only: no projection, score, rank or lineup reads it. Pure ES module but for createOddsClock's timer: the page, the Constellation tab and the record at
// lock all work it from the facts on his row (slate/q-facts.js) and the time now, so it turns with the clock and with each new report.
import { isNum } from "./figures.js";
import { etStamp } from "./board-util.js";
import { Q_ODDS } from "./q-odds-data.js";

const HOUR = 3600e3;
/** A tag put on less than this long before his tip is a new one: those men play less often. */
export const LATE_TAG_MS = 8 * HOUR;
/** Further than this from his tip the counts taken 6 hours out are read, else the ones taken 3 hours out (the middle of the two). */
export const FAR_MS = 4.5 * HOUR;
/** A group with fewer men than this says nothing. */
export const MIN_GROUP = 10;
/** Tags the counts leave out: they are roster moves, not a man who may be hurt. The measuring tool reads the same test. */
export const unmeasured = (reason) => /G League|Two-\s*Way|Trade/i.test(reason ?? "");

/**
 * The group a man falls in, the first that fits: "back" (missed his team's last 2 games or more), "b2b" (second night of a back-to-back), "late" (tagged under 8 hours before his tip), "other"
 * (tagged earlier; played the last game or missed only that one). { group } or { group: null, why } when a fact the test needs is missing: a later group is never given to a man an earlier one
 * could not be ruled out for. f: { missed, gap, played, b2b, tag_ms, tip_ms }. Pure.
 */
export function oddsGroup(f) {
  const no = (why) => ({ group: null, why });
  if (f.played === false) return no("he has not played this season");
  if (isNum(f.missed) && f.missed >= 2) return { group: "back" };
  if (!isNum(f.missed) || f.missed + (f.gap ?? 0) >= 2) return no("how many games he has missed is not known");
  if (f.b2b === true) return { group: "b2b" };
  if (f.b2b !== false) return no("whether his team played yesterday is not known");
  if (!isNum(f.tag_ms)) return no("no saved time for his tag");
  if (!isNum(f.tip_ms)) return no("his tip time is not known");
  return { group: f.tip_ms - f.tag_ms < LATE_TAG_MS ? "late" : "other" };
}

/** A reason as a few plain words: "Injury/Illness - Low Back Tightness" -> "low back tightness"; "Left Toe; Soreness" -> "left toe soreness"; the part before a slash or " - ". "" with none. Pure. */
export function reasonWords(reason) {
  const s = String(reason ?? "")
    .replace(/^\s*Injury\/Illness\s*-\s*/i, "")
    .replace(/\s*;\s*/g, " ")
    .split(/\s*\/\s*|\s+-\s+/)[0]
    .trim();
  return s.replace(/[A-Za-z]+/g, (w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase())); // MCL keeps its capitals
}

const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
const ET_WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
/** "tagged today", "tagged yesterday" or "tagged Mon", on Eastern days. */
function taggedWords(tagMs, nowMs) {
  const days = Math.round((Date.parse(ET_DAY.format(nowMs)) - Date.parse(ET_DAY.format(tagMs))) / (24 * HOUR));
  return days <= 0 ? "tagged today" : days === 1 ? "tagged yesterday" : `tagged ${ET_WEEKDAY.format(tagMs)}`;
}

/** The plain words for why he is in his group. */
function whyWords(group, f, nowMs) {
  if (group === "back") return `missed the last ${f.missed} games`;
  if (group === "b2b") return "second night of a back-to-back";
  if (group === "late") {
    const gone = (f.tip_ms - f.tag_ms) / HOUR,
      h = Math.round(gone); // an edition is stamped seconds past its slot, so 5 hours reads 4.999
    return gone < 1 ? "tagged in the last hour before tip" : `tagged only ${h} hour${h === 1 ? "" : "s"} before tip`;
  }
  const last =
    f.missed === 1
      ? "missed only the last game"
      : f.gap > 0
        ? "last game's box not in yet"
        : f.off > 0
          ? "not on his team's list last game"
          : "played last game";
  const tagged = taggedWords(f.tag_ms, nowMs);
  return `${last}, ${f.listed ? tagged.replace("tagged", "listed Questionable") : tagged}`;
}

/**
 * His odds: { state: "ok", pct (the group's share that played, a whole number), n, of, group, hours (which counts: 3 or 6 before tip), since, why, reason, tag_ms }; state "few" (pct null: under
 * MIN_GROUP men in the group) or "unknown" (pct, n, of and group null; why says what is missing). facts: his row's q_facts, or null when the answer carried none; b2b: his rest_b2b2nd; reason:
 * the report's or the news's words. counts: Q_ODDS, or a test's own. With no tag on the report, the time his square on Monster's status list turned Questionable (facts.square_ms) stands in for it
 * and the answer says `listed`. Pure.
 */
export function qOdds({ facts = null, b2b = null, reason = null }, nowMs, counts = Q_ODDS) {
  const listed = !isNum(facts?.tag_ms) && isNum(facts?.square_ms),
    tag_ms = listed ? facts.square_ms : (facts?.tag_ms ?? null),
    f = { ...facts, tag_ms, listed, b2b },
    base = { reason: reasonWords(reason), tag_ms, since: counts.since, ...(listed ? { listed } : {}) };
  const unknown = (why) => ({ state: "unknown", pct: null, n: null, of: null, group: null, hours: null, why, ...base });
  if (unmeasured(reason)) return unknown("a roster move, not measured");
  if (!facts) return unknown("the facts behind it are not here");
  const { group, why } = oddsGroup(f);
  if (!group) return unknown(why);
  if (!isNum(f.tip_ms)) return unknown("his tip time is not known");
  const hours = f.tip_ms - nowMs > FAR_MS ? 6 : 3,
    [n, of] = counts.hours[hours][group];
  const enough = of >= MIN_GROUP;
  return {
    state: enough ? "ok" : "few",
    pct: enough ? Math.round((100 * n) / of) : null,
    n,
    of,
    group,
    hours,
    why: whyWords(group, f, nowMs),
    ...base,
  };
}

/** The number as shown, to the nearest ten ("70%"): groups this size say no more than that. "" when there is none. Pure. */
export const oddsPct = (o) => (o?.state === "ok" ? `${Math.round(o.pct / 10) * 10}%` : "");
/** His line: "Plays about 70%: played last game, tagged yesterday (illness)". Pure. */
export function oddsLine(o) {
  if (!o) return "";
  const head =
    o.state === "ok" ? `Plays about ${oddsPct(o)}` : o.state === "few" ? "Too few like this to say" : "Odds not known";
  return `${head}: ${o.why}${o.reason ? ` (${o.reason})` : ""}`;
}
/** The line's hover: the count behind it, when he was tagged, and that it moves nothing. Pure. */
export function oddsHover(o) {
  if (!o) return "";
  const md = String(o.since ?? "").slice(5);
  const count = o.group
    ? `${o.n} of ${o.of} rotation men tagged Questionable like this have played since ${md}, counted ${o.hours} hours before tip. `
    : "";
  const when = !isNum(o.tag_ms)
    ? "Tag time not known. "
    : o.listed
      ? `On Monster's status list as Questionable by ${etStamp(o.tag_ms)}. `
      : `Tagged ${etStamp(o.tag_ms)}. `;
  return `${oddsLine(o)}. ${count}${when}Shown only: it does not change his score or rank.`;
}

/** The most time that passes between two looks at the clock: "tagged today" turns at midnight, and nothing else would redraw an idle page. */
const TICK_MS = 30 * 60e3;
/** How long until a Questionable man's line can change by the clock alone: his 4.5-hour mark or the tick, whichever is first; null with no such man. rows: cashRanks'. Pure. */
export function nextTurnMs(rows, nowMs) {
  const men = (rows ?? []).filter((r) => r.question);
  if (!men.length) return null;
  const marks = men.map((r) => (r.p.q_facts?.tip_ms ?? NaN) - FAR_MS - nowMs).filter((ms) => ms >= 0);
  return Math.min(TICK_MS, ...marks.map((ms) => ms + 1000)); // a second past the mark, so the redraw lands on its far side
}
/** Redraws a view when a line's time comes. set(rows) after each draw replaces the last wait. */
export function createOddsClock(
  redraw,
  { now = Date.now, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {},
) {
  let timer = null;
  return {
    set(rows) {
      if (timer !== null) clearTimer(timer);
      const ms = nextTurnMs(rows, now());
      timer = ms === null ? null : setTimer(redraw, ms);
    },
  };
}
