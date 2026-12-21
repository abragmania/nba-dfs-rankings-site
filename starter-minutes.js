// Step 2 of the projected minutes: what a man of tonight's five plays (RULE R45): the mean of his own starts, with two exceptions.
//  A new starter (under 15 starts, games off the bench, not one who started most of his last 5): his starts count against what men with his bench minutes play when they start, (n x own + w x line) / (n + w).
//  No game at all this season: his team's normal starter less 3.
// Pure, no file or environment reads (the page loads this file); tests/minutes_starters.test.mjs.
import { roleMean, starterUsual } from "./role-mean.js";

/** From this many starts this season on he is a usual starter and his own starts stand whole. */
export const USUAL_STARTS = 15;
// Least squares over the 1,891 starts of 2025-26 by men with under 15 starts, 5 or more bench games and more of those than starts: 19.98 + 0.384 a minute of their bench mean (mean miss 5.14, this season's 466
// such starts 4.58). His team's and his position's starter level added nothing.
export const LINE = Object.freeze({ at0: 20, per: 0.38 });
// The starts that weigh as much as the line, picked on 2025-26 alone, and the bench games from which the line has that weight: one bench game says little against an established starter's own starts.
export const OWN_STARTS = 4;
export const LINE_GAMES = 5;
// Men whose first game of the season was a start played 3.3 under their team's starters (2025-26), all fill-ins 1.7 under.
export const FILL_IN_UNDER = 3;
/** His own high level off the bench is his third-highest game there, so one or two odd nights never set it. */
export const HIGH_GAMES = 3;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** His games off the bench this season, every team's (apps: his games oldest first, [{ starter, min, ... }], minutes at 240 a team): { n, avg (the recent ones weighing most), high }. Pure. */
export function benchGames(apps, before = null) {
  const bench = (apps ?? []).filter((a) => !a.starter),
    top = bench.map((a) => a.min).sort((a, b) => b - a);
  return { n: bench.length, avg: bench.length ? r3(roleMean(bench, before)) : null, high: top.length >= HIGH_GAMES ? r3(top[HIGH_GAMES - 1]) : null };
}

/** His last games this season that say whether he is a regular starter now. */
export const RECENT_GAMES = 5;

/** Whether he started most of his last RECENT_GAMES games this season, every team's (apps oldest first): a regular starter, whatever his bench games earlier in the season. Pure. */
export function startsNow(apps) {
  const last = (apps ?? []).slice(-RECENT_GAMES);
  return last.length >= 3 && last.filter((a) => a.starter).length * 2 > last.length;
}

/** What a man with this bench mean plays when he starts. Pure. */
export const lineAt = (avg) => LINE.at0 + LINE.per * avg;
/** The starts the line weighs as much as, by the bench games behind it. Pure. */
export const lineWeight = (n) => OWN_STARTS * Math.min(1, n / LINE_GAMES);

/** What each starter plays above his own number when this many regulars are Out (question M-53, Adam 12:10 PM 12-21: his average says what he plays on a healthy team, and scarcity drives the minutes once men are
 *  missing). Over 43 nights starters ran 0.4 under what they played with two regulars Out and 1.8 with three or more, none with one; the fit takes it from the bench, the men who fill in first. */
export const SCARCE_UP = Object.freeze({ 2: 0.7, 3: 2 });
/** That raise never takes a man past this; one already past it keeps his number. */
export const SCARCE_TOP = 38;
/** A starter's answer (starterMinutes') with it. outs: how many regulars are Out tonight. Pure. */
export function whenScarce(x, outs) {
  const up = SCARCE_UP[Math.min(3, outs)] ?? 0,
    v = up && isNum(x.v) ? Math.max(x.v, Math.min(SCARCE_TOP, x.v + up)) : x.v;
  return v > x.v + 1e-9 ? { ...x, v, words: [x.words, `${(v - x.v).toFixed(1)} of it with ${outs} regulars out`].filter(Boolean).join(", ") } : x;
}

