// The cash ranks' near-optimal lineups (Adam's question Q90, 10:45 AM 12-08): the app's own Cash optimizer (optimize.js readSettings and preparePool, exact-search.js's search and bound, the
// same engine the Build button runs) finds the best lineup on the number the caller names (`on`: the men's floors for the Cash ranks, question C-15, 12-18; board/floor.js), then every distinct lineup
// (a different set of eight men) within the night's band of its total (BANDS: by slate size), best first, at most NEAR_CAP of them. A man's cash score is the share of those lineups he is in
// (board/cash-rank.js). Salary, the cap, the slots and position scarcity are the optimizer's own; nothing here adjusts a projection or a floor. Deterministic: no random draw; the pool's order is the optimizer's (projection, then salary, then id), so the same board gives the same lineups and the same counts.
// Pure (no file, network or clock): the app runs it in the optimizer's worker thread (lineup/cash-share-route.js), the public site in its browser worker (site-src/opt-worker.js).
import {
  readSettings,
  preparePool,
  startProblem,
  isNotPlaying,
  playUnknown,
  OUT_WHY,
  UNKNOWN_WHY,
} from "./optimize.js?v=71fdfb0c12c8";
import { buildContext, baseState, solve, nearCollector, isNum } from "./exact-search.js?v=71fdfb0c12c8";
import { buildBound } from "./bound.js?v=71fdfb0c12c8";
import { SLOTS, slotMask, assign } from "../../slots.js?v=71fdfb0c12c8";
import { packSets } from "../../near-sets.js?v=71fdfb0c12c8";

/** The five base positions a cash lineup must fill (Adam 11:25 AM 12-08: each man's column is the one the lineups use him at). */
export const BASE = Object.freeze(["PG", "SG", "SF", "PF", "C"]);

/**
 * Where one lineup seats each man (Adam 11:25 AM 12-08: "the slot he most often fills, counting G/F/UTIL by which base slot the lineup needed"): every legal seating of its eight men in DraftKings'
 * eight slots is counted, and each man gets, for each base position, the share of those seatings that put him there (a man who can only sit at UTIL gets none). masks: the eight men's slot masks
 * (board/slots.js slotMask). Returns [[PG, SG, SF, PF, C] shares] per man, or null when no seating is legal. Pure.
 */
export function baseShares(masks) {
  const n = masks.length,
    at = masks.map(() => new Array(BASE.length).fill(0)),
    seat = new Array(SLOTS.length).fill(-1);
  let total = 0;
  const fill = (s, used) => {
    if (s === SLOTS.length) {
      total++;
      for (let b = 0; b < BASE.length; b++) at[seat[b]][b]++;
      return;
    }
    for (let i = 0; i < n; i++)
      if (!(used & (1 << i)) && masks[i] & (1 << s)) {
        seat[s] = i;
        fill(s + 1, used | (1 << i));
      }
  };
  fill(0, 0);
  return total ? at.map((row) => row.map((c) => c / total)) : null;
}

/** At most this many near-optimal lineups are kept, the best first (a working value, not ruled on by Adam; the foot says it and tonight's count). A 2% band on a 12-game slate holds about 4,800. */
export const NEAR_CAP = 10_000;
/** The search's step ceiling for the near lineups, so no board can grind: past it the count is said to be not complete. A working value. */
export const NEAR_MAX_STEPS = 200_000_000;

/** The night's band by slate size (question C-16, Adam's yes 12:53 PM 12-18; by size since 12-08, when 6 or more games had 1%): 1.5% on 4 or more games, 2% on 2 or 3 (and a 1-game slate). No minimum count. */
export const BANDS = Object.freeze([
  { games: 4, pct: 0.015 },
  { games: 0, pct: 0.02 },
]);
/** The band for a slate of `games` games. Pure. */
export const bandFor = (games) => BANDS.find((b) => games >= b.games).pct;

const round2 = (v) => Math.round(v * 100) / 100;

const dollars = (n) => `$${n.toLocaleString("en-US")}`;
const manyMen = (men) =>
  men.length < 2
    ? (men[0]?.name ?? "")
    : `${men
        .slice(0, -1)
        .map((p) => p.name)
        .join(", ")} and ${men.at(-1).name}`;

/** Why no lineup can be made when a roster slot has nobody left for it, naming the first such slot; null when every slot has somebody. Pure. */
function emptySlotWords(men) {
  const i = SLOTS.findIndex((_, x) => !men.some((p) => slotMask(p) & (1 << x)));
  return i < 0 ? null : `No lineup can be made: nobody is left who can play ${SLOTS[i]}.`;
}

/** Why no lineup fits around these locked men: what they leave, and for how many slots. Pure. */
function noRoomWords(men, s) {
  const open = SLOTS.length - men.length,
    left = s.cap - men.reduce((t, p) => t + p.salary, 0);
  return `No lineup fits around your locks: ${dollars(left)} is left for ${open} open slot${open === 1 ? "" : "s"}.`;
}

