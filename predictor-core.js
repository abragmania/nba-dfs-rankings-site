// One team's projected minutes (the board and the Console both run it, Adam 9:49 AM 11-25): five steps, each worked once, in this order.
//  1. rotation-tonight.js: each man's seat tonight.    2. starter-minutes.js: what a man of the five plays.    3. bench-minutes.js: what a man off it plays.
//  4. minutes-limits.js: the most each may have.       5. team-fit.js: the one fit to 240.
// Each man starts from his own level in his role tonight; the minutes those levels leave open (an Out man's among them) or put over 240 are settled by the fit alone. Nothing reads who was out in a
// man's past games: every night is its own set of absences (Adam 5:27 PM 12-17). The five is always given. No salary enters it. Pure, no file or environment reads (the page loads this file): the learner and
// the box reads are in server/minutes/minutes-predictor.js.
import { rotationTonight, sitOut } from "./rotation-tonight.js";
import { starterMinutes, whenScarce, normalOf, normalLifts } from "./starter-minutes.js";
import { benchBase, benchMinutes, benchOwn } from "./bench-minutes.js";
import { limitsOf, limitWords } from "./minutes-limits.js";
import { fitTeam, fitWords, OVER_MOST } from "./team-fit.js";
import { holdOf, rampWords } from "./return-ramp.js";
import { starterUsual } from "./role-mean.js";
import { GAME_MAX } from "./minutes-cap.js";
export { starterUsual } from "./role-mean.js";
export { profileToJson, profileFromJson, chartToJson, chartFromJson } from "./predictor-json.js";

export const TEAM_MIN = 240;
export const BENCH_SLOTS = 8;
/** A regular: a man who usually plays this many minutes or more; one Out tonight puts the starter floor on (Adam 5:31 PM 12-17). */
export const REGULAR_MIN = 25;
const ADJACENT = new Set(["PG-SG", "SG-SF", "SF-PF", "PF-C"]);

/** How far two positions meet: 1 the same, 0.5 next to each other or one unknown, else 0.15. Pure. */
export function posOverlap(a, b) {
  if (!a || !b) return 0.5;
  if (a === b) return 1;
  return ADJACENT.has(`${a}-${b}`) || ADJACENT.has(`${b}-${a}`) ? 0.5 : 0.15;
}

/** What a man plays in the role he usually has, by his own games: the one figure that ranks the rotation and that his absence frees. Pure. */
const usualMinutes = (profile, id, adjust) =>
  profile.usual.has(id) ? (starterUsual(profile, id) ?? benchBase(profile, id)) : benchOwn(profile, id, { adjust }).v;

/**
 * The team's projected rows: [{ bbr_id, min, slot ("starter" | "bench" | "out"), seat, own (his figure by his own games and role), plain (the same without his usual override), part (0: no man is handed an Out
 * man's minutes by name, the fit settles them), computed (his figure within his limits, before the fit), cap, raised, number (his minutes, or his own number when the fit cut him: what the learner holds his real minutes against), why }] with `notes`. opts: starters (the five), out (Set), roster, pos (Map id -> position), adjust (Map id -> minutes
 * the learner adds; the profile's own when not given), chart ({ his, backup }), forceRole (Map id -> "bp" | "b", his Bench+ or Bench mark), ramp
 * (return-ramp.js rampOf), order (predictor-chart.js chartOrder), listed (Set: on tonight's injury report), idle (idle-bench.js idleOf), set (Map id -> { usual, cap, restriction }: Adam's overrides in force and a
 * news restriction), board (Set of the ids the 240 is shown over; none: everyone playing), floors (Map position -> a normal starter's minutes at it tonight: with a regular Out, each healthy starter who has been starting, with no
 * override, restriction, cap or ramp below his usual, is raised to that, but never past the mean of his own last 5 starts; none: no floor). Each null where the caller has none: the learner, whose past games carry no such input. Pure.
 */
