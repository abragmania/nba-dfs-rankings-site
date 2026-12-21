// Step 1 of the projected minutes: each man's seat tonight, the one answer every later step reads (RULES R22, R24, R40, R42, R46).
//  five: he starts. rotation: a bench man who plays. deep: he shares what a deep bench gets. none: no minutes.
// The usual rotation is the men with the most minutes of their own among those who pass the rotation test, the Out men included; each Out man in it opens a place, and an Out man outside it changes nobody.
// A man long Out is judged like the rest, by the games he was available for and the minutes he played in them, so he keeps his place in it however long he is away.
// Pure, no file or environment reads (the page loads this file); tests/minutes_rotation.test.mjs.
import { gateWords } from "./rotation-gate.js";
import { IDLE_MOST, IDLE_OUTS, backIn, idleWords } from "./idle-bench.js";

/** A regular: a usual starter, or this many minutes a game here. */
export const REGULAR_MIN = 20;

/** How many of a team's Out men (outIds, with games here, not carried from another team) are regulars. profile: the predictor's. Pure. */
export const regularsOut = (profile, outIds) =>
  (outIds ?? []).filter((id) => {
    const m = profile?.byId?.get(id);
    return Boolean(m) && !m.carried && (Boolean(profile.usual?.has(id)) || (m.pref ?? 0) >= REGULAR_MIN);
  }).length;

/** The games a man must have been available for before playing in every one of them says he plays every night. */
export const STEADY_GAMES = 5;
/** Whether he played the rotation's minutes in every one of his last games he was available for (the rotation test's own count; Adam 12-20, Mitchell Robinson). Pure. */
export const everyNight = (m) => (m?.gate?.n ?? 0) >= STEADY_GAMES && m.gate.ten === m.gate.n;

/** The men this coach plays tonight: his usual count of men with 10 or more minutes, and one more. */
export const ROTATION_EXTRA = 1;

/**
 * The share of his games here he played, the games his coach sat him counting against it: where a DNP counts, in who is in the rotation and never in his minutes (R40). Each game weighs as his figure weighs
 * it, so an early-season DNP fades; a carried man and one without those weights keep the plain counts; 1 with no games. Pure.
 */
export function playedShare(profile, id) {
  const m = profile?.byId?.get(id);
  if (!m) return 1;
  if (!m.carried && Number.isFinite(m.wGames) && Number.isFinite(m.wBenched) && m.wGames + m.wBenched > 0)
    return m.wGames / (m.wGames + m.wBenched);
  const g = m.games ?? 0,
    z = m.benched ?? 0;
  return g + z > 0 ? g / (g + z) : 1;
}

/**
 * Whether a healthy sit says nothing of a man's place, for R42 and R46 alike: he is on tonight's injury report (listed), Adam marked him Bench or Bench+ (marked) or dragged him up the chart (order), or he is a
 * Bench+ man or a usual starter. A man dragged down his own column still stands over the men below him, so the chart names him in order.lowered and he is not taken for one dragged up. Pure.
 */
export function sitsSayNothing(profile, { listed = null, marked = null, order = null } = {}) {
  const lowered = new Set(order?.lowered ?? []),
    raised = new Set((order?.up ?? []).map(([over]) => over).filter((id) => !lowered.has(id)));
  return (id) =>
    Boolean(listed?.has(id) || marked?.has(id) || raised.has(id) || profile.byId.get(id)?.bench_plus === true || profile.usual?.has(id));
}

/** The order with Adam's drags on the chart kept (R24): a man he dragged goes in right before the first man he put him over, and waits for the men he put him under. ids: the order; up, down:
 *  predictor-chart.js chartOrder's pairs [over, under]. Drags that contradict each other leave the order as it was given. Pure. */
