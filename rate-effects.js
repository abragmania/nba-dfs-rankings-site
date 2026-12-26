// What each of tonight's steps does to his DK per minute (Adam 3:21 PM 12-09, direction A: the Player list's Opp and Pace columns, the strip under a row, the card's DK/min build).
// Read from the rate already made (server/minutes/our-rate.js ourRate's row: base, opp_factors, def, pace, usage_boost, adjust, bonus_per_min), never a new input, and walked in the
// order adjustedLine and ourRate apply them, so the parts add up exactly to the rate:
//   season (season_dot, his own numbers before the usage step) -> usage (the base line after the team's usage factor, W . base) -> each opponent stat factor on its own stat (3PA moves
//   threes and the 3-point points, FTA the free-throw points, reb, ast, stl, blk their own) -> scoring defense on points and threes made after those -> pace on every stat -> the third-year
//   step on the linear rate -> the double-double bonus per minute. A stat's effect is W[stat] x (adjusted - before) per minute, as adjustedLine has it.
// A step that is not in this build of his rate is "off" (the row carries no factor for it: its setting was off when the figures were made), a factor the opponent's line lacks is "missing" with the rate's own note, never a 0 (G62).
// (The league environment step was deleted, Adam 9:03 AM 12-10.) Pure; tests/rate_effects.test.mjs.
import { isNum } from "./figures.js?v=ca5eaaab3a6a";

/** The opponent's parts, in the strip's order: scoring defense (def) first, then the stat factors (our-rate-opp.js OPP_KEYS). */
export const OPP_PARTS = Object.freeze([
  ["def", "Scoring"],
  ["threes", "3PA"],
  ["fta", "FTA"],
  ["reb", "Reb"],
  ["ast", "Ast"],
  ["stl", "Stl"],
  ["blk", "Blk"],
]);
const LINE = ["pts", "reb", "ast", "stl", "blk", "tov", "threes"];
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** One opponent stat factor's effect on his DK/min, before scoring defense and pace (f: the factor; b: his base line; W: DraftKings' weights). */
function statEffect(k, f, b, W) {
  const pts3 = isNum(b.pts3) ? b.pts3 : 0,
    ftp = isNum(b.ftp) ? b.ftp : 0;
  if (k === "threes") return (f - 1) * (W.pts * pts3 + W.threes * b.threes);
  if (k === "fta") return (f - 1) * W.pts * ftp;
  return (f - 1) * W[k] * b[k];
}

/** The opponent's parts and the line after them: { parts: [{ key, state, factor, dk, why? }], pts, threes, dk } (pts, threes: after the stat factors, for scoring defense). */
function oppParts(o, b, W) {
  const f = o.opp_factors ?? {},
    fx = (k) => (isNum(f[k]) ? f[k] : 1),
    pts3 = isNum(b.pts3) ? b.pts3 : 0,
    ftp = isNum(b.ftp) ? b.ftp : 0;
  const parts = OPP_PARTS.filter(([k]) => k !== "def").map(([k]) =>
    isNum(f[k])
      ? { key: k, state: "on", factor: f[k], dk: statEffect(k, f[k], b, W) }
      : {
          key: k,
          state: "missing",
          factor: null,
          dk: 0,
          why: o.opp_note ?? "the opponent's line has no figure for this stat, so its factor is 1",
        },
  );
  return {
    parts,
    pts: b.pts + (fx("threes") - 1) * pts3 + (fx("fta") - 1) * ftp,
    threes: b.threes * fx("threes"),
    dk: parts.reduce((s, x) => s + x.dk, 0),
  };
}

const OFF = (why) => ({ state: "off", factor: null, dk: 0, why });
/** Why a step is not in his rate: the row was made without it (its setting was off when these figures were built; a slate made before the setting went on keeps its build), never "the setting is off now" (VQA 12-09). */
const NOT_IN = "is not in this build of his rate: its setting was off when these figures were made";

/**
 * His DK/min effects from his rate row o (ourRate's answer) and DraftKings' weights W: null when the row has no base line or linear rate (the board's dash says why). Otherwise
 * { before: his DK/min before tonight's game (after the usage step), season, usage, opp: { parts (scoring first), dk }, pace, adjust (null when no third-year step), bonus, linear, total },
 * each step { state: "on" | "off" | "missing", factor, dk (its DK/min, signed), why }. season + usage + opp + pace + adjust + bonus = total, exactly. Pure.
 */
export function rateEffects(o, W) {
  const b = o?.base;
  if (!b || !isNum(o.linear) || !LINE.every((k) => isNum(b[k]))) return null;
  const before = LINE.reduce((s, k) => s + W[k] * b[k], 0),
    season = isNum(o.season_dot) ? o.season_dot : before,
    u = o.usage_boost;
  const usage = !u
    ? { state: "missing", factor: null, dk: before - season, why: "no team usage step on his rate" }
    : u.missing
      ? { state: "missing", factor: null, dk: before - season, why: u.missing }
      : {
          state: "on",
          factor: u.factor,
          dk: before - season,
          outs: Array.isArray(u.outs) ? u.outs : [],
          why: `team usage x${u.factor.toFixed(3)} on his FGA, FTA and turnovers (${u.outs?.length ? `${u.outs.join(", ")} out` : "nobody out"})`,
        };
  const op = oppParts(o, b, W),
    d = isNum(o.def?.factor) ? o.def.factor : null;
  const def =
    d === null
      ? { key: "def", ...OFF(`scoring defense ${NOT_IN}`) }
      : { key: "def", state: "on", factor: d, dk: (d - 1) * (W.pts * op.pts + W.threes * op.threes), why: o.def.why };
  const afterOpp = before + op.dk + def.dk,
    p = isNum(o.pace?.factor) ? o.pace.factor : null;
  const pace = p === null ? OFF(`pace ${NOT_IN}`) : { state: "on", factor: p, dk: (p - 1) * afterOpp, why: o.pace.why };
  const preAdj = afterOpp + pace.dk,
    a = isNum(o.adjust?.factor) ? o.adjust.factor : null;
  const adjust = a === null ? null : { state: "on", factor: a, dk: (a - 1) * preAdj, why: o.adjust.why };
  const linear = preAdj + (adjust?.dk ?? 0),
    hasBonus = isNum(o.bonus_per_min);
  const bonus = hasBonus
    ? {
        state: "on",
        factor: null,
        dk: o.bonus_per_min,
        why: o.bonus_why ?? "double-double and triple-double bonus per minute",
      }
    : { state: "missing", factor: null, dk: 0, why: o.bonus_why ?? "no bonus was computed" };
  const step = (x) => (x ? { ...x, dk: isNum(x.dk) ? r6(x.dk) : x.dk } : x);
  const parts = [def, ...op.parts].map(step);
  return {
    before: r6(before),
    season: r6(season),
    usage: step(usage),
    opp: { parts, dk: r6(op.dk + def.dk) },
    pace: step(pace),
    adjust: step(adjust),
    bonus: step(bonus),
    linear: r6(linear),
    total: r6(linear + bonus.dk),
  };
}
