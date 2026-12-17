// One team's projected minutes (the board and the Console both run it, Adam 9:49 AM 11-25): six steps, each worked once, in this order.
//  1. rotation-tonight.js: each man's seat tonight.    2. starter-minutes.js: what a man of the five plays.    3. bench-minutes.js: what a man off it plays.
//  4. minutes-limits.js: the most each may have.       5. out-minutes.js: who is handed the Out men's minutes.  6. team-fit.js: the one fit to 240.
// The five is always given. No salary enters it. Pure, no file or environment reads (the page loads this file): the learner and the box reads are in server/minutes/minutes-predictor.js.
import { rotationTonight } from "./rotation-tonight.js";
import { starterMinutes } from "./starter-minutes.js";
import { benchBase, benchMinutes, benchOwn, fewBench } from "./bench-minutes.js";
import { limitsOf, limitWords } from "./minutes-limits.js";
import { outMinutes, seenWords } from "./out-minutes.js";
import { fitTeam, fitWords } from "./team-fit.js";
import { ROLE_LEARN, roleGroups, roleWords } from "./predictor-role.js";
import { personalCap } from "./close-minutes.js";
import { holdOf, rampWords } from "./return-ramp.js";
import { starterUsual } from "./role-mean.js";
import { GAME_MAX } from "./minutes-cap.js";
export { starterUsual } from "./role-mean.js";
export { FEW_K, FEW_MAX, PAST_MIN_GAMES } from "./bench-minutes.js";
export { profileToJson, profileFromJson, chartToJson, chartFromJson } from "./predictor-json.js";

export const TEAM_MIN = 240;
export const BENCH_SLOTS = 8;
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
 * The team's projected rows: [{ bbr_id, min, slot ("starter" | "bench" | "out"), seat, own (his figure by his own games and role), plain (the same without his usual override), part (what he is handed of the Out
 * men's), computed (his figure within his limits with that part, before the fit), cap, raised, number (his minutes, or his own number when the fit cut him: what the learner holds his real minutes against), why }] with `notes`. opts: starters (the five), out (Set), roster, pos (Map id -> position), adjust (Map id -> minutes
 * the learner adds; the profile's own when not given), chart ({ his, backup }), forceRole (Map id -> "bp" | "b", his Bench+ or Bench mark), close (close-minutes.js closeOf), ramp
 * (return-ramp.js rampOf), order (predictor-chart.js chartOrder), listed (Set: on tonight's injury report), idle (idle-bench.js idleOf), set (Map id -> { usual, cap, restriction }: Adam's overrides in force and a
 * news restriction), board (Set of the ids the 240 is shown over; none: everyone playing). Each null where the caller has none: the learner, whose past games carry no such input. Pure.
 */
export function projectTeam(profile, { starters = [], out = new Set(), roster = [], pos = new Map(), adjust = profile.adjust ?? null, chart = null, forceRole = null, order = null, listed = null, idle = null, ramp = null, close = null, set = new Map(), board = null } = {}) {
  const five = new Set(starters.filter((id) => !out.has(id))),
    healthy = roster.filter((id) => !out.has(id)),
    overlap = (a, b) => posOverlap(pos.get(a), pos.get(b)),
    usual = (id) => set.get(id)?.usual ?? usualMinutes(profile, id, adjust);
  const seats = rotationTonight(profile, {
    ...{ five, healthy, usual, overlap, ramp, listed, order, idle, marked: forceRole, his: chart?.his ?? null },
    outs: roster.filter((id) => out.has(id)),
    few: (id) => fewBench(profile, id) !== null,
  });
  const outs = seats.freed, // the other Out men open no place; the few deep-bench minutes they had go to the bench rotation
    roles = roleGroups(profile, { five, healthy, team: [...healthy, ...outs], force: forceRole });
  const starts = new Map([...five].map((id) => [id, starterMinutes(profile, id)])),
    bench = benchMinutes(profile, { seats, team: roster, gone: new Set(outs), overlap, adjust, roles, usual });
  const men = new Map(healthy.map((id) => [id, manOf(profile, id, { starts, bench, seats, set, ramp, close })])),
    takes = (id) => seats.seat.get(id) === "rotation" && !men.get(id).fixed && men.get(id).limits.held < Math.min(men.get(id).limits.hold, men.get(id).limits.most) - 1e-9;
  const handed = outMinutes(profile, {
    ...{ outs, deep: bench.outShare, healthy, overlap, usual, backup: chart?.backup ?? null, five: [...five], fixed: (id) => men.get(id).fixed, takers: healthy.filter(takes) },
    figure: (id) => men.get(id).limits.held,
    covered: healthy.reduce((s, id) => s + men.get(id).limits.held, 0),
  });
  const items = seats.order.filter((id) => !board || board.has(id)).map((id) => itemOf(id, men.get(id), handed, seats.plus.has(id))),
    F = fitTeam(items, TEAM_MIN),
    itemBy = new Map(items.map((x) => [x.id, x]));
  const line = { profile, starts, bench, seats, roles, handed, F };
  const rows = roster.map((id) => rowOf(id, men.get(id), itemBy.get(id), line));
  rows.notes = notesOf({ ...line, rows, men, pos, healthy, outs });
  return rows;
}

