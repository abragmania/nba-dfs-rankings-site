// One team's projected minutes (the board and the Console both run it, Adam 9:49 AM 11-25), from the top down (Adam 1:16 to 1:36 PM 12-21): first the team, then each man inside it.
//  1. rotation-tonight.js: each man's seat tonight.     2. team-minutes.js ownFigures: his normal and how far he goes, from his own games in his role.
//  3. return-ramp.js: a man just back is eased in.      4. team-spots.js: where each man plays, and where tonight's five stand.
//  5. team-minutes.js settle: each claims his normal at his spots, and the open or surplus minutes are settled spot by spot to 240; what a fill-in starter's
//     rise takes from a bench man is shared as the two have shared their minutes when both played (settleTogether).     6. minutes-moves.js: what moved him, in words.
// Nothing reads who was out in a man's past games: every night is its own set of absences (Adam 5:27 PM 12-17). The five is always given. No salary enters it. Pure, no file or environment reads (the page loads
// this file): the learner and the box reads are in server/minutes/minutes-predictor.js.
import { byHisHand, rotationTonight, sitOut } from "./rotation-tonight.js";
import { TEAM_MINUTES, GAME_MAX, mostOf, ownFigures, settleTogether, starterMean } from "./team-minutes.js";
import { PLAYS_SPOT, SPOT_MIN, bigAndSmall, mainSpot, playsOf, posOverlap, spotsTonight } from "./team-spots.js";
import { movesOf, whyLine } from "./minutes-moves.js";
import { holdOf } from "./return-ramp.js";
export { posOverlap } from "./team-spots.js";
export { profileToJson, profileFromJson, chartToJson, chartFromJson } from "./predictor-json.js";

export const TEAM_MIN = TEAM_MINUTES;
export const BENCH_SLOTS = 8;
/** A regular: a man who usually plays this many minutes or more. One Out tonight keeps out a man the coach sat healthy last game (rotation-tonight.js sitOut); it moves nobody's minutes. */
export const REGULAR_MIN = 25;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** What a man plays in the role he usually has, by his own games: the one figure that ranks the rotation and that his absence frees. Pure. */
const usualMinutes = (profile, id) => {
  const usual = profile.usual.has(id);
  return ownFigures(profile.byId.get(id)?.figs, { starter: usual, usual }).v;
};

/**
 * The team's projected rows: [{ bbr_id, min, slot ("starter" | "bench" | "out"), seat, spot (where he starts, or where he plays most), own (his normal by his own games and role, or Adam's usual for him), plain (the same
 * without that), normal, upper (his normal and how far he goes, as eased in and limited tonight), computed (what he claims), part (0: no man is handed an Out man's minutes by name), cap (the most he can be given), fill_in
 * (he starts and is not a usual starter), held (what holds him: "ramp" | "restriction" | "limit" | "own" | null), moves ([{ step, delta, words }] adding to min), number (what the learner holds his real minutes against), why }] with
 * `notes`. opts: starters (the five), out (Set), roster, pos (Map id -> position), spots (Map id -> { spot: share of his minutes there this season }; none for a man: his position alone), chart ({ his, backup }),
 * forceRole (Map id -> "bp" | "b", his Bench+ or Bench mark), ramp (return-ramp.js rampOf), order (predictor-chart.js chartOrder), listed (Set: on tonight's injury report), idle (idle-bench.js idleOf), set (Map id ->
 * { usual, cap, restriction }: Adam's overrides in force and a news restriction), board (Set of the ids the 240 is shown over; none: everyone playing), nameOf (id -> his name, for the words). Each null where the caller has
 * none. Pure.
 */
