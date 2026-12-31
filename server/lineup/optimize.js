// DraftKings NBA classic lineup optimizer: exact branch and bound for Cash, a fast seeded search with a short exact run for GPP
// (fast-search.js); pure (no file or network access). Besides settings.variancePct's random source, the one outside input is the reference time used to read year-less tip stamps for late-swap seating: args.refMs, read from the clock
// (Date.now()) only at the entry point when the caller leaves it out; everything below takes it as an argument.
// Cash and GPP both maximize total projection, or Cash the total floor when asked (settings.buildOn; board/floor.js). GPP adds its optional ownership limits (max total ownership, ownership rules).
// The projection is the effective one the server passes in (Adam's typed number or bump, server/slate/overrides.js). The
// feed's ceiling is never read: a lineup carries no ceiling total and a man with none is never skipped for it (optimizer
// standard A21). A man missing a figure the run needs is skipped and never scored as zero (RULES R1).
import {
  SLOTS,
  SALARY_CAP,
  DEFAULT_COUNT,
  MAX_COUNT,
  assign,
  arrangeForLateSwap,
  checkLineup,
  isSalary,
} from "../../slots.js?v=baa6ffde28a5";
import { EPS, buildBound } from "./bound.js?v=baa6ffde28a5";
import { readExposure, countLimits, limitStart, buildLimited } from "./exposure.js?v=baa6ffde28a5";
import { buildShared, shareCount, limitCount } from "./share.js?v=baa6ffde28a5";
import { fastLineup, checkFastLineup, jitter, seededRandom } from "./fast-search.js?v=baa6ffde28a5";
import { findCollision, collisionWords, ruleLabel, listWords, lineupMeeting, atomsIn } from "./collisions.js?v=baa6ffde28a5";
import {
  isNum,
  byIdOrder,
  buildContext,
  baseState,
  canFinish,
  solve,
  ruleHolds,
  ruleFires,
  condRange,
  boostedTotal,
} from "./exact-search.js?v=baa6ffde28a5"; // the exact search, split out
import { outFor, OUT_WHY, UNKNOWN_WHY } from "../../figures.js?v=baa6ffde28a5";
import { BUILD_ON } from "../../floor.js?v=baa6ffde28a5";
import {
  readOwnRules,
  ruleCounts,
  ruleMet,
  ruleWords,
  noFigureNote,
  liftForHeld,
  ownHits,
} from "../../own-rules.js?v=baa6ffde28a5";
import { readLogic, LOGIC_MAX_RULES, LOGIC_MAX_DEPTH, LOGIC_MAX_TESTS } from "../../logic-rules.js?v=baa6ffde28a5";

const N = SLOTS.length;
/** The reasons a man not playing, or whose playing is not known, is in the skipped list: one copy in board/figures.js, which the page's skipped words read too (card-row.js skippedWords). */
export { OUT_WHY, UNKNOWN_WHY };
/** The note when every man this run may use (pool and locked or pinned men) is from one game. */
export const ONE_GAME_NOTE =
  "Every player this run can use is from one game; DraftKings needs players from at least two games.";
/** Search steps allowed per lineup before the run stops and says the lineup is not proven best; settings.maxSteps overrides. */
export const DEFAULT_MAX_STEPS = 10_000_000;
/** The step limit that means none: what the app's server names (build-run.js re-exports it as APP_MAX_STEPS). */
export const NO_STEP_LIMIT = Number.MAX_SAFE_INTEGER;
// The fast GPP build (fast-search.js). The exact search gets these steps per lineup from the local search's best, up to a total for the
// build, and these to look for a lineup the local search could not find, up to a total, so no setting can grind.
const FAST_EXACT_STEPS = 500_000;
const FAST_EXACT_TOTAL = 40_000_000;
const FAST_FIND_STEPS = 2_000_000;
const FAST_FIND_TOTAL = 10_000_000;
const FAST_FINDS = 32; // such looks per build: each can make a bound table
const FAST_BOUNDS = 6; // bound tables a build under Min % and Max % may make to polish its lineups; it can have many sets of held men
const FAST_SEED = 20261104;
/** The largest variance seed (seededRandom reads 32 bits). */
export const MAX_SEED = 2 ** 32 - 1;
export const isSeed = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_SEED;

const SETTING_KEYS = [
  "count",
  "minUnique",
  "minSalary",
  "teamMax",
  "teamMin",
  "teamOverrides",
  "gameOverrides",
  "maxTotalOwn",
  "lowOwned",
  "maxSteps",
  "pinned",
  "exposure",
  "variancePct",
  "buildOn",
  "logic",
];
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isPlain = (v) => v != null && typeof v === "object" && !Array.isArray(v);
const round2 = (v) => Math.round(v * 100) / 100;
const money = (n) => "$" + n.toLocaleString("en-US");
const fail = (skipped, error) => ({ lineups: [], skipped, note: null, error });

/** Reads and checks the settings against the slate's teams and games; returns { s } or { error }. Exported for the cash ranks' near-optimal lineups (near-optimal.js), the same Cash run. */
export function readSettings(mode, settings, slateTeams, slateGames) {
  if (settings != null && !isPlain(settings)) return { error: "Settings must be an object." };
  const st = settings ?? {};
  const unknown = Object.keys(st).filter((k) => !SETTING_KEYS.includes(k));
  if (unknown.length) return { error: `Unknown setting: ${unknown.join(", ")}.` };
  const s = {
    cap: SALARY_CAP,
    minGames: 2,
    count: st.count ?? DEFAULT_COUNT,
    minUnique: st.minUnique ?? 1,
    minSalary: st.minSalary ?? null,
    teamMax: st.teamMax ?? N,
    teamMin: st.teamMin ?? 0,
    teamOverrides: st.teamOverrides ?? {},
    gameOverrides: st.gameOverrides ?? {},
    maxSteps: st.maxSteps ?? DEFAULT_MAX_STEPS,
    // maxTotalOwn and the ownership rules (settings.lowOwned) are GPP limits: checked in either mode, ignored in Cash on purpose.
    maxTotalOwn: mode === "GPP" ? (st.maxTotalOwn ?? null) : null,
    ownRules: [], // filled below from the checked rules, in GPP only
  };
  if (!isInt(s.count, 1, MAX_COUNT)) return { error: `Lineups must be a whole number from 1 to ${MAX_COUNT}.` };
  if (!isInt(s.minUnique, 1, N)) return { error: `Min unique must be a whole number from 1 to ${N}.` };
  if (s.minSalary != null && !isInt(s.minSalary, 0, SALARY_CAP))
    return { error: `Min salary must be a whole number of dollars from 0 to ${SALARY_CAP}.` };
  if (!isInt(s.teamMax, 0, N) || !isInt(s.teamMin, 0, N))
    return { error: `Min and max per team must be whole numbers from 0 to ${N}.` };
  if (s.teamMin > s.teamMax) return { error: `Min per team (${s.teamMin}) is more than max per team (${s.teamMax}).` };
  if (!isInt(s.maxSteps, 1, Number.MAX_SAFE_INTEGER))
    return { error: "Max search steps must be a positive whole number." };
  // Variance is a GPP setting: checked in either mode, ignored in Cash on purpose, off at 0.
  const vary = st.variancePct;
  if (vary != null && !(isNum(vary) && vary >= 0 && vary <= 100))
    return { error: "Variance must be a percentage from 0 to 100." };
  s.variancePct = mode === "GPP" && vary > 0 ? vary : null;
  // The number a Cash run maximizes (question C-15, 12-18): the projection unless the caller names the floor. Checked in either mode, read in Cash alone: GPP stays on projections.
  if (st.buildOn != null && !BUILD_ON.includes(st.buildOn))
    return { error: 'Build on must be "projection" or "floor".' };
  s.buildOn = mode === "Cash" ? (st.buildOn ?? "projection") : "projection";
  // GPP puts speed first (Adam, 11-04). Cash, and a caller naming its own step limit, get the exact search.
  s.fast = s.variancePct != null || (mode === "GPP" && (st.maxSteps == null || st.maxSteps === NO_STEP_LIMIT));
  if (!isPlain(s.teamOverrides)) return { error: "Team overrides must map a team to {min, max}." };
  for (const [t, o] of Object.entries(s.teamOverrides)) {
    if (!slateTeams.has(t))
      return { error: `Team override ${t} is not a team in this slate file (use its capital-letter code).` };
    if (!isPlain(o) || Object.keys(o).some((k) => k !== "min" && k !== "max"))
      return { error: `The ${t} override must be {min, max}.` };
    if ((o.min != null && !isInt(o.min, 0, N)) || (o.max != null && !isInt(o.max, 0, N)))
      return { error: `The ${t} min and max must be whole numbers from 0 to ${N}.` };
    if (o.min != null && o.min > (o.max ?? s.teamMax))
      return { error: `The ${t} min (${o.min}) is more than its max (${o.max ?? s.teamMax}).` };
  }
  // A game override counts men from either team in that game; its min is a hard requirement, like a team override's.
  if (!isPlain(s.gameOverrides)) return { error: "Game overrides must map a game to {min, max}." };
  for (const [g, o] of Object.entries(s.gameOverrides)) {
    if (!slateGames.has(g)) return { error: `Game override ${g} is not a game on this slate.` };
    if (!isPlain(o) || Object.keys(o).some((k) => k !== "min" && k !== "max"))
      return { error: `The ${g} override must be {min, max}.` };
    if ((o.min != null && !isInt(o.min, 0, N)) || (o.max != null && !isInt(o.max, 0, N)))
      return { error: `The ${g} min and max must be whole numbers from 0 to ${N}.` };
    if (o.min != null && o.max != null && o.min > o.max)
      return { error: `The ${g} min (${o.min}) is more than its max (${o.max}).` };
  }
  const own = st.maxTotalOwn;
  if (own != null && !(isNum(own) && own >= 0)) return { error: "Max total ownership must be a percentage." };
  // Ownership rules (own-rules.js): the shape is checked in either mode, a plain contradiction only in GPP, where they bind.
  const rules = readOwnRules(st.lowOwned, { conflicts: mode === "GPP" });
  if (rules.error) return { error: rules.error };
  if (mode === "GPP") s.ownRules = rules.rules;
  // Late-swap pins (Adam, 2026-10-29): dk_id -> the one slot that man must fill, in Cash and GPP alike. The men themselves
  // are checked against the slate in preparePool.
  const pins = st.pinned ?? {};
  if (!isPlain(pins)) return { error: "Pinned must map DraftKings ids to roster slots." };
  const pinIds = Object.keys(pins);
  if (pinIds.length > N) return { error: `At most ${N} players can be pinned; this run has ${pinIds.length}.` };
  for (const id of pinIds) {
    if (typeof pins[id] !== "string" || !SLOTS.includes(pins[id]))
      return {
        error: `Pinned player ${id} has slot ${JSON.stringify(pins[id])}; a slot is one of ${SLOTS.join(", ")}.`,
      };
  }
  s.pinned = { ...pins };
  // A man's Min % and Max % (exposure.js). Late Optimize reads them too (Adam 9:26 PM 12-08); a pinned man is in every lineup like a locked one, so the server sets his aside first (late-fill.js).
  const limits = readExposure(st.exposure);
  if (limits.error) return { error: limits.error };
  s.exposure = limits.exposure; // Cash obeys its own Min % and Max % as GPP does (question Q9, yes; Adam 1:22 PM 11-20: kept per mode, the page sends the build's mode's)
  // His logic rules bind in Cash and GPP alike; logicPlan (runSearch) decides which are in force once the pool is known.
  const logic = readLogic(st.logic);
  if (logic.error) return { error: logic.error };
  s.logic = logic.rules;
  s.logicOwn = mode === "GPP" && s.logic.some((rule) => rule.on && logicNamed(rule).own); // some rule of his reads projected ownership (gaps)
  return { s };
}