/** One healthy man before the Out men's minutes: { seat, plain (his figure by his own games and role), own (the same, or Adam's usual override), fixed, ramp (holdOf's, or null), limits }. */
function manOf(profile, id, { starts, bench, seats, set, ramp, close }) {
  const seat = seats.seat.get(id),
    starter = seat === "five",
    plain = (starter ? starts.get(id).v : bench.get(id).v) ?? 0,
    his = set.get(id) ?? {},
    fixed = Number.isFinite(his.usual),
    own = fixed ? his.usual : plain,
    hold = fixed ? null : holdOf(ramp?.get(id), own);
  const limits = limitsOf({
    ...{ own, starter, mean: plain, ramp: hold, fixed },
    personal: close ? personalCap(close.get(id)) : null,
    restriction: his.restriction ?? null,
    limit: his.cap ?? null,
    bench: { ...profile.byId.get(id)?.benchGames, base: benchBase(profile, id) },
  });
  return { seat, plain, own, fixed, ramp: hold, limits };
}

/** His line for the fit. plus: he gives with the Bench+ men (rotation-tonight.js). free: his figure before a restriction or his cap override; the return ramp and the bench limit are his own level, so they stay in it. */
function itemOf(id, m, handed, plus) {
  const part = handed.extra.get(id) ?? 0,
    { held, hold: cap, raised, usual, most } = m.limits;
  return { id, seat: m.seat, plus, fixed: m.fixed, v: held + part, free: Math.min(m.own, m.ramp?.to ?? Infinity, most ?? Infinity) + part, cap, raised, usual, most };
}

/** One row of the answer; a man playing but off the board (x none) holds the figure he has before the fit. */
function rowOf(id, m, x, line) {
  if (!m) return { bbr_id: id, min: 0, slot: "out", why: "out tonight" };
  const part = line.handed.extra.get(id) ?? 0,
    computed = m.limits.held + part,
    min = x ? line.F.fit.get(id) : computed;
  return {
    ...{ bbr_id: id, min, slot: m.seat === "five" ? "starter" : "bench", seat: m.seat, own: m.own, plain: m.plain, part, computed, cap: m.limits.cap, raised: m.limits.raised },
    number: line.F.cut.get(id) ?? min,
    why: x ? whyOf(id, m, x, min, part, line) : "",
  };
}

