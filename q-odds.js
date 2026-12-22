// A Questionable man's odds of playing (Adam 1:13 PM 12-16, 10:57 AM 12-21): how often men tagged Questionable in the same spot have played this season, with the reason in one short line, and whether he
// is projected in on them. The counts are measured (tools/q_odds.mjs, from the saved NBA reports, the saved Monster pages and the stored box scores), never set by hand, and made again after each night
// (slate/q-counts.js); a man the facts cannot place, or a group too small to say anything, shows that in words and no number, and he plays. sitsByOdds is the one place that decides: the minutes engine
// asks it (minutes/inputs.js oddsSitsOf), and the board, the builds, the Cash ranks, GM Mode, the Console and the public site all read what the engine answered. Pure ES module but for createOddsClock's
// timer and the counts in use (useCounts): each view works the words from the facts on his row (slate/q-facts.js) and the time now, so they turn with the clock and with each new report.
import { isNum } from "./figures.js";
import { etStamp } from "./board-util.js";
import { Q_ODDS } from "./q-odds-data.js";

const HOUR = 3600e3;
/** A tag put on less than this long before his tip is a new one: those men play less often. */
export const LATE_TAG_MS = 8 * HOUR;
/** Further than this from his tip the counts taken 6 hours out are read, else the ones taken 3 hours out (the middle of the two). */
export const FAR_MS = 4.5 * HOUR;
/** A group with fewer men than this says nothing. */
export const MIN_GROUP = 5;
/** Under this he sits. */
export const SIT_UNDER = 50;
/** The counts are taken this many hours before the tip: the far ones and the near ones. Only the near ones can sit a man. */
export const COUNTED_AT = Object.freeze({ far: 6, near: 3 });
/** Games missed in a row that put him with the men away, and with the men long away. */
export const AWAY_GAMES = 2;
export const LONG_GAMES = 5;
/** The share that played with nobody counted yet. */
export const NO_COUNTS = 0.5;
/** Tags the counts leave out: they are roster moves, not a man who may be hurt. The measuring tool reads the same test. */
export const unmeasured = (reason) => /G League|Two-\s*Way|Trade/i.test(reason ?? "");

/**
 * The groups and the larger group each belongs to: long (missed 5 or more), back (2 to 4), one (only the last game), b2b (played the first night of a back-to-back), late (tagged under 8 hours before his
 * tip), early (tagged before that; played the last game), and the two of an earlier game's tag that Monster only carried over: leftover_back (missed 2 or more) and leftover (0 or 1).
 */
const PARENT = {
  long: "away",
  back: "away",
  one: "recent",
  b2b: "recent",
  late: "recent",
  early: "recent",
  leftover_back: "leftovers",
  leftover: "leftovers",
};
export const GROUPS = Object.freeze(Object.keys(PARENT));

/**
 * The group a man falls in, or { group: null, why } when a fact the test needs is missing: a later group is never given to a man an earlier one could not be ruled out for. f: { missed, gap, played, b2b,
 * tag_ms, tip_ms, leftover (slate/q-facts.js squareFacts) }. Pure.
 */
export function oddsGroup(f) {
  const no = (why) => ({ group: null, why });
  if (f.played === false) return no("he has not played this season");
  const away = isNum(f.missed) && f.missed >= AWAY_GAMES;
  if (!away && (!isNum(f.missed) || f.missed + (f.gap ?? 0) >= AWAY_GAMES)) return no("how many games he has missed is not known");
  if (f.leftover) return { group: away ? "leftover_back" : "leftover" };
  if (away) return { group: f.missed >= LONG_GAMES ? "long" : "back" };
  if (f.b2b !== true && f.b2b !== false) return no("whether his team played yesterday is not known");
  if (f.b2b) return f.gap > 0 ? no("last night's box is not in yet") : { group: f.missed === 1 ? "one" : "b2b" };
  if (!isNum(f.tag_ms)) return no("no saved time for his tag");
  if (!isNum(f.tip_ms)) return no("his tip time is not known");
  if (f.tip_ms - f.tag_ms < LATE_TAG_MS) return { group: "late" };
  return { group: f.missed === 1 ? "one" : "early" };
}