// settings.logic, Adam's optimizer rules: their shape and check (readLogic) are in board/logic-rules.js, one copy the optimizer panel loads too, so it
// refuses a rule with the same sentence before anything is sent. The comment above readLogic there gives the shape.
export { readLogic, LOGIC_MAX_RULES, LOGIC_MAX_DEPTH, LOGIC_MAX_TESTS };

/**
 * The key that makes two equal sets one atom, and the test of a man against a set. Besides his sets, a set here may carry notTeam and notMan: an effect's "his
 * teammates" or "his opponents" read from the named man (relSet below).
 */
const SET_FIELDS = ["team", "game", "position", "notTeam", "notMan", "salaryMin", "salaryMax", "ownUnder", "ownOver"];
const setKey = (set) =>
  set.men ? "m:" + [...set.men].sort().join(",") : "f:" + SET_FIELDS.map((k) => set[k] ?? "").join("|");
function setTest(set) {
  if (set.men) {
    const men = new Set(set.men);
    return (p) => men.has(p.dk_id);
  }
  const { team, game, position, notTeam, notMan, salaryMin, salaryMax, ownUnder, ownOver } = set;
  return (p) =>
    (team == null || p.team === team) &&
    (game == null || p.game === game) &&
    (notTeam == null || p.team !== notTeam) &&
    (notMan == null || p.dk_id !== notMan) &&
    (position == null || (Array.isArray(p.roster_positions) && p.roster_positions.includes(position))) &&
    (salaryMin == null || p.salary >= salaryMin) &&
    (salaryMax == null || p.salary <= salaryMax) &&
    (ownUnder == null || ownHits(p.proj_own, { side: "under", pct: ownUnder })) &&
    (ownOver == null || ownHits(p.proj_own, { side: "over", pct: ownOver }));
}
const readsOwn = (set) => set.ownUnder != null || set.ownOver != null;
const readsFigure = (set) => readsOwn(set) || set.salaryMin != null || set.salaryMax != null;

/** An effect's set as a plain set: "his teammates" are his team less himself, "his opponents" the other team in his game; who is the named man on the slate. */
function relSet(set, who) {
  if (!set.rel) return set;
  const p = who.get(set.of);
  const pos = set.position != null ? { position: set.position } : {};
  return set.rel === "teammates"
    ? { team: p.team, notMan: p.dk_id, ...pos }
    : { game: p.game, notTeam: p.team, ...pos };
}

/** An atom list and the function that finds or adds a set's atom. */
function atomBook() {
  const atoms = [],
    at = new Map();
  const atomOf = (set) => {
    const key = setKey(set);
    if (!at.has(key)) {
      at.set(key, atoms.length);
      atoms.push({ key, test: setTest(set) });
    }
    return at.get(key);
  };
  return { atoms, atomOf };
}

function compileCond(c, atomOf) {
  if (c.type === "has") return { op: "cnt", a: atomOf({ men: [c.man] }), min: 1, max: N };
  if (c.type === "count") return { op: "cnt", a: atomOf(c.set), min: c.min ?? 0, max: c.max ?? N };
  if (c.type === "not") return { op: "not", of: compileCond(c.of, atomOf) };
  return { op: c.type, of: c.of.map((x) => compileCond(x, atomOf)) };
}

/**
 * A rule with what it reads from the slate written into it as plain data, which logicReport compiles again in the server's worker with no slate at hand: each
 * "his teammates" set as a plain set. A stack comes from stackFor with its pairs already in it. who: the slate's men by id.
 */
const settleRule = (rule, who) =>
  rule.kind === "if" ? { ...rule, then: rule.then.map((e) => ({ ...e, set: relSet(e.set, who) })) } : rule;

/**
 * One settled rule as exact-search.js reads it: { x (its place in his list), id, cond, eff, sets, fresh, stack? }. eff are its limits; sets its raises and cuts, [{ a, f }]
 * with f the factor; fresh marks the shapes the bound prices and an exact build starts from a seed for (exact-search.js logicRows). An expo limit reads as the rule it puts
 * on a lineup once no more may reach n, at most n - 1 of its men.
 */
function compileRule(rule, atomOf, x) {
  if (rule.kind === "expo")
    return {
      x,
      id: rule.id,
      cond: null,
      eff: [{ a: atomOf(rule.set), min: 0, max: rule.n - 1 }],
      sets: [],
      fresh: true,
    };
  if (rule.share != null) {
    const { share, ...whole } = rule;
    return { ...compileRule(whole, atomOf, x), fresh: true };
  }
  if (rule.kind === "stack")
    return {
      x,
      id: rule.id,
      cond: null,
      eff: [],
      sets: [],
      fresh: true,
      stack: {
        n: rule.n,
        back: rule.back,
        pairs: rule.pairs,
        ts: rule.pairs.map(([team]) => atomOf({ team })),
        os: rule.pairs.map(([, team]) => atomOf({ team })),
      },
    };
  if (rule.kind === "group")
    return {
      x,
      id: rule.id,
      cond: null,
      eff: [{ a: atomOf(rule.set), min: rule.min ?? 0, max: rule.max ?? N }],
      sets: [],
      fresh: readsFigure(rule.set),
    };
  const limits = rule.then.filter((e) => e.type !== "boost"),
    boosts = rule.then.filter((e) => e.type === "boost");
  return {
    x,
    id: rule.id,
    cond: compileCond(rule.when, atomOf),
    eff: limits.map((e) => ({
      a: atomOf(e.set),
      min: e.type === "atLeast" ? e.n : 0,
      max: e.type === "atLeast" ? N : e.type === "atMost" ? e.n : 0,
    })),
    sets: boosts.map((e) => ({ a: atomOf(e.set), f: 1 + e.pct / 100 })),
    fresh: limits.some((e) => readsFigure(e.set) || e.set.notMan != null || e.set.notTeam != null),
  };
}

/** The men, teams and games a rule names, each once, and own: whether any set of it reads projected ownership. */
function logicNamed(rule) {
  const men = new Set(),
    teams = new Set(),
    games = new Set();
  let own = false;
  const addSet = (set) => {
    if (readsOwn(set)) own = true;
    for (const id of set.men ?? []) men.add(id);
    if (set.of != null) men.add(set.of); // "his teammates" are read from him, so he must be on the slate and usable
    if (set.team != null) teams.add(set.team);
    if (set.game != null) games.add(set.game);
  };
  const walk = (c) => {
    if (c.type === "has") men.add(c.man);
    else if (c.type === "count") addSet(c.set);
    else if (c.type === "not") walk(c.of);
    else c.of.forEach(walk);
  };
  if (rule.kind === "stack") addSet({ team: rule.team });
  else if (rule.kind === "group" || rule.kind === "expo") addSet(rule.set);
  else {
    walk(rule.when);
    rule.then.forEach((e) => addSet(e.set));
  }
  return { men: [...men], teams: [...teams], games: [...games], own };
}

/** Each team of the slate with its opponent that night, the other team in its men's game, or null when the slate has no man of that team: Map team -> team. */
function opponentsOf(players) {
  const inGame = new Map();
  for (const p of players) {
    if (p.team == null || p.game == null) continue;
    if (!inGame.has(p.game)) inGame.set(p.game, new Set());
    inGame.get(p.game).add(p.team);
  }
  const out = new Map();
  for (const teams of inGame.values())
    for (const t of teams) out.set(t, out.get(t) ?? [...teams].find((o) => o !== t) ?? null);
  return new Map([...out].sort(([a], [b]) => byIdOrder(a, b)));
}

/**
 * A stack for this run: { rule (with pairs, [team, its opponent] for each team it binds), gone ([{ team, why }], the teams it leaves out), heldWon (none is left and his
 * held men are why) }. A team is left out when it has no opponent on the slate, or when his held men already hold n of it and the open spots, or the men left of
 * its opponent, cannot bring back enough: his held men win for that team, and the rule still binds the others. Pure.
 */
function stackFor(rule, { opps, lockedMen, pool, held }) {
  const pairs = [],
    gone = [];
  const from = (men, team) => men.filter((p) => p.team === team);
  let open = N - lockedMen.length,
    heldWon = false;
  for (const team of rule.team != null ? [rule.team] : opps.keys()) {
    const opp = opps.get(team);
    if (opp == null) {
      gone.push({ team, why: `${team} has no opponent on this slate` });
      continue;
    }
    const mine = from(lockedMen, team),
      there = from(lockedMen, opp).length;
    if (mine.length >= rule.n && there < rule.back) {
      const most = there + Math.min(open, from(pool, opp).length);
      if (most < rule.back) {
        const names = listWords(mine.map((p) => p.name ?? p.dk_id));
        gone.push({
          team,
          why: `${names} are ${held} from ${team} and ${most ? `at most ${most}` : "no"} ${most > 1 || !most ? "men" : "man"} from ${opp} can join them, where the rule needs at least ${rule.back}`,
        });
        heldWon = true;
        continue;
      }
      open -= rule.back - there;
    }
    pairs.push([team, opp]);
  }
  return { rule: { ...rule, pairs }, gone, heldWon: heldWon && !pairs.length };
}

/**
 * A rule with the men this run cannot use taken out of it (the shared design of 12-24, as approved 12-26): { rule, dropped (their ids, in the order met), off
 * (why the whole rule is off, or null) }. unusable(id) is why a man cannot be used, or null. A set of named men loses only those men, since a man who cannot be
 * used is never in a lineup and counts the same either way; an effect whose set is left with none is taken out and the others kept. The rule is off when a
 * group's or a condition's set is left with none, when no effect is left, when a "his teammates" set is read from such a man, or when the condition needs such
 * a man IN the lineup. A man the condition needs out of the lineup ("not in") is read as out, which he always is, and the
 * condition is simplified around him. A limit left needing more men than its set still has is off too, so a trimmed rule never blocks the build by itself.
 * Pure.
 */