/** His line reads as a sum: his base, with what it is made of in the brackets, then each move after it, the fit's last; every printed figure outside the brackets adds up to the minutes shown. */
function whyOf(id, m, x, min, part, line) {
  const b = line.bench.get(id) ?? null,
    base = m.fixed ? m.own : b ? b.own : m.own,
    moves = [];
  const move = (v, words) => (Math.abs(v) >= 0.05 ? moves.push([Number(v.toFixed(1)), words]) : 0);
  if (b && !m.fixed) {
    if (m.seat === "deep") move(b.share - b.own, `${(b.share - b.own).toFixed(1)} to his share of the ${line.bench.pot.toFixed(1)} minutes this team's deep bench plays`);
    if (m.seat === "none") move(-b.own, `${(-b.own).toFixed(1)}: ${line.seats.words.get(id)}`);
    if (b.role) move(b.role, roleWords(line.roles.get(id), b.role));
    move(b.back, `+${b.back.toFixed(1)} of what the corrections took from the bench`);
  }
  const under = (line.F.over || line.F.lifted.has(id)) && min < m.limits.held - 0.05; // the fit leaves him under his limit, which then took nothing off him and is not named
  if (m.limits.by === "ramp" || (under && m.ramp)) move(Number(m.ramp.to.toFixed(1)) - Number(m.ramp.from.toFixed(1)), rampWords(m.ramp));
  else if (m.limits.by && !under) {
    const from = moves.reduce((s, [v]) => s + v, Number(base.toFixed(1))); // what the line has printed so far, so a rounded tenth is never left to the fit
    move(Number(m.limits.held.toFixed(1)) - Number(from.toFixed(1)), limitWords(m.limits, from));
  }
  const { asked, given } = line.handed,
    open = given < asked - 0.05 ? ` (their ${asked.toFixed(1)} minutes, ${given.toFixed(1)} of them not already covered)` : "";
  move(part, `+${part.toFixed(1)} from teammates out${open}`);
  const fit = fitWords({ min, shown: [base, ...moves.map(([v]) => v)], x, F: line.F });
  return [`${baseWords(id, m, base, line)}`, ...moves.map(([, w]) => w), fit].filter(Boolean).join(", ");
}

function baseWords(id, m, base, { profile, starts, bench, seats, handed }) {
  if (m.fixed) return `your standing usual override, ${Math.round(base * 10) / 10}`;
  const man = profile.byId.get(id),
    b = bench.get(id),
    learned = b && Math.abs(b.learned) >= 0.05 ? `${b.learned > 0 ? "+" : ""}${b.learned.toFixed(1)} learned from misses` : "",
    games = !man ? "no games for this team" : man.carried ? `${man.games} games for ${man.carried}, none here yet` : `${man.games} games here`,
    deep = m.seat === "deep" ? `deep bench, outside tonight's ${seats.size}-man rotation` : "";
  const parts = b ? [man?.leftOut, b.few, m.seat === "none" ? "" : seats.words.get(id), deep, seenWords(handed.seen.get(id)), learned] : [starts.get(id).words];
  return `base ${base.toFixed(1)} min (${[games, ...parts].filter(Boolean).join(", ")})`;
}

/** What the run says of the team, by box-score id, for the plan's notes and the learner (roles). */
function notesOf({ profile, starts, bench, seats, roles, handed, F, rows, men, pos, healthy, outs }) {
  const placed = [...healthy, ...outs].filter((id) => profile.byId.has(id) || healthy.includes(id)),
    fresh = [...starts].filter(([, s]) => s.kind === "bench" || s.kind === "team"),
    to = new Map(rows.map((r) => [r.bbr_id, r.min]));
  return {
    posMissing: pos.size ? placed.filter((id) => !pos.has(id)) : [],
    capUsed: F.raised ? GAME_MAX : null,
    short: F.short,
    roles,
    roleMovedIds: [...bench].filter(([, b]) => Math.abs(b.role) >= ROLE_LEARN.say).map(([id]) => id),
    fresh: fresh.map(([id, s]) => [id, s.v]),
    lifted: [...F.lifted].map(([id, l]) => [id, { from: l.from, to: to.get(id) }]),
    ramp: [...men].filter(([, m]) => m.ramp).map(([id, m]) => [id, m.ramp]),
    restedIds: healthy.filter((id) => seats.seat.get(id) === "none"),
    unmovedIds: seats.unmoved.filter((id) => profile.byId.has(id) && !(bench.outShare.get(id) >= 0.05)), // the rest are named with the minutes they leave (outs)
    outs: handed.outs,
    fiveKeptOut: handed.kept,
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
      fiveKeptOut: n.fiveKeptOut,
      outs: n.outs.map((o) => ({ ...o, u: keyOf.get(o.u), got: byKeyOf(o.got), five: byKeyOf(o.five) })),
      roleMoved: keys(n.roleMovedIds),
      ramp: byKeyOf(n.ramp),
      fresh: byKeyOf(n.fresh),
      lifted: byKeyOf(n.lifted),
      seats: byKeyOf(n.seats),
      rested: keys(n.restedIds),
      unmoved: keys(n.unmovedIds),
    },
  };
}