/** Whether even the cheapest men of the pool cost more than the locks leave: no search can then find a lineup, and proving it by searching took up to 0.8 s. Pure. */
function tooDear(men, pool, s) {
  const open = SLOTS.length - men.length,
    cheapest = pool
      .map((p) => p.salary)
      .sort((a, b) => a - b)
      .slice(0, open);
  return cheapest.length === open && [...men.map((p) => p.salary), ...cheapest].reduce((t, v) => t + v, 0) > s.cap;
}

/** Why no lineup can hold these locked men, in one plain sentence, before any search; null when nothing rules it out yet. Pure. */
function lockProblem(men, pool, s) {
  if (men.length > SLOTS.length) return `You locked ${men.length} men, and a lineup holds ${SLOTS.length}.`;
  const placed = assign(men);
  if (!placed.ok) return `Your locks leave no slot for ${manyMen(placed.unplaced)}.`;
  const salary = men.reduce((t, p) => t + p.salary, 0);
  if (salary > s.cap) return `Your locks cost ${dollars(salary)}, over the ${dollars(s.cap)} cap.`;
  if (men.length === SLOTS.length && new Set(men.map((p) => p.game)).size < s.minGames)
    return "Your eight locks are all from one game, and DraftKings needs two.";
  return (
    emptySlotWords([...men, ...pool]) ?? (tooDear(men, pool, s) ? noRoomWords(men, s) : startProblem(men, pool, s))
  );
}

/** Why a locked man cannot be held at all: he is Out, or nothing says he plays. The page that locked him can be older than this board, and preparePool leaves such men out only when nobody locked them. Null with
 *  none. Pure. */
function notPlayingWords(men) {
  const out = men.find(isNotPlaying),
    unknown = men.find(playUnknown);
  if (out) return `${out.name} is Out, so no lineup can hold him.`;
  return unknown ? `Whether ${unknown.name} plays is not known, so no lineup can hold him.` : null;
}

/**
 * The best lineup holding every man of `locks`, the Cash ranks' live lineup: { ids, total (of the number worked on), projection, error, proven }, ids null with the reason in `error`. free: the best
 * lineup with nobody locked ({ ids, total, projection, proven }), which is the answer whenever it already holds them all. The locks shape this lineup only: the near-optimal lineups the shares are counted on never see them. Pure.
 */
function lineupAround(players, s, locks, exSet, free, maxSteps) {
  if (locks.every((id) => free.ids.includes(id))) return { ...free, error: null };
  const no = (error, proven = true) => ({ ids: null, total: null, error, proven });
  const prep = preparePool(players, "Cash", s, new Set(locks), exSet);
  if (prep.error) return no(prep.error);
  const { lockedMen, pool } = prep,
    problem = notPlayingWords(lockedMen) ?? lockProblem(lockedMen, pool, s);
  if (problem) return no(problem);
  const ctx = buildContext(pool, lockedMen, "Cash", s);
  ctx.bound = buildBound(ctx, s, baseState(ctx));
  const r = solve(ctx, s, [], [], false, null, maxSteps);
  if (!r.set && !r.proven) return no("The best lineup was not found within the search limit.", false);
  if (!r.set) return no(noRoomWords(lockedMen, s));
  const men = [...lockedMen, ...r.set.map((i) => ctx.sorted[i])];
  return { ...lineOf(men, ctx.obj), error: null, proven: r.proven };
}
/** A lineup's men as the answer names it: { ids, total (of the number worked on, obj's), projection }. Pure. */
const lineOf = (men, obj) => ({
  ids: men.map((p) => p.dk_id),
  total: round2(men.reduce((t, p) => t + obj(p), 0)),
  projection: round2(men.reduce((t, p) => t + p.projection, 0)),
});

/**
 * nearOptimal({ players, on ("projection" or "floor": the number every total, the band and the best lineup are worked on), excluded: [dk_id] (the men the ranks leave out: Doubtful, and the men Adam excluded on the Cash ranks screen), locks: [dk_id] (the men `lineup` must hold), pct (null: the band by slate size, bandFor; a test or the replay may name one), cap, maxSteps }) ->
 * { on, best (the best lineup's total), floor (the bar, not a man's floor: best x (1 - pct)), pct (the band used: Adam 10:45 AM 12-08 "a percent or so", by slate size 12:21 PM), games (the slate's), band_by ("slate" | "asked"), cap, lineups (how many were found, at most cap), capped (more than cap reached the bar),
 *   proven (false when the step ceiling stopped the search: the count may be short), counts: { dk_id: lineups he is in }, seats: { dk_id: [PG, SG, SF, PF, C] (the lineups he sits at each base
 *   position in, summed over the lineups as baseShares counts each one) }, best_ids: [dk_id] (the best lineup), lineup (lineupAround: the best one holding every lock; error says why there is none), near_sets (packSets: the near-best lineups themselves, none when no lineup could be made), pool (men the search could use),
 *   skipped: { out, unknown, unscored } (counts of men the Cash pool leaves out and why, G62), steps, error (null, or why no lineup could be made) }; with `sets`, the lineups themselves
 *   (sets: [{ ids (sorted), v }] best first: the tests and the replay read them). known: this function's own answer for the same players and excluded with nobody locked, when the caller still has it:
 *   everything but `lineup` is then taken from it, since a lock moves nothing else, and only that lineup is searched for. Pure.
 */