function byDrags(ids, order) {
  const left = [...ids],
    out = [],
    over = (pairs, id) => left.find((y) => (pairs ?? []).some(([a, b]) => b === id && a === y));
  // who goes in when `id` is up: a man dragged over him; null when he waits for one he was dragged under (unless he is himself being put in over someone: sent) or the way comes back on itself (passed)
  const first = (id, sent, passed = new Set()) => {
    if (passed.has(id)) return null;
    passed.add(id);
    const dragged = over(order?.up, id);
    if (dragged) return first(dragged, true, passed);
    const above = over(order?.down, id);
    if (!above) return id;
    return sent ? first(above, true, passed) : null;
  };
  while (left.length) {
    let id = null;
    for (const x of left) if ((id = first(x, false))) break;
    if (!id) return [...ids];
    out.push(...left.splice(left.indexOf(id), 1));
  }
  return out;
}

/** What each man is judged by: { passes (the rotation test, R40), sat (sat the team's last game healthy, R42), kept (Adam put him out of the rotation himself), rank, mean }, each a function of his id. */
function judged(profile, n) {
  const m = (id) => profile.byId.get(id),
    sitsNothing = sitsSayNothing(profile, n),
    satLast = new Set((profile.last?.sat ?? []).filter((id) => !n.five.has(id) && !sitsNothing(id)));
  return {
    // a man in the five, one carried from another team and one with too few games to judge all pass
    passes: (id) => n.five.has(id) || !m(id) || Boolean(m(id).carried) || m(id).gate?.rotation !== false,
    sat: (id) => satLast.has(id),
    kept: (id) => Boolean(n.his?.has(id)) && !n.five.has(id),
    rank: (id) => n.usual(id) * playedShare(profile, id),
    mean: (id) => (m(id)?.gate?.n > 0 ? m(id).gate.mean : n.usual(id)),
    sitsNothing,
  };
}

/**
 * R46: { held: Set of the men who do not really get in, while the rotation is full without them and at most IDLE_OUTS regulars are Out, words: Map id -> why, for them and for a man his last two games bring
 * back }; both empty when nobody is held at no minutes. A regular (regularsOut's) who missed both of those games and plays tonight keeps him held.
 */
function idleNow(profile, n, j) {
  const none = { held: new Set(), words: new Map() };
  if (!n.idle?.size || regularsOut(profile, n.outs) > IDLE_OUTS) return none;
  const leave = (id) => n.five.has(id) || Boolean(n.ramp?.has(id)) || j.sitsNothing(id) || j.kept(id),
    returned = (id) => n.healthy.includes(id) && regularsOut(profile, [id]) > 0,
    idle = n.healthy.filter((id) => n.idle.get(id)?.idle >= IDLE_MOST && !leave(id)),
    back = new Map(idle.map((id) => [id, backIn(n.idle.get(id), returned)])),
    held = new Set(idle.filter((id) => !back.get(id)?.in)),
    there = (id) => !held.has(id) && !j.kept(id) && n.usual(id) > 0 && !j.sat(id) && j.passes(id);
  if (n.healthy.filter(there).length < Math.round(profile.depth)) return none;
  const wordsOf = (id) => [held.has(id) ? idleWords(n.idle.get(id)) : "", back.get(id)?.words].filter(Boolean).join(", ");
  return { held, words: new Map(idle.map((id) => [id, wordsOf(id)])) };
}

/** Who is next in, the one order for an Out man's place and a short rotation (R22, R24): those who pass the test, then the rest, each by recent minutes a game, the chart breaking ties, Adam's drags over all of it.
 *  sat(id): the men who go behind the others for having sat the last game healthy (R42). */
function nextIn(open, n, j, sat = () => false) {
  const place = new Map((n.order?.ids ?? []).map((id, i) => [id, i])),
    at = (id) => place.get(id) ?? place.size,
    worse = (f) => (a, b) => Number(f(a)) - Number(f(b));
  const ranked = [...open].sort(
    (a, b) => worse(sat)(a, b) || worse((id) => !j.passes(id))(a, b) || j.mean(b) - j.mean(a) || at(a) - at(b) || j.rank(b) - j.rank(a) || (a < b ? -1 : 1),
  );
  return byDrags(ranked, n.order);
}

/**
 * The man at the Out man u's position who takes his place, or undefined when the place goes to the next man in instead: one who passes the test, and one who fails it only when no bench man at that position passes
 * and nobody outside the rotation does. A healthy sit does not count against him for a man who played that game, and keeps him out of any other man's place (R42). bench: the men who may play; open: those still out.
 */
