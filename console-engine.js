// The scenario console's model. Pure ES module, no clock, no disk: the page and the server (console-apply.js) run the same arithmetic,
// so what the page shows is what Apply sends. A missing input stays null on the man and is named in `missing`; it is never stood in for.
//
// A team with the engine's inputs (team.tier) always takes our minutes with his marks and typed minutes on top (console-ours.js oursFor; Adam 10:36 AM 12-08: no TwoGun switch). The TwoGun
// arithmetic below runs only for a team with no engine inputs, said on its notes.
// Tonight is TwoGun's board, exactly. For any other scenario S, minutes are Tonight + M(S) - M(Tonight), floored at 0. M is worked from
// scratch: every man playing starts at his usual minutes, then each sitter in team order gives his usual minutes by his shares, rescaled
// to the men playing who are still under their ceiling; what goes over a ceiling goes back in his pool and is shared again, up to 8 passes.
// S empty starts from min_healthy exactly on the row basis.
// Where TwoGun's minutes are in use, Tonight is TwoGun's own (tgTonightOf): a man our feeds have Out whom TwoGun still plays is in the base on his TwoGun minutes and, sitting, hands out exactly
// those minutes (his TwoGun figure is his usual figure and his pool in both runs of M; the money review of 11-20, round 2, item 3). Minutes nobody can take are named on the team foot.
//
// His minutes are king (Adam, 11-06): there is no team total to reach. A man with minutes typed (pins.m) has them, any number from 0 to 48,
// never rescaled. A man flipped to a role (pins.r, console-roles.js) has that role's figure (man.role_min, from the inputs), Out of rotation 0.
// Neither receives a sitter's hand-out, and what either gives up is handed to nobody. Every other man has the rule above, worked with the
// typed and flipped men left out of the hand-outs; a team on Tonight with nothing typed or flipped is the board to the digit. The team's total
// is shown for reference only.
//
// A team: { men: [{ id, name, pos ("PG/SG"), order (his place in TwoGun's row), min (Tonight's minutes), healthy (his usual minutes), cap, usg
//   (his share of the team's usage Tonight, or for a man out, what he comes back with), rate (Tonight's DK points per minute), recipe, out }],
//   tonight: [ids out], healthy_exact, tables: { sitter: { id: weight } } (TwoGun's if_he_sits),
//   handouts: { sitter: { m: { id: percent }, u: { id: percent } } } (his edits), combos: { "a+b": { m: { id: gain }, u: { id: gain } } } }.
// Pins: { m: minutes, u: usage, d: rate, p: projection }, each { id: value }, and r: { id: role } (his role flips). A pin always wins, the ceiling included.
// a: { id: minutes } his minutes adjustment (Adam 6:23 PM 12-23), the one minutes control he has: signed, on top of the man's own figure, read by nothing that works a teammate (minutesFor).
// m is an older file's typed minutes, still read as typed until the slate's one conversion (server/slate/min-adjust.js) turns each into an adjustment; the board's minutes controls write none (a what-if's minutes edit still lays one).
import { isNum } from "./figures.js?v=8192947a615c";
import { oursUse, oursFor } from "./console-ours.js?v=8192947a615c";
import { settleTyped } from "./depth-chart.js?v=8192947a615c";
import { sum, movedOf } from "./console-scenario.js?v=8192947a615c";
export { usageStart, rateAt, scenario, scenarioKept, shareWork, workOf } from "./console-scenario.js?v=8192947a615c";

export const TEAM_USAGE = 100;
/** A usage total this close to 100 is on it; further off is named on the page. A working tolerance. */
export const TOTAL_ROUNDING = 0.1;
/** The most minutes the model hands a man with no cap of his own, unless his usual or Tonight's figure is above it. A pin may go past it. */
export const DEFAULT_CAP = 40;
/** How far a man's points per minute follow his per-minute usage when he has no scoring share (Adam 11-19: his scoring share, man.scoring_share, else this, named on his detail by scoring_why). */
export const RATE_USAGE_SHARE = 0.15;
/** The share of the proportional usage change his rate follows: his scoring share, else RATE_USAGE_SHARE. */
export const usageShareOf = (man) => (isNum(man.scoring_share) ? man.scoring_share : RATE_USAGE_SHARE);
/** The rate's multiplier stays inside this range; a man who reaches an end has it named. */
export const RATE_MULTIPLIER = { min: 0.7, max: 1.3 };
/** A man under this many minutes, Tonight or in the scenario, keeps his rate: his per-minute usage is too thin to read. */
export const LOW_MINUTES = 5;
/** The stated order a sitter's hand-out is looked for in; the first source with an answer wins. */
export const HANDOUT_ORDER = ["saved", "recipe", "twogun_table", "closeness"];
/** How many times one sitter's minutes over the ceilings are shared again. */
export const HANDOUT_PASSES = 8;

