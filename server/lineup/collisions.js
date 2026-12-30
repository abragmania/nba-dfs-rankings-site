// Why no lineup can be built: when a build made none, finds a smallest set of Adam's own settings (his Rules, team and game limits, ownership rules and the total
// ownership cap) that leaves no lineup, and words it. optimize.js calls it after a build made zero lineups, and before a Cash
// build's search, which it ends only on a certain answer (earlyClash), so it never changes a lineup. DraftKings' rules, the
// salary cap, his held men and his excludes are never among the settings. Pure and browser-safe: every limit on its work is a count, never a clock, so the
// same build always names the same settings.
import { SLOTS, slotMask } from "../../slots.js?v=024758a55451";
import { ownHits, ruleMet, ruleWords } from "../../own-rules.js?v=024758a55451";
import { EPS, buildBound } from "./bound.js?v=024758a55451";
import { fastLineup, checkFastLineup, seededRandom } from "./fast-search.js?v=024758a55451";
import { isNum, buildContext, baseState, byIdOrder, canFinish, ruleHolds, solve } from "./exact-search.js?v=024758a55451";

const N = SLOTS.length;
/** The exact search's steps one look may take, and all the looks of one build together, and the most looks: past them the answer is worded "may be". */
const LOOK_STEPS = 300_000;
const TOTAL_STEPS = 2_000_000;
const MAX_LOOKS = 150;
/** The local search's work per look: it finds a lineup at once where one is easy to find. */
const LOOK_WORK = 50_000;
const LOOK_SEED = 20261226;

export const ruleLabel = (rule) => `"${rule.name || rule.id}"`;
export const listWords = (names) =>
  names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const menWords = (n) => `${n} ${n === 1 ? "man" : "men"}`;
const count = (men, f) => men.filter(f).length;

/**
 * His settings that can be loosened, in the order they are named, each { kind, key, words, met(men), about(man) }: met says whether a full lineup keeps it, about whether
 * a man counts toward it. One that limits nothing (not set, a default, a min of 0, a max of a whole lineup) is left out. typedRules: his ownership rules as he
 * wrote them, since late swap may search under a lifted count (own-rules.js liftForHeld).
 */
function looseSettings(s, typedRules) {
  const items = [];
  const add = (kind, key, words, met, about) => items.push({ kind, key, words, met, about });
  for (const rule of s.lx?.rules ?? []) {
    const used = atomsIn(rule).map((a) => s.lx.atoms[a]);
    add(
      "rule",
      rule,
      `the rule ${ruleLabel(s.logic[rule.x])}`,
      (men) =>
        ruleHolds(
          rule,
          s.lx.atoms.map((atom) => count(men, atom.test)),
        ),
      (p) => used.some((atom) => atom.test(p)),
    );
  }
  const sorted = (limits) => Object.entries(limits).sort(([a], [b]) => byIdOrder(a, b));
  for (const [t, o] of sorted(s.teamOverrides)) {
    const here = (p) => p.team === t;
    if (o.min > 0) add("teamMin", t, `at least ${menWords(o.min)} from ${t}`, (men) => count(men, here) >= o.min, here);
    if (o.max != null && o.max < N)
      add("teamMax", t, `at most ${menWords(o.max)} from ${t}`, (men) => count(men, here) <= o.max, here);
  }
  // The general limits bind only a team with no limit of its own on that side. A Team min of 1 asks nothing: it binds only a team the lineup already uses.
  const everyTeam = (side, ok) => (men) =>
    men.every((p) => s.teamOverrides[p.team]?.[side] != null || ok(count(men, (q) => q.team === p.team)));
  if (s.teamMin > 1)
    add(
      "allMin",
      null,
      `Team min ${s.teamMin}`,
      everyTeam("min", (c) => c >= s.teamMin),
      () => false,
    );
  if (s.teamMax < N)
    add(
      "allMax",
      null,
      `Team max ${s.teamMax}`,
      everyTeam("max", (c) => c <= s.teamMax),
      () => false,
    );
  for (const [g, o] of sorted(s.gameOverrides)) {
    const here = (p) => p.game === g;
    if (o.min > 0) add("gameMin", g, `${g} at least ${o.min}`, (men) => count(men, here) >= o.min, here);
    if (o.max != null && o.max < N)
      add("gameMax", g, `${g} at most ${o.max}`, (men) => count(men, here) <= o.max, here);
  }
  s.ownRules.forEach((rule, r) =>
    add(
      "own",
      rule,
      ruleWords(typedRules[r]),
      (men) =>
        ruleMet(
          rule,
          count(men, (p) => ownHits(p.proj_own, rule)),
        ),
      (p) => ownHits(p.proj_own, rule),
    ),
  );
  if (s.maxTotalOwn != null)
    add(
      "cap",
      null,
      `Max own ${s.maxTotalOwn}%`,
      (men) => men.every((p) => isNum(p.proj_own)) && men.reduce((t, p) => t + p.proj_own, 0) <= s.maxTotalOwn + EPS,
      () => false,
    );
  return items;
}

