// How a man's DK/min follows who plays tonight: the one copy, run by the board's engine on the server (server/minutes/our-rate.js, our-rate-usage.js, personal-view.js) and by the Console, its what-ifs
// and the Cash ranks' Out button in the browser (console-scenario.js), which is served server/board/ only (Adam 1:29 PM 12-16: a what-if gives the numbers the board would give if that man really
// were Out or In). The model and its rulings are told at the head of server/minutes/our-rate-usage.js and our-rate.js; here is only its arithmetic. Pure, no file reads, no DraftKings salary or
// position. Tests: tests/minutes_usage_boost.test.mjs (the factor), tests/minutes_our_rate.test.mjs (the line), tests/whatif_usage.test.mjs (the Console's side against the board's).
import { isNum, round2 } from "./figures.js?v=e47638d4402b";

/**
 * The men's usage shares from each one's league usage percent (usg_pct), his minutes and who is out: usg (his share of the team's Tonight, or what a man out comes back with) and usg_usual, else why not
 * in missing.usg. One copy for the Console's inputs (server/slate/console-inputs.js) and the public site's, worked again on a visitor's own In (site-src/my-minutes.js). Changes the men in place.
 */
export function usageShares(men) {
  const known = men.filter((p) => isNum(p.usg_pct));
  const denom = known.filter((p) => !p.out && isNum(p.min)).reduce((s, p) => s + p.usg_pct * p.min, 0);
  const usual = (p) => p.healthy ?? p.min;
  const usualSum = known.filter((p) => isNum(usual(p))).reduce((s, p) => s + p.usg_pct * usual(p), 0);
  for (const p of known) {
    const onFloor = p.out ? p.healthy : p.min;
    if (isNum(onFloor) && denom > 0) p.usg = ((p.usg_pct * onFloor) / denom) * 100;
    else
      p.missing.usg = isNum(onFloor)
        ? "nobody on his team has both usage and minutes"
        : "his usage share needs his minutes";
    if (isNum(usual(p)) && usualSum > 0) p.usg_usual = ((p.usg_pct * usual(p)) / usualSum) * 100;
  }
}

/** The volume parts the factor multiplies. */
export const VOLUME = ["fg2a", "fg3a", "fta", "upm"];
/** Player-minutes in a regulation game: both sums are per this many. */
export const GAME_MINUTES = 240;

const per240 = (list, minutesOf) => {
  const min = list.reduce((s, m) => s + minutesOf(m), 0);
  return min > 0 ? (GAME_MINUTES * list.reduce((s, m) => s + m.upm * minutesOf(m), 0)) / min : null;
};
const names = (list) => list.map((m) => m.name).join(", ");

/**
 * The team's usage factor tonight: { factor, team_normal, team_tonight, outs: [names], note, missing }.
 * men: the men playing [{ name, minutes (tonight's), per_team_game (his season minutes for the team per team game: 0 with none, null when the team's games could not be read), upm (or null), why (no upm: the reason), role (he brings a defined role from another team: minutes/predictor-carry.js movedRole) }];
 * outs: tonight's Out men, the same shape (minutes not read).
 */
export function usageFactor(men, outs = []) {
  const w = (m) => (isNum(m.per_team_game) && m.per_team_game > 0 ? m.per_team_game : 0),
    rated = (m) => isNum(m.upm),
    on = men.filter((m) => isNum(m.minutes) && m.minutes > 0);
  // fresh: a known 0 (no games for the team); null (the team's games could not be read) is no figure at all
  const unrated = [...men, ...outs].filter((m) => !rated(m) && (on.includes(m) || w(m) > 0)),
    newHere = on.filter((m) => rated(m) && m.per_team_game === 0),
    // a man who brings a defined role changes the team: its normal is the team before he came, and only tonight has him in it (Adam 1:13 and 1:37 PM 12-30). Each man's own usage times his minutes, nothing of who played with whom
    came = newHere.filter((m) => m.role === true),
    fresh = newHere.filter((m) => m.role !== true);
  // a man with no rate of his own is left out of the team's sums, counted and named (Adam 1:19 PM 12-05)
  const notes = [
    unrated.length
      ? `${unrated.length} m${unrated.length === 1 ? "an" : "en"} left out of the team's usage: ${unrated.map((m) => `${m.name} (no usage rate: ${m.why ?? "not known"})`).join(", ")}`
      : null,
    fresh.length
      ? `no season minutes for the team, so counted in its normal at his minutes tonight (neutral to the factor): ${names(fresh)}`
      : null,
    came.length
      ? `new to the team with a role of his own, so its normal is the team before he came and tonight has him in it: ${names(came)}`
      : null,
  ].filter(Boolean);
  const base = {
    factor: 1,
    team_normal: null,
    team_tonight: null,
    outs: outs.map((o) => o.name),
    note: notes.join("; ") || null,
  };
  // a man new to the team with no role of his own weighs in the normal at his minutes tonight, so he moves nobody's factor by himself (the review of 11-19)
  const normal = per240([...[...men, ...outs].filter((m) => rated(m) && w(m) > 0), ...fresh], (m) =>
    fresh.includes(m) ? m.minutes : w(m),
  );
  if (normal === null)
    return {
      ...base,
      missing: "no man on the team has both a usage rate and season minutes, so its normal usage cannot be read",
    };
  const tonight = per240(on.filter(rated), (m) => m.minutes);
  if (!(tonight > 0))
    return { ...base, team_normal: normal, missing: "no man playing tonight has a usage rate and minutes" };
  return { ...base, factor: normal / tonight, team_normal: normal, team_tonight: tonight, missing: null };
}