export function projectTeam(profile, { starters = [], out = new Set(), roster = [], pos = new Map(), adjust = profile.adjust ?? null, chart = null, forceRole = null, order = null, listed = null, idle = null, ramp = null, set = new Map(), board = null, floors = null } = {}) {
  const five = new Set(starters.filter((id) => !out.has(id))),
    healthy = roster.filter((id) => !out.has(id)),
    overlap = (a, b) => posOverlap(pos.get(a), pos.get(b)),
    usual = (id) => set.get(id)?.usual ?? usualMinutes(profile, id, adjust);
  const tonight = { five, healthy, usual, overlap, ramp, listed, order, idle, marked: forceRole, his: chart?.his ?? null, out, outs: roster.filter((id) => out.has(id)) },
    seats = rotationTonight(profile, tonight),
    // the regulars Out tonight whose place opens (rotation-tonight.js freed); a man long gone who would not be in the rotation if in changes nobody's role tonight
    regularsOut = seats.freed.filter((id) => profile.byId.has(id) && usualMinutes(profile, id, adjust) >= REGULAR_MIN).length,
    regularOut = regularsOut > 0;
  if (regularOut) sitOut(profile, seats, tonight);
  const outs = seats.freed, // the Out men whose place opens tonight; the other Out men open none
    bench = benchMinutes(profile, { seats, adjust, usual }),
    starts = new Map([...five].map((id) => [id, whenScarce(starterMinutes(profile, id), regularsOut)]));
  const floorOf = (id) => (regularOut && floors ? (floors.get(pos.get(id)) ?? null) : null);
  const men = new Map(healthy.map((id) => [id, manOf(profile, id, { starts, bench, seats, set, ramp, floor: floorOf(id), pos: pos.get(id) })]));
  const items = seats.order.filter((id) => !board || board.has(id)).map((id) => ({ ...itemOf(id, men.get(id), seats.plus.has(id)), filled: seats.filled?.has(id) === true, pos: pos.get(id) ?? null, up: five.has(id) && !men.get(id)?.fixed ? (profile.byId.get(id)?.startUp ?? 0) : 0 })),
    F = fitTeam(items, TEAM_MIN, { regularOut }),
    itemBy = new Map(items.map((x) => [x.id, x]));
  F.normal = toNormal(profile, items, men, F, regularsOut);
  const line = { profile, starts, bench, seats, F };
  const rows = roster.map((id) => rowOf(id, men.get(id), itemBy.get(id), line));
  rows.notes = notesOf({ ...line, rows, men, pos, healthy, outs, usual });
  return rows;
}

/** Raises, after the fit, each starter whose recent games hold his own figure under his normal (normalLifts), to his normal and what the men out add to it (whenScarce) and no further, the team never past OVER_MOST over TEAM_MIN by it; F.fit is changed in place. A man Adam fixed, held to a restriction, a
 *  cap or a return ramp is left. Returns Map id -> minutes. Pure but for F.fit. */
function toNormal(profile, items, men, F, regularsOut) {
  const held = items.filter((x) => x.seat === "five" && F.fit.has(x.id) && men.get(x.id).free && !men.get(x.id).ramp && normalOf(profile, x.id)),
    usual = (x) => starterMinutes(profile, x.id).v,
    spare = TEAM_MIN + OVER_MOST - [...F.fit.values()].reduce((s, v) => s + v, 0);
  const shortOf = (x) => { const { v } = normalOf(profile, x.id); return Math.min(v - Math.max(usual(x), men.get(x.id).floor?.to ?? 0), whenScarce({ v }, regularsOut).v - F.fit.get(x.id)); },
    lifts = normalLifts(held.map((x) => ({ id: x.id, short: shortOf(x), room: x.cap - F.fit.get(x.id) })), spare);
  for (const [id, v] of lifts) F.fit.set(id, F.fit.get(id) + v);
  return lifts;
}

/**
 * The starter floor's raise for one man: { from (his own figure), to, level (a normal starter's minutes at his position), at (the position), stop (his last starts, { n, avg }, when they stopped it short of the level,
 * else null) }, or null when nothing raises him. It stops at the mean of his own last starts: a man whose coach has started him at 25 minutes is not given 32 because other teams' starters play that. With no start
 * to read there is no raise. last: the profile's lastStarts (role-mean.js lastMean). Pure.
 */
function floorLift({ plain, level, last, at }) {
  if (!Number.isFinite(level) || !Number.isFinite(last?.avg)) return null;
  const to = Math.min(level, last.avg);
  return to > plain ? { from: plain, to, level, at, stop: to < level ? last : null } : null;
}

/**
 * One healthy man before the fit: { seat, plain (his figure by his own games and role), own (the same, or Adam's usual override, or the starter floor), fixed, ramp (holdOf's, or null), floor (floorLift's when
 * the starter floor raised him, else null), limits }. floor: a normal starter's minutes at his position tonight, or null.
 */