function trimRule(rule, unusable) {
  const dropped = [];
  let off = null;
  const drop = (id) => {
    if (!dropped.includes(id)) dropped.push(id);
  };
  const whyOf = (ids) => listWords(ids.map(unusable));
  // emptyOff: a set left with no men switches the rule off (a group's or a condition's); an effect's empty set is taken out by the caller instead.
  const trimSet = (set, emptyOff = true) => {
    if (set.rel) {
      off ??= unusable(set.of);
      return set;
    }
    if (!set.men) return set;
    const gone = set.men.filter((id) => unusable(id));
    if (!gone.length) return set;
    gone.forEach(drop);
    const men = set.men.filter((id) => !unusable(id));
    if (!men.length && emptyOff) off ??= whyOf(gone);
    return { men };
  };
  // A limit needing at least n of a set the trim left with fewer men could never be met.
  const short = (was, set, n) => {
    if (off || set === was || n <= set.men.length) return;
    const left = set.men.length;
    off = `${whyOf(was.men.filter((id) => unusable(id)))}, so only ${left} of its men ${left === 1 ? "is" : "are"} left where it needs at least ${n}`;
  };
  // neg: under an odd number of NOTs. A part that is now sure comes back as true or false and is folded into the parts around it.
  const cond = (c, neg) => {
    if (c.type === "has") {
      const why = unusable(c.man);
      if (!why) return c;
      if (!neg) {
        off ??= why;
        return c;
      }
      drop(c.man);
      return false;
    }
    if (c.type === "count") {
      const set = trimSet(c.set);
      return set === c.set ? c : { ...c, set };
    }
    if (c.type === "not") {
      const of = cond(c.of, !neg);
      return typeof of === "boolean" ? !of : { type: "not", of };
    }
    const and = c.type === "and";
    const vals = c.of.map((x) => cond(x, neg));
    if (vals.includes(!and)) return !and;
    const parts = vals.filter((v) => v !== and);
    return parts.length ? { type: c.type, of: parts } : and;
  };
  if (rule.kind === "group" || rule.kind === "expo") {
    const set = trimSet(rule.set);
    short(rule.set, set, rule.min ?? 0);
    return { rule: set === rule.set ? rule : { ...rule, set }, dropped, off };
  }
  let when = cond(rule.when, false);
  if (when === false) off ??= `${whyOf(dropped)}, so its condition can never hold`;
  // A condition now sure to hold: an AND of no parts, which every search reads as true.
  if (when === true) when = { type: "and", of: [] };
  // An effect whose named men all drop is taken out and the rest kept: a forbid, an at most or a raise on no one changes nothing, while an at least on no one
  // can never be met and is caught by short. With no effect left the rule is off.
  const emptied = [];
  const then = [];
  for (const e of rule.then) {
    const set = trimSet(e.set, false);
    if (e.type === "atLeast") short(e.set, set, e.n);
    if (set.men && !set.men.length) emptied.push(...e.set.men);
    else then.push(set === e.set ? e : { ...e, set });
  }
  if (!then.length) off ??= `${whyOf([...new Set(emptied)])}, so it has no effect left`;
  return { rule: dropped.length ? { ...rule, when, then } : rule, dropped, off };
}

/** Why a rule reading projected ownership is off in a Cash build. */
const OWN_RULE_OFF = "it reads projected ownership, which only GPP builds use";

/**
 * The logic rules for this run, once the pool is known: { lx (the compiled rules in force for the searches, or null with none), state ({ rows, rules }, what
 * logicReport reads after the build, the rules as they bound it), notes (sentences for the result's note) }, or null when he has no rules. A man not usable in
 * this run (not on the slate, excluded, Out or missing a figure) is dropped from the rule's sets and the rule stays on for the rest, with a note (trimRule says
 * when the whole rule is off instead); a rule naming a team or game not on the slate is switched off by itself; a rule his held men already break is set aside,
 * since his locks win. In Cash (mode) a rule that reads projected ownership is switched off by itself; ownRules lists the rules in force that read it. A stack leaves
 * out the teams stackFor names and stays on for the others. count: the lineups asked, which a shared rule and an expo limit are counted on; oneByOne: each lineup is a
 * choice for one entry of many (a late swap re-fill), so every one holds the shared rules and none reaches an expo limit: true of the entries together then too. With such rules
 * in force lx also has shared and expos (runLimited), and their rows asked or most. Pure.
 */
export function logicPlan(rules, { players, lockedMen, pool, skipped, exSet, held, mode, count, oneByOne = false }) {
  if (!rules?.length) return null;
  const byId = new Map(players.map((p) => [p.dk_id, p]));
  const usable = new Set([...lockedMen, ...pool].map((p) => p.dk_id));
  const teams = new Set(players.map((p) => p.team)),
    games = new Set(players.map((p) => p.game));
  const nameOf = (id) => byId.get(id)?.name ?? id;
  const unusable = (id) => {
    if (usable.has(id)) return null;
    if (!byId.has(id)) return `player ${id} is not on this slate`;
    if (exSet.has(id)) return `${nameOf(id)} is excluded`;
    const why = skipped.find((x) => x.dk_id === id)?.why;
    return why === OUT_WHY
      ? `${nameOf(id)} is Out`
      : `${nameOf(id)} cannot be used in this build (${why ?? "left out"})`;
  };
  const { atoms, atomOf } = atomBook();
  const lockCount = (a) => lockedMen.filter(atoms[a].test).length;
  const dropName = (id) => (byId.has(id) ? nameOf(id) : `player ${id}`);
  const opps = opponentsOf(players);
  const rows = [],
    active = [],
    shared = [],
    expos = [],
    notes = [],
    inForce = [...rules],
    ownRules = [];
  rules.forEach((rule, x) => {
    const row = { id: rule.id, name: rule.name, on: rule.on, state: rule.on ? "on" : "off", why: null, touched: null };
    rows.push(row);
    if (!rule.on) return;
    const named = logicNamed(rule);
    const stack = rule.kind === "stack" ? stackFor(rule, { opps, lockedMen, pool, held }) : null;
    const trim = stack ? { rule: stack.rule, dropped: [], off: null } : trimRule(rule, unusable);
    const off =
      (named.own && mode === "Cash" ? OWN_RULE_OFF : null) ??
      trim.off ??
      named.teams.filter((t) => !teams.has(t)).map((t) => `${t} is not a team on this slate`)[0] ??
      named.games.filter((g) => !games.has(g)).map((g) => `${g} is not a game on this slate`)[0] ??
      (stack && !stack.rule.pairs.length && !stack.heldWon ? listWords(stack.gone.map((x) => x.why)) : null);
    if (off) {
      row.state = "switched_off";
      row.why = off.charAt(0).toUpperCase() + off.slice(1) + ".";
      notes.push(`Rule ${ruleLabel(rule)} is off for this build: ${off}.`);
      return;
    }
    const settled = settleRule(trim.rule, byId);
    const compiled = compileRule(settled, atomOf, x);
    // An if-then rule his held men break is set aside only when its condition is sure to hold around them (held men the low end, the open slots capped by
    // each set's pool the high end); otherwise it stays in force and the search keeps the condition false.
    const lockCnt = atoms.map((_, a) => lockCount(a));
    const poolCnt = atoms.map((atom) => [pool.filter(atom.test).length]);
    const sure = !compiled.cond || condRange(compiled.cond, lockCnt, poolCnt, 0, N - lockedMen.length) === 1;
    const over = sure ? compiled.eff.find((e) => lockCount(e.a) > e.max) : undefined;
    const full =
      lockedMen.length === N &&
      !ruleHolds(
        compiled,
        atoms.map((_, a) => lockCount(a)),
      );
    if (over || full || stack?.heldWon) {
      const men = over ? lockedMen.filter(atoms[over.a].test).map((p) => p.name ?? p.dk_id) : [];
      const why = stack?.heldWon
        ? listWords(stack.gone.map((g) => g.why))
        : over && rule.kind === "expo"
          ? `${listWords(men)} ${men.length === 1 ? "is" : "are"} ${held}, so every lineup holds ${rule.n} or more of its men, where it allows that in at most ${rule.max}% of them`
          : over
            ? `${listWords(men)} ${men.length === 1 ? "is" : "are"} ${held} and the rule ${over.max === 0 ? "forbids" : `allows at most ${over.max} of`} ${men.length === 1 ? "him" : "them"}`
            : `the ${N} ${held} men break it`;
      row.state = "held_won";
      row.why = why.charAt(0).toUpperCase() + why.slice(1) + ".";
      notes.push(`Rule ${ruleLabel(rule)} is set aside for this build, since your held men win over it: ${why}.`);
      return;
    }
    // logicReport recounts the rule as it bound this build, without the men or teams left out.
    inForce[x] = settled;
    if (named.own) ownRules.push(settled);
    if (trim.dropped.length || stack?.gone.length) {
      const names = listWords(stack ? stack.gone.map((g) => g.team) : trim.dropped.map(dropName));
      const why = listWords(stack ? stack.gone.map((g) => g.why) : trim.dropped.map(unusable));
      row.why = `Stays on without ${names}: ${why}.`;
      notes.push(`Rule ${ruleLabel(rule)} stays on without ${names} for this build: ${why}.`);
    }
    if (rule.kind === "expo") {
      row.most = oneByOne ? 0 : limitCount(count, rule.max);
      if (row.most === 0 && rule.max > 0 && !oneByOne)
        notes.push(
          `Rule ${ruleLabel(rule)}: ${rule.max}% of ${count} lineup${count === 1 ? "" : "s"} allows 0, so none holds ${rule.n} or more of its men.`,
        );
      expos.push({ ...compiled, most: row.most, label: ruleLabel(rule) });
    } else if (rule.share != null) {
      row.asked = oneByOne ? count : shareCount(count, rule.share);
      shared.push({
        ...compiled,
        want: row.asked,
        scores: compiled.sets.length > 0,
        scoresOnly: !compiled.eff.length && !compiled.stack,
      });
    } else active.push(compiled);
  });
  const counted = shared.length > 0 || expos.length > 0;
  // A rule's limits bind as in stage 1 (rules); its raises and cuts score the lineups it holds for (boosts, exact-search.js boostDelta). A rule may have both.
  const lx =
    active.length || counted
      ? {
          atoms,
          rules: active.filter((r) => r.eff.length || r.stack),
          boosts: active.filter((r) => r.sets.length),
          ...(counted ? { shared, expos } : {}),
        }
      : null;
  return { lx, state: { rows, rules: inForce, ...(counted ? { count, oneByOne } : {}) }, notes, ownRules };
}

/** The rules one lineup of a build with shared rules or expo limits is searched under: those of every lineup, the shared ones it must hold (on) and the limits it must stay under (shut); null with none. */
function rulesUnder(lx, on, shut) {
  const byPlace = (a, b) => a.x - b.x;
  const rules = [...lx.rules, ...on.filter((r) => r.eff.length || r.stack), ...shut].sort(byPlace),
    boosts = [...lx.boosts, ...on.filter((r) => r.sets.length)].sort(byPlace);
  if (!rules.length && !boosts.length) return null;
  // The sets only other rules read count nobody here: the fast search keeps men in different sets apart, which is work for nothing.
  const read = new Set([
    ...rules.flatMap(atomsIn),
    ...boosts.flatMap((r) => [...atomsIn({ ...r, eff: [] }), ...r.sets.map((e) => e.a)]),
  ]);
  return { atoms: lx.atoms.map((atom, a) => (read.has(a) ? atom : { ...atom, test: () => false })), rules, boosts };
}