export function projectTeam(profile, { starters = [], out = new Set(), roster = [], pos = new Map(), spots = null, chart = null, forceRole = null, order = null, listed = null, idle = null, ramp = null, set = new Map(), board = null, nameOf = String } = {}) {
  const five = new Set(starters.filter((id) => !out.has(id))),
    healthy = roster.filter((id) => !out.has(id)),
    overlap = (a, b) => posOverlap(pos.get(a), pos.get(b)),
    usual = (id) => set.get(id)?.usual ?? usualMinutes(profile, id);
  const playsBy = new Map(),
    plays = (id) => {
      if (!playsBy.has(id)) playsBy.set(id, playsOf(spots?.get(id), pos.get(id)));
      return playsBy.get(id);
    },
    otherSize = (a, b) => bigAndSmall({ plays: plays(a).shares }, { plays: plays(b).shares }),
    playsHis = (a, b) => (plays(b).shares[mainSpot(plays(a).shares)] ?? 0) >= PLAYS_SPOT;
  const tonight = { five, healthy, usual, overlap, otherSize, playsHis, ramp, listed, order, idle, marked: forceRole, his: chart?.his ?? null, out, outs: roster.filter((id) => out.has(id)) },
    seats = rotationTonight(profile, tonight);
  // a man long gone who would not be in the rotation if in changes nobody's place tonight
  if (seats.freed.some((id) => profile.byId.has(id) && usualMinutes(profile, id) >= REGULAR_MIN)) sitOut(profile, seats, tonight);
  const stands = spotsTonight(five, new Map([...five].map((id) => [id, plays(id).shares])));
  const men = new Map(healthy.map((id) => [id, manOf(profile, id, { seat: seats.seat.get(id), spot: stands.get(id) ?? null, plays, set, ramp, mates: matesMean(profile, id), kept: tonight.his?.has(id) === true, top: seats.top?.has(id) === true, idle: seats.idle?.has(id) === true })])),
    on = new Map([...men].filter(([id]) => !board || board.has(id))),
    unneeded = notNeeded(on, seats, { set, his: byHisHand(tonight), nameOf }),
    S = settleTogether(seats.order.filter((id) => !board || board.has(id)).map((id) => men.get(id)), profile.together, Math.round(profile.depth));
  const rows = roster.map((id) => rowOf(id, men.get(id), { profile, seats, S, nameOf }));
  rows.notes = notesOf({ profile, seats, S, men, pos, healthy, usual, unneeded });
  return rows;
}

/** This few starts say nothing of what a man plays as a starter (Adam 12-21: not one, not two, not three): one of the usual five on so few, who came off the bench before, is a stand-in like any other. */
export const FEW_STARTS = 3;
const usualStarter = (profile, id) => {
  const figs = profile.byId.get(id)?.figs;
  return profile.usual?.has(id) === true && !(figs?.b && (figs.s?.n ?? 0) <= FEW_STARTS);
};

/**
 * A man brought in from outside the usual rotation is needed only while the men ahead of him leave minutes open: with what they usually play (a stand-in starter at his starter's share) already filling the game, he is out of
 * tonight's rotation, and his row says who fills his spot (Adam 3:02 PM 12-21, Jabari Walker). The last of them goes first, and the first who is needed ends it, so nobody is out with a man behind
 * him in. The men left must also be able to fill his own spot. A man Adam has marked, dragged up or given a number stays. men: the men the 240 is shown over. Changes men and seats; returns their ids. Pure but for those.
 */
export function notNeeded(men, seats, { set = new Map(), his = new Set(), nameOf = (id) => id } = {}) {
  const claims = (m) => Math.min(m.limit ?? GAME_MAX, m.seat === "five" && !m.usual ? m.upper : m.normal),
    inIt = [...men.values()].filter((m) => m.seat === "five" || m.seat === "rotation"),
    gone = [];
  let sum = inIt.reduce((s, m) => s + claims(m), 0);
  for (const id of [...seats.order].reverse()) {
    const m = men.get(id);
    if (m?.seat !== "rotation" || !seats.came?.has(id) || seats.top?.has(id) || his.has(id) || m.fixed || isNum(set.get(id)?.cap)) continue;
    const spot = mainSpot(m.plays),
      there = inIt.filter((o) => o !== m && !gone.includes(o.id) && (o.plays[spot] ?? 0) >= PLAYS_SPOT);
    if (sum - claims(m) < TEAM_MINUTES || there.reduce((s, o) => s + claims(o), 0) < SPOT_MIN) break;
    sum -= claims(m);
    const ahead = there.map((o) => nameOf(o.id));
    m.seat = "none";
    seats.seat.set(id, "none");
    seats.words.set(id, `out of tonight's rotation: the men ahead of him already fill the game${ahead.length ? ` (at ${spot}: ${ahead.join(", ")})` : ""}`);
    gone.push(id);
  }
  return gone;
}

