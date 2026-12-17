// Step 2 of the projected minutes: what a man of tonight's five plays (RULES R25, R45). One weighted mean for every starter: his own starts against a prior when he has few of them, (n x own + w x prior) / (n + w).
//  Came off the bench earlier but started most of his last 5 games: a regular starter, his own starts (R25's few-games hold aside).
//  Under 15 starts and he has come off the bench: the prior is what men with his bench minutes play when they start; with no game at all this season, his team's normal starter less 3.
//  Under 3 games here, or back from 10 or more missed: his starts before the absence, else last season's.
//  Under 15 starts and he has only ever started: his team's normal starter less 3, at one start's weight.
//  Everyone else: his own starts, whole.
// Pure, no file or environment reads (the page loads this file); tests/minutes_starters.test.mjs.
import { roleMean, starterUsual } from "./role-mean.js";
import { FEW_K, FEW_MAX, PAST_MIN_GAMES } from "./bench-minutes.js";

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
/** One start is a direct look at tonight's role, so it counts as much as his team's normal starter for a man who has only ever started. */
export const START_K = 1;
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

/** This team's normal starter less FILL_IN_UNDER, or null with no games of its own to read. Pure. */
export function fillInLevel(profile) {
  const curve = (profile.starterCurve ?? []).filter((v) => v > 0);
  return curve.length ? curve.reduce((s, v) => s + v, 0) / curve.length - FILL_IN_UNDER : null;
}

/** R25 in the five: { n (his games that count, every team's), v, from } for a man with few games here and starts to hold him to, else null. Back tonight from a long absence, the starts before it are his figure. */
function fewStarts(profile, id) {
  const m = profile.byId.get(id),
    here = m.carried ? 0 : (m.since ?? m.games),
    n = here + (m.elsewhere ?? 0);
  if ((!m.carried && here === 0) || n >= FEW_MAX) return null;
  const past = profile.past?.get(id) ?? null;
  if (!m.carried && m.pre?.sn >= PAST_MIN_GAMES)
    return { n, v: m.pre.smean, from: `his own starts here before his absence${m.pre.scut ? ` (${m.pre.scut})` : ""}` };
  return past?.sn >= PAST_MIN_GAMES ? { n, v: past.s, from: "his starts last season" } : null;
}

/** What his own starts are held toward: { kind ("bench" | "team" | "few" | "first"), n, v, w, from }, or null when they stand whole. */
function priorOf(profile, id) {
  const m = profile.byId.get(id) ?? null,
    starts = m?.startN ?? 0,
    bench = m?.benchGames ?? { n: 0, avg: null },
    level = fillInLevel(profile);
  // a man off the bench earlier who started most of his recent games is a starter on his own starts: the new-starter line is for a man who has not been starting
  if (m?.startsNow && starts > 0 && bench.n > 0) {
    const few = fewStarts(profile, id);
    return few ? { kind: "few", w: FEW_K, ...few } : null;
  }
  if (starts < USUAL_STARTS && bench.n > 0) return { kind: "bench", n: starts, v: lineAt(bench.avg), w: lineWeight(bench.n), bench };
  if (starts === 0) return level === null ? null : { kind: "team", n: 0, v: level, w: 1 };
  const few = fewStarts(profile, id);
  if (few) return { kind: "few", w: FEW_K, ...few };
  return starts >= USUAL_STARTS || level === null ? null : { kind: "first", n: starts, v: level, w: START_K };
}

/**
 * A starter's minutes: { v, kind (priorOf's, or null: his own starts), words }. His own starts are one recency-weighted mean, whoever was in or out those nights. v is null for a man with no start on a team with no
 * games. Pure.
 */
export function starterMinutes(profile, id) {
  const own = starterUsual(profile, id),
    prior = priorOf(profile, id),
    v = own === null ? (prior?.v ?? null) : prior ? (prior.n * own + prior.w * prior.v) / (prior.n + prior.w) : own;
  return { v, kind: prior?.kind ?? null, words: wordsOf(profile, id, { own, prior, v }) };
}

function wordsOf(profile, id, { own, prior, v }) {
  const m = profile.byId.get(id),
    team = m?.elsewhere > 0 ? " this season, every team's" : "",
    mine = own === null ? "" : `usual as a starter: ${own.toFixed(1)} min over ${plural(m.startN, "start")}${team}${m.startN > 1 ? ", the recent ones weighing most" : ""}`,
    cut = m?.startCut ?? "";
  if (!prior) return [mine, cut].filter(Boolean).join(", ");
  const at = prior.v.toFixed(1),
    half = `half weight at ${Number(prior.w.toFixed(1))} ${prior.kind === "few" ? "games" : prior.w === 1 ? "start" : "starts"}`;
  if (prior.kind === "team") return `new starter with no games this season: his team's normal starter less ${FILL_IN_UNDER} (${at})`;
  if (prior.kind === "bench") {
    const norm = `new starter: a man with his ${prior.bench.avg.toFixed(1)} over ${plural(prior.bench.n, "bench game")} plays ${at} when he starts`;
    return own === null ? norm : [`${norm}, his own ${plural(prior.n, "start")} (${own.toFixed(1)}) counted against it, ${half}`, cut].filter(Boolean).join(", ");
  }
  const from = prior.kind === "few" ? prior.from : `his team's normal starter less ${FILL_IN_UNDER}`;
  return [mine, cut, `held to ${v.toFixed(1)}: ${plural(prior.n, prior.kind === "few" ? "game" : "start")} counted against ${from} (${at}), ${half}`].filter(Boolean).join(", ");
}
