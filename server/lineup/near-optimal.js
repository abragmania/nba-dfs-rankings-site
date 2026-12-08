// The cash ranks' near-optimal lineups (Adam's question Q90, 10:45 AM 12-08): the app's own Cash optimizer (optimize.js readSettings and preparePool, exact-search.js's search and bound, the
// same engine the Build button runs) finds the best lineup on the board's projections, then every distinct lineup (a different set of eight men) within the night's band of its projected total (BANDS: by slate size), best first,
// at most NEAR_CAP of them. A man's cash score is the share of those lineups he is in (board/cash-rank.js). Salary, the cap, the slots and position scarcity are the optimizer's own; nothing here
// adjusts a projection. Deterministic: no random draw; the pool's order is the optimizer's (projection, then salary, then id), so the same board gives the same lineups and the same counts.
// Pure (no file, network or clock): the app runs it in the optimizer's worker thread (lineup/cash-share-route.js), the public site in its browser worker (site-src/opt-worker.js).
import { readSettings, preparePool, startProblem, OUT_WHY, UNKNOWN_WHY } from "./optimize.js";
import { buildContext, baseState, solve, nearCollector, isNum } from "./exact-search.js";
import { buildBound } from "./bound.js";
import { SLOTS, slotMask } from "../board/slots.js";

/** The five base positions a cash lineup must fill (Adam 11:25 AM 12-08: each man's column is the one the lineups use him at). */
export const BASE = Object.freeze(["PG", "SG", "SF", "PF", "C"]);

/**
 * Where one lineup seats each man (Adam 11:25 AM 12-08: "the slot he most often fills, counting G/F/UTIL by which base slot the lineup needed"): every legal seating of its eight men in DraftKings'
 * eight slots is counted, and each man gets, for each base position, the share of those seatings that put him there (a man who can only sit at UTIL gets none). masks: the eight men's slot masks
 * (board/slots.js slotMask). Returns [[PG, SG, SF, PF, C] shares] per man, or null when no seating is legal. Pure.
 */
export function baseShares(masks) {
  const n = masks.length, at = masks.map(() => new Array(BASE.length).fill(0)), seat = new Array(SLOTS.length).fill(-1);
  let total = 0;
  const fill = (s, used) => {
    if (s === SLOTS.length) { total++; for (let b = 0; b < BASE.length; b++) at[seat[b]][b]++; return; }
    for (let i = 0; i < n; i++) if (!(used & (1 << i)) && (masks[i] & (1 << s))) { seat[s] = i; fill(s + 1, used | (1 << i)); }
  };
  fill(0, 0);
  return total ? at.map((row) => row.map((c) => c / total)) : null;
}

/** At most this many near-optimal lineups are kept, the best first (a working value, not ruled on by Adam; the foot says it and tonight's count). */
export const NEAR_CAP = 1000;
/** The search's step ceiling for the near lineups, so no board can grind: past it the count is said to be not complete. A working value. */
export const NEAR_MAX_STEPS = 200_000_000;

/** The night's band by slate size (Adam 12:21 PM 12-08, replacing his 12:15 widen-to-10 rule): 1% on 6 or more games, 1.5% on 4-5, 2% on 2-3 (and a 1-game slate). No minimum count. */
export const BANDS = Object.freeze([{ games: 6, pct: 0.01 }, { games: 4, pct: 0.015 }, { games: 0, pct: 0.02 }]);
/** The band for a slate of `games` games. Pure. */
export const bandFor = (games) => BANDS.find((b) => games >= b.games).pct;

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * nearOptimal({ players, excluded: [dk_id] (the men the ranks leave out: Questionable and Doubtful), pct (null: the band by slate size, bandFor; a test or the replay may name one), cap, maxSteps }) ->
 * { best (the best lineup's projected total), floor (the bar: best x (1 - pct)), pct (the band used: Adam 10:45 AM 12-08 "a percent or so", by slate size 12:21 PM), games (the slate's), band_by ("slate" | "asked"), cap, lineups (how many were found, at most cap), capped (more than cap reached the bar),
 *   proven (false when the step ceiling stopped the search: the count may be short), counts: { dk_id: lineups he is in }, seats: { dk_id: [PG, SG, SF, PF, C] (the lineups he sits at each base
 *   position in, summed over the lineups as baseShares counts each one) }, best_ids: [dk_id] (the best lineup), pool (men the search could use),
 *   skipped: { out, unknown, unscored } (counts of men the Cash pool leaves out and why, G62), steps, error (null, or why no lineup could be made) }; with `sets`, the lineups themselves
 *   (sets: [{ ids (sorted), v }] best first: the tests and the replay read them). Pure.
 */