/** What this team's other usual starters normally play, on average, playing tonight or not (so no stand-in's share falls because one more star sits); null with none. A stand-in for a star gets a starter's minutes, not the star's (Adam 12-21). Pure. */
function matesMean(profile, id) {
  const vs = [...(profile.usual ?? [])].filter((x) => x !== id && usualStarter(profile, x)).map((x) => profile.byId.get(x)?.figs?.s?.v).filter(isNum);
  return vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : null;
}
const noMoreThan = (v, top) => (isNum(v) && isNum(top) ? Math.min(v, top) : v);

/** One healthy man as settle reads him, with what his row says of him: f (ownFigures'), hold (holdOf's), own (Adam's usual for him, or null). Pure. */
function manOf(profile, id, { seat, spot, plays, set, ramp, mates, kept, top, idle = false }) {
  const man = profile.byId.get(id) ?? null,
    starter = seat === "five",
    usual = usualStarter(profile, id),
    his = set.get(id) ?? {},
    fixed = isNum(his.usual),
    where = plays(id),
    // the others' starts: a short start or two of his own as a fill-in never lower what a starter plays there
    others = (profile.starts ?? []).filter((s) => s.id !== id),
    spotMean = starterMean(others, (x) => plays(x).shares, spot ?? mainSpot(where.shares)),
    asStarter = noMoreThan(spotMean, mates),
    // teamAvg below: a man just come from another team has no games here, so his normal orders him among the leftover men
    // a plain bench or fringe man's usual follows his recent run; a usual starter's, a Bench+ man's and a stand-in's never do (Adam 5:27 PM 12-21)
    plainMan = !usual && !top && !starter,
    figs = plainMan && man?.figs?.recent ? { ...man.figs, b: man.figs.recent } : man?.figs,
    f = ownFigures(figs, { starter, usual, spotMean: starter ? asStarter : null }),
    // one who has played his normal again since this return is through it. A normal made of games back from injury is already what he plays while he works his way back: the table would cut him twice, so only a game back
    // of his own to go by eases him
    through = ramp?.get(id)?.k > 1 && (f.stay === "through" || (f.stay === "all" && !isNum(ramp.get(id).last))),
    hold = fixed || through ? null : holdOf(ramp?.get(id), f.v, starter || man?.gate?.rotation !== false),
    share = hold?.share ?? 1,
    limits = [["restriction", his.restriction], ["limit", his.cap]].filter(([, v]) => isNum(v)).sort((a, b) => a[1] - b[1]);
  const limit = limits.length ? { kind: limits[0][0], v: limits[0][1] } : null,
    // a starter nobody has a position for stands at the one spot the others leave him, and fills it
    at = spot && where.from === "none" ? { [spot]: 1 } : where.shares;
  return {
    ...{ id, seat, usual, kept: kept && !starter, top, idle, plays: where.shares, at, where, spot, f, hold, own: fixed ? his.usual : null, limitBy: limit },
    ...{ next: seat === "rotation" && man?.gate?.rotation === false, reach: fixed ? null : seat === "rotation" ? asStarter : starter && !usual && isNum(mates) ? mates * share : null, normal: fixed ? his.usual : f.v * share, upper: fixed ? his.usual : f.up * share, teamAvg: man?.carried ? null : (man?.figs?.teamAvg ?? null), limit: limit?.v ?? null, held: hold !== null, fixed },
  };
}

/** One row of the answer; a man playing but off the board holds what he claims, outside the 240. */
function rowOf(id, m, { profile, seats, S, nameOf }) {
  if (!m) return { bbr_id: id, min: 0, slot: "out", why: "out tonight" };
  const most = Math.min(GAME_MAX, m.limit ?? GAME_MAX),
    plan = m.fixed || m.seat === "five" || m.seat === "rotation",
    claim = S.claim.get(id) ?? (plan ? Math.min(m.normal, most) : 0),
    min = S.min.get(id) ?? claim,
    upper = Math.max(claim, Math.min(m.upper, mostOf(m))),
    shared = (S.shared.get(id) ?? []).map((s) => ({ ...s, name: nameOf(s.other) })),
    moves = movesOf({ min: S.first.get(id) ?? claim, shared, f: m.f, man: profile.byId.get(id), seat: m.seat, seatWhy: seats.words.get(id) ?? "", spot: m.spot, plays: m.where, at: m.at, hold: m.hold, limit: m.limitBy, fixed: m.own, claim, open: S.open, upper, asked: S.asked, usual: [...S.claim.values()].reduce((a, v) => a + v, 0), now: S.x?.get(id) });
  return {
    ...{ bbr_id: id, min, slot: m.seat === "five" ? "starter" : "bench", seat: m.seat, spot: m.spot ?? mainSpot(m.plays), own: m.own ?? m.f.v, plain: m.f.v, part: 0, computed: claim, cap: most },
    ...{ minutes_at: atSpots(S.x?.get(id), min) }, // his minutes by position tonight
    ...{ normal: Math.min(m.normal, most), upper, fill_in: m.seat === "five" && m.f.fillIn, held: heldBy(m) },
    ...{ number: Math.max(claim, min), moves, why: S.min.has(id) ? whyLine(moves, min) : "" },
  };
}