/**
 * A lineup meeting every setting and rule of s around the held men, as a list of its men, false when there is shown to be none, or null when the look ran out of steps: how
 * share.js learns which shared rules one lineup can hold together. Its work is bounded in Cash too.
 */
export function lineupMeeting({ pool, lockedMen, mode, s }) {
  const items = looseSettings(s, s.ownRules);
  return looker({ pool, widePool: pool, lockedMen, mode, s, items })(items);
}

/** The sets of men a compiled rule reads, by their places in lx.atoms (its raises and cuts apart, which never decide whether a lineup exists). */
export function atomsIn(rule) {
  const out = new Set(rule.eff.map((e) => e.a));
  const walk = (c) => {
    if (c.op === "cnt") out.add(c.a);
    else if (c.op === "not") walk(c.of);
    else c.of.forEach(walk);
  };
  if (rule.cond) walk(rule.cond);
  for (const a of [...(rule.stack?.ts ?? []), ...(rule.stack?.os ?? [])]) out.add(a);
  return [...out];
}

/** The settings with only `on` of his limits in force. Each other limit is set to what allows everything, not removed: a team's own limit removed would put the general one on it. */
function settingsWith(s, items, on) {
  const off = (kind, key = null) => items.some((x) => x.kind === kind && x.key === key && !on.includes(x));
  const limits = (all, kind) =>
    Object.fromEntries(
      Object.entries(all).map(([k, o]) => [
        k,
        { ...o, ...(off(`${kind}Min`, k) ? { min: 0 } : {}), ...(off(`${kind}Max`, k) ? { max: N } : {}) },
      ]),
    );
  const rules = on.filter((x) => x.kind === "rule").map((x) => x.key);
  return {
    ...s,
    teamOverrides: limits(s.teamOverrides, "team"),
    gameOverrides: limits(s.gameOverrides, "game"),
    teamMin: off("allMin") ? 0 : s.teamMin,
    teamMax: off("allMax") ? N : s.teamMax,
    maxTotalOwn: off("cap") ? null : s.maxTotalOwn,
    ownRules: on.filter((x) => x.kind === "own").map((x) => x.key),
    lx: rules.length ? { atoms: s.lx.atoms, rules, boosts: [] } : null, // raises and cuts never decide whether a lineup exists
  };
}

/**
 * The men worth looking at when only whether a lineup exists is asked, in the order that settles it soonest. A man is left out when a whole lineup's worth of others can each
 * take his place: as cheap, at least as flexible, counting the same toward every limit in `on`. One of them is always free, so a lineup with him means one without
 * him. Two games must stay in it, so his stand-ins are from two games or all from his. The men the limits count come first, the limit with the fewest men first, so
 * a clash shows before the rest of the pool is touched. set must have no min salary, which a cheaper man could break.
 */