export function nearOptimal({ players, excluded = [], pct = null, cap = NEAR_CAP, maxSteps = NEAR_MAX_STEPS, sets = false }) {
  const games = Array.isArray(players) ? new Set(players.map((p) => p?.game).filter((g) => g != null)).size : 0, band = pct ?? bandFor(games); // pct: a test or the replay may name one; the app never does
  const none = (error, extra = {}) => ({ best: null, floor: null, pct: band, games, cap, lineups: 0, capped: false, proven: true, counts: {}, best_ids: [], pool: 0, skipped: { out: 0, unknown: 0, unscored: 0 }, steps: 0, error, ...extra });
  if (!Array.isArray(players)) return none("Players must be a list.");
  if (!(isNum(band) && band >= 0 && band < 1)) return none("The near-optimal percent must be from 0 to under 1.");
  if (!(Number.isInteger(cap) && cap >= 1)) return none("The near-optimal cap must be a whole number of 1 or more.");
  const onSlate = (f) => new Set(players.map((p) => p?.[f]).filter((v) => v != null));
  const read = readSettings("Cash", { count: 1, maxSteps }, onSlate("team"), onSlate("game"));
  if (read.error) return none(read.error);
  const s = read.s, ids = new Set(players.map((p) => p?.dk_id));
  const exSet = new Set(excluded.filter((id) => ids.has(id))); // a left-out man no longer on the board is simply not there
  const prep = preparePool(players, "Cash", s, new Set(), exSet);
  if (prep.error) return none(prep.error);
  const skipped = { out: prep.skipped.filter((x) => x.why === OUT_WHY).length, unknown: prep.skipped.filter((x) => x.why === UNKNOWN_WHY).length, unscored: prep.skipped.filter((x) => x.why !== OUT_WHY && x.why !== UNKNOWN_WHY).length };
  const pool = prep.pool;
  const problem = startProblem([], pool, s);
  if (problem) return none(problem, { pool: pool.length, skipped });
  const ctx = buildContext(pool, [], "Cash", s);
  ctx.bound = buildBound(ctx, s, baseState(ctx));
  const first = solve(ctx, s, [], []);
  if (!first.set) return none(first.proven ? "No lineup meets the Cash rules on this board." : "The best lineup was not found within the search limit.", { pool: pool.length, skipped, proven: first.proven, steps: first.steps });
  const best = first.set.reduce((t, i) => t + ctx.val[i], 0), floor = best * (1 - band);
  const near = nearCollector(floor, cap);
  const r = solve(ctx, s, [], [], false, null, Math.max(1, maxSteps - first.steps), near), steps = first.steps + r.steps;
  const list = near.list(), counts = {}, seats = {};
  for (const { set } of list) {
    const shares = baseShares(set.map((i) => slotMask(ctx.sorted[i])));
    set.forEach((i, x) => {
      const id = ctx.sorted[i].dk_id;
      counts[id] = (counts[id] ?? 0) + 1;
      const row = (seats[id] ??= new Array(BASE.length).fill(0));
      if (shares) shares[x].forEach((w, b) => { row[b] += w; });
    });
  }
  for (const id of Object.keys(seats)) seats[id] = seats[id].map((w) => Math.round(w * 1000) / 1000);
  return { best: round2(best), floor: round2(floor), pct: band, games, band_by: pct == null ? "slate" : "asked", bands: BANDS, cap, lineups: list.length, capped: near.capped, proven: r.proven && first.proven, counts, seats,
    best_ids: first.set.map((i) => ctx.sorted[i].dk_id), pool: pool.length, skipped, steps, error: null,
    ...(sets ? { sets: list.map(({ set, v }) => ({ ids: set.map((i) => ctx.sorted[i].dk_id).sort(), v: round2(v) })) } : {}) };
}