/** Where a man's minutes stand, by position, adding to them. Pure. */
function atSpots(at, min) {
  const all = Object.values(at ?? {}).reduce((s, v) => s + v, 0);
  return all > 0 ? Object.fromEntries(Object.entries(at).filter(([, v]) => v > 0.05).map(([s, v]) => [s, Math.round((v / all) * min * 10) / 10])) : {};
}
const heldBy = (m) => (m.fixed ? "own" : m.limitBy ? m.limitBy.kind : m.hold ? "ramp" : null);

/** What the run says of the team, by box-score id, for the plan's notes. */
function notesOf({ profile, seats, S, men, pos, healthy, usual, unneeded }) {
  const outs = seats.freed,
    placed = [...healthy, ...outs].filter((id) => profile.byId.has(id) || healthy.includes(id)),
    on = [...men].filter(([id]) => S.min.has(id));
  return {
    posMissing: pos.size ? placed.filter((id) => !pos.has(id)) : [],
    short: S.short,
    fresh: on.filter(([, m]) => m.seat === "five" && m.f.fillIn).map(([id, m]) => [id, { spot: m.spot, upper: m.upper }]),
    ramp: [...men].filter(([, m]) => m.hold).map(([id, m]) => [id, m.hold]),
    restedIds: healthy.filter((id) => seats.seat.get(id) === "none" && !unneeded.includes(id)),
    unneededIds: unneeded,
    unmovedIds: seats.unmoved.filter((id) => profile.byId.has(id)),
    // the men of the rotation the claims over 240 leave with nothing
    zeroIds: on.filter(([id, m]) => m.seat === "rotation" && S.claim.get(id) >= 0.05 && S.min.get(id) < 0.05).map(([id]) => id),
    // each Out man whose place opens tonight and the minutes he plays in his usual role: open minutes, handed to nobody by name
    outs: outs.map((u) => ({ u, total: Math.max(0, usual(u)) })),
    open: S.open,
    seats: seats.seat,
    rotation: seats.size,
  };
}

/**
 * One team's minutes with the men by key. men: [{ key, id }]; five: keys of the five; out: Set of keys not playing; forceRole, set: Maps by key; board: Set of keys; the rest: projectTeam's, by box-score id. Returns
 * { byKey: Map key -> projectTeam's row with `minutes`, notes: projectTeam's with each id as its key }. nameOf: a key's name. Pure.
 */
export function predictTeamMinutes(profile, { men, five, out, forceRole = null, set = null, board = null, nameOf = String, ...rest }) {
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
    nameOf: (id) => nameOf(keyOf.get(id)),
  });
  const n = rows.notes,
    keys = (ids) => ids.map((id) => keyOf.get(id)),
    byKeyOf = (pairs) => new Map([...pairs].map(([id, v]) => [keyOf.get(id), v]));
  return {
    byKey: new Map(rows.map((r) => [keyOf.get(r.bbr_id), { ...r, minutes: r.min }])),
    notes: {
      posMissing: n.posMissing.length,
      short: n.short,
      outs: n.outs.map((o) => ({ ...o, u: keyOf.get(o.u) })),
      ramp: byKeyOf(n.ramp),
      fresh: byKeyOf(n.fresh),
      seats: byKeyOf(n.seats),
      rested: keys(n.restedIds),
      unneeded: keys(n.unneededIds),
      unmoved: keys(n.unmovedIds),
      zeroed: keys(n.zeroIds),
    },
  };
}
