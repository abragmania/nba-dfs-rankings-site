// The console's "ours" minutes (Adam 11-12: one minutes model): the tier engine's (console-tier.js over tiers.js) for the scenario's Outs, there being no second copy of the minutes logic in the console. Pure,
// shared by the page and the server.
// The optimizer is always fed our minutes with his marks and typed minutes on top (Adam 10:36 AM 12-08: the TwoGun / Ours / Ours + my edits switch is gone; R20-R25, R21): the tier engine
// knows his marks and typed minutes, so the other men move with a role mark, and a typed number replaces only its own man. A team with no engine inputs falls back to the Console's sharing of
// TwoGun's minutes, said on the team (console-engine.js). A stored `source` in an old scenario record is never read. The tier engine's inputs are team.tier (server/minutes/tier-inputs.js).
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

/** { id: { min, basis, median, tier, flag } } for the men the engine has inputs for, or null when the team has none. `withEdits`: his marks and typed minutes go in. opts: tierScenario's (typed). */
export function oursFor(team, outSet, flips = {}, typed = {}, withEdits = false, consoleIds = null, opts = {}) {
  // consoleIds: console-tier.js tierScenario's
  if (!oursUse(team).ok) return null;
  const res = tierScenario(team, outSet, flips, typed, withEdits, consoleIds, opts),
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
  if (!oursUse(team).ok) return { from: "twogun", mine: false };
  const f = tierFive(team, outSet, flips),
    from = { confirmed: "read", agreed: "read", chart: "usual", expected: "twogun" }[f.base.kind] ?? "none";
  return { from, mine: f.five.size !== f.real.length || f.real.some((id) => !f.five.has(id)) };
}

/** One foot note per team for the men whose Ours figure is their depth file's usual (flag no_games_chart): the chart's usual (chartOf(id), the inputs' own number), the plain Ours figure after the engine's cuts (the trim note says why), and TwoGun's beside it for comparison. null when none. `ours`: oursFor's map. */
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

/** Whether the roles and the five come from the engine (marking a man never moves another, the five being a set): it has the team's inputs (our minutes always feed the optimizer, Adam 10:36 AM 12-08). Without them there is no depth chart to read, so the roles are console-roles.js resolveByRule's, said. */
export const rolesFromEngine = (team) => oursUse(team).ok;