function coreMen(men, set, on) {
  const teamHeld = (t) =>
    (set.teamOverrides[t]?.max ?? set.teamMax) < N ||
    (set.teamOverrides[t]?.min ?? 0) > 0 ||
    (set.teamOverrides[t]?.min == null && set.teamMin > 1);
  const gameHeld = (g) => (set.gameOverrides[g]?.max ?? N) < N || (set.gameOverrides[g]?.min ?? 0) > 0;
  const atoms = [...new Set((set.lx?.rules ?? []).flatMap(atomsIn))].map((a) => set.lx.atoms[a]);
  const signOf = (p) =>
    [
      teamHeld(p.team) ? p.team : "",
      gameHeld(p.game) ? p.game : "",
      atoms.map((atom) => (atom.test(p) ? 1 : 0)).join(""),
      set.ownRules.map((r) => (ownHits(p.proj_own, r) ? 1 : 0)).join(""),
    ].join("|");
  const own = (p) => (set.maxTotalOwn != null ? p.proj_own : 0);
  const alike = new Map();
  men.forEach((p) => {
    const sign = signOf(p);
    if (!alike.has(sign)) alike.set(sign, []);
    alike.get(sign).push({ p, mask: slotMask(p), own: own(p) });
  });
  const limits = on
    .map((x) => men.filter(x.about))
    .filter((list) => list.length)
    .sort((a, b) => a.length - b.length)
    .map((list) => new Set(list));
  const turn = (p) => {
    const at = limits.findIndex((list) => list.has(p));
    return at < 0 ? limits.length : at;
  };
  const kept = [];
  for (const [sign, group] of alike) {
    group.sort((a, b) => a.p.salary - b.p.salary || a.own - b.own || byIdOrder(a.p.dk_id, b.p.dk_id));
    group.forEach((x, i) => {
      const better = group.slice(0, i).filter((y) => (x.mask & y.mask) === x.mask && y.own <= x.own);
      const games = new Set(better.map((y) => y.p.game));
      if (better.length < N || (games.size === 1 && !games.has(x.p.game))) kept.push({ p: x.p, sign, turn: turn(x.p) });
    });
  }
  return kept.sort((a, b) => a.turn - b.turn || byIdOrder(a.sign, b.sign) || a.p.salary - b.p.salary).map((x) => x.p);
}

/**
 * The look: a lineup meeting only `on` of his limits, as a list of its men (held men in), false when there is shown to be none, or null when its steps ran out. widePool: the
 * pool without the total ownership cap, which leaves out a man with no projected ownership.
 */
function looker({ pool, widePool, lockedMen, mode, s, items }) {
  let left = TOTAL_STEPS;
  // Whether the men `list`, tried in that order, hold a lineup.
  const exact = (list, set) => {
    // The search takes its men best first, so the order is handed to it as their figure.
    const ranked = list.map((p, i) => ({ ...p, projection: list.length - i }));
    const byRank = { ...set, buildOn: "projection" };
    const ctx = buildContext(ranked, lockedMen, mode, byRank);
    const start = baseState(ctx);
    // Scored at 0, the table says only whether the men left can fill the open slots, which is all that is asked, and is quick to make.
    const zero = new Float64Array(ctx.n);
    const b = buildBound({ ...ctx, val: zero, boundVal: zero }, byRank, { ...start, base: 0, boundBase: 0 });
    ctx.bound = {
      tables: b.tables.slice(0, 1),
      weights: b.weights.slice(0, 1),
      constants: b.constants.slice(0, 1),
    };
    const r = solve(ctx, byRank, [], [], true, null, Math.min(LOOK_STEPS, left));
    left -= r.steps;
    if (r.set) {
      const ids = new Set(r.set.map((i) => ctx.sorted[i].dk_id));
      return list.filter((p) => ids.has(p.dk_id));
    }
    return r.proven ? false : null;
  };
  return (on) => {
    const set = settingsWith(s, items, on);
    const men = set.maxTotalOwn == null ? widePool : pool;
    const ctx = buildContext(men, lockedMen, mode, set);
    const start = baseState(ctx);
    if (!canFinish(ctx, set, start, 0, N - lockedMen.length, start.baseSal, start.baseOwn)) return false;
    const quick = fastLineup({
      ctx,
      s: set,
      start,
      cuts: [],
      maxShared: [],
      vals: ctx.val,
      rng: seededRandom(LOOK_SEED),
      firstFit: true,
      budget: LOOK_WORK,
    });
    if (quick && !checkFastLineup(ctx, set, start, quick, [], []))
      return [...lockedMen, ...quick.map((i) => ctx.sorted[i])];
    if (left <= 0) return null;
    // Without the min salary first: none then means none with it.
    const free = { ...set, minSalary: null };
    let found = exact(coreMen(men, free, on), free);
    if (found && set.minSalary != null) found = left > 0 ? exact(ctx.sorted, set) : null;
    return found && [...lockedMen, ...found];
  };
}