function inFor(u, { bench, open }, profile, n, j) {
  const sits = !(profile.last?.played ?? []).includes(u),
    atPos = (id) => n.overlap(u, id) >= 0.5 && !(sits && j.sat(id)),
    passers = open.filter(j.passes),
    from = passers.length ? passers : bench.some((id) => atPos(id) && j.passes(id)) ? [] : open;
  return nextIn(from.filter(atPos), n, j)[0];
}

/** The order of importance, whose last group gives first when the team is over 240 (team-fit.js): the five, the Bench+ men, the rest of the rotation, the deep bench, each group by worth(id), the most first. seatOf(id): his seat; plus(id): he is Bench+. Pure. */
export function byImportance(ids, { seatOf, plus, worth }) {
  const group = (id) => ({ five: 0, rotation: plus(id) ? 1 : 2, deep: 3, none: 4 })[seatOf(id)];
  return [...ids].sort((a, b) => group(a) - group(b) || worth(b) - worth(a) || (a < b ? -1 : 1));
}

/**
 * Tonight's order: byImportance by what each man usually plays, his Bench and Bench+ marks read, Adam's drags over the bench rotation and over the deep bench. A usual starter on the bench tonight, here or on the
 * team he came from, stands with the Bench+ men: the bench man of the moment is never ahead of him for being called one. So does a man who plays every night (everyNight). Returns { order: the ids, plus: Set of the rotation's men who stand with the Bench+ men }. Pure.
 */
function orderTonight(profile, seat, n, j) {
  const starts = (id) => profile.usual?.has(id) || profile.byId.get(id)?.startShare > 0.5,
    plus = (id) => n.marked?.get(id) === "bp" || (n.marked?.get(id) !== "b" && (profile.byId.get(id)?.bench_plus === true || starts(id) || everyNight(profile.byId.get(id)))),
    ids = byImportance(n.healthy, { seatOf: (id) => seat.get(id), plus, worth: j.rank }),
    of = (s) => ids.filter((id) => seat.get(id) === s);
  return {
    order: [...of("five"), ...byDrags(of("rotation"), n.order), ...byDrags(of("deep"), n.order), ...of("none")],
    plus: new Set(of("rotation").filter(plus)),
  };
}

/**
 * Tonight's seats. n: { five (Set), healthy, outs (ids), usual(id): what he plays in the role he usually has, overlap(a, b): how far two men's positions meet (0 to 1), ramp (Map of the
 * men on it, or null), listed (Set: on tonight's injury report), marked (Map of his Bench and Bench+ marks), order (the chart's order with his drags), his (Set: out of the rotation on Adam's own word), idle
 * (idle-bench.js idleOf's) }. Returns { seat: Map id -> "five" | "rotation" | "deep" | "none", order: the healthy ids by importance, plus: orderTonight's, size, freed: [the Out men whose place is open], unmoved: [the other Out men], filled: Set of the men brought in only to fill a short rotation, words: Map id -> why }. Pure.
 */