const EPS = 1e-9;
const POS_GROUP = { PG: "g", SG: "g", G: "g", SF: "w", F: "w", PF: "b", C: "b" };
export const own = (o, k) => o != null && Object.hasOwn(o, k);

export const keyOf = (ids) => [...ids].sort().join("+");
export const outsOf = (key) => (key ? key.split("+") : []);
export const emptyPins = () => ({ m: {}, a: {}, u: {}, d: {}, p: {}, r: {} });

/** The engine's team from the inputs route's team and his saved record for it (its lineup news entries ride along: role-marks.js newsFlips reads them, Adam 9:30 AM 11-20). */
export const teamFor = (input, record) => ({
  news: record?.news && typeof record.news === "object" && !Array.isArray(record.news) ? record.news : null,
  stamps: record?.stamps && typeof record.stamps === "object" && !Array.isArray(record.stamps) ? record.stamps : null,
  men: input.men,
  tonight: input.tonight ?? [],
  healthy_exact: Boolean(input.healthy_exact),
  tables: input.tables ?? {},
  handouts: record?.handouts ?? {},
  combos: record?.combos ?? {},
  tier: input.tier,
  ...(input.rate_usage ? { rate_usage: input.rate_usage } : {}), // the board's usage inputs: his teammates' DK/min by the board's own rule (console-scenario.js boardRates)
  depth: input.depth ?? null,
  depth_moves: Array.isArray(record?.depth_moves) ? record.depth_moves : null,
  role_marks:
    record?.role_marks && typeof record.role_marks === "object" && !Array.isArray(record.role_marks)
      ? record.role_marks
      : null,
  role_picks:
    record?.role_picks && typeof record.role_picks === "object" && !Array.isArray(record.role_picks)
      ? record.role_picks
      : null,
  pick_at: record?.pick_at ?? null,
  mark_at: record?.mark_at ?? null,
}); // a record's old `source` (the retired TwoGun / Ours switch) is never read (Adam 10:36 AM 12-08)

const positions = (man) => (typeof man.pos === "string" ? man.pos.split("/").filter(Boolean) : []);

/** Position closeness of two men: 3 when they share a position, 2 when they share a group (guard, wing, big), else 1. */
export function closeness(a, b) {
  const pa = positions(a),
    pb = positions(b);
  if (pa.some((p) => pb.includes(p))) return 3;
  const groups = new Set(pa.map((p) => POS_GROUP[p]).filter(Boolean));
  return pb.some((p) => groups.has(POS_GROUP[p])) ? 2 : 1;
}

const hasWeight = (w) => w != null && Object.values(w).some((v) => v > 0);
/** A man's usual minutes: min_healthy where the pull has it, else Tonight's. */
const usualOf = (p) => (isNum(p.healthy) ? p.healthy : isNum(p.min) ? p.min : null);
const figureOf = (p, kind) => (kind === "m" ? usualOf(p) : p.usg);
/** His ceiling: the higher of his row cap (else the default), his usual minutes and Tonight's. */
export const ceilingOf = (p) =>
  Math.max(isNum(p.cap) ? p.cap : DEFAULT_CAP, isNum(p.healthy) ? p.healthy : 0, isNum(p.min) ? p.min : 0);