/** How many men a small group is drawn toward its larger one by: at 10 men his own group and the larger one count alike. */
export const PULL = 10;
/** The share of a group that played, in percent, drawn toward its larger group's, and that one's toward everybody's: a group of 9 is not taken at its word. hours: 3 or 6. Pure. */
export function groupShare(counts, hours, group) {
  const at = counts.hours[hours],
    sum = (list) => list.reduce((t, g) => [t[0] + at[g][0], t[1] + at[g][1]], [0, 0]),
    drawn = ([n, of], to) => (n + PULL * to) / (of + PULL),
    [n, of] = sum(GROUPS),
    larger = sum(GROUPS.filter((g) => PARENT[g] === PARENT[group]));
  return 100 * drawn(at[group], drawn(larger, of ? n / of : NO_COUNTS));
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
  const away = f.missed === 1 ? "missed only the last game" : `missed the last ${f.missed} games`;
  if (group === "leftover_back" || group === "leftover")
    return `${f.missed ? away : "played last game"}, Monster's tag is from an earlier game`;
  if (group === "long" || group === "back") return away;
  if (group === "b2b") return "second night of a back-to-back, played the first";
  if (group === "late") {
    const gone = (f.tip_ms - f.tag_ms) / HOUR,
      h = Math.round(gone); // an edition is stamped seconds past its slot, so 5 hours reads 4.999
    return gone < 1 ? "tagged in the last hour before tip" : `tagged only ${h} hour${h === 1 ? "" : "s"} before tip`;
  }
  const last =
    f.missed === 1
      ? away
      : f.gap > 0
        ? "last game's box not in yet"
        : f.off > 0
          ? "not on his team's list last game"
          : "played last game";
  if (!isNum(f.tag_ms)) return last;
  const tagged = taggedWords(f.tag_ms, nowMs);
  return `${last}, ${f.listed ? tagged.replace("tagged", "listed Questionable") : tagged}`;
}

let inUse = Q_ODDS;
/** The counts every view reads from here on: the slate answer's own (slate/q-facts.js q_counts), or the committed ones with none. */
export const useCounts = (counts) => {
  inUse = counts ?? Q_ODDS;
};

/**
 * His odds: { state: "ok", share (groupShare, unrounded percent), n, of, group, hours
 * (which counts: 3 or 6 before tip), since, why, reason, tag_ms }; state "few" (share null: under MIN_GROUP men in the group) or "unknown" (share, n, of and group null; why says what is missing).
 * facts: his row's q_facts, or null when the answer carried none; b2b: his rest_b2b2nd; reason: the report's or the news's words. counts: the ones in use, or a caller's own. His tag's time is the
 * first either source had him Questionable: the report's (facts.tag_ms) or his square on Monster's status list (facts.square_ms; `listed` when that is the one read). Pure but for the counts in use.
 */
export function qOdds({ facts = null, b2b = null, reason = null }, nowMs, counts = inUse) {
  const { tag_ms, listed } = firstTag(facts),
    f = { ...facts, tag_ms, listed, b2b },
    base = { reason: reasonWords(reason), tag_ms, since: counts.since, ...(listed ? { listed } : {}) };
  const unknown = (why) => ({ state: "unknown", share: null, n: null, of: null, group: null, hours: null, why, ...base });
  if (unmeasured(reason)) return unknown("a roster move, not measured");
  if (!facts) return unknown("the facts behind it are not here");
  if (/^(Available|Probable)$/.test(facts.report ?? "")) return unknown(`the NBA report has him ${facts.report}`);
  const { group, why } = oddsGroup(f);
  if (!group) return unknown(why);
  if (!isNum(f.tip_ms)) return unknown("his tip time is not known");
  const mark = f.tip_ms - FAR_MS,
    hours = nowMs < mark ? COUNTED_AT.far : COUNTED_AT.near,
    [n, of] = counts.hours[hours][group],
    enough = of >= MIN_GROUP;
  return {
    state: enough ? "ok" : "few",
    share: enough ? groupShare(counts, hours, group) : null,
    n,
    of,
    group,
    hours,
    why: whyWords(group, f, nowMs),
    ...base,
  };
}

