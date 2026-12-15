// The console's "ours" minutes (Adam 11-12: one minutes model): the tier engine's (console-tier.js over tiers.js) for the scenario's Outs, there being no second copy of the minutes logic in the console. Pure,
// shared by the page and the server.
// The optimizer is always fed our minutes with his marks and typed minutes on top (Adam 10:36 AM 12-08: the TwoGun / Ours / Ours + my edits switch is gone; R20-R25, R21): the tier engine
// knows his marks and typed minutes, so the other men move with a role mark, and a typed number replaces only its own man. A team with no engine inputs falls back to the Console's sharing of
// TwoGun's minutes, said on the team (console-engine.js). A stored `source` in an old scenario record is never read. The tier engine's inputs are team.tier (server/minutes/tier-inputs.js).
import { badChart, chartFive, fiveNotes } from "./depth-chart.js";
import { tierUse, tierScenario, tierFive, callTimes } from "./console-tier.js";
import { isNum } from "./figures.js";
import { newsFlips, whoseCall } from "./role-marks.js";

/**
 * By man id, the look role-marks.js trimToFive takes on the Console's own resolvers (the review of 11-20): whoseOf (his Starter call or the lineup news's), atOf (ms: when the call in force was made, the
 * flip's time, else his standing mark's; console-tier.js callTimes), orderOf (his place in tonight's order: the engine's order where the team has it, else the board row's). flips: { id: role }.
 */
export function callLook(team, flips) {
  const t = callTimes(team, flips),
    standing = team.role_marks ?? team.tier?.role_marks ?? {},
    list = Array.isArray(team.tier?.order) ? team.tier.order : null,
    row = new Map(team.men.map((p) => [p.id, p.order]));
  return {
    whoseOf: whoseCall(newsFlips(team.news, flips), standing),
    atOf: (id) => (Object.hasOwn(flips, id) ? t.flipAt(id) : t.markAt(id)),
    orderOf: (id) => {
      if (list) {
        const i = list.indexOf(id);
        return i < 0 ? Infinity : i;
      }
      return isNum(row.get(id)) ? row.get(id) : Infinity;
    },
  };
}

/** Whether the team's minutes can come from the engine, and if not why: { ok: true } or { ok: false, why } (why null for an older fixture with no engine field at all). */
export const oursUse = tierUse;

/** { id: { min, basis, median, tier, flag } } for the men the engine has inputs for, or null when the team has none. `withEdits`: his marks and typed minutes go in. */
export function oursFor(team, outSet, flips = {}, typed = {}, withEdits = false, consoleIds = null) {
  // consoleIds: console-tier.js tierScenario's
  if (!oursUse(team).ok) return null;
  const res = tierScenario(team, outSet, flips, typed, withEdits, consoleIds),
    out = {};
  for (const p of team.men) if (res.minutes[p.id]) out[p.id] = res.minutes[p.id];
  Object.defineProperty(out, "totalNote", { value: res.notes.length ? res.notes.join("\n") : null, enumerable: false }); // the engine's notes for the team: the five, the pot, the trims; not a man
  return out;
}

/** The five as man ids, and notes: { ids, notes }. The engine's five (the official or lineup pages' five, else who has been starting), with every man he marked S. */
export function tierStarters(team, outSet, flips) {
  const f = tierFive(team, outSet, flips); // the five alone, no plan run
  return { ids: [...f.five], notes: f.notes };
}

/**
 * Where the team's one starters list comes from tonight, in the one rule's own words (minutes-rules.js pickFive): { from: "read" (the NBA's official five or the lineup pages'), "usual" (who has been starting),
 * "twogun" (TwoGun's flags: only a team with no depth chart to read) or "none", mine: whether a starting mark changed it }. Every screen that names a five asks this (Adam 10:19 AM 12-15: one list). Pure.
 */
export function fiveFrom(team, outSet, flips = {}) {
  if (!oursUse(team).ok) return { from: chartUse(team).ok ? "usual" : "twogun", mine: false };
  const f = tierFive(team, outSet, flips),
    from = { confirmed: "read", agreed: "read", chart: "usual", expected: "twogun" }[f.base.kind] ?? "none";
  return { from, mine: f.five.size !== f.real.length || f.real.some((id) => !f.five.has(id)) };
}

// ---- the saved depth chart's five: roles only, for inputs baked before the engine's `tier` existed (an older published console-inputs.json) and for a team the engine could not read. It gives no minutes. ----
const keyOfMan = (team, p) => (team.depth && p.depth_key && team.depth.men[p.depth_key] ? p.depth_key : null);
const checked = new WeakMap();
const badOnce = (chart) => {
  if (!checked.has(chart)) checked.set(chart, badChart(chart));
  return checked.get(chart);
};

/** Whether the team's saved chart can name its five: { ok: true } or { ok: false, why } (why null for a team with no chart field at all). */
export function chartUse(team) {
  if (team.depth === undefined) return { ok: false, why: null };
  if (team.depth === null)
    return { ok: false, why: team.depth_problem ?? `no depth chart for ${team.code ?? "this team"}` };
  const bad = badOnce(team.depth);
  return bad ? { ok: false, why: `the ${team.depth.team} depth chart fails its check (${bad})` } : { ok: true };
}

