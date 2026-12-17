// Two rules on what an absence does to the teammates (the lead's brief of 12-16), each behind its own setting: ZERO_OUT is on, STARTER_FLOOR waits for Adam's yes (question M-27).
//  STARTER_FLOOR: a man who starts because a teammate is out plays at least what he would have played off the bench with that teammate in, until FLOOR_STARTS starts of his own this season say
//    otherwise. The five take none of an Out man's minutes (predictor-core.js STARTER_OUT_SHARE) while the bench takes all of them, so a bench man filled up by other men's absences used to lose
//    those minutes the moment he moved into the five, his figure there resting on a start or two.
//    What he would have played is the predictor's own answer with that teammate in the five in his place. What he is raised by comes off his teammates by R23's rule (predictor-alloc.js benchFirst).
//  ZERO_OUT: an Out man who would play no minutes if he were in changes nobody. The predictor is run with him in, at 0, so the team reads the same whether he is In or Out. Before it his going Out took him
//    out of every count he sat in (how many men share the deep bench's minutes, whose absence a teammate's figure holds), enough to change who gets the last rotation spot.
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the settings as a replay sets them are server/minutes/absence-inputs.js.
// Tests: tests/absence_rules.test.mjs.
import { benchFirst } from "./predictor-alloc.js";

export const STARTER_FLOOR = "off"; // "off" | "on"
export const ZERO_OUT = "on"; // "off" | "on"; on: Adam's yes 9:11 AM 12-17
export const ABSENCE_MODES = Object.freeze(["off", "on"]);
// This many starts of his own this season, any team's, and his figure follows them alone. Picked on the earlier half of each season's nights (2025-26 from 11-10 on the boxes alone, 144 nights; this
// season as of lock, 38 nights), mean miss of the men raised, off to on: at 5 starts 6.667 to 6.299 (26 men) and 4.901 to 3.208 (17), at 10 6.485 to 6.345 (48) and 5.133 to 3.601 (23), at 15 6.307 to
// 5.849 (59) and 4.899 to 3.721 (27), never 5.994 to 5.592 (70) and the same 27. The later halves at 15: 5.581 to 5.039 (39) and 4.803 to 3.542 (16).
export const FLOOR_STARTS = 15;
/** Under this many minutes a man shows as 0.0 on the board. */
export const NO_MINUTES = 0.05;

const r3 = (v) => Math.round(v * 1000) / 1000;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The team's input for the predictor's (predictor-inputs.js), as plain JSON: { floor: starts (only with STARTER_FLOOR on), zero: true (only with ZERO_OUT on) }; null with both off. Pure. */
export function absenceInput({ floorMode, zeroMode, starts = FLOOR_STARTS }) {
  const on = { ...(floorMode === "on" ? { floor: starts } : {}), ...(zeroMode === "on" ? { zero: true } : {}) };
  return Object.keys(on).length ? on : null;
}

/** The input read back for projectTeam: { floor (starts, or null: off), zero (true or false) }, or null with neither on. Pure. */
export function absenceOf(input) {
  const floor = isNum(input?.floor) && input.floor > 0 ? input.floor : null,
    zero = input?.zero === true;
  return floor !== null || zero ? { floor, zero } : null;
}

const minutesOf = (rows) => new Map(rows.map((r) => [r.bbr_id, r.min]));

/**
 * The Out men who would play no minutes: the largest set who all come to 0 with every one of them in and the other Outs out. It starts from all of them in and puts back Out each man who then has minutes, until
 * nobody in it has any, so a man at 0 who goes Out is worked through the very runs made while he was in. tryRun(out) -> the predictor's rows with those Outs. Returns a Set of ids. Pure.
 */
export function zeroOuts(out, tryRun) {
  let idle = new Set(out);
  while (idle.size) {
    const min = minutesOf(tryRun(new Set([...out].filter((id) => !idle.has(id))))),
      next = new Set([...idle].filter((id) => (min.get(id) ?? 0) < NO_MINUTES));
    if (next.size === idle.size) break;
    idle = next;
  }
  return idle;
}

/** The Out teammates whose place in the five a man could be filling: the ones who have started more games this season than he has, for any team. Ids. Pure. */
export function replacedBy(profile, id, out) {
  const starts = (j) => profile.byId.get(j)?.startN ?? 0;
  return [...out].filter((u) => starts(u) > starts(id));
}

/**
 * Each man of tonight's five with under `starts` starts of his own whose figure is below what he would play off the bench with one of the men he could be replacing (replacedBy) in the five in his
 * place: Map id -> { from, to, starts }, the most of them when several are out, so it holds whichever of them went out last. rows: the projection; five, out: Sets of ids; capFor(id): his cap;
 * tryRun(out, five) -> rows. Pure.
 */