function manOf(profile, id, { starts, bench, seats, set, ramp, floor = null, pos = null }) {
  const seat = seats.seat.get(id),
    starter = seat === "five",
    plain = (starter ? starts.get(id).v : bench.get(id).v) ?? 0,
    his = set.get(id) ?? {},
    fixed = Number.isFinite(his.usual),
    ramped = fixed ? null : holdOf(ramp?.get(id), plain, starter || profile.byId.get(id)?.gate?.rotation !== false),
    holding = ramped && ramped.to < ramped.from - 0.05, // a ramp at his whole usual holds nothing
    // only a man who has been starting (most of his last 5, or one of the usual five) is held to a normal starter's minutes; a fill-in keeps his own figure (R45)
    starting = profile.byId.get(id)?.startsNow === true || profile.usual?.has(id) === true,
    free = starter && starting && !fixed && !holding && his.restriction == null && his.cap == null, // a restriction, a cap or a return ramp below his usual still holds him
    lift = free ? floorLift({ plain, level: floor, last: profile.byId.get(id)?.lastStarts, at: pos }) : null,
    hold = lift ? null : ramped,
    own = fixed ? his.usual : lift ? lift.to : plain;
  const limits = limitsOf({
    ...{ own, starter, mean: plain, ramp: hold, fixed },
    restriction: his.restriction ?? null,
    limit: his.cap ?? null,
    bench: { ...profile.byId.get(id)?.benchGames, base: benchBase(profile, id) },
  });
  return { seat, plain, own, fixed, free, ramp: hold, floor: lift, least: free && Number.isFinite(floor) ? floor : 0, limits };
}

/** His line for the fit. plus: he gives with the Bench+ men (rotation-tonight.js). free: his figure before a restriction or his cap override; the return ramp and the bench limit are his own level, so they stay in it. */
function itemOf(id, m, plus) {
  const { held, hold: cap, raised, usual, most } = m.limits;
  return { id, seat: m.seat, plus, fixed: m.fixed, v: held, free: Math.min(m.own, m.ramp?.to ?? Infinity, most ?? Infinity), cap, raised, usual, most, least: Math.min(held, m.least), floored: Boolean(m.floor) };
}

/** One row of the answer; a man playing but off the board (x none) holds the figure he has before the fit. */
function rowOf(id, m, x, line) {
  if (!m) return { bbr_id: id, min: 0, slot: "out", why: "out tonight" };
  const computed = m.limits.held,
    min = x ? line.F.fit.get(id) : computed;
  return {
    ...{ bbr_id: id, min, slot: m.seat === "five" ? "starter" : "bench", seat: m.seat, own: m.own, plain: m.plain, part: 0, computed, cap: m.limits.cap, raised: m.limits.raised },
    number: Math.max(line.F.cut.get(id) ?? min, min),
    why: x ? whyOf(id, m, x, min - (line.F.normal.get(id) ?? 0), line) + normalWords(id, min, line) : "",
  };
}

/** The part of his line that says his raise to his own normal, as printed. */
function normalWords(id, min, { profile, F }) {
  const up = F.normal.get(id);
  if (!up) return "";
  const { v, n } = normalOf(profile, id);
  return `, +${(Number(min.toFixed(1)) - Number((min - up).toFixed(1))).toFixed(1)} toward his own normal, ${v.toFixed(1)} over ${n} starts, which a few low games do not lower`;
}

/** His line reads as a sum: his base, with what it is made of in the brackets, then each move after it, the fit's last; every printed figure outside the brackets adds up to the minutes shown. */
function whyOf(id, m, x, min, line) {
  const b = line.bench.get(id) ?? null,
    base = m.fixed ? m.own : b ? b.own : m.floor ? m.floor.from : m.own,
    moves = [];
  const move = (v, words) => (Math.abs(v) >= 0.05 ? moves.push([Number(v.toFixed(1)), words]) : 0);
  if (m.floor) {
    const up = Number(m.floor.to.toFixed(1)) - Number(m.floor.from.toFixed(1));
    move(up, floorWords(m.floor, up));
  }
  if (b && !m.fixed) {
    if (m.seat === "deep") move(b.v - b.own, `${(b.v - b.own).toFixed(1)} to his share of the ${line.bench.pot.toFixed(1)} minutes this team's deep bench plays`);
    if (m.seat === "none") move(-b.own, `${(-b.own).toFixed(1)}: ${line.seats.words.get(id)}`);
  }
  const under = (line.F.over || line.F.lifted.has(id)) && min < m.limits.held - 0.05; // the fit leaves him under his limit, which then took nothing off him and is not named
  if (m.limits.by === "ramp" || (under && m.ramp)) move(Number(m.ramp.to.toFixed(1)) - Number(m.ramp.from.toFixed(1)), rampWords(m.ramp));
  else if (m.limits.by && !under) {
    const from = moves.reduce((s, [v]) => s + v, Number(base.toFixed(1))); // what the line has printed so far, so a rounded tenth is never left to the fit
    move(Number(m.limits.held.toFixed(1)) - Number(from.toFixed(1)), limitWords(m.limits, from));
  }
  const fit = fitWords({ min, shown: [base, ...moves.map(([v]) => v)], x, F: line.F });
  return [`${baseWords(id, m, base, line)}`, ...moves.map(([, w]) => w), fit].filter(Boolean).join(", ");
}