// One function per source below his saved edits. Each answers { id: weight } for a sitter, or null when it has nothing.
const LOWER_SOURCES = {
  // The board row's own answer to where a man's minutes go when he sits. It speaks of minutes, so usage goes on down the order.
  recipe: (team, sitter, kind) => (kind === "m" ? (team.men.find((x) => x.id === sitter)?.recipe ?? null) : null),
  // TwoGun's saved table holds minutes only too.
  twogun_table: (team, sitter, kind) => (kind === "m" ? (team.tables?.[sitter] ?? null) : null),
  // Closeness times the square root of minutes for minutes, and closeness times usage for usage.
  closeness: (team, sitter, kind) => {
    const s = team.men.find((x) => x.id === sitter);
    if (!s) return null;
    const out = {};
    for (const j of team.men) {
      if (j.id === sitter) continue;
      const v = figureOf(j, kind);
      if (isNum(v)) out[j.id] = closeness(j, s) * (kind === "m" ? Math.sqrt(v) : v);
    }
    return out;
  },
};

/**
 * Who gets a sitter's minutes (kind "m") or usage (kind "u"): { weights: { id: weight }, source, rest_from }. The one place the order
 * is applied (HANDOUT_ORDER). A source counts only if it names a man playing (`playing`: a Set of ids, or all men), so a recipe naming only
 * men who are out falls to the next. His saved percents, a 0 among them, are held as written, and the men he did not name share what is
 * left in the next source's proportions; saved percents over 100 are scaled down to 100.
 */
export function handoutShares(team, sitter, kind, playing = null) {
  let base = null,
    from = null;
  for (const name of HANDOUT_ORDER) {
    if (name === "saved") continue;
    const w = LOWER_SOURCES[name](team, sitter, kind);
    const named = w && playing ? Object.fromEntries(Object.entries(w).filter(([id]) => playing.has(id))) : w;
    if (hasWeight(named)) {
      base = w;
      from = name;
      break;
    }
  }
  const saved = team.handouts?.[sitter]?.[kind];
  if (!saved || !Object.keys(saved).length) return { weights: base ?? {}, source: from, rest_from: null };
  const fixed = Object.values(saved).reduce((s, v) => s + v, 0);
  const weights = {};
  const baseTotal = base
    ? Object.entries(base)
        .filter(([id]) => !own(saved, id))
        .reduce((s, [, v]) => s + v, 0)
    : 0;
  if (base && fixed < 100 && baseTotal > 0)
    for (const [id, v] of Object.entries(base)) if (!own(saved, id)) weights[id] = (v / baseTotal) * (100 - fixed);
  for (const [id, v] of Object.entries(saved)) weights[id] = v;
  return { weights, source: "saved", rest_from: from };
}

/** A sitter's shares renormalised among the men playing: [[man, fraction]]. With nobody named playing, in proportion to their own figure. */
export function sharesAmong(team, sitter, kind, playing, values) {
  const usable = playing.filter((p) => values[p.id] !== null);
  const { weights } = handoutShares(team, sitter, kind, new Set(usable.map((p) => p.id)));
  let w = usable.map((p) => (own(weights, p.id) ? weights[p.id] : 0));
  let total = w.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    w = usable.map((p) => figureOf(p, kind) || 1);
    total = w.reduce((a, b) => a + b, 0);
  }
  return total > 0 ? usable.map((p, i) => [p, w[i] / total]) : [];
}

/** M(S): every man playing on his usual minutes, then each sitter's usual minutes handed out in team order to the men playing and not
 *  `closed` (typed or flipped: they take no hand-out). A man with no figure is left out. `figs`: { id: minutes } that stand for a man's usual figure, as start and as pool (round 2, item 3).
 *  The minutes each sitter left that nobody could take ride on the answer as its non-enumerable `left` ({ sitter id: minutes }). */
export function minutesFromScratch(team, outSet, closed = new Set(), figs = {}) {
  const usual = (p) => (own(figs, p.id) ? figs[p.id] : usualOf(p));
  const live = team.men.filter((p) => !outSet.has(p.id));
  const takers = live.filter((p) => !closed.has(p.id));
  const m = {},
    lost = {};
  for (const p of live) m[p.id] = usual(p);
  const sitters = team.men.filter((p) => outSet.has(p.id)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const s of sitters) {
    let pool = usual(s) ?? 0;
    const shares = sharesAmong(team, s.id, "m", takers, m);
    for (let pass = 0; pass < HANDOUT_PASSES && pool > 1e-6; pass++) {
      const open = shares.filter(([p, f]) => f > 0 && m[p.id] < ceilingOf(p) - EPS);
      const sum = open.reduce((a, [, f]) => a + f, 0);
      if (sum <= 0) break;
      let left = 0;
      for (const [p, f] of open) {
        const want = m[p.id] + pool * (f / sum),
          lim = ceilingOf(p);
        if (want > lim) {
          left += want - lim;
          m[p.id] = lim;
        } else m[p.id] = want;
      }
      pool = left;
    }
    if (pool > 1e-6) lost[s.id] = pool;
  }
  Object.defineProperty(m, "left", { value: lost, enumerable: false });
  return m;
}