export function rotationTonight(profile, n) {
  const j = judged(profile, n),
    team = Math.round(profile.depth + ROTATION_EXTRA), // the men this coach plays, however few are healthy tonight: an Out man is judged against this many
    size = Math.max(n.five.size, Math.min(n.healthy.length, team)),
    { held: none, words: idleWhy } = idleNow(profile, n, j);
  const here = (id) => Boolean(profile.byId.get(id)) && !profile.byId.get(id).carried, // a man carried from another team was never in this one's rotation, so his absence opens no place
    plays = (id) => n.usual(id) > 0 && j.passes(id) && !j.kept(id) && !none.has(id);
  const usual = [...n.healthy.filter((id) => plays(id) && !j.sat(id)), ...n.outs.filter((id) => here(id) && plays(id))]
      .sort((a, b) => j.rank(b) - j.rank(a) || n.usual(b) - n.usual(a) || (a < b ? -1 : 1))
      .slice(0, Math.max(size, team)),
    freed = usual.filter((id) => n.outs.includes(id));
  const inIt = new Set([...n.five, ...usual.filter((id) => n.healthy.includes(id))]),
    came = new Map(),
    bench = n.healthy.filter((id) => !n.five.has(id) && !none.has(id) && !j.kept(id)),
    openNow = () => bench.filter((id) => !inIt.has(id) && n.usual(id) > 0);
  const comesIn = (id, u) => {
    inIt.add(id);
    came.set(id, u);
  };
  for (const u of freed) {
    const pick = inIt.size < size ? inFor(u, { bench, open: openNow() }, profile, n, j) : null;
    if (pick) comesIn(pick, u);
  }
  // a man of the five from outside the usual rotation makes it one more than `size`: no place is open then
  for (const id of nextIn(openNow(), n, j, j.sat).slice(0, Math.max(0, size - inIt.size))) comesIn(id, null);
  const seatOf = (id) => (n.five.has(id) ? "five" : inIt.has(id) ? "rotation" : none.has(id) ? "none" : "deep"),
    seat = new Map(n.healthy.map((id) => [id, seatOf(id)]));
  return {
    seat,
    ...orderTonight(profile, seat, n, j),
    size: inIt.size,
    freed,
    unmoved: n.outs.filter((id) => !freed.includes(id)),
    // the men brought in only to fill a short rotation, in no Out man's place: over 240 they give before the men who play every night (team-fit.js)
    filled: new Set([...came].filter(([, u]) => u === null).map(([id]) => id)),
    words: new Map(n.healthy.map((id) => [id, seatWords(id, { seat, came, size: inIt.size, idleWhy }, profile, n, j)])),
  };
}

/** A real man of the team: one who usually plays this much. A man who played the last game and is out tonight opens a place for one who sat it; one who comes back closes a place. */
export const REAL_MIN = 12;

/**
 * Who gets nothing tonight with a regular Out (question M-53, Adam 12:09 PM 12-21: with only so many men left, the minutes are theirs): a man outside the usual rotation whom the coach sat healthy in the last
 * game stays out, but for as many as the real men gone since. Over 43 nights such men played 2 minutes where the app gave them 7. seats: rotationTonight's; n: its input, with `out` (Set). Changes seats (seat, order,
 * size, filled, words) and returns the Set of those men; a man on the injury report, marked, or dragged up by Adam is never one. Pure but for seats.
 */
export function sitOut(profile, seats, n) {
  const last = new Set(profile.last?.played ?? []),
    sat = new Set((profile.last?.sat ?? []).filter((id) => !sitsSayNothing(profile, n)(id))),
    real = (id) => profile.byId.has(id) && n.usual(id) >= REAL_MIN,
    gone = [...n.out].filter((id) => last.has(id) && real(id)).length,
    back = n.healthy.filter((id) => last.size && !last.has(id) && !sat.has(id) && real(id)).length,
    deep = (id) => seats.seat.get(id) === "deep",
    outside = [...seats.filled, ...seats.order.filter(deep)].filter((id) => sat.has(id)),
    none = new Set(outside.slice(Math.max(0, gone - back)));
  for (const id of none) {
    if (seats.filled.delete(id)) seats.size -= 1;
    seats.seat.set(id, "none");
    seats.words.set(id, "sat the last game healthy, and the men who play take the minutes with a regular out");
  }
  seats.order = [...seats.order.filter((id) => !none.has(id)), ...seats.order.filter((id) => none.has(id))];
  return none;
}

/** His why-line words: "" for the five and a man in the usual rotation, but for one his last two games bring back (idleWhy: idleNow's words). */
function seatWords(id, { seat, came, size, idleWhy }, profile, n, j) {
  const s = seat.get(id),
    idle = idleWhy.get(id) ?? "";
  if (s === "none" || s === "five" || (s === "rotation" && !came.has(id))) return idle;
  const why = [
    idle,
    j.sat(id) ? "sat the last game healthy" : "",
    j.kept(id) ? "out of the rotation on your word" : j.passes(id) ? "" : gateWords(profile.byId.get(id).gate),
  ].filter(Boolean);
  if (s === "deep") return why.join(", ");
  const u = came.get(id);
  return [...why, u ? `takes the place of a man out in tonight's ${size}-man rotation` : `next man into tonight's ${size}-man rotation`].join(", ");
}