/** His parts with the volume parts multiplied by the factor. Pure. */
export const boostParts = (parts, factor) => ({
  ...parts,
  ...Object.fromEntries(VOLUME.map((k) => [k, parts[k] * factor])),
});

/**
 * The per-minute stat lines from the part values: { pts, pts3 (the 3-point points inside pts), ftp (the free-throw points inside pts), threes, reb, ast, stl, blk, tov, fga (2PA + 3PA), fg3a, fta }
 * (Adam 10:13 AM 12-04: his FGA, 3PA and FTA projected and shown).
 */
export function assemble(v) {
  const pts3 = 3 * v.fg3a * v.p3,
    ftp = v.fta * v.ft;
  return {
    pts: 2 * v.fg2a * v.p2 + pts3 + ftp,
    pts3,
    ftp,
    threes: v.fg3a * v.p3,
    reb: v.reb,
    ast: v.ast,
    stl: v.stl,
    blk: v.blk,
    tov: v.tpu * v.upm,
    fga: v.fg2a + v.fg3a,
    fg3a: v.fg3a,
    fta: v.fta,
  };
}

/**
 * His per-minute line after the opponent factors (a missing factor is 1), each on its own stat only: 3PA (threes and the 3-point points), FTA (the free-throw points), reb, ast, stl, blk; turnovers and 2PA are
 * untouched. { pts, threes, reb, ast, stl, blk, tov, fga, fg3a, fta }. Question M-9 (12-09, each behind its setting): factors.pace (our-rate-pace.js) multiplies every stat, turnovers and FGA, 3PA and FTA included;
 * factors.def (our-rate-def.js) multiplies his points and threes made only, after the 3PA and FTA factors (its share those volumes explain is divided out there, so nothing counts twice). Pure.
 */
export function adjustedLine(base, factors = {}) {
  const f = (k) => (isNum(factors[k]) ? factors[k] : 1),
    ftp = isNum(base.ftp) ? base.ftp : 0,
    fg3a = isNum(base.fg3a) ? base.fg3a : null,
    fta = isNum(base.fta) ? base.fta : null,
    p = f("pace"),
    d = f("def");
  return {
    pts: (base.pts + (f("threes") - 1) * base.pts3 + (f("fta") - 1) * ftp) * p * d,
    threes: base.threes * f("threes") * p * d,
    reb: base.reb * f("reb") * p,
    ast: base.ast * f("ast") * p,
    stl: base.stl * f("stl") * p,
    blk: base.blk * f("blk") * p,
    tov: base.tov * p,
    fga: isNum(base.fga) && fg3a !== null ? (base.fga + (f("threes") - 1) * fg3a) * p : null,
    fg3a: fg3a !== null ? fg3a * f("threes") * p : null,
    fta: fta !== null ? fta * f("fta") * p : null,
  };
}

/** The DraftKings-weighted sum of his adjusted line (no bonus): our linear DK/min. W: DraftKings' weights by stat (minutes/twogun-rate.js W, carried to the page with the inputs). Pure. */
export function linearRate(base, factors, W) {
  const line = adjustedLine(base, factors);
  return Object.keys(W).reduce((acc, s) => acc + W[s] * line[s], 0);
}

/** Rounds to 4 decimals, a DK/min's own precision: the one copy (minutes/twogun-rate.js hands it on). */
export const r4 = (v) => Math.round(v * 10000) / 10000;

/**
 * The board's DK/min of one man at a team usage factor: his own line boosted, the opponent, pace and defense on it, the third-year step, then the bonus a minute (no bonus of his: the linear rate stands,
 * as on the board, board-rate.js boardRateOf). man: { parts, adjust (or null), bonus (or null) }; U: { weights, factors }. minutes: his own tonight: with none there is no bonus to spread. Pure.
 */
export function rateAtFactor(man, factor, U, minutes) {
  const linear =
    linearRate(assemble(boostParts(man.parts, factor)), U.factors, U.weights) * (isNum(man.adjust) ? man.adjust : 1);
  return r4(isNum(man.bonus) && minutes > 0 ? linear + man.bonus : linear);
}

/**
 * Every man's DK/min with `outs` sitting and the rest at `minutes`: { factor, missing, rates: Map id -> DK/min } (a man with no rate of his own is not in it). U: the board's own inputs for the team
 * (personal-view.js usageInputs): { weights, factors, men: { id: { name, per_team_game, upm, why, parts?, adjust?, bonus? } } }. stateOf(id): { out: true } for a man sitting, { min, typed } for a man
 * playing (min null when his minutes are missing; typed: a number Adam typed, which the board keeps as typed, every other figure being read at the board's hundredths), or null for a man this caller does
 * not have, who is in neither sum. Pure.
 */
export function scenarioRates(U, stateOf) {
  const men = [],
    outs = [];
  for (const [id, m] of Object.entries(U.men)) {
    const s = stateOf(id);
    if (!s) continue;
    if (s.out) outs.push(m);
    else men.push({ ...m, id, minutes: !isNum(s.min) ? null : s.typed ? s.min : round2(s.min) });
  }
  const u = usageFactor(men, outs);
  return {
    factor: u.factor,
    missing: u.missing,
    rates: new Map(men.filter((m) => m.parts).map((m) => [m.id, rateAtFactor(m, u.factor, U, m.minutes)])),
  };
}
