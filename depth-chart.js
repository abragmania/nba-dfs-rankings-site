// The depth files (data/depth/<TEAM>.json; Adam, 11-06): one team's men and what the box scores say of each. Pure ES module shared by the page and the server: no disk, no clock.
//
// A file says who is on the team, whether he is in the rotation or hurt, his usual minutes and the positions he plays. It never says who starts, who backs whom up or what order anyone stands in: that is
// the one depth chart, worked out on every read (server/minutes/usual-role.js, depth-view.js; Adam, 12-15: no hand-typed list). Nor does it give minutes tonight.
//   chart = { schema, team, updated_at, sources, men: { key: { name, positions: [..], role, usual, usual_basis, history, role_unconfirmed,
//     note, last_season_team, bbr_id, fields: { role|usual|positions: { source, as_of } } } },
//     bench: [keys in the rotation], oor: [keys out of it], injured: [keys], positions: { PG: [keys], SG, SF, PF, C } }
// role: "bench_plus" | "bench" (what he is when he comes off the bench), "oor" or "injured".
// A schema 1 file (every one before 12-15, and the copies old slates keep) also named five starters and their backups, typed by hand on 11-06: rosterOf reads it as this shape, those names dropped.
import { isNum } from "./figures.js";

export const DEPTH_SCHEMA = 2;
export const POSITIONS = ["PG", "SG", "SF", "PF", "C"];
export const DEPTH_ROLES = ["bench_plus", "bench", "oor", "injured"];
/** Bench+ at this many usual minutes or more (the refresh's and the box build's one line, Adam 3:35 PM 12-14). */
export const BENCH_PLUS_USUAL = 24;
const USUAL_MAX = 48;
const KEYS = {
  chart: ["schema", "team", "updated_at", "his_at", "sources", "men", "bench", "oor", "injured", "positions"],
  man: [
    "name",
    "positions",
    "role",
    "usual",
    "usual_basis",
    "history",
    "role_unconfirmed",
    "note",
    "last_season_team",
    "bbr_id",
    "fields",
  ],
  field: ["source", "as_of"],
};
const strange = (obj, allowed) => Object.keys(obj).find((k) => !allowed.includes(k));
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** What a man in the rotation is off the bench, by his usual minutes. */
export const benchRole = (usual) => (isNum(usual) && usual >= BENCH_PLUS_USUAL ? "bench_plus" : "bench");

/**
 * A depth file in today's shape. Schema 1's five starters go into the rotation with the rest, Bench+ or Bench by their usual minutes, each tier highest first; their named backups and the notes on
 * backups are dropped. Anything else is given back as it is, for badChart to judge. The file given is not changed. Pure.
 */
export function rosterOf(chart) {
  if (!isObject(chart) || chart.schema !== 1 || !isObject(chart.men) || !Array.isArray(chart.starters)) return chart;
  const { starters, sources, ...rest } = chart,
    keys = starters.map((s) => s?.key).filter((k) => isObject(chart.men[k])),
    men = { ...chart.men };
  for (const k of keys) men[k] = { ...men[k], role: benchRole(men[k].usual) };
  const { backups: _typed, auto_cleared_backups: _cleared, ...kept } = isObject(sources) ? sources : {};
  const u = (k) => (isNum(men[k]?.usual) ? men[k].usual : -1),
    plus = (k) => (men[k]?.role === "bench_plus" ? 0 : 1);
  const bench = [...keys, ...(Array.isArray(chart.bench) ? chart.bench : [])].sort(
    (a, b) => plus(a) - plus(b) || u(b) - u(a),
  );
  return { ...rest, schema: DEPTH_SCHEMA, sources: kept, men, bench };
}

/** The reason one man is malformed, or null. */
function badMan(k, m) {
  if (!isObject(m) || typeof m.name !== "string" || !m.name) return `${k}: a man needs a name.`;
  const extra = strange(m, KEYS.man);
  if (extra) return `${m.name}: unknown field ${extra.slice(0, 20)}.`;
  if (!DEPTH_ROLES.includes(m.role)) return `${m.name}: unknown role ${String(m.role).slice(0, 20)}.`;
  if (!(m.usual === null || (isNum(m.usual) && m.usual >= 0 && m.usual <= USUAL_MAX)))
    return `${m.name}: usual minutes must be a number from 0 to ${USUAL_MAX}, or null.`;
  if (!Array.isArray(m.positions) || !m.positions.every((p) => POSITIONS.includes(p)))
    return `${m.name}: positions must be among ${POSITIONS.join(", ")}.`;
  if (m.bbr_id !== undefined && m.bbr_id !== null && typeof m.bbr_id !== "string")
    return `${m.name}: bbr_id must be text or null.`;
  for (const f of ["role", "usual", "positions"]) {
    const fld = m.fields?.[f];
    if (typeof fld?.source !== "string" || typeof fld?.as_of !== "string")
      return `${m.name}: the ${f} field needs a source and an as-of date.`;
    if (strange(fld, KEYS.field)) return `${m.name}: the ${f} field has an unknown key.`;
  }
  return strange(m.fields, ["role", "usual", "positions"]) ? `${m.name}: unknown field entry.` : null;
}