/**
 * Per rule after a build (or the lineups a stopped build finished: build-run.js partialResult): its row from logicPlan with touched, how many of these lineups it
 * touched, for a rule in force. An if-then rule touches a lineup its condition holds for; a stack one where a team it binds has n men or more; a group limit one whose count sits at its min or its max. A rule in
 * force that touched none says so in `words`. A shared rule's row has held, the lineups that hold it (that scored it, for one that raises or cuts: lineup.share_rules), beside
 * asked, and short when that is fewer; an expo limit's has reached, the lineups with n or more of its men, beside most. Either's touched is that count and its words say it.
 * Null with no rules. Pure.
 */
export function logicReport(state, lineups) {
  if (!state) return null;
  const { atoms, atomOf } = atomBook();
  const compiled = state.rows.map((row, x) => (row.state === "on" ? compileRule(state.rules[x], atomOf, x) : null));
  const counts = lineups.map((l) => atoms.map((atom) => (l.slots ?? []).filter((p) => p && atom.test(p)).length));
  return state.rows.map((row, x) => {
    const rule = compiled[x];
    if (!rule) return { ...row };
    const of = `${lineups.length} lineup${lineups.length === 1 ? "" : "s"}`;
    if (row.most != null) {
      const reached = counts.filter((cnt) => cnt[rule.eff[0].a] > rule.eff[0].max).length;
      const words = `${reached} of ${of} hold${reached === 1 ? "s" : ""} ${state.rules[x].n} or more of its men (at most ${row.most} allowed).`;
      return { ...row, touched: reached, reached, words };
    }
    if (row.asked != null) {
      const scores = rule.sets.length > 0;
      const held = scores
        ? lineups.filter((l) => l.share_rules?.includes(row.id)).length
        : counts.filter((cnt) => ruleHolds(rule, cnt)).length;
      const words = `${scores ? "Scored" : "Held in"} ${held} of ${of} (${row.asked} asked).`;
      return { ...row, touched: held, held, short: held < row.asked, words };
    }
    const touched = counts.filter((cnt) => {
      if (rule.cond || rule.stack) return ruleFires(rule, cnt);
      const e = rule.eff[0],
        c = cnt[e.a];
      return (e.min > 0 && c === e.min) || (e.max < N && c === e.max);
    }).length;
    return { ...row, touched, ...(touched ? {} : { words: "It touched no lineup in this build." }) };
  });
}

/**
 * What fell short of his shared rules and expo limits, as sentences for the note; "" when nothing did, with no such rule, or with no lineup made (the note then says why). rows:
 * logicReport's, of `made` lineups. A limit counts as passed when its share of the lineups that came back is over it, as a Max % does in a short batch (exposure.js limitMisses).
 */
export function ruleMisses(state, rows, made) {
  if (!state?.count || !made) return "";
  return rows
    .flatMap((row, x) => {
      const rule = state.rules[x];
      if (row.short)
        return state.oneByOne
          ? [
              `Rule ${ruleLabel(rule)} is in ${row.held} of this entry's ${made} fill${made === 1 ? "" : "s"}: no other was found that holds it.`,
            ]
          : [
              `Rule ${ruleLabel(rule)} is in ${row.held} of the ${row.asked} lineup${row.asked === 1 ? "" : "s"} asked.`,
            ];
      return row.most != null && (row.reached / made) * 100 > rule.max
        ? [
            `Rule ${ruleLabel(rule)}: ${row.reached} of these ${made} lineup${made === 1 ? "" : "s"} hold${row.reached === 1 ? "s" : ""} ${rule.n} or more of its men, over its ${rule.max}%.`,
          ]
        : [];
    })
    .join(" ");
}

/** " around the men you hold (A, B)" in a Late Optimize run that holds men, "" in any other. */
const aroundHeld = (s, lockedMen) =>
  s.late && lockedMen.length ? ` around the men you hold${heldNames(s, lockedMen)}` : "";

/**
 * After a build that made no lineup: the note naming the settings of his that collide (collisions.js), or null when they are not the cause. The Rules among them are
 * marked for the result's logic rows (s.logicCollide), with the words of the limits they collide with. noneSure: the search showed that no lineup exists. onlySure:
 * an answer that is not certain is null too, and marks nothing.
 */
function collideNote(
  { players, lockSet, exSet, lockedMen, pool },
  mode,
  s,
  { noneSure = false, onlySure = false } = {},
) {
  // The total ownership cap also leaves out the men with no projected ownership: with it loosened they can be used.
  const widePool =
    s.maxTotalOwn == null ? pool : preparePool(players, mode, { ...s, maxTotalOwn: null }, lockSet, exSet).pool;
  const onLineup = (men) => {
    s.metLineup = men; // where a search that finds no first lineup starts from (metSeed)
  };
  const hit = findCollision({ pool, widePool, lockedMen, mode, s, typedRules: s.typedRules, noneSure, onLineup });
  if (!hit || (onlySure && !hit.sure)) return null;
  s.logicCollide = {
    xs: hit.named.filter((x) => x.kind === "rule").map((x) => x.key.x),
    limits: hit.named.filter((x) => x.kind !== "rule").map((x) => x.words),
    sure: hit.sure,
    named: hit.named.map(({ kind, key }) => ({
      kind,
      key: kind === "rule" ? key.x : kind === "own" ? s.ownRules.indexOf(key) : key,
    })),
  };
  return collisionWords(hit, aroundHeld(s, lockedMen));
}

/**
 * A Cash build's check before its search, which can take minutes to show that no lineup exists: the collision's note when it is certain, and the build ends there. Null when
 * a lineup is found (at once, in nearly every build), the answer is not certain or nothing can be named: the search then runs as it would without this.
 */
const earlyClash = (run, mode, s) => (mode === "Cash" ? collideNote(run, mode, s, { onlySure: true }) : null);

/** A man our minutes engine has not playing (our own injury feeds: figures.js outFor; TwoGun's status is never read, Adam 11-19), unless he put him In himself; his own Out always holds. Whatever his projection, the
 *  pool never holds him (RULES R4); a man the caller locks, hand-picks or pins is its explicit choice and is named in the run's note instead. */
export const isNotPlaying = (p) => outFor(p, { engine: true });
/** A man whose playing is not known (minutes/board.js applyOurs play_unknown: no engine row, or no feed of ours can judge his team): never in the pool unless he put him In (review 11-19, money); skipped with UNKNOWN_WHY. */
export const playUnknown = (p) => p?.play_unknown === true && p?.his !== "in";

/** What a man lacks for this run, as phrases ("no salary"); empty when he is eligible. */
function gaps(p, mode, s) {
  const g = [];
  const figure = (v, label) => {
    if (v == null) g.push(`no ${label}`);
    else if (!isNum(v)) g.push(`a ${label} that is not a number`);
  };
  if (typeof p.dk_id !== "string" || !p.dk_id) g.push("no DraftKings id");
  if (p.salary == null) g.push("no salary");
  else if (!isSalary(p.salary)) g.push("a salary that is not a positive whole number");
  // Both modes score the projection, or Cash the floor made from it; nothing else is needed to score a man.
  figure(p.projection, "projection");
  if (s.buildOn === "floor" && isNum(p.projection)) figure(p.floor, "floor");
  if (!Array.isArray(p.roster_positions) || !p.roster_positions.length) g.push("no roster positions");
  if (p.team == null) g.push("no team");
  if (p.game == null) g.push("no game");
  if (s.maxTotalOwn != null) figure(p.proj_own, "projected ownership (the total-ownership cap needs it)");
  // The search's cap check assumes none below zero, and an ownership rule would count him as under any line. The rules alone do not need the figure: a man with none never counts.
  if ((s.maxTotalOwn != null || s.ownRules.length || s.logicOwn) && isNum(p.proj_own) && p.proj_own < 0)
    g.push("a projected ownership below zero");
  return g;
}

/**
 * One lineup of the fast GPP build: the local search, then (variance off) a short exact run from its answer, which improves it or proves
 * it best. Returns { set, proven }; set null with proven false means no legal lineup was found in the budget. With variance each search
 * scores its own varied projections; the men's own figures are untouched.
 */
function fastSearch(ctx, s, cuts, maxShared, firstFit = false) {
  const run = s.fastRun,
    start = baseState(ctx),
    varied = s.variancePct != null;
  const vals = varied && !firstFit ? jitter(ctx.val, s.variancePct, run.random) : ctx.val;
  const seed =
    fastLineup({ ctx, s, start, cuts, maxShared, vals, rng: run.rng, firstFit }) ?? metSeed(ctx, s, cuts, maxShared);
  if (seed) {
    const broke = checkFastLineup(ctx, s, start, seed, cuts, maxShared);
    if (broke) throw new Error(`The fast search produced an illegal lineup: ${broke}.`);
    if (firstFit) return { set: seed, proven: true };
    if (varied) return { set: seed, proven: false };
    if (run.exactLeft <= 0 || (!ctx.bound && run.bounds >= FAST_BOUNDS)) return { set: seed, proven: false };
    if (!ctx.bound) {
      ctx.bound = buildBound(ctx, s, start);
      run.bounds++;
    }
    const r = solve(ctx, s, cuts, maxShared, false, seed, Math.min(FAST_EXACT_STEPS, run.exactLeft));
    run.exactLeft -= r.steps;
    return r;
  }
  // The test the exact search runs first: failing it at the root shows there is none, at no cost to the allowance.
  if (!canFinish(ctx, s, start, 0, N - ctx.lockedMen.length, start.baseSal, start.baseOwn))
    return { set: null, proven: true };
  // The local search found none: the exact search looks, or shows there is none, within what is left of the build's allowance.
  if (run.finds >= FAST_FINDS || run.findLeft <= 0) return { set: null, proven: false };
  run.finds++;
  if (!ctx.bound) ctx.bound = buildBound(ctx, s, start);
  const r = solve(ctx, s, cuts, maxShared, firstFit || varied, null, Math.min(FAST_FIND_STEPS, run.findLeft));
  run.findLeft -= r.steps;
  // Under variance the first legal lineup is taken, so it is proven nothing; set null with proven true still means none exists.
  return varied && !firstFit ? { set: r.set, proven: r.set ? false : r.proven } : r;
}

/**
 * Under the newer logic rules, the lineup the collision check met every setting with (collideNote), as pool indexes to start a search from when the local search found none,
 * or null when there is none, or it is not a legal one for this search (another man held, too close to an earlier lineup).
 */