export function floorsOf(profile, rows, { five, out, starts, capFor, tryRun }) {
  const now = minutesOf(rows),
    floors = new Map();
  for (const id of five) {
    const n = profile.byId.get(id)?.startN ?? 0;
    if (!profile.byId.has(id) || n >= starts) continue;
    let to = 0;
    for (const u of replacedBy(profile, id, out)) {
      const inFive = new Set([...five].map((x) => (x === id ? u : x))),
        stillOut = new Set([...out].filter((x) => x !== u));
      to = Math.max(to, minutesOf(tryRun(stillOut, inFive)).get(id) ?? 0);
    }
    to = Math.min(to, capFor(id));
    if (to >= now.get(id) + NO_MINUTES) floors.set(id, { from: now.get(id), to, starts: n });
  }
  return floors;
}

/** What a move of his minutes prints as, each side rounded as printed, so his why line still adds up. */
const printed = (from, to) => (Number(to.toFixed(1)) - Number(from.toFixed(1))).toFixed(1);

/** The rows with each man of `floors` raised to his floor and the rest of the team brought back to its total by R23's rule: the bench gives first, then everyone (benchFirst). five: Set of ids. Pure. */
export function raiseRows(rows, floors, five) {
  if (!floors.size) return rows;
  const total = rows.reduce((s, r) => s + r.min, 0),
    rest = rows.filter((r) => !floors.has(r.bbr_id)).map((r) => ({ id: r.bbr_id, min: r.min })),
    left = total - [...floors.values()].reduce((s, f) => s + f.to, 0),
    fit = benchFirst(rest, (x) => x.min, left, (x) => five.has(x.id));
  if (!fit || !(left > 0)) return rows;
  const out = rows.map((r) => {
    const f = floors.get(r.bbr_id),
      min = r3(f ? f.to : (fit.get(r.bbr_id) ?? 0)),
      d = printed(r.min, min);
    const words = f
      ? `+${d} so he plays no less than off the bench with the man he replaces in (${f.starts} start${f.starts === 1 ? "" : "s"} of his own this season)`
      : Number(d) !== 0
        ? `${d} to a teammate starting in an absent man's place`
        : "";
    return { ...r, min, why: [r.why, words].filter(Boolean).join(", ") };
  });
  const top = out.filter((r) => !floors.has(r.bbr_id)).sort((a, b) => b.min - a.min)[0];
  top.min = r3(top.min + total - out.reduce((s, r) => s + r.min, 0)); // the rounding's last thousandths
  return out;
}

/** The rows with the men of `idle`, worked as in at 0 (zeroOuts), shown Out again; the hundredths they held go to the highest man. Pure. */
function backOut(rows, idle) {
  const held = rows.filter((r) => idle.has(r.bbr_id)).reduce((s, r) => s + r.min, 0),
    out = rows.map((r) => (idle.has(r.bbr_id) ? { ...r, min: 0, slot: "out", why: "out tonight" } : r));
  if (!(held > 0)) return out;
  const top = out.reduce((a, b) => (b.min > a.min ? b : a));
  return out.map((r) => (r === top ? { ...r, min: r3(r.min + held) } : r));
}

/**
 * projectTeam under the rules on (absence: absenceOf's). project(opts) -> the predictor's rows without them; opts: projectTeam's; capsOf(rows, five) -> (id) -> his cap. The trial runs are made without
 * opts.outSplit, which the caller records each Out man's split from; only the run the rows come from has it. notes gain zeroOutIds and floors, only when a rule moved something. Pure.
 */
export function projectUnder(absence, profile, opts, project, capsOf) {
  const all = new Set(opts.out ?? []),
    five = new Set(opts.starters ?? []),
    tryRun = (out, starters = five) => project({ ...opts, outSplit: null, out, starters: [...starters] });
  const idle = absence.zero ? zeroOuts(all, (out) => tryRun(out)) : new Set(),
    out = new Set([...all].filter((id) => !idle.has(id))),
    rows = project({ ...opts, out });
  const floors = absence.floor
    ? floorsOf(profile, rows, { five, out, starts: absence.floor, capFor: capsOf(rows, five), tryRun })
    : new Map();
  const done = backOut(raiseRows(rows, floors, five), idle);
  // a raised man on a return ramp: the board's fit holds him where the ramp has him (minutes-plan.js rampHold), so that goes up with him; what he would have played off the bench is on his ramp too
  const heldAt = ([id, h]) => [id, floors.has(id) ? { ...h, to: floors.get(id).to, share: Math.min(1, floors.get(id).to / h.from) } : h];
  done.notes = {
    ...rows.notes,
    ...(rows.notes.ramp ? { ramp: rows.notes.ramp.map(heldAt) } : {}),
    ...(idle.size ? { zeroOutIds: [...idle] } : {}),
    ...(floors.size ? { floors: [...floors] } : {}),
  };
  return done;
}