/** Whether a man is on the chart's injured list and still plays tonight: on the board with TwoGun minutes, and not Out in the scenario (TwoGun's status, applied news and Adam's marks all land in outSet). */
export function playsDespiteInjured(team, p, outSet) {
  const k = keyOfMan(team, p);
  return Boolean(k) && team.depth.men[k].role === "injured" && !outSet.has(p.id) && isNum(p.min) && p.min > 0;
}

/** One foot note per team (G68) for the chart-injured men who play tonight on this path (chart roles, TwoGun's minutes), names after a colon; null when none or when the roles come from the engine. Never split on its periods. */
export function injuredPlayNote(team, outSet, roles = {}, ours = null) {
  if (rolesFromEngine(team) || !chartUse(team).ok) return null;
  // one rule for a man in two features (Adam 11-13): the no-games chart usual wins (chartUsualNote names him); a man the five starts is no bench role
  const names = team.men
    .filter(
      (p) =>
        playsDespiteInjured(team, p, outSet) &&
        roles[p.id] !== "starter" &&
        ours?.[p.id]?.flag?.kind !== "no_games_chart",
    )
    .map((p) => p.name);
  return names.length
    ? `On the ${team.depth.team} chart's injured list but playing tonight, in a bench role on TwoGun's minutes: ${names.join(", ")}`
    : null;
}

/** One foot note per team for the men whose Ours figure is their depth chart's usual (flag no_games_chart; the same test as injuredPlayNote's, so no such man is in neither note): the chart's usual (chartOf(id), the inputs' own number), the plain Ours figure after the engine's cuts (the trim note says why), and TwoGun's beside it for comparison. null when none. `ours`: oursFor's map. */
export function chartUsualNote(ours, nameOf, chartOf = () => null) {
  const r1 = (v) => Math.round(v * 10) / 10;
  const parts = Object.entries(ours ?? {})
    .filter(([, o]) => o.flag?.kind === "no_games_chart")
    .map(([id, o]) => {
      const chart = chartOf(id),
        tg = `TwoGun ${o.flag.twogun ?? "none"}`;
      if (!isNum(o.min)) return `${nameOf(id)} (no Ours figure; ${tg})`;
      const off = isNum(chart) && Math.abs(chart - o.min) > 0.05;
      return `${nameOf(id)} ${off ? `chart's usual ${r1(chart)}, plain Ours figure ${r1(o.min)} after the ${chart > o.min ? "cuts (see the trim note)" : "pot"}` : r1(o.min)} (${tg})`;
    });
  return parts.length ? `No game this season, so Ours uses the depth chart's usual: ${parts.join("; ")}` : null;
}

/** The chart's five as man ids, and notes: { ids, notes }. A set (depth-chart.js chartFive): the named starters who play and are not flipped away, every man marked S, and while fewer than five the named backup of a starter not playing; never more than five (Q13). */
export function chartStarters(team, outSet, flips) {
  const keyOf = {},
    idOf = {};
  for (const p of team.men) {
    const k = keyOfMan(team, p);
    if (k) {
      keyOf[p.id] = k;
      idOf[k] = p.id;
    }
  }
  const flipKeys = {};
  for (const [id, role] of Object.entries(flips)) if (keyOf[id]) flipKeys[keyOf[id]] = role;
  const manOf = (k) => team.men.find((p) => p.id === idOf[k]); // G68: a chart-injured man tonight's sources have playing is a normal rotation man; one Out (outSet) or with no minutes stays out
  const active = (k) =>
    idOf[k] !== undefined &&
    !outSet.has(idOf[k]) &&
    (team.depth.men[k].role !== "injured" || flipKeys[k] !== undefined || playsDespiteInjured(team, manOf(k), outSet));
  const extra = team.men
    .filter((p) => !keyOfMan(team, p) && flips[p.id] === "starter" && !outSet.has(p.id))
    .map((p) => ({ key: `~${p.id}` }));
  const idOfKey = (k) => (k.startsWith("~") ? k.slice(1) : idOf[k]),
    look = callLook(team, flips),
    byId = (f) => (k) => f(idOfKey(k));
  const { five, why, notes } = chartFive(team.depth, active, flipKeys, extra, {
    nameOf: (k) => team.men.find((p) => p.id === idOfKey(k))?.name ?? k,
    whoseOf: byId(look.whoseOf),
    orderOf: byId(look.orderOf),
    atOf: byId(look.atOf),
  });
  const ids = five.map(idOfKey);
  return { ids, notes: [...notes, ...fiveNotes(team.depth, five, active, why, flipKeys)] };
}

/** The men the chart could not be joined to, as a sentence for the roles note; null when every board man and rotation man matched. */
export function unmatchedNote(team) {
  const u = team.depth_unmatched;
  if (!u || (!u.board?.length && !u.chart?.length)) return null;
  const parts = [];
  if (u.board?.length) parts.push(`on the board: ${u.board.join(", ")}`);
  if (u.chart?.length) parts.push(`on the chart: ${u.chart.join(", ")}`);
  return `Not matched to the chart (${parts.join("; ")}).`;
}

/** Whether the team's five is a set (marking a man never moves another): it has the engine's inputs (its five) or a valid saved chart (the chart's five). */
export const fiveIsSet = (team) => oursUse(team).ok || chartUse(team).ok;

/** Whether the roles come from the engine: it has inputs (our minutes always feed the optimizer, Adam 10:36 AM 12-08). Without them the roles come from console-roles.js resolveFromChart (the saved chart's five). */
export const rolesFromEngine = (team) => oursUse(team).ok;