function metSeed(ctx, s, cuts, maxShared) {
  if (!ctx.logicRows.length || !s.metLineup) return null;
  const held = new Set(ctx.lockedMen.map((p) => p.dk_id)),
    at = new Map(ctx.sorted.map((p, i) => [p.dk_id, i]));
  const set = s.metLineup.filter((p) => !held.has(p.dk_id)).map((p) => at.get(p.dk_id));
  if (set.some((i) => i == null)) return null;
  return checkFastLineup(ctx, s, baseState(ctx), set, cuts, maxShared) ? null : set;
}

/**
 * One lineup of an exact build. Under the newer logic rules (ctx.logicRows) the local search hands it a first lineup: its own first dive takes the best men in turn, which a
 * salary limit can leave with no way to fill the cap, and with no lineup in hand the bound closes nothing. The answer is the same one, ties included (solve's seedUnder).
 */
function exactSearch(ctx, s, cuts, maxShared, firstFit = false) {
  if (!ctx.logicRows.length) return solve(ctx, s, cuts, maxShared, firstFit);
  const start = baseState(ctx);
  const seed =
    fastLineup({ ctx, s, start, cuts, maxShared, vals: ctx.val, rng: seededRandom(FAST_SEED), firstFit }) ??
    metSeed(ctx, s, cuts, maxShared);
  const broke = seed && checkFastLineup(ctx, s, start, seed, cuts, maxShared);
  if (broke) throw new Error(`The fast search produced an illegal lineup: ${broke}.`);
  return solve(ctx, s, cuts, maxShared, firstFit, seed, s.maxSteps, null, 3 * EPS);
}

const fastStopNote = (r) =>
  `The fast GPP search found no legal lineup ${r + 1} within its budget under these settings; loosen a setting or build fewer.`;

/** A fast build's lineups, best real projection first (under raises and cuts, best adjusted total first: what the build chose them on), and its one line. */
function finishFast(lineups, s, note) {
  lineups.sort((a, b) => (b.adjusted ?? b.projection) - (a.adjusted ?? a.projection));
  const open = lineups.filter((l) => !l.proven).length;
  const line = !lineups.length
    ? null
    : s.variancePct != null
      ? `Variance ±${s.variancePct}%: each lineup was searched on varied projections; the numbers shown are the real ones.`
      : open
        ? `Fast GPP build: ${open} of ${lineups.length} lineups are the best found, not proven best.`
        : null;
  return [note, line].filter(Boolean).join(" ") || null;
}

/** Throws when a pinned man is not in his pinned slot of `slots` (SLOTS order): the last guard before a lineup is returned. */
export function assertPinned(slots, pinned) {
  const off = Object.entries(pinned ?? {}).filter(([id, slot]) => slots[SLOTS.indexOf(slot)]?.dk_id !== id);
  if (off.length)
    throw new Error("Optimizer moved a pinned player: " + off.map(([id, slot]) => `${id} at ${slot}`).join(", "));
}

/**
 * A lineup as the result holds it. With raises or cuts in force (lx.boosts) it also carries adjusted, its total under the rules whose condition it meets on the
 * figure the search maximized (recounted from its men: exact-search.js boostedTotal), adjusted_on ("projection", or "floor" in a Cash run built on floors), and
 * fired, the ids of those rules; projection stays the plain total of the men's own figures.
 */
function lineupOf(men, proven, refMs, pinned, lx = null, buildOn = "projection") {
  // Who is in the lineup is settled; only the seating is chosen here, for late swap (plain order when a tip is unreadable).
  // A pinned man is never re-seated; a hand-picked man is just a man in the lineup and may take any slot his positions allow
  // (Adam, 2:58 PM ET 2026-10-29).
  const placed = arrangeForLateSwap(men, { refMs, pinned });
  const slots = placed.slots;
  const check = checkLineup(slots);
  if (!check.ok) throw new Error("Optimizer produced an illegal lineup: " + check.reasons.join(" "));
  assertPinned(slots, pinned);
  const sum = (f) => (men.some((p) => !isNum(p[f])) ? null : round2(men.reduce((t, p) => t + p[f], 0)));
  const teams = {};
  for (const p of [...men].sort((a, b) => byIdOrder(a.team, b.team))) teams[p.team] = (teams[p.team] ?? 0) + 1;
  const lineup = {
    slots,
    salary: men.reduce((t, p) => t + p.salary, 0),
    projection: sum("projection"),
    total_own: sum("proj_own"),
    games: new Set(men.map((p) => p.game)).size,
    teams,
    proven,
    late_swap: placed.arranged,
  };
  const on = buildOn === "floor" ? "floor" : "projection";
  if (lx?.boosts?.length && men.every((p) => isNum(p[on]))) {
    const b = boostedTotal(lx, men, (p) => p[on]);
    lineup.adjusted = round2(b.adjusted);
    lineup.adjusted_on = on;
    lineup.fired = lx.boosts.filter((r) => b.fired.includes(r.x)).map((r) => r.id);
  }
  return lineup;
}

/** True when late-swap pins are in the run. */
const latePinned = (s) => Object.keys(s.pinned).length > 0;
/** How the men held in every lineup are named: "locked", "locked or pinned" (late swap) or "locked or hand-picked". */
const heldWord = (s) =>
  latePinned(s) ? (s.late ? "locked or Started" : "locked or pinned") : s.hand ? "locked or hand-picked" : "locked";
/** A Late Optimize refusal names the men it holds, since they are all his own marks: " (A, B)"; "" in any other run. */
const heldNames = (s, men) => (s.late && men.length ? ` (${men.map((p) => p.name).join(", ")})` : "");

/** Checks the locked men and the team minimums against what is available; returns a plain-English reason no lineup can exist, or null. */
export function startProblem(lockedMen, pool, s) {
  const pinned = latePinned(s),
    held = heldWord(s);
  if (lockedMen.length > N) return `${lockedMen.length} players are ${held}; a lineup holds ${N}.`;
  const placed = assign(lockedMen, { pinned: s.pinned });
  if (!placed.ok)
    return `No legal roster slot for ${s.hand ? "locked or hand-picked" : "locked"}: ${placed.unplaced.map((p) => p.name).join(", ")}${pinned ? (s.late ? " (around the Started men)" : " (around the pinned players)") : ""}.`;
  const salary = lockedMen.reduce((t, p) => t + p.salary, 0);
  if (salary > s.cap)
    return `The ${s.hand ? "locked and hand-picked" : s.late ? held : "locked"} players' salary ${money(salary)}${heldNames(s, lockedMen)} is over the ${money(s.cap)} cap.`;
  // With 8 held men no search step runs, so this is the one check of their ownership against the cap.
  const heldOwn = lockedMen.reduce((t, p) => t + p.proj_own, 0);
  if (s.maxTotalOwn != null && heldOwn > s.maxTotalOwn + EPS)
    return `The ${held} players' total ownership ${round2(heldOwn)}% is over the ${s.maxTotalOwn}% limit.`;
  const heldHits = ruleCounts(s.ownRules, lockedMen),
    past = s.ownRules.find((r, x) => r.dir === "max" && !ruleMet(r, heldHits[x]));
  if (past) return `The ${held} players already break the ownership rule ${ruleWords(past)}.`;
  // An at-least rule the open slots cannot reach around the held men (Adam 9:26 PM 12-08: say so plainly, never an empty result).
  const short = s.ownRules.find((r, x) => r.dir === "min" && heldHits[x] + (N - lockedMen.length) < r.count);
  if (short)
    return `With ${lockedMen.length} players ${held} (${heldHits[s.ownRules.indexOf(short)]} of them ${short.side} ${short.pct}% owned), the ${N - lockedMen.length} open slot${N - lockedMen.length === 1 ? "" : "s"} cannot reach the ownership rule ${ruleWords(short)}.`;
  if (new Set([...lockedMen, ...pool].map((p) => p.game)).size < s.minGames) return ONE_GAME_NOTE;
  const byTeam = {};
  for (const p of lockedMen) byTeam[p.team] = (byTeam[p.team] ?? 0) + 1;
  for (const [t, c] of Object.entries(byTeam)) {
    const max = s.teamOverrides[t]?.max ?? s.teamMax;
    if (c > max) return `${c} ${held} players are from ${t}; the most allowed is ${max}.`;
  }
  for (const [t, o] of Object.entries(s.teamOverrides).sort(([a], [b]) => byIdOrder(a, b))) {
    if (o.min == null) continue;
    const have = [...lockedMen, ...pool].filter((p) => p.team === t).length;
    if (have < o.min)
      return `${t} has ${have} available player${have === 1 ? "" : "s"} in this run; the ${t} minimum is ${o.min}.`;
  }
  return gameProblem(lockedMen, pool, s);
}

/** Why the game limits cannot hold before any search runs, naming the game; null when no such reason shows. */
function gameProblem(lockedMen, pool, s) {
  const limits = Object.entries(s.gameOverrides).sort(([a], [b]) => byIdOrder(a, b));
  if (!limits.length) return null;
  const men = [...lockedMen, ...pool],
    held = heldWord(s);
  const count = (list, f) => list.filter(f).length;
  const players = (c) => `${c} player${c === 1 ? "" : "s"}`;
  const teamsIn = (g) => [...new Set(men.filter((p) => p.game === g).map((p) => p.team))];
  // A team min counts toward a game only when the team plays no other game: otherwise another game could meet it.
  const teamMinIn = (t, g) => (men.every((p) => p.team !== t || p.game === g) ? (s.teamOverrides[t]?.min ?? 0) : 0);
  for (const [g, o] of limits) {
    const heldHere = count(lockedMen, (p) => p.game === g);
    if (o.max != null && heldHere > o.max)
      return `${players(heldHere)} ${heldHere === 1 ? "is" : "are"} ${held} from ${g}; the most allowed from that game is ${o.max}.`;
    const teamNeed = teamsIn(g).reduce((c, t) => c + teamMinIn(t, g), 0);
    if (o.max != null && teamNeed > o.max)
      return `The team minimums in ${g} need ${players(teamNeed)}; the most allowed from that game is ${o.max}.`;
    if (!o.min) continue;
    if (o.min >= N)
      return `The ${g} minimum is ${o.min}, but DraftKings needs players from at least two games, so one game can fill at most ${N - 1} slots.`;
    const have = count(men, (p) => p.game === g);
    if (have < o.min) return `${g} has ${players(have)} available in this run; the ${g} minimum is ${o.min}.`;
    const room = teamsIn(g).reduce(
      (c, t) =>
        c +
        Math.min(
          count(men, (p) => p.team === t && p.game === g),
          s.teamOverrides[t]?.max ?? s.teamMax,
        ),
      0,
    );
    if (room < o.min) return `The team limits allow ${players(room)} from ${g}; the ${g} minimum is ${o.min}.`;
  }
  // What each game can supply at most, under its max and its teams' limits: it must fill the lineup, from at least two games.
  const maxes = limits
    .filter(([, o]) => o.max != null)
    .map(([g, o]) => `${g} at most ${o.max}`)
    .join(", ");
  const capacity = (g) =>
    Math.min(
      s.gameOverrides[g]?.max ?? N,
      teamsIn(g).reduce(
        (c, t) =>
          c +
          Math.min(
            count(men, (p) => p.team === t && p.game === g),
            s.teamOverrides[t]?.max ?? s.teamMax,
          ),
        0,
      ),
    );
  const roomy = [...new Set(men.map((p) => p.game))].map((g) => [g, capacity(g)]).filter(([, c]) => c > 0);
  const fillable = roomy.reduce((c, [, n]) => c + n, 0);
  if (roomy.length < s.minGames && maxes)
    return `The game limits (${maxes}) leave players from ${roomy.length === 1 ? `only ${roomy[0][0]}` : "no game"}; DraftKings needs players from at least two games.`;
  if (fillable < N && maxes)
    return `The game limits (${maxes}) with the team limits allow ${players(fillable)}; a lineup holds ${N}.`;
  // Games share no men, so what each must supply adds up. Each game supplies the most of its minimum and its teams' (their minimums, or their held men).
  const needOf = (g) =>
    Math.max(
      s.gameOverrides[g]?.min ?? 0,
      teamsIn(g).reduce(
        (c, t) =>
          c +
          Math.max(
            teamMinIn(t, g),
            count(lockedMen, (p) => p.team === t && p.game === g),
          ),
        0,
      ),
    );
  const total = [...new Set(men.map((p) => p.game))].reduce((c, g) => c + needOf(g), 0);
  const named = limits.filter(([, o]) => o.min > 0).map(([g, o]) => `${g} at least ${o.min}`);
  if (total > N && named.length)
    return `The game minimums (${named.join(", ")}) with the other minimums and ${held} players need ${total} players; a lineup holds ${N}.`;
  return null;
}