/** When a source first had him Questionable: { tag_ms, listed }. A tag carried over from an earlier game says nothing of tonight, so its time never stands before the report's. Pure. */
export function firstTag(facts) {
  const tag = facts?.tag_ms ?? null,
    square = isNum(facts?.square_ms) && !(facts.leftover && isNum(tag)) ? facts.square_ms : null;
  const listed = square !== null && (!isNum(tag) || square < tag);
  return { tag_ms: listed ? square : tag, listed };
}

/**
 * Whether his odds sit him: { minutes 0, his teammates take them }. From 4.5 hours before his tip, under 50% he sits; at 50% or more he plays, and odds nobody can give play him. Before that he plays
 * whatever they say: judged by the other nights' counts, 15 of the 26 men a morning rule sat played, against 24 of 58 later on. So he turns at most once by the clock. Never a man Adam typed on or put
 * In (his), one in a confirmed five, or one whose game has tipped. Pure.
 */
export function sitsByOdds(odds, { his = false, confirmed = false, tipped = false } = {}) {
  if (his || confirmed || tipped || odds?.state !== "ok") return false;
  return odds.hours === COUNTED_AT.near && odds.share < SIT_UNDER;
}

const near5 = (share) => Math.round(share / 5) * 5;
/** The number as shown, to the nearest five ("70%"). "" when there is none. Pure. */
export const oddsPct = (o) => (o?.state === "ok" ? `${near5(o.share)}%` : "");

/** From these up, by the share as shown, he leans to playing, and is a coin flip; under the second he leans to sitting: "Q/Q 70%" beside "Q/P 70%" would read as a mistake. */
const LEAN = { playing: 70, unsure: 40 };
/** His badge: { text: "Q/P 80%", lean: "probable" | "questionable" | "doubtful" (the badge colour it takes) }; a plain blue "Q" when the odds are not known. Pure. */
export function oddsLabel(o) {
  if (o?.state !== "ok") return { text: "Q", lean: "questionable" };
  const [letters, lean] =
    near5(o.share) >= LEAN.playing ? ["Q/P", "probable"] : near5(o.share) >= LEAN.unsure ? ["Q/Q", "questionable"] : ["Q/D", "doubtful"];
  return { text: `${letters} ${oddsPct(o)}`, lean };
}

const because = (o) => `${o.why}${o.reason ? ` (${o.reason})` : ""}`;
/** His line: "Plays about 70%: played last game, tagged yesterday (illness)". Pure. */
export function oddsLine(o) {
  if (!o) return "";
  const head =
    o.state === "ok" ? `Plays about ${oddsPct(o)}` : o.state === "few" ? "Too few like this to say" : "Odds not known";
  return `${head}: ${because(o)}`;
}
/** The words on a man his odds sit, as every reader of the engine's reasons shows them: "Questionable, plays about 45%: tagged only 5 hours before tip (illness)". Pure. */
export const sitWords = (o) =>
  `Questionable, plays ${near5(o.share) === SIT_UNDER ? "just under" : "about"} ${oddsPct(o)}: ${because(o)}`;
/** Those words' opening, by which a reader tells a man his odds sit from one a source has Out. */
export const SAT_BY_ODDS = /^Questionable, plays (?:about|just under) \d+%/;

/** The line's hover: the count behind it, when he was tagged, and what it does. Pure. */
export function oddsHover(o) {
  if (!o) return "";
  const md = String(o.since ?? "").slice(5);
  const count = o.group
    ? `${o.n} of ${o.of} rotation men tagged Questionable like this have played since ${md}, counted ${o.hours} hours before tip; so small a count is drawn toward the men nearest to it. `
    : "";
  const when = !isNum(o.tag_ms)
    ? "Tag time not known. "
    : o.listed
      ? `On Monster's status list as Questionable by ${etStamp(o.tag_ms)}. `
      : `Tagged ${etStamp(o.tag_ms)}. `;
  return `${oddsLine(o)}. ${count}${when}From 4.5 hours before tip, a man under ${SIT_UNDER}% is projected to sit; until then, and at ${SIT_UNDER}% or more, he is projected to play. Your own In, Out or typed number stands over it.`;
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