/** The starter floor's part of his line. up: the raise as printed. A stop that prints the same tenth as the level is not named: the two figures would read as one. */
function floorWords({ to, level, at, stop }, up) {
  const stopped = stop && to.toFixed(1) !== level.toFixed(1),
    starts = stop?.n === 1 ? "last start" : `last ${stop?.n} starts`;
  return `+${up.toFixed(1)} ${stopped ? "toward" : "to"} a normal starter's minutes${at ? ` at ${at}` : ""} tonight (${level.toFixed(1)}), ${stopped ? `stopped at his ${starts} (${to.toFixed(1)}), ` : ""}with a regular Out`;
}

function baseWords(id, m, base, { profile, starts, bench, seats }) {
  if (m.fixed) return `your standing usual override, ${Math.round(base * 10) / 10}`;
  const man = profile.byId.get(id),
    b = bench.get(id),
    learned = b && Math.abs(b.learned) >= 0.05 ? `${b.learned > 0 ? "+" : ""}${b.learned.toFixed(1)} learned from misses` : "",
    games = !man ? "no games for this team" : man.carried ? `${man.games} games for ${man.carried}, none here yet` : `${man.games} games here`,
    deep = m.seat === "deep" ? `deep bench, outside tonight's ${seats.size}-man rotation` : "";
  const parts = b ? [man?.leftOut, m.seat === "none" ? "" : seats.words.get(id), deep, learned] : [starts.get(id).words];
  return `base ${base.toFixed(1)} min (${[games, ...parts].filter(Boolean).join(", ")})`;
}

/** What the run says of the team, by box-score id, for the plan's notes. */
function notesOf({ profile, starts, bench, seats, F, rows, men, pos, healthy, outs, usual }) {
  const placed = [...healthy, ...outs].filter((id) => profile.byId.has(id) || healthy.includes(id)),
    fresh = [...starts].filter(([, s]) => s.kind === "bench" || s.kind === "team"),
    to = new Map(rows.map((r) => [r.bbr_id, r.min]));
  return {
    posMissing: pos.size ? placed.filter((id) => !pos.has(id)) : [],
    capUsed: F.raised ? GAME_MAX : null,
    short: F.short,
    fresh: fresh.map(([id, s]) => [id, s.v]),
    lifted: [...F.lifted].map(([id, l]) => [id, { from: l.from, to: to.get(id) }]),
    ramp: [...men].filter(([, m]) => m.ramp).map(([id, m]) => [id, m.ramp]),
    restedIds: healthy.filter((id) => seats.seat.get(id) === "none"),
    unmovedIds: seats.unmoved.filter((id) => profile.byId.has(id)),
    // each Out man whose place opens tonight and the minutes he plays in his usual role: open minutes the fit to 240 settles, handed to nobody by name
    outs: outs.map((u) => ({ u, total: Math.max(0, usual(u)) })),
    seats: seats.seat,
    rotation: seats.size,
    deepPot: bench.pot,
  };
}

/**
 * One team's minutes with the men by key. men: [{ key, id }]; five: keys of the five; out: Set of keys not playing; forceRole, set: Maps by key; board: Set of keys; the rest: projectTeam's, by box-score id. Returns
 * { byKey: Map key -> projectTeam's row with `minutes`, notes: projectTeam's with each id as its key }. Pure.
 */
export function predictTeamMinutes(profile, { men, five, out, forceRole = null, set = null, board = null, ...rest }) {
  const idOf = new Map(men.map((m) => [m.key, m.id])),
    keyOf = new Map(men.map((m) => [m.id, m.key])),
    idsOf = (keys) => [...keys].map((k) => idOf.get(k)).filter(Boolean),
    byIdOf = (map) => new Map([...(map ?? [])].map(([k, v]) => [idOf.get(k), v]).filter(([id]) => id));
  const rows = projectTeam(profile, {
    ...rest,
    starters: idsOf([...five].filter((k) => !out.has(k))),
    out: new Set(idsOf(out)),
    roster: men.map((m) => m.id),
    forceRole: forceRole ? byIdOf(forceRole) : null,
    set: byIdOf(set),
    board: board ? new Set(idsOf(board)) : null,
  });
  const n = rows.notes,
    keys = (ids) => ids.map((id) => keyOf.get(id)),
    byKeyOf = (pairs) => new Map([...pairs].map(([id, v]) => [keyOf.get(id), v]));
  return {
    byKey: new Map(rows.map((r) => [keyOf.get(r.bbr_id), { ...r, minutes: r.min }])),
    notes: {
      posMissing: n.posMissing.length,
      capUsed: n.capUsed,
      short: n.short,
      outs: n.outs.map((o) => ({ ...o, u: keyOf.get(o.u) })),
      ramp: byKeyOf(n.ramp),
      fresh: byKeyOf(n.fresh),
      lifted: byKeyOf(n.lifted),
      seats: byKeyOf(n.seats),
      rested: keys(n.restedIds),
      unmoved: keys(n.unmovedIds),
    },
  };
}