/** The game limits in words, for the note when the search finds no lineup under them; "" with none. */
function gameLimitWords(s) {
  const words = Object.entries(s.gameOverrides)
    .sort(([a], [b]) => byIdOrder(a, b))
    .flatMap(([g, o]) => {
      if (o.min != null && o.max != null) return [`${g} ${o.min} to ${o.max}`];
      return o.min != null ? [`${g} at least ${o.min}`] : o.max != null ? [`${g} at most ${o.max}`] : [];
    });
  return words.join(", ");
}

/**
 * The hand-picked men come from the request, so their errors never end "in this slate file" (the server reads that ending
 * as its own data's fault): each must be on the slate, once, not excluded, and have every figure the run needs.
 * Returns the reason, or null.
 */
function checkHandPicked(players, handPicked, exSet, mode, s) {
  if (new Set(handPicked).size !== handPicked.length) return "A hand-picked man is listed twice.";
  if (handPicked.length > N) return `At most ${N} men can be hand-picked; this run has ${handPicked.length}.`;
  const byId = new Map(players.map((p) => [p.dk_id, p]));
  for (const id of handPicked) {
    const p = byId.get(id);
    if (!p) return `Hand-picked player ${id} is not on this slate.`;
    if (exSet.has(id))
      return `${p.name} is hand-picked and excluded; remove the exclude or take him out of the lineup.`;
    const g = gaps(p, mode, s);
    if (g.length)
      return `Hand-picked ${p.name} has ${g.join(", ")} in this slate file, so no lineup with him can be scored.`;
  }
  return null;
}

/** Splits the players into locked men, the eligible pool and the skipped list; returns { lockedMen, pool, skipped } or { error }. */
export function preparePool(players, mode, s, lockSet, exSet) {
  const skipped = [];
  const byId = new Map();
  for (const p of players) {
    const g = gaps(p, mode, s);
    if (g.includes("no DraftKings id")) {
      skipped.push({ dk_id: null, name: p.name ?? null, why: `${g.join(", ")} in this slate file` });
      continue;
    }
    if (byId.has(p.dk_id)) return { skipped, error: `DraftKings id ${p.dk_id} appears twice in this slate file.` };
    byId.set(p.dk_id, { p, g });
  }
  for (const id of Object.keys(s.exposure))
    if (!byId.has(id)) return { skipped, error: `Player ${id} has a Min % or Max % and is not on this slate.` };
  for (const id of exSet)
    if (!byId.has(id)) return { skipped, error: `Excluded player ${id} is not in this slate file.` };
  for (const id of lockSet) {
    if (!byId.has(id))
      return {
        skipped,
        error: s.late ? `Your Lock ${id} is not on this slate.` : `Locked player ${id} is not in this slate file.`,
      };
    if (exSet.has(id)) return { skipped, error: `${byId.get(id).p.name} is both locked and excluded.` };
  }
  // Pins come from the request, so their errors never end "in this slate file" (the server reads that ending as its own data's fault).
  const slotTaken = new Map();
  for (const [id, slot] of Object.entries(s.pinned)) {
    if (!byId.has(id)) return { skipped, error: `Pinned player ${id} is not on this slate.` };
    const { p, g } = byId.get(id);
    if (exSet.has(id)) return { skipped, error: `${p.name} is both pinned and excluded.` };
    if (g.length)
      return {
        skipped,
        error: `Pinned ${p.name} has ${g.join(", ")} in this slate file, so no lineup with him can be scored.`,
      };
    if (!p.roster_positions.includes(slot))
      return { skipped, error: `${p.name} cannot be pinned at ${slot}; he can play ${p.roster_positions.join(", ")}.` };
    if (slotTaken.has(slot))
      return { skipped, error: `${slotTaken.get(slot)} and ${p.name} are both pinned at ${slot}.` };
    slotTaken.set(slot, p.name);
  }
  // A pinned man is in the lineup, like a locked one. Pinned men go first, so a locked man with no slot left around the
  // pins is the one the start check names.
  lockSet = new Set([...Object.keys(s.pinned), ...lockSet]);
  const pool = [];
  for (const { p, g } of byId.values()) {
    if (exSet.has(p.dk_id) || lockSet.has(p.dk_id)) continue;
    if (isNotPlaying(p)) skipped.push({ dk_id: p.dk_id, name: p.name, why: OUT_WHY });
    else if (playUnknown(p)) skipped.push({ dk_id: p.dk_id, name: p.name, why: UNKNOWN_WHY });
    else if (g.length) skipped.push({ dk_id: p.dk_id, name: p.name, why: `${g.join(", ")} in this slate file` });
    else pool.push(p);
  }
  skipped.sort(
    (a, b) =>
      (a.dk_id == null) - (b.dk_id == null) ||
      byIdOrder(a.dk_id ?? "", b.dk_id ?? "") ||
      byIdOrder(a.name ?? "", b.name ?? ""),
  );
  const lockedMen = [...lockSet].map((id) => byId.get(id));
  const lockedGaps = lockedMen.filter(({ g }) => g.length);
  // A late swap Lock comes from the request, as a pin does, so this is worded as the request's fault, never the slate file's.
  if (s.late && lockedGaps.length)
    return {
      skipped,
      error: lockedGaps
        .map(
          ({ p, g }) =>
            `Your Lock ${p.name} has ${g.join(", ")} in this slate file, so no lineup with him can be scored.`,
        )
        .join(" "),
    };
  if (lockedGaps.length)
    return {
      skipped,
      error: lockedGaps.map(({ p, g }) => `${p.name} has ${g.join(", ")} in this slate file`).join("; ") + ".",
    };
  return { lockedMen: lockedMen.map(({ p }) => p), pool, skipped, lockSet };
}

/**
 * optimize({ players, mode: "Cash" | "GPP", settings, locked: [dk_id], excluded: [dk_id], refMs }) → { lineups, skipped, note, error }.
 * refMs (milliseconds; default the clock now) picks the year of a year-less tip stamp; it changes only the seating.
 * settings.count defaults to DEFAULT_COUNT (standard D9), so a caller wanting one lineup must say so.
 * note (null or a sentence) says why fewer lineups than asked came back; error (null or a sentence) says why the run could not start.
 * Each lineup: { slots (SLOTS order), salary, projection, total_own (null if any man's is missing), games, teams,
 * proven (false when a step limit or the fast GPP budget stopped the search before proving that lineup best, and always under variance), late_swap (true when the
 * slots are in late-swap order, later tips in the more flexible slots; false when a man's tip is missing or unreadable
 * and the slots are the plain placement) }.
 * settings.exposure (B10): { dk_id: { min?, max? } }, percentages of the lineups asked (exposure.js); with none that binds the
 * search below runs exactly as it would without it. Refused with pins: they do not apply in late swap.
 * settings.pinned (late swap): { dk_id: slot }; each pinned man is in every lineup at exactly that slot, counts toward the
 * cap, team limits and ownership rules like a locked man, and is never re-seated. Pins work in Cash and GPP.
 * settings.gameOverrides: { game: { min?, max? } }, men from either team in that game; a min is a hard requirement.
 * settings.buildOn (Cash only): "projection" (the default) or "floor", the number the search maximizes and the lineups come back best first by; a lineup's `projection` is its projected total either way.
 * GPP is the fast build (fast-search.js): every hard rule holds, a lineup may be not proven best, and the note says so in one line.
 * Naming settings.maxSteps below the app's no-limit value asks for the exact search; Cash always has it.
 * settings.variancePct (GPP only): each lineup is searched on every man's projection varied by a uniform plus or minus that percent,
 * drawn from `random`; the lineups keep the real figures and come back best real projection first.
 * seed (the 11-13 audit: a variance build must be reproducible): a whole number 0 to MAX_SEED; when given, `random` is seededRandom(seed), so the same
 * seed, settings and players give the same lineups. Anything else given as a seed is refused.
 * handPicked (the working lineup, Adam 5:34 PM ET 2026-10-29): [dk_id]; each is in every lineup as if locked for this run
 * only, in Cash and GPP, under every other setting. He holds no slot: he may sit in any slot his positions allow (Adam,
 * 2:58 PM ET 2026-10-29: "that doesn't mean he HAS to be locked in at SG ... He can play either position").
 * late (build-route.js, a Late Optimize run): `locked` are his Lock men of that run, at any slot around the pins, so a refusal names the men held
 * and an at-most ownership rule they already break is held to what they hold, as for pinned men.
 * oneEntry (lateswap/actions.js runFill, a spot's re-fill on the Entries screen, with pins or none): the lineups are choices for one entry, not a build, so his shared rules and
 * expo limits are read on each of them (logicPlan, oneByOne).
 * avoid ([[dk_id]], lineups made elsewhere): every lineup of this run also differs from each of them by minUnique, held men counted as between the run's own lineups. One that shares
 * so many held men that minUnique cannot be reached must share no other man; when all the held men are one of them there is no lineup. A run given avoid (an empty list too) that
 * makes no lineup also returns collision when his settings are the cause: the smallest set of them that leaves none, [{ kind, key }] (collisions.js; key a rule's place in
 * his list; never named on a guess, when the check ran out of looks). Left out, nothing changes.
 * avoidSame ([[dk_id]]): lineups this run must not repeat; one man different is enough, whatever minUnique says.
 * settings.logic (Adam's logic rules, the shape in the comment above readLogic): every lineup meets every rule in force, in Cash and GPP, every search path
 * (exposure limits and late swap's fills included); a rule with a share holds in that many of them and an expo limit counts them (share.js). With rules the result carries `logic`, one row per rule (logicReport), and its note names each rule
 * switched off or set aside. When no lineup can be built the note names those of his settings that collide, rules or limits (collisions.js).
 * onProgress (the server's worker, lineup/build-run.js): called with { done: 0, of, skipped, logic? } once the search starts, then with
 * { done, of, lineup } as each lineup finishes. It changes nothing about the search or its result.
 */