export function nearOptimal({
  players,
  on = "projection",
  excluded = [],
  locks = [],
  pct = null,
  cap = NEAR_CAP,
  maxSteps = NEAR_MAX_STEPS,
  sets = false,
  known = null,
}) {
  const games = Array.isArray(players) ? new Set(players.map((p) => p?.game).filter((g) => g != null)).size : 0,
    band = pct ?? bandFor(games); // pct: a test or the replay may name one; the app never does
  const none = (error, extra = {}) => ({
    on,
    best: null,
    floor: null,
    pct: band,
    games,
    cap,
    lineups: 0,
    capped: false,
    proven: true,
    counts: {},
    best_ids: [],
    lineup: { ids: null, total: null, error, proven: extra.proven ?? true },
    pool: 0,
    skipped: { out: 0, unknown: 0, unscored: 0 },
    steps: 0,
    error,
    ...extra,
  });
  if (!Array.isArray(players)) return none("Players must be a list.");
  if (!(isNum(band) && band >= 0 && band < 1)) return none("The near-optimal percent must be from 0 to under 1.");
  if (!(Number.isInteger(cap) && cap >= 1)) return none("The near-optimal cap must be a whole number of 1 or more.");
  const onSlate = (f) => new Set(players.map((p) => p?.[f]).filter((v) => v != null));
  const read = readSettings("Cash", { count: 1, maxSteps, buildOn: on }, onSlate("team"), onSlate("game"));
  if (read.error) return none(read.error);
  const s = read.s,
    ids = new Set(players.map((p) => p?.dk_id));
  const exSet = new Set(excluded.filter((id) => ids.has(id))); // a left-out man no longer on the board is simply not there
  const held = [...new Set(locks)].filter((id) => ids.has(id));
  if (known?.lineup?.ids) return { ...known, lineup: lineupAround(players, s, held, exSet, known.lineup, maxSteps) };
  const prep = preparePool(players, "Cash", s, new Set(), exSet);
  if (prep.error) return none(prep.error);
  const skipped = {
    out: prep.skipped.filter((x) => x.why === OUT_WHY).length,
    unknown: prep.skipped.filter((x) => x.why === UNKNOWN_WHY).length,
    unscored: prep.skipped.filter((x) => x.why !== OUT_WHY && x.why !== UNKNOWN_WHY).length,
  };
  const pool = prep.pool;
  const problem = emptySlotWords(pool) ?? startProblem([], pool, s);
  if (problem) return none(problem, { pool: pool.length, skipped });
  const ctx = buildContext(pool, [], "Cash", s);
  ctx.bound = buildBound(ctx, s, baseState(ctx));
  const first = solve(ctx, s, [], []);
  if (!first.set)
    return none(
      first.proven
        ? "No lineup meets the Cash rules on this board."
        : "The best lineup was not found within the search limit.",
      { pool: pool.length, skipped, proven: first.proven, steps: first.steps },
    );
  const best = first.set.reduce((t, i) => t + ctx.val[i], 0),
    floor = best * (1 - band);
  const near = nearCollector(floor, cap);
  const r = solve(ctx, s, [], [], false, null, Math.max(1, maxSteps - first.steps), near),
    steps = first.steps + r.steps;
  const list = near.list(),
    counts = {},
    seats = {};
  for (const { set } of list) {
    const shares = baseShares(set.map((i) => slotMask(ctx.sorted[i])));
    set.forEach((i, x) => {
      const id = ctx.sorted[i].dk_id;
      counts[id] = (counts[id] ?? 0) + 1;
      const row = (seats[id] ??= new Array(BASE.length).fill(0));
      if (shares)
        shares[x].forEach((w, b) => {
          row[b] += w;
        });
    });
  }
  for (const id of Object.keys(seats)) seats[id] = seats[id].map((w) => Math.round(w * 1000) / 1000);
  const top = lineOf(
    first.set.map((i) => ctx.sorted[i]),
    ctx.obj,
  );
  const lineup = lineupAround(players, s, held, exSet, { ...top, proven: first.proven }, maxSteps);
  return {
    on,
    best: round2(best),
    floor: round2(floor),
    pct: band,
    games,
    band_by: pct == null ? "slate" : "asked",
    bands: BANDS,
    cap,
    lineups: list.length,
    capped: near.capped,
    proven: r.proven && first.proven,
    counts,
    seats,
    best_ids: top.ids,
    lineup,
    near_sets: packSets(
      list.map(({ set }) => set),
      ctx.sorted,
      ctx.obj,
    ),
    pool: pool.length,
    skipped,
    steps,
    error: null,
    ...(sets
      ? { sets: list.map(({ set, v }) => ({ ids: set.map((i) => ctx.sorted[i].dk_id).sort(), v: round2(v) })) }
      : {}),
  };
}