/** Pins stay as he set them; everyone else shares what is left in proportion to his figure, up to his ceiling, passing on what he cannot take. */
export function fitKind(team, outSet, modelled, pins, total, ceiling) {
  const out = {};
  const live = team.men.filter((p) => !outSet.has(p.id));
  let fixed = 0;
  for (const p of live)
    if (own(pins, p.id)) {
      out[p.id] = pins[p.id];
      fixed += pins[p.id];
    }
  const open = live.filter((p) => !own(pins, p.id) && modelled[p.id] !== null);
  for (const p of open) out[p.id] = 0;
  for (const p of live) if (!(p.id in out)) out[p.id] = null;
  for (const p of team.men) if (outSet.has(p.id)) out[p.id] = 0;
  const target = Math.max(0, total - fixed);
  for (let round = 0; round < team.men.length + 2; round++) {
    const left = target - open.reduce((s, p) => s + out[p.id], 0);
    if (left < EPS) break;
    const room = open.filter((p) => out[p.id] < ceiling(p) - EPS);
    if (!room.length) break;
    const weigh = room.reduce((s, p) => s + modelled[p.id], 0);
    for (const p of room) {
      const share = weigh > 0 ? modelled[p.id] / weigh : 1 / room.length;
      out[p.id] = Math.min(ceiling(p), out[p.id] + left * share);
    }
  }
  return out;
}

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
export const pinsOnPlaying = (team, outSet, pins) =>
  Object.fromEntries(Object.entries(pins ?? {}).filter(([id]) => team.men.some((p) => p.id === id && !outSet.has(id))));

/**
 * The Tonight the TwoGun-minutes arithmetic starts from (the money review of 11-20, round 2, item 1): where TwoGun's minutes are in use (only a team with no engine inputs, since 12-08), only the Tonight men
 * TwoGun itself has at 0 or does not list (no tg_min above 0). A man our feeds have Out whom TwoGun still plays is then handed out like an added sitter, his saved hand-outs included, so his TwoGun minutes
 * do not go to nobody. Where the engine's minutes are in use the Console's Tonight stands. A man with no tg_min field (an older fixture) stays in it. Pure.
 */
export function tgTonightOf(team, tonightSet) {
  if (oursUse(team).ok) return tonightSet;
  return new Set([...tonightSet].filter((id) => !(team.men.find((p) => p.id === id)?.tg_min > 0)));
}

/** The scenario's minutes before typed and flipped men: Tonight exact (TwoGun's own Tonight, tgTonightOf), Healthy exact on the row basis, a saved combination table's gains,
 *  or the rule at the head of this file with `closed` (typed and flipped men) taking no hand-out. */
export const modelledMinutes = (team, outSet, tonightSet0, closed = new Set()) =>
  modelledWork(team, outSet, tonightSet0, closed).fig;

/**
 * modelledMinutes' work: { fig: { id: minutes }, gain: { id: what this scenario's sitters hand him beyond Tonight's } (a man a standing mark moved takes it on top of his role figure, round 2, item 4),
 * lost: { sitter id: minutes nobody could take } (a sitter added beyond Tonight only) }. A feed-Out man TwoGun plays is on his TwoGun minutes in both runs (round 2, item 3).
 */