export function optimize({
  players,
  mode,
  settings,
  locked = [],
  excluded = [],
  handPicked = [],
  refMs = Date.now(),
  onProgress = null,
  random = Math.random,
  seed = null,
  late = false,
  oneEntry = false,
  avoid = null,
  avoidSame = [],
}) {
  if (mode !== "Cash" && mode !== "GPP") return fail([], 'Mode must be "Cash" or "GPP".');
  if (seed !== null && !isSeed(seed)) return fail([], `The seed must be a whole number from 0 to ${MAX_SEED}.`);
  if (seed !== null) random = seededRandom(seed);
  if (!isNum(refMs)) return fail([], "The reference time for reading tip times must be a number of milliseconds.");
  if (!Array.isArray(players)) return fail([], "Players must be a list.");
  if (!players.every(isPlain)) return fail([], "Each player must be an object.");
  const strings = (a) => Array.isArray(a) && a.every((id) => typeof id === "string");
  if (!strings(locked)) return fail([], "Locked must be a list of DraftKings ids.");
  if (!strings(excluded)) return fail([], "Excluded must be a list of DraftKings ids.");
  if (!strings(handPicked)) return fail([], "Hand-picked men must be a list of DraftKings ids.");
  const lineupLists = (v) => Array.isArray(v) && v.every((ids) => strings(ids) && ids.length <= N);
  if ((avoid !== null && !lineupLists(avoid)) || !lineupLists(avoidSame))
    return fail([], `Lineups to avoid must be lists of at most ${N} DraftKings ids.`);
  const onSlate = (f) => new Set(players.map((p) => p[f]).filter((v) => v != null));
  const read = readSettings(mode, settings, onSlate("team"), onSlate("game"));
  if (read.error) return fail([], read.error);
  const s = read.s;
  s.fastRun = {
    rng: seededRandom(FAST_SEED),
    random,
    findLeft: FAST_FIND_TOTAL,
    finds: 0,
    exactLeft: FAST_EXACT_TOTAL,
    bounds: 0,
    lastProven: false,
  };
  const exSet = new Set(excluded);
  const handProblem = checkHandPicked(players, handPicked, exSet, mode, s);
  if (handProblem) return fail([], handProblem);
  s.hand = handPicked.length > 0;
  s.late = late === true;
  s.oneEntry = oneEntry === true;
  // The same eight men in other slots, or twice in the list, are one lineup to avoid.
  const cut = (least) => (ids) => [[...ids].sort().join("|"), { ids: new Set(ids), least }];
  s.avoid = [...new Map([...avoidSame.map(cut(1)), ...(avoid ?? []).map(cut(s.minUnique))]).values()];
  const lockIds = new Set([...locked, ...handPicked]);
  const result = runSearch(players, mode, s, lockIds, exSet, refMs, onProgress);
  // A man Out who is held anyway (locked, hand-picked or pinned) is his own choice and is honoured with no note (Adam 2:59 PM 12-24: no warnings about Out men in lineups).
  // A man he put In from the Out list has no projected ownership of his own (TwoGun's was made while he was Out and is not used): GPP names him, since its ownership totals count him as 0.
  const noOwn =
    mode === "GPP"
      ? [
          ...new Set(
            result.lineups
              .flatMap((l) => l.slots ?? [])
              .filter((p) => p.his === "in" && p.out_pool && !isNum(p.proj_own))
              .map((p) => p.name ?? p.dk_id),
          ),
        ]
      : [];
  if (noOwn.length)
    result.note = [
      result.note,
      `${noOwn.join(", ")} ${noOwn.length === 1 ? "has" : "have"} no projected ownership (TwoGun's was made while ${noOwn.length === 1 ? "he was" : "they were"} Out and is not used), so the ownership totals count ${noOwn.length === 1 ? "him" : "them"} as 0%; type one to change that.`,
    ]
      .filter(Boolean)
      .join(" ");
  if (avoid !== null && s.logicCollide?.sure && !result.lineups.length) result.collision = s.logicCollide.named;
  // His logic rules: each switched off or set aside is named in the note, never dropped silently; result.logic holds each rule's state and the lineups it touched.
  if (s.logicState && !result.error) {
    const rows = logicReport(s.logicState, result.lineups);
    const hit = s.logicCollide;
    for (const x of hit?.xs ?? []) {
      rows[x].collides = true;
      if (hit.limits.length) rows[x].collides_with = hit.limits; // the limits it collides with, as the note words them
      if (!hit.sure) rows[x].collides_maybe = true;
    }
    result.logic = rows;
    const missed = ruleMisses(s.logicState, rows, result.lineups.length);
    if (missed || s.logicWhy || s.logicNotes.length)
      result.note = [result.note, missed, s.logicWhy, ...s.logicNotes].filter(Boolean).join(" ");
  }
  if (s.usable && !result.error) {
    // One sentence for his ownership rules and the logic rules that read ownership alike. Last: the foot of the result.
    const readers = [...s.ownRules, ...(s.logicOwnRules ?? [])];
    result.note = [result.note, s.liftNote, noFigureNote(s.usable, readers)].filter(Boolean).join(" ") || null;
  }
  return result;
}

/** The sentence when the step limit ended the search on lineup r + 1. */
const stepsNote = (s, r, found) =>
  found
    ? `Search stopped after ${s.maxSteps.toLocaleString("en-US")} steps; lineup ${r + 1} not proven best.`
    : `Search stopped after ${s.maxSteps.toLocaleString("en-US")} steps before finding lineup ${r + 1}.`;

/**
 * The lineups to avoid as cuts for one search: { cuts, room }, the pool men of each and how many of them a lineup may hold; null when the held men are all of one of them, so
 * no lineup can differ. A cut no lineup could break is left out.
 */
function avoidCuts(s, lockedMen, index) {
  const cuts = [],
    room = [];
  for (const { ids, least } of s.avoid) {
    const held = lockedMen.filter((p) => ids.has(p.dk_id)).length;
    if (held === N) return null;
    const open = [...ids].map((id) => index.get(id)).filter((i) => i != null);
    const most = Math.max(0, N - least - held);
    if (open.length <= most) continue;
    cuts.push(new Set(open));
    room.push(most);
  }
  return { cuts, room };
}

/** The note when nothing differs enough from the lineups to avoid. */
const avoidNote = (s) =>
  `No lineup differs by at least ${s.minUnique} player${s.minUnique === 1 ? "" : "s"} from each of the ${s.avoid.length} lineup${s.avoid.length === 1 ? "" : "s"} to avoid under these settings.`;

/**
 * The search a build under Min % and Max % uses (exposure.js): the men `held` count as locked for this one lineup and the men
 * in `out` leave the pool. A cut counts every man the new lineup is sure to share with an earlier one, since who is held changes
 * from lineup to lineup. Dropping men keeps the pool's order, so ties break as they do without limits. under ({ key, s }, ruleChoices): the settings one lineup is
 * searched with when the rules in force change from lineup to lineup too; without it, the build's own.
 */
function limitedSearch(lockedMen, pool, mode, build) {
  const byId = new Map(pool.map((p) => [p.dk_id, p]));
  const contexts = new Map();
  const noLineup = new Set(); // fast build: held and out sets shown to have no lineup; the lineups built only tighten, so none stays none
  const keyOf = (held, out, under) => JSON.stringify([[...held].sort(), [...out].sort(), under?.key]);
  const contextFor = (held, out, under) => {
    const key = keyOf(held, out, under),
      s = under?.s ?? build;
    if (contexts.has(key)) return contexts.get(key);
    const men = [...lockedMen, ...held.map((id) => byId.get(id))];
    const left = pool.filter((p) => !out.has(p.dk_id) && !held.includes(p.dk_id));
    let ctx = null;
    if (!startProblem(men, left, s)) {
      ctx = buildContext(left, men, mode, s);
      if (!s.fast) ctx.bound = buildBound(ctx, s, baseState(ctx));
      ctx.index = new Map(ctx.sorted.map((p, i) => [p.dk_id, i]));
      ctx.avoid = avoidCuts(s, men, ctx.index);
    }
    if (contexts.size >= 16) contexts.clear(); // each holds its bound tables: only the latest few are ever asked again
    contexts.set(key, ctx);
    return ctx;
  };
  return (held, out, built, firstFit, under = null) => {
    const s = under?.s ?? build;
    if (noLineup.has(keyOf(held, out, under))) return { ids: null, proven: true };
    const ctx = contextFor(held, out, under);
    if (!ctx?.avoid) return { ids: null, proven: true };
    const sure = ctx.lockedMen.map((p) => p.dk_id);
    const room = built.map((ids) => N - s.minUnique - sure.filter((id) => ids.includes(id)).length);
    if (room.some((x) => x < 0)) return { ids: null, proven: true }; // the men held already match that lineup too closely
    const cuts = built.map((ids) => new Set(ids.map((id) => ctx.index.get(id)).filter((i) => i != null)));
    cuts.unshift(...ctx.avoid.cuts);
    room.unshift(...ctx.avoid.room);
    const { set, proven } = s.fast
      ? fastSearch(ctx, s, cuts, room, firstFit)
      : exactSearch(ctx, s, cuts, room, firstFit);
    const ids = set && [...sure, ...set.map((i) => ctx.sorted[i].dk_id)];
    if (!s.fast) return { ids, proven };
    if (!firstFit) s.fastRun.lastProven = proven;
    if (!ids && proven) noLineup.add(keyOf(held, out, under));
    return { ids, proven: Boolean(ids) || proven }; // a fast lineup not proven best is still a lineup: the batch goes on
  };
}

/** The settings of a build with shared rules or expo limits by the ones a lineup is asked: (on, shut) -> { key, s }, one copy of s per choice, holding rulesUnder and the lineup share.js's look found. */
function ruleChoices(s) {
  const made = new Map();
  return (on, shut) => {
    const key = [on, shut].map((list) => list.map((r) => r.x).sort((a, b) => a - b)).join("|");
    if (!made.has(key)) made.set(key, { key, s: { ...s, lx: rulesUnder(s.lx, on, shut), metLineup: null } });
    return made.get(key);
  };
}