/**
 * The smallest set of places holding at least one of each of `sets` and not already in `tried` (keys), or null when none is left to try. The sets are what each lineup
 * found breaks, so a smaller set of settings than this one is met by one of those lineups.
 */
function smallestHitting(sets, tried, size) {
  const order = [...sets].sort((a, b) => a.length - b.length);
  const every = Array.from({ length: size }, (_, i) => i);
  const pick = (chosen, room) => {
    const open = order.find((set) => !set.some((i) => chosen.includes(i)));
    if (!open && !tried.has(keyOf(chosen))) return chosen;
    if (room === 0) return null;
    for (const i of open ?? every) {
      if (chosen.includes(i)) continue;
      const got = pick([...chosen, i], room - 1);
      if (got) return got;
    }
    return null;
  };
  for (let room = 0; room <= size; room++) {
    const got = pick([], room);
    if (got) return got;
  }
  return null;
}
const keyOf = (places) => [...places].sort((a, b) => a - b).join();

/**
 * A smallest set of his settings that together leave no lineup: { named (the settings, in their own order), sure }, or null when they are not the cause (none even with
 * all of them loosened, or that could not be shown) or a lineup exists after all. When sure, no lineup meets all of `named` and dropping any one of them leaves one; when
 * not, the looks ran out first, and `named` is the likeliest set: every lineup found breaks one of them.
 * Each look asks about the fewest settings that no lineup found so far meets; it ends at the first such set shown to have none. So a look carries only
 * a few limits, which is what keeps a proof short. noneSure: the build itself showed that no lineup meets every setting; without it the first look is at all of them, so
 * a build that can make a lineup is answered null at once. onLineup is handed a lineup that meets every setting, when a look finds one: its men, held men in.
 */
export function findCollision({
  pool,
  widePool = pool,
  lockedMen,
  mode,
  s,
  typedRules = s.ownRules,
  noneSure,
  onLineup = null,
}) {
  const items = looseSettings(s, typedRules);
  if (!items.length) return null;
  const look = looker({ pool, widePool, lockedMen, mode, s, items });
  const whole = noneSure ? null : look(items);
  if (whole) {
    onLineup?.(whole);
    return null;
  }
  const broken = [], // per lineup found, the places of the settings it breaks
    tried = new Set(); // the sets whose look ran out of steps
  let guess = null;
  for (let looks = 0; looks < MAX_LOOKS; looks++) {
    const places = smallestHitting(broken, tried, items.length);
    if (!places) break;
    const on = items.filter((_, i) => places.includes(i));
    const found = look(on);
    if (!on.length && !found) return null;
    if (found === false) return { named: on, sure: true };
    if (found === null) {
      guess ??= on;
      tried.add(keyOf(places));
      continue;
    }
    const breaks = items.flatMap((x, i) => (x.met(found) ? [] : [i]));
    if (!breaks.length) {
      onLineup?.(found);
      return null; // a lineup meets every setting after all
    }
    // A look that contradicts itself is no ground for naming anything; it must not fail the build either, since a Cash build makes this check before its search.
    if (breaks.some((i) => places.includes(i))) return null;
    broken.push(breaks);
    if (looks === MAX_LOOKS - 1) guess ??= on;
  }
  return guess && { named: guess, sure: false };
}

/** The collision as one sentence naming each setting as he sees it on screen. around: " around the men you hold (A, B)" in late swap, else "". */
export function collisionWords({ named, sure }, around = "") {
  const words = named.map((x) => x.words);
  if (named.length === 1)
    return sure
      ? `No lineup can meet ${words[0]} with these settings${around}; turn it off or loosen it.`
      : `No lineup was found that meets ${words[0]} with these settings${around}; it may be the cause, so turn it off or loosen it.`;
  if (!sure)
    return `No lineup was found that meets these together${around}: ${words.join(", ")}; they may be the cause, so loosen or turn one off.`;
  if (named.every((x) => x.kind === "rule"))
    return `No lineup can meet these rules together${around}: ${listWords(words.map((w) => w.replace(/^the rule /, "")))}; turn one off or loosen it.`;
  return `No lineup can meet these together${around}: ${words.join(", ")}; loosen or turn one off.`;
}