function modelledWork(team, outSet, tonightSet0, closed) {
  const tonightSet = tgTonightOf(team, tonightSet0);
  const figure = (fn) => Object.fromEntries(team.men.map((p) => [p.id, outSet.has(p.id) ? 0 : fn(p)]));
  const tonight = (p) =>
    tonightSet.has(p.id) ? 0 : tonightSet0.has(p.id) && isNum(p.tg_min) ? p.tg_min : isNum(p.min) ? p.min : null; // a feed-Out man TwoGun plays: TwoGun's own minutes are his Tonight figure
  const none = (fig) => ({ fig, gain: {}, lost: {} });
  if (sameSet(outSet, tonightSet)) return none(figure(tonight));
  if (outSet.size === 0 && team.healthy_exact) return none(figure((p) => (isNum(p.healthy) ? p.healthy : null)));
  const combo = outSet.size >= 2 ? team.combos?.[keyOf([...outSet])]?.m : null;
  if (combo)
    return {
      fig: figure((p) => {
        const t = tonight(p);
        return t === null ? null : Math.max(0, t + (own(combo, p.id) ? combo[p.id] : 0));
      }),
      gain: { ...combo },
      lost: {},
    };
  const figs = Object.fromEntries(
    team.men
      .filter((p) => tonightSet0.has(p.id) && !tonightSet.has(p.id) && isNum(p.tg_min))
      .map((p) => [p.id, p.tg_min]),
  ); // his TwoGun Tonight figure, start and pool alike
  const now = minutesFromScratch(team, outSet, closed, figs),
    base = minutesFromScratch(team, tonightSet, new Set([...closed, ...Object.keys(figs)]), figs); // in the base he stays on his TwoGun figure, taking no hand-out, so sitting he hands out exactly it
  const gain = Object.fromEntries(
    team.men.filter((p) => !outSet.has(p.id)).map((p) => [p.id, (now[p.id] ?? 0) - (base[p.id] ?? 0)]),
  );
  const lost = Object.fromEntries(Object.entries(now.left).filter(([id, v]) => !tonightSet.has(id) && v > 0.05));
  return {
    fig: figure((p) => {
      const t = tonight(p);
      return t === null ? null : Math.min(ceilingOf(p), Math.max(0, t + gain[p.id]));
    }),
    gain,
    lost,
  };
}

/** A flipped man's minutes for his role: { min, basis }. Out of rotation is 0; the others are his figure from the inputs, null with the reason when missing. */
export function roleMinutes(p, role) {
  if (role === "oor") return { min: 0, basis: "out of rotation", median: false };
  const f = p.role_min?.[role];
  return f && (isNum(f.min) || f.min === null)
    ? { min: f.min, basis: f.basis ?? null, median: f.median === true && isNum(f.min) }
    : { min: null, basis: "no role figure for him in the inputs", median: false };
}

const wholeOf = (v) => String(Math.round(v));
/** The most minutes his adjustment can carry a man to: one game. */
export const ADJUST_CAP = 48;
/** His adjustment's sign and size as shown beside his minutes: "+3", "−2", to the half minute ("+0.2" style under a half, so a small one never reads as none). Pure. */
export function adjText(a) {
  if (!isNum(a) || a === 0) return "";
  const half = Math.round(Math.abs(a) * 2) / 2,
    size = half >= 0.5 ? String(half) : (Math.round(Math.abs(a) * 10) / 10).toFixed(1);
  return `${a > 0 ? "+" : "\u2212"}${size}`;
}
/**
 * His minutes with his adjustment on the model's figure (Adam 6:23 PM 12-23, his one control): the model's figure plus the adjustment, never below 0 nor past ADJUST_CAP; a model with no figure
 * stays without one (R1: nothing stands in for it). Pure.
 */
export const withAdjust = (model, a) =>
  !isNum(model) ? null : !isNum(a) ? model : Math.min(ADJUST_CAP, Math.max(0, Math.round((model + a) * 1000) / 1000));
/**
 * His adjustment as the change he sees (walkthrough 12-24: a press that took the shown 31 to 32 was tagged "+0.5"): the shown whole minutes with it less the shown
 * whole minutes of the model, "+1" there. Where the two round to the same whole number, or the model has no figure, the adjustment itself (adjText), so one is never
 * tagged as none. Pure.
 */
export function adjShown(model, a) {
  if (!isNum(a) || a === 0) return "";
  if (!isNum(model)) return adjText(a);
  const d = Math.round(withAdjust(model, a)) - Math.round(model);
  return d === 0 ? adjText(a) : `${d > 0 ? "+" : "\u2212"}${Math.abs(d)}`;
}

/**
 * The scenario's minutes: { minutes, basis: { id: why, for a typed or flipped man }, model: { id: the figure before his adjustment } }. Typed minutes as typed (an older file's typed numbers); a flipped man
 * on his role's figure; everyone else the modelled figure with typed and flipped men taking no hand-out. Then each man's adjustment (adj: { id: minutes }, pins.a) rides on top of his own figure:
 * it is read by nothing else, so it moves no teammate (Adam 6:23 PM 12-23). A man Out is 0 whatever it says. Nothing is rescaled to any total.
 */