/** What buildShared (share.js) asks of the optimizer: whether a lineup exists, the best one, and what a lineup's men do to each rule. choice: ruleChoices of this build. */
function sharedParts({ lockedMen, pool }, mode, s, choice, search) {
  const byId = new Map([...lockedMen, ...pool].map((p) => [p.dk_id, p]));
  const counted = new WeakMap(); // a lineup's men of each set: every rule asks, over and over
  const countsOf = (ids) => {
    if (!counted.has(ids)) {
      const men = ids.map((id) => byId.get(id));
      counted.set(
        ids,
        s.lx.atoms.map((atom) => men.filter(atom.test).length),
      );
    }
    return counted.get(ids);
  };
  return {
    shares: s.lx.shared,
    expos: s.lx.expos,
    search: (held, out, built, on, shut) => {
      const r = search(held, out, built, false, choice(on, shut));
      return { ...r, best: s.fast ? s.fastRun.lastProven : r.proven }; // read now: a later look for another lineup overwrites it
    },
    exists: (held, out, on, shut) => {
      const under = choice(on, shut).s,
        men = [...lockedMen, ...held.map((id) => byId.get(id))],
        left = pool.filter((p) => !out.has(p.dk_id) && !held.includes(p.dk_id));
      if (startProblem(men, left, under)) return false;
      const found = lineupMeeting({ pool: left, lockedMen: men, mode, s: under });
      if (found) under.metLineup = found;
      return found && found.map((p) => p.dk_id);
    },
    holds: (rule, ids) => ruleHolds(rule, countsOf(ids)),
    reaches: (limit, ids) => countsOf(ids)[limit.eff[0].a] > limit.eff[0].max,
  };
}

/** Why the shared rules in none of a build's lineups are in none, as the collision notes word it (collisions.js): each with the rules of every lineup; "" when nothing can be named. */
function sharedWhy(run, mode, s, choice, lineups) {
  const rows = logicReport(s.logicState, lineups);
  const always = s.lx.expos.filter((e) => e.most === 0);
  return s.lx.shared
    .filter((rule) => rows[rule.x].held === 0)
    .map((rule) => collideNote(run, mode, { ...choice([rule], always).s }))
    .filter(Boolean)
    .join(" ");
}

/** A build with a Min % or Max % that binds, or with shared rules or expo limits: the start checks, then the batch (exposure.js, share.js). */
function runLimited(limits, players, { lockedMen, pool, skipped, lockSet }, mode, s, exSet, refMs, onProgress) {
  const byId = new Map(players.map((p) => [p.dk_id, p]));
  const usable = new Set(pool.map((p) => p.dk_id));
  const nameOf = (id) => byId.get(id)?.name ?? id;
  const skipWhy = (id) => skipped.find((x) => x.dk_id === id)?.why;
  const why = (id) =>
    usable.has(id)
      ? null
      : exSet.has(id)
        ? "is excluded"
        : skipWhy(id) === OUT_WHY
          ? "is Out"
          : `cannot be scored (${skipWhy(id) ?? "a figure is missing"})`;
  const held = new Set(lockedMen.map((p) => p.dk_id));
  const refused = limitStart(limits, s.count, { nameOf, held, why });
  if (refused) return { lineups: [], skipped, note: refused, error: null };
  for (const id of held) limits.delete(id); // he is in every lineup: his Min is met, and any Max left allows all of them
  const lineups = [];
  onProgress?.(startProgress(s, skipped));
  const run = { players, lockSet, exSet, lockedMen, pool };
  const choice = s.lx?.shared ? ruleChoices(s) : null;
  // What binds every lineup, and so can leave none: a limit that allows none among them, never a shared rule, even one asked of them all.
  const whole = choice
    ? choice(
        [],
        s.lx.expos.filter((e) => e.most === 0),
      ).s
    : s;
  const clashOf = (find) => {
    const words = find(whole);
    if (words) s.logicCollide = whole.logicCollide;
    return words;
  };
  const clash = clashOf((all) => earlyClash(run, mode, all));
  if (clash) return { lineups, skipped, note: clash, error: null };
  const addLineup = (ids, proven, on = null) => {
    const lineup = lineupOf(
      ids.map((id) => byId.get(id)),
      s.fast && !on ? s.fastRun.lastProven : proven, // a build with shared rules hands in the lineup's own (sharedParts)
      refMs,
      s.pinned,
      on ? rulesUnder(s.lx, on, []) : s.lx,
      s.buildOn,
    );
    if (on) lineup.share_rules = on.map((rule) => rule.id); // the shared rules it was built under: a stopped build counts a raise's lineups by it
    lineups.push(lineup);
    onProgress?.({ done: lineups.length, of: s.count, lineup: lineups.at(-1) });
  };
  const search = limitedSearch(lockedMen, pool, mode, s);
  const batch = {
    exposure: s.exposure,
    count: s.count,
    limits,
    search,
    addLineup,
    nameOf,
    stepsNote: (r, found) => (s.fast ? fastStopNote(r) : stepsNote(s, r, found)),
  };
  const made = choice
    ? buildShared({ ...batch, ...sharedParts(run, mode, s, choice, search) })
    : { note: buildLimited({ ...batch, carryOn: s.fast }), noneSure: false };
  if (choice && lineups.length) s.logicWhy = sharedWhy(run, mode, s, choice, lineups);
  // Without noneSure it is not known here whether his settings or a Min % or Max % left none, so the look at all of them is made.
  const collide = lineups.length
    ? null
    : clashOf((all) => collideNote(run, mode, all, { noneSure: made.noneSure && !s.avoid.length }));
  return { lineups, skipped, note: collide ?? (s.fast ? finishFast(lineups, s, made.note) : made.note), error: null };
}

/** The progress message as the search starts; it carries the logic rules' state when he has rules, so a stopped build can still report them (build-run.js). */
const startProgress = (s, skipped) => ({
  done: 0,
  of: s.count,
  skipped,
  ...(s.logicState ? { logic: s.logicState } : {}),
});

/** The search from the pool on: locked (and hand-picked and pinned) men, the start checks, then each lineup in turn. */
function runSearch(players, mode, s, lockIds, exSet, refMs, onProgress) {
  const prep = preparePool(players, mode, s, lockIds, exSet);
  if (prep.error) return fail(prep.skipped, prep.error);
  const { lockedMen, pool, skipped, lockSet } = prep; // lockSet holds the locked and the pinned men
  s.usable = [...lockedMen, ...pool]; // the men an ownership rule could count, for the no-figure note
  s.typedRules = s.ownRules; // as he wrote them, for the words of a collision: late swap may lift a count below
  if (latePinned(s) || s.late) ({ rules: s.ownRules, note: s.liftNote } = liftForHeld(s.ownRules, lockedMen)); // late swap: a broken at most is held, not refused
  const plan = logicPlan(s.logic, {
    players,
    lockedMen,
    pool,
    skipped,
    exSet,
    held: heldWord(s),
    mode,
    count: s.count,
    oneByOne: s.oneEntry,
  });
  s.logicOwnRules = plan?.ownRules ?? [];
  s.lx = plan?.lx ?? null; // exact-search.js buildContext reads it; null leaves every search as it was
  s.logicState = plan?.state ?? null;
  s.logicNotes = plan?.notes ?? [];
  const done = (lineups, note) => ({ lineups, skipped, note, error: null });
  const allPicked = players.length > 0 && players.every((p) => exSet.has(p.dk_id) || lockSet.has(p.dk_id));
  if (!pool.length && lockedMen.length < N && allPicked) return done([], "Every player is excluded.");
  if (!pool.length && !lockedMen.length) {
    const unusable = players.every(
      (p) =>
        typeof p.dk_id !== "string" || !p.dk_id || !Array.isArray(p.roster_positions) || !p.roster_positions.length,
    );
    const allOut = skipped.length > 0 && skipped.every((x) => x.why === OUT_WHY);
    return done(
      [],
      unusable
        ? "No player has roster positions or a DraftKings id in this slate file."
        : allOut
          ? "Every player left is Out."
          : "No player has every figure this run needs in this slate file.",
    );
  }
  const problem = startProblem(lockedMen, pool, s);
  if (problem) return done([], problem);
  const limits = countLimits(s.exposure, s.count);
  if (limits.size || s.lx?.shared) return runLimited(limits, players, prep, mode, s, exSet, refMs, onProgress);

  onProgress?.(startProgress(s, skipped));
  const run = { players, ...prep, exSet };
  const clash = earlyClash(run, mode, s);
  if (clash) return done([], clash);
  const ctx = buildContext(pool, lockedMen, mode, s);
  if (!s.fast) ctx.bound = buildBound(ctx, s, baseState(ctx));
  const maxShared = N - s.minUnique - lockedMen.length;
  const before = s.avoid.length ? avoidCuts(s, lockedMen, new Map(ctx.sorted.map((p, i) => [p.dk_id, i]))) : null;
  if (s.avoid.length && !before) return done([], avoidNote(s));
  const lineups = [],
    cuts = before ? before.cuts : [],
    room = before ? before.room : []; // per cut, the pool men a new lineup may share with it
  let note = null;
  for (let r = 0; r < s.count; r++) {
    if (r > 0 && maxShared < 0) {
      note = `With ${lockedMen.length} players ${heldWord(s)}, no lineup can differ by ${s.minUnique} players from lineup 1.`;
      break;
    }
    const shares = [...room];
    let { set, proven } = s.fast ? fastSearch(ctx, s, cuts, shares) : exactSearch(ctx, s, cuts, shares);
    let collide = null;
    if (s.fast && r === 0 && !set && !proven) {
      collide = collideNote(run, mode, s);
      // Its looks may have met every setting where the local search could not: the build then goes on from that lineup.
      if (!collide && metSeed(ctx, s, cuts, shares)) ({ set, proven } = fastSearch(ctx, s, cuts, shares));
    }
    if (set) {
      cuts.push(new Set(set));
      room.push(maxShared);
      lineups.push(
        lineupOf([...lockedMen, ...set.map((i) => ctx.sorted[i])], proven, refMs, s.pinned, s.lx, s.buildOn),
      );
      onProgress?.({ done: lineups.length, of: s.count, lineup: lineups.at(-1) });
    }
    if (s.fast && !proven && !set) {
      note = collide ?? fastStopNote(r);
      break;
    }
    if (!proven && !s.fast) {
      note = stepsNote(s, r, Boolean(set));
      break;
    }
    if (!set) {
      const words = gameLimitWords(s);
      if (r === 0) collide = collideNote(run, mode, s, { noneSure: !s.avoid.length }); // with lineups to avoid, they may be the cause and not his settings
      note =
        collide ??
        (r === 0
          ? s.avoid.length
            ? avoidNote(s)
            : words
              ? `No lineup meets these settings with these game limits: ${words}.`
              : `No lineup meets these settings${aroundHeld(s, lockedMen)}.`
          : `No other lineup differs by at least ${s.minUnique} player${s.minUnique === 1 ? "" : "s"} from ${r === 1 ? "lineup 1" : `each of lineups 1–${r}`} under these settings.`);
      break;
    }
  }
  return done(lineups, s.fast ? finishFast(lineups, s, note) : note);
}