/** Whether each list names men on the chart once, each with a fitting role: null or the reason. */
function badLists(chart) {
  const men = chart.men,
    seen = new Map();
  const claim = (keys, where, check) => {
    if (!Array.isArray(keys)) return `${where} must be a list.`;
    for (const k of keys) {
      if (!men[k]) return `${where} names ${String(k).slice(0, 30)}, who is not on the chart.`;
      if (seen.has(k)) return `${men[k].name} is on both ${seen.get(k)} and ${where}.`;
      seen.set(k, where);
      if (!check(men[k].role)) return `${men[k].name} is on ${where} but his role is ${men[k].role}.`;
    }
    return null;
  };
  const why =
    claim(chart.bench, "the bench", (r) => r === "bench" || r === "bench_plus") ??
    claim(chart.oor, "out of rotation", (r) => r === "oor") ??
    claim(chart.injured, "the injured list", (r) => r === "injured");
  if (why) return why;
  for (const k of Object.keys(men)) if (!seen.has(k)) return `${men[k].name} is on no list.`;
  return null;
}

/** Null when the chart (rosterOf's shape) is well formed, else the first reason. Unknown keys are refused at every level. */
export function badChart(chart) {
  if (!isObject(chart)) return "A chart must be an object.";
  if (chart.schema !== DEPTH_SCHEMA) return `The chart's schema must be ${DEPTH_SCHEMA}.`;
  const extra = strange(chart, KEYS.chart);
  if (extra) return `The chart has an unknown key: ${extra.slice(0, 20)}.`;
  if (typeof chart.team !== "string" || !/^[A-Z]{2,4}$/.test(chart.team)) return "The chart needs a team code.";
  const men = chart.men;
  if (!isObject(men)) return "The chart needs a men object.";
  for (const [k, m] of Object.entries(men)) {
    const why = badMan(k, m);
    if (why) return why;
  }
  const why = badLists(chart);
  if (why) return why;
  if (!isObject(chart.positions) || strange(chart.positions, POSITIONS))
    return "The chart's positions must be exactly PG, SG, SF, PF and C lists.";
  for (const p of POSITIONS) {
    const list = chart.positions[p];
    if (!Array.isArray(list)) return `The chart needs a ${p} list.`;
    for (const k of list)
      if (!men[k] || !men[k].positions.includes(p))
        return `The ${p} list names ${String(k).slice(0, 30)}, who does not list ${p}.`;
  }
  for (const [k, m] of Object.entries(men))
    for (const p of m.positions)
      if (!chart.positions[p].includes(k)) return `${m.name} lists ${p} but is not on the ${p} list.`;
  return null;
}

/**
 * The typed minutes that are real edits: { key: minutes } without the men typed at the figure the sharing gives them untyped (within SAME_MIN, a thousandth kept).
 * Such a man is no edit, so he is shared as if untyped and nobody moves; this is the one place that rule lives, for the TwoGun source in console-engine.js.
 * `minutesWith(edits)`: { key: minutes } for everyone when only `edits` is typed. The no-edits are the largest set of typed men who each get exactly their typed figure when all of them
 * are left untyped together (two men typed at their own figures are judged together, and so is a man typed beside a real edit, whatever order they are listed in). More than SETTLE_MAX
 * typed men are all kept as edits, the old rule.
 */
export const SAME_MIN = 0.0006;
const SETTLE_MAX = 6;
export function settleTyped(typed, minutesWith) {
  const keys = Object.keys(typed),
    n = keys.length;
  if (n === 0 || n > SETTLE_MAX) return typed;
  const bits = (m) => keys.filter((_, i) => (m >> i) & 1).length,
    kept = (m) => Object.fromEntries(keys.filter((_, i) => !((m >> i) & 1)).map((k) => [k, typed[k]]));
  const masks = [...Array((1 << n) - 1).keys()].map((i) => i + 1).sort((a, b) => bits(b) - bits(a) || a - b); // every non-empty set of men to leave untyped, the largest first
  for (const mask of masks) {
    const got = minutesWith(kept(mask));
    if (keys.every((k, i) => !((mask >> i) & 1) || (isNum(got?.[k]) && Math.abs(got[k] - typed[k]) <= SAME_MIN)))
      return kept(mask);
  }
  return typed;
}