export function minutesFor(
  team,
  outSet,
  tonightSet,
  pins,
  flips,
  implicit = {},
  consoleIds = null,
  calls = {},
  flipMoved = implicit,
  adj = {},
) {
  // consoleIds: every Console-typed man, kept or set aside: no Minutes-page number of his is read (console-tier.js pageVerdicts); calls: callsOf's; flipMoved: the men his own flips moved
  const typed = pinsOnPlaying(team, outSet, pins),
    moved = movedOf(implicit, flips, calls); // his flips, the calls on them, and the men they moved; only his own flips go to the chart as flips
  // the lead's ruling (round 2, item 4): only his typed minutes, his in-scenario flips and the men those flips moved are closed to a sitter's hand-out; a standing-mark call, or a man the marks moved, takes it on top of his role figure
  const shut = [...Object.keys(flips), ...Object.keys(flipMoved).filter((id) => !own(calls, id))];
  const edits = settleTyped(typed, (rest) =>
    modelledMinutes(team, outSet, tonightSet, new Set([...Object.keys(rest), ...shut])),
  ); // a man typed at his own figure is no edit: he takes his hand-out and nobody moves
  const closed = new Set([...Object.keys(edits), ...shut]);
  const work = modelledWork(team, outSet, tonightSet, closed),
    modelled = work.fig;
  const minutes = {},
    basis = {},
    flag = {},
    label = {},
    median = new Set(),
    fromOurs = new Set();
  // Adam 10:36 AM 12-08: always our minutes with his marks and typed minutes on top (the engine knows his flips and the settled edits: a man typed at his own figure is no edit and moves nobody); null with no engine inputs
  const ours = oursFor(team, outSet, flips, edits, true, consoleIds),
    flipFig = ours; // a flipped man's chart figure is the rule's figure for him in his new role
  for (const p of team.men) {
    if (outSet.has(p.id)) {
      minutes[p.id] = 0;
      continue;
    }
    // typed minutes never move a man in the bench order (Adam 6:28 PM 11-18): his label carries the engine's bench spot, worked as if nothing were typed (console-chart.js sorts the bench by it)
    if (own(typed, p.id)) {
      minutes[p.id] = typed[p.id];
      basis[p.id] = "typed";
      const sp = ours?.[p.id]?.label?.spot;
      label[p.id] = { kind: "typed", value: typed[p.id], spot: isNum(sp) ? sp : null };
      continue;
    }
    const chartOwn = own(implicit, p.id) && !own(flips, p.id) ? ours?.[p.id] : null; // a man a flip moved has the engine's own figure
    if (chartOwn && isNum(chartOwn.min)) {
      minutes[p.id] = chartOwn.min;
      basis[p.id] = chartOwn.basis;
      flag[p.id] = chartOwn.flag ?? null;
      label[p.id] = chartOwn.label ?? null;
      fromOurs.add(p.id);
      if (chartOwn.median) median.add(p.id);
      continue;
    }
    if (own(moved, p.id)) {
      const f = flipFig?.[p.id] ?? roleMinutes(p, moved[p.id]); // the engine's figure, a null one included; with no engine inputs his role's figure from the inputs; a call is on his resolved role's figure (callsOf)
      const takes =
        !flipFig && !closed.has(p.id) && isNum(f.min) && isNum(work.gain[p.id]) && Math.abs(work.gain[p.id]) > EPS; // TwoGun's arithmetic: a mark's man takes a sitter's hand-out on top of his role figure (round 2, item 4)
      minutes[p.id] = takes ? Math.min(ceilingOf(p), Math.max(0, f.min + work.gain[p.id])) : f.min;
      flag[p.id] = f.flag ?? null;
      label[p.id] = f.label ?? null;
      basis[p.id] = own(calls, p.id)
        ? `${f.basis ?? "no basis"}; ${calls[p.id].why}`
        : own(implicit, p.id) && !own(flips, p.id)
          ? `${f.basis}; moved by your role flip`
          : f.basis;
      if (f.median) median.add(p.id);
      continue;
    }
    const o = ours?.[p.id];
    if (o) {
      minutes[p.id] = o.min;
      basis[p.id] = o.basis;
      flag[p.id] = o.flag ?? null;
      label[p.id] = o.label ?? null;
      if (isNum(o.min)) fromOurs.add(p.id);
      if (o.median) median.add(p.id);
      continue;
    } // a missing chart figure stays missing, with its reason: TwoGun's number never stands in for it (R1)
    if (ours) {
      minutes[p.id] = null;
      basis[p.id] = "the minutes engine has no inputs for him";
      flag[p.id] = null;
      continue;
    } // TwoGun's number never stands in for the engine's (R1); the team note counts him
    minutes[p.id] = modelled[p.id];
  }
  // his adjustment last, on each man's own figure: nothing above read it, so no teammate's figure moved for it
  const model = {};
  for (const [id, a] of Object.entries(pinsOnPlaying(team, outSet, adj))) {
    model[id] = minutes[id] ?? null;
    minutes[id] = withAdjust(minutes[id], a);
    basis[id] = isNum(model[id])
      ? `${basis[id] ?? "the model's figure"}; ${wholeOf(model[id])} with your ${adjText(a)} adjustment`
      : `${basis[id] ?? "the model has no figure for him"}; your ${adjText(a)} adjustment has no model figure to ride on`;
  }
  return {
    minutes,
    basis,
    model,
    flag,
    label,
    median,
    fromOurs,
    totalNote: ours?.totalNote ?? null,
    lostNote: ours ? null : lostNoteOf(team, work.lost),
  };
}