/** A regular starter's own normal (role-mean.js startNormal), which his last few games never take him under (question M-57, Adam's yes 12:42 PM 12-21); null for any other man. Pure. */
export function normalOf(profile, id) {
  const m = profile.byId.get(id);
  return m?.startsNow || profile.usual?.has(id) ? (m?.startNormal ?? null) : null;
}
/** What each starter goes up after the fit, so that nobody gives a minute for it: men: [{ id, short (what his own figure is under his normal), room (to his cap) }]; spare: the minutes the team may still
 *  stand over. All in proportion when spare is less than they need. Returns Map id -> minutes, the men who move only. Pure. */
export function normalLifts(men, spare) {
  const want = men.map((x) => [x.id, Math.max(0, Math.min(x.short, x.room))]).filter(([, v]) => v >= 0.05),
    all = want.reduce((t, [, v]) => t + v, 0),
    part = all > 0 ? Math.min(1, Math.max(0, spare) / all) : 0;
  return new Map(want.map(([id, v]) => [id, Math.round(v * part * 1000) / 1000]).filter(([, v]) => v >= 0.05));
}

/** This team's normal starter less FILL_IN_UNDER, or null with no games of its own to read. Pure. */
export function fillInLevel(profile) {
  const curve = (profile.starterCurve ?? []).filter((v) => v > 0);
  return curve.length ? curve.reduce((s, v) => s + v, 0) / curve.length - FILL_IN_UNDER : null;
}

/** What stands against or in place of his own starts: { kind ("bench" | "team"), n, v, w, bench }, or null when they stand whole. */
function priorOf(profile, id) {
  const m = profile.byId.get(id) ?? null,
    starts = m?.startN ?? 0,
    bench = m?.benchGames ?? { n: 0, avg: null },
    level = fillInLevel(profile);
  // a man off the bench earlier who started most of his recent games is a starter on his own starts: the new-starter line is for a man who has not been starting
  if (bench.n > 0 && starts < USUAL_STARTS && !(m.startsNow && starts > 0)) return { kind: "bench", n: starts, v: lineAt(bench.avg), w: lineWeight(bench.n), bench };
  return starts > 0 || level === null ? null : { kind: "team", n: 0, v: level, w: 1 };
}

/**
 * A starter's minutes: { v, kind (priorOf's, or null: his own starts), words }. His own starts are one recency-weighted mean, whoever was in or out those nights. v is null for a man with no start on a team with no
 * games. Pure.
 */
export function starterMinutes(profile, id) {
  const own = starterUsual(profile, id),
    prior = priorOf(profile, id),
    v = own === null ? (prior?.v ?? null) : prior ? (prior.n * own + prior.w * prior.v) / (prior.n + prior.w) : own;
  return { v, kind: prior?.kind ?? null, words: wordsOf(profile, id, { own, prior }) };
}

function wordsOf(profile, id, { own, prior }) {
  const m = profile.byId.get(id),
    team = m?.elsewhere > 0 ? " this season, every team's" : "",
    back = m?.startBack,
    mine = own === null ? "" : back ? `${own.toFixed(1)} min over his last ${plural(back.n, "start")} that were no blowout since he came back from ${plural(back.missed, "game")} out` : `usual as a starter: ${own.toFixed(1)} min over ${plural(m.startN, "start")}${team}${m.startN > 1 ? ", the recent ones weighing most" : ""}${m.startUp >= 0.05 ? `, ${m.startUp.toFixed(1)} of it toward what he plays in games that are no blowout` : ""}${m.startLift >= 0.05 ? `, ${m.startLift.toFixed(1)} of it toward his last 5 normal starts` : ""}`,
    cut = m?.startCut ?? "";
  if (!prior) return [mine, cut].filter(Boolean).join(", ");
  const at = prior.v.toFixed(1);
  if (prior.kind === "team") return `new starter with no games this season: his team's normal starter less ${FILL_IN_UNDER} (${at})`;
  const norm = `new starter: a man with his ${prior.bench.avg.toFixed(1)} over ${plural(prior.bench.n, "bench game")} plays ${at} when he starts`;
  if (own === null) return norm;
  const half = `half weight at ${Number(prior.w.toFixed(1))} ${prior.w === 1 ? "start" : "starts"}`;
  return [`${norm}, his own ${plural(prior.n, "start")} (${own.toFixed(1)}) counted against it, ${half}`, cut].filter(Boolean).join(", ");
}