/** G62 (round 2, item 4): minutes a sitter left that nobody could take (every teammate typed, flipped or at his ceiling), one team-foot sentence, or null. */
function lostNoteOf(team, lost) {
  const name = (id) => team.men.find((p) => p.id === id)?.name ?? id,
    parts = Object.entries(lost ?? {}).map(
      ([id, v]) => `${(Math.round(v * 10) / 10).toFixed(1)} of ${name(id)}'s minutes`,
    );
  return parts.length
    ? `${parts.join(" and ")} went to nobody: every teammate who could take them is typed, flipped or at his ceiling.`
    : null;
}

/**
 * The team foot's hand-out note, or null. (1) G62, the lead 11-20: hand-outs for a man Out on the Tonight the arithmetic starts from (tgTonightOf: on TwoGun's minutes, TwoGun's own Tonight, so a feed-Out
 * man TwoGun plays is handed out and his hand-outs count) do nothing anywhere (his minutes and usage are already shared out in Tonight's figures; usageFor hands out only a man added beyond it), so they
 * are named, kept for when he is Out beyond it again. (2) Hand-out and combination minute edits count only on the TwoGun sharing (modelledMinutes, a team with no engine inputs): named when the engine's minutes are in use.
 */
export function handoutNote(team, engineOk) {
  const name = (id) => team.men.find((p) => p.id === id)?.name ?? id,
    list = (ns) => (ns.length <= 1 ? ns.join("") : `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}`);
  const has = (o, k = "m") => Object.keys(o?.[k] ?? {}).length > 0,
    tonight = tgTonightOf(team, new Set(team.tonight ?? []));
  const idle = Object.entries(team.handouts ?? {})
    .filter(([id, h]) => tonight.has(id) && (has(h) || has(h, "u")))
    .map(([id]) => name(id));
  const idleLine = idle.length
    ? `Your hand-outs for ${list(idle)} do not apply: ${idle.length === 1 ? "he is" : "they are"} Out on Tonight itself, so ${idle.length === 1 ? "his" : "their"} minutes and usage are already shared out.`
    : null;
  const names = !engineOk
    ? []
    : [
        ...Object.entries(team.handouts ?? {})
          .filter(([id, h]) => has(h) && !tonight.has(id))
          .map(([id]) => name(id)),
        ...Object.entries(team.combos ?? {})
          .filter(([, c]) => has(c))
          .map(([k]) => outsOf(k).map(name).join(" + ")),
      ];
  const srcLine = names.length
    ? `Your hand-out minutes for ${names.join(", ")} do not apply: our minutes engine shares an Out man's minutes by its own rules.`
    : null;
  return [idleLine, srcLine].filter(Boolean).join(" ") || null;
}
