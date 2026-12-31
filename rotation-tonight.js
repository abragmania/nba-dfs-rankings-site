// Step 1 of the projected minutes: each man's seat tonight, the one answer every later step reads (RULES R22, R24, R40, R42, R46).
//  five: he starts. rotation: a bench man who plays. deep: he shares what a deep bench gets. none: no minutes.
// The usual rotation is the men with the most minutes of their own among those who pass the rotation test, the Out men included; each Out man in it opens a place, and an Out man outside it changes nobody.
// A man long Out is judged like the rest, by the games he was available for and the minutes he played in them, so he keeps his place in it however long he is away.
// Pure, no file or environment reads (the page loads this file); tests/minutes_rotation.test.mjs.
import { gateWords } from "./rotation-gate.js?v=8b309df5d23e";
import { ROTATION_MIN } from "./gm-model.js?v=8b309df5d23e";
import { IDLE_GAMES, IDLE_MOST, IDLE_OUTS, backIn, idleWords } from "./idle-bench.js?v=8b309df5d23e";
import { DRESSED_SHORT } from "./role-mean.js?v=8b309df5d23e";
import { rampReal } from "./return-ramp.js?v=8b309df5d23e";

/**
 * A man the idle and sit holds pass by as coming back from injury: one in his comeback (n.ramp, return-ramp.js rampOf: his ten games back) who passes the ramp's own test (rampReal; Adam 8:33 AM 12-24, question
 * M-107): he normally plays COMEBACK_MIN or more (Adam 8:50 AM 12-24, question M-109) and is in tonight's five or not failing the rotation test. A man back from injury who is not in the rotation is held as any
 * other man outside it is, also while the ramp table still cuts him (Adam 10:42 AM 12-30, question M-125). Pure.
 */
const inComeback = (profile, n, id) => {
  if (!n.ramp?.has(id)) return false;
  return rampReal(profile.byId.get(id), n.five.has(id), n.usual(id));
};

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

/** How far two positions must meet for one man to take the other's place: the same position or the one next to it (team-spots.js OVERLAP). */
export const NEAR_SPOT = 0.5;
/** A man who started more than this share of his games here stands with the starters when he is on the bench. */
export const STARTER_SHARE = 0.5;

/** The men this coach plays tonight: his usual count of men with 10 or more minutes, and one more. */
export const ROTATION_EXTRA = 1;

/**
 * The share of his games here he played, the games his coach sat him counting against it: where a DNP counts, in who is in the rotation and never in his minutes (R40). Each game weighs as his figure weighs
 * it, so an early-season DNP fades; a carried man and one without those weights keep the plain counts; 1 with no games. Pure.
 */
export function playedShare(profile, id) {
  const m = profile?.byId?.get(id);
  if (!m || newWithRole(m)) return 1; // a man new here with a role: this coach's first sits say nothing of his place yet
  if (!m.carried && Number.isFinite(m.wGames) && Number.isFinite(m.wBenched) && m.wGames + m.wBenched > 0)
    return m.wGames / (m.wGames + m.wBenched);
  const g = m.games ?? 0,
    z = m.benched ?? 0;
  return g + z > 0 ? g / (g + z) : 1;
}

/**
 * A man the coach has been playing (Adam's yes 1:26 PM 12-22, M-90; Vucevic, Orlando 11-20: 14, 18 and 11, two sits, then 23): in his last DRESSED_SHORT games dressed here he played more than he sat, and at a rotation
 * man's minutes (ROTATION_MIN) on average when he played. He passes the rotation test, and a short run of sits lowers his figure (role-mean.js dressedFigure counts each as 0) but takes away no place: a
 * healthy sit says nothing of it (sitsSayNothing: R42, R46 and sitOut pass him by; Adam 1:50 PM 12-22, M-91). Once his sits outnumber his games there he is out of the rotation. man: the profile's entry. Pure.
 */
export function recentRole(man) {
  const xs = (man?.dressed?.mins ?? []).filter((v) => Number.isFinite(v)).slice(-DRESSED_SHORT),
    played = xs.filter((v) => v > 0);
  return played.length > xs.length - played.length && played.reduce((s, v) => s + v, 0) / played.length >= ROTATION_MIN;
}

/** A starter who has just lost his place stays a bench man, never a deep reserve, for this many games off the bench (Adam 11:21 AM 12-24: "if he got benched just treat him like a bench guy, not a deep bench guy"). */
export const JUST_BENCHED_GAMES = 5;
/**
 * Whether a man is a starter just sent to the bench: a usual starter, or one who started most of his games here, with fewer than JUST_BENCHED_GAMES games played since his latest start (minutes-predictor.js
 * startsLately since). A coach's sit or a short game in his first bench games says nothing yet of whether he has fallen out of the rotation. man: the profile's entry. Pure.
 */
export const justBenched = (profile, id) => {
  const man = profile?.byId?.get(id),
    since = man?.figs?.sRecent?.since;
  return (
    Boolean(man) &&
    (Boolean(profile.usual?.has(id)) || (man.startShare ?? 0) > STARTER_SHARE) &&
    Number.isFinite(since) &&
    since < JUST_BENCHED_GAMES
  );
};

/**
 * Whether a man brought a defined role from another team and has not yet been dressed DRESSED_SHORT games since his first one here (minutes/predictor-carry.js movedRole; Adam 1:13 PM 12-30: he is in the rotation at
 * once). No sit, idle night or rotation test says anything of his place until then. man: the profile's entry. Pure.
 */
export const newWithRole = (man) => Boolean(man?.moved) && man.moved.played < DRESSED_SHORT;

/** The men Adam has put in himself: marked Bench or Bench+, or dragged up the chart. Pure. */
export function byHisHand({ marked = null, order = null } = {}) {
  const lowered = new Set(order?.lowered ?? []);
  return new Set([
    ...(marked?.keys() ?? []),
    ...(order?.up ?? []).map(([over]) => over).filter((id) => !lowered.has(id)),
  ]);
}

/**
 * Whether a healthy sit says nothing of a man's place, for R42 and R46 alike: he is on tonight's injury report (listed), Adam marked him Bench or Bench+ (marked) or dragged him up the chart (order), or he is a
 * Bench+ man, a usual starter, a starter just sent to the bench (justBenched), a man new here with a role of his own (newWithRole), or a man the coach has been playing (recentRole; Adam 1:50 PM 12-22, M-91: a sit or two after a real run lower his figure, never his place). A man dragged down his own column
 * still stands over the men below him, so the chart names him in order.lowered and he is not taken for one dragged up. Pure.
 */
export function sitsSayNothing(profile, { listed = null, marked = null, order = null } = {}) {
  const his = byHisHand({ marked, order });
  return (id) =>
    Boolean(
      listed?.has(id) ||
      his.has(id) ||
      profile.byId.get(id)?.bench_plus === true ||
      profile.usual?.has(id) ||
      justBenched(profile, id) ||
      newWithRole(profile.byId.get(id)) ||
      recentRole(profile.byId.get(id)),
    );
}

/** The order with Adam's drags on the chart kept (R24): a man he dragged goes in right before the first man he put him over, and waits for the men he put him under. ids: the order; up, down:
 *  predictor-chart.js chartOrder's pairs [over, under]. Drags that contradict each other leave the order as it was given. Pure. */
export function byDrags(ids, order) {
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
    // a man in the five, one carried from another team and one with too few games to judge all pass; so does one the coach has been playing, whatever older games the test's ten still read (Alijah Martin,
    // Toronto 11-11: 16.7 a game over his last games dressed, 3 of his last 10 at 10+, put behind a 7-minute man at the Out man's spot)
    passes: (id) =>
      n.five.has(id) ||
      !m(id) ||
      Boolean(m(id).carried) ||
      newWithRole(m(id)) ||
      m(id).gate?.rotation !== false ||
      recentRole(m(id)),
    sat: (id) => satLast.has(id),
    kept: (id) => Boolean(n.his?.has(id)) && !n.five.has(id),
    // may be in the rotation at all: n.able (predictor-core.js ableOf: his long figure too, so five straight sits rank him last but never shut a needed man out), else what he usually plays over 0
    able: (id) => (n.able ? n.able(id) : n.usual(id) > 0),
    rank: (id) => n.usual(id) * playedShare(profile, id),
    mean: (id) => (m(id)?.gate?.n > 0 ? m(id).gate.mean : n.usual(id)),
    sitsNothing,
  };
}

/**
 * R46: { held: Set of the men who do not really get in, while the rotation is full without them and at most IDLE_OUTS regulars are Out, words: Map id -> why, for them and for a man his last two games bring
 * back }; both empty when nobody is held at no minutes.
 */
function idleNow(profile, n, j) {
  const none = { held: new Set(), words: new Map() };
  if (!n.idle?.size || regularsOut(profile, n.outs) > IDLE_OUTS) return none;
  // a man in his comeback (return-ramp.js rampOf: his ten games back, a pause inside one included) is coming back to play, so he is never held at 0, however his own last game eased him (Adam 8:33 AM 12-24, question M-107)
  const leave = (id) => n.five.has(id) || inComeback(profile, n, id) || j.sitsNothing(id) || j.kept(id),
    // a man with fewer games here is new: a few short ones say nothing of whether the coach has stopped playing him, so his spot and his role decide (Adam 3:49 PM 12-21)
    idle = n.healthy.filter((id) => n.idle.get(id)?.n >= IDLE_GAMES && n.idle.get(id).idle >= IDLE_MOST && !leave(id)),
    held = new Set(idle.filter((id) => !backIn(n.idle.get(id)))),
    there = (id) => !held.has(id) && !j.kept(id) && j.able(id) && !j.sat(id) && j.passes(id);
  if (n.healthy.filter(there).length < Math.round(profile.depth)) return none;
  return { held, words: new Map(idle.map((id) => [id, backIn(n.idle.get(id)) ?? idleWords(n.idle.get(id))])) };
}

/** Who is next in, the one order for an Out man's place and a short rotation (R22, R24): those who pass the test, then the rest, each by recent minutes a game, the chart breaking ties, Adam's drags over all of it.
 *  sat(id): the men who go behind the others for having sat the last game healthy (R42). */
function nextIn(open, n, j, sat = () => false) {
  const place = new Map((n.order?.ids ?? []).map((id, i) => [id, i])),
    at = (id) => place.get(id) ?? place.size,
    worse = (f) => (a, b) => Number(f(a)) - Number(f(b));
  const ranked = [...open].sort(
    (a, b) =>
      worse(sat)(a, b) ||
      worse((id) => !j.passes(id))(a, b) ||
      j.mean(b) - j.mean(a) ||
      at(a) - at(b) ||
      j.rank(b) - j.rank(a) ||
      (a < b ? -1 : 1),
  );
  return byDrags(ranked, n.order);
}

/**
 * The man in line at the Out man u's spot who takes his place, or undefined when nobody there is free and the place goes to the next man in instead. A healthy sit does not count against him for a man who played
 * that game, and keeps him out of any other man's place (R42). open: the men who may play and are still out of the rotation.
 */
function inFor(u, { open }, profile, n, j) {
  // his place goes down the line at his spot first (Adam 11:44 AM 12-22, team need first; Toronto 12-14: a forward with more recent minutes took a centre's place): a man whose main spot it is, then
  // one who has played it, then one at the spot beside it. Position orders only the men genuinely contending for the place: a man who passes the rotation test goes before one who fails it wherever he
  // plays (Adam's yes 1:26 PM 12-22, M-90: a 7-minute man at the spot never shuts out a rotation man from beside it), and recent minutes order the men alike. lineTier: predictor-core.js's
  const sits = !(profile.last?.played ?? []).includes(u),
    // a man at the spot beside his stands behind every man who plays the spot itself
    tier = (id) => n.lineTier?.(u, id) ?? (n.overlap(u, id) >= NEAR_SPOT ? Infinity : null),
    atPos = (id) => tier(id) !== null && !(sits && j.sat(id)),
    before = (a, b) => Number(tier(a) > tier(b)) - Number(tier(a) < tier(b));
  return nextIn(open.filter(atPos), n, j).sort(
    (a, b) => Number(!j.passes(a)) - Number(!j.passes(b)) || before(a, b),
  )[0];
}

/** The order of importance, whose last man gives first when more is claimed than the game has (team-minutes.js): the five, the Bench+ men, the rest of the rotation, the deep bench, each group by worth(id), the most first. seatOf(id): his seat; plus(id): he is Bench+. Pure. */
export function byImportance(ids, { seatOf, plus, worth }) {
  const group = (id) => ({ five: 0, rotation: plus(id) ? 1 : 2, deep: 3, none: 4 })[seatOf(id)];
  return [...ids].sort((a, b) => group(a) - group(b) || worth(b) - worth(a) || (a < b ? -1 : 1));
}

/**
 * Tonight's order: byImportance by what each man usually plays, his Bench and Bench+ marks read, Adam's drags over the bench rotation and over the deep bench. A usual starter on the bench tonight, here or on the
 * team he came from, stands with the Bench+ men: the bench man of the moment is never ahead of him for being called one. So does a man who plays every night (everyNight). Returns { order: the ids, plus: Set of the rotation's men who stand with the Bench+ men }. Pure.
 */
function orderTonight(profile, seat, n, j) {
  // a man who brought a regular's minutes from another team stands with them too, for as long as his figure is a regular's
  const starts = (id) =>
      profile.usual?.has(id) ||
      profile.byId.get(id)?.startShare > STARTER_SHARE ||
      (profile.byId.get(id)?.moved?.v ?? 0) >= REGULAR_MIN,
    plus = (id) =>
      n.marked?.get(id) === "bp" ||
      (n.marked?.get(id) !== "b" &&
        (profile.byId.get(id)?.bench_plus === true || starts(id) || everyNight(profile.byId.get(id)))),
    ids = byImportance(n.healthy, { seatOf: (id) => seat.get(id), plus, worth: j.rank }),
    of = (s) => ids.filter((id) => seat.get(id) === s);
  return {
    order: [...of("five"), ...byDrags(of("rotation"), n.order), ...byDrags(of("deep"), n.order), ...of("none")],
    plus: new Set(of("rotation").filter(plus)),
    // the top of the bench by role, not by the week: Bench+ by his mark or the rule, or a man who has started most of his games. They keep their usual minutes whoever starts ahead of them (Adam 3:03 PM 12-21, Scoot Henderson)
    top: new Set(
      of("rotation").filter(
        (id) =>
          n.marked?.get(id) === "bp" ||
          (n.marked?.get(id) !== "b" && (profile.byId.get(id)?.bench_plus === true || starts(id))),
      ),
    ),
  };
}

/**
 * Tonight's seats. n: { five (Set), healthy, outs (ids), usual(id): what he plays in the role he usually has, overlap(a, b): how far two men's positions meet (0 to 1), otherSize(a, b): one is a big and the other is not (team-spots.js bigAndSmall), playsHis(a, b): b plays the spot a plays most, ramp (Map of the
 * men on it, or null), listed (Set: on tonight's injury report), marked (Map of his Bench and Bench+ marks), order (the chart's order with his drags), his (Set: out of the rotation on Adam's own word), idle
 * (idle-bench.js idleOf's) }. Returns { seat: Map id -> "five" | "rotation" | "deep" | "none", order: the healthy ids by importance, plus: orderTonight's, size, freed: [the Out men whose place is open], unmoved: [the other Out men], filled: Set of the men brought in only to fill a short rotation, idle: Set of the men R46 holds at no minutes, words: Map id -> why }. Pure.
 */
export function rotationTonight(profile, n) {
  const playedLast = new Set(profile.last?.played ?? []),
    newly = n.outs.filter((id) => playedLast.has(id) && profile.byId.has(id) && !profile.byId.get(id).carried);
  if (!newly.length) return seatsFor(profile, n);
  const starts = (id) => Boolean(profile.usual?.has(id)),
    before = {
      ...n,
      healthy: [...n.healthy, ...newly],
      outs: n.outs.filter((id) => !newly.includes(id)),
      five: new Set([...n.five, ...newly].filter(starts)),
    },
    was = seatsFor(profile, before);
  before.out = new Set(before.outs);
  if (regularOut(profile, was, before)) sitOut(profile, was, before);
  const inIt = (id) => ["five", "rotation"].includes(was.seat.get(id)),
    // a man who came into the rotation before tonight's news keeps his place, and the words that say how he came into it (null: only to fill it)
    cameBefore = new Map([...was.came].map((id) => [id, was.filled.has(id) ? null : "out"]));
  return seatsFor(profile, n, { stay: n.healthy.filter(inIt), newly: newly.filter(inIt), before: cameBefore });
}

/** Whether a man who usually plays this much is out of tonight's rotation: with one out, a man the coach sat healthy in the last game stays out (sitOut). Pure. */
export const REGULAR_OUT = 25;
export const regularOut = (profile, seats, n) =>
  seats.freed.some((id) => profile.byId.has(id) && n.usual(id) >= REGULAR_OUT);

/** rotationTonight's answer, from the usual rotation alone or, with `stay` (the men in the rotation before tonight's news) and `newly` (the men of it the news took out), from theirs. Pure. */
function seatsFor(profile, n, { stay = null, newly = [], before = new Map() } = {}) {
  const j = judged(profile, n),
    team = Math.round(profile.depth + ROTATION_EXTRA), // the men this coach plays, however few are healthy tonight: an Out man is judged against this many
    size = Math.max(n.five.size, Math.min(n.healthy.length, team)),
    { held: none, words: idleWhy } = idleNow(profile, n, j);
  const here = (id) => Boolean(profile.byId.get(id)) && !profile.byId.get(id).carried, // a man carried from another team was never in this one's rotation, so his absence opens no place
    plays = (id) => j.able(id) && j.passes(id) && !j.kept(id) && !none.has(id);
  const usual = [
      ...n.healthy.filter((id) => plays(id) && !j.sat(id)),
      ...n.outs.filter((id) => here(id) && plays(id)),
    ].sort((a, b) => j.rank(b) - j.rank(a) || n.usual(b) - n.usual(a) || (a < b ? -1 : 1)),
    top = usual.slice(0, Math.max(size, team)),
    freed = top.filter((id) => n.outs.includes(id)),
    // the coach's count only says how many men come in from outside: a healthy man who passes the rotation test with a rotation man's minutes is playing, and the count never cuts him (Wolf, Stirtz). A man who sat
    // the last game healthy is the exception (R42, Adam): `usual` already leaves him out, and he goes behind the men who played it. A man the coach has been playing (recentRole) is playing however low
    // older sits put his figure: he holds his own place, never one an Out man opened that the men ahead of him could fill (notNeeded)
    playing = usual.filter(
      (id) => n.healthy.includes(id) && (j.rank(id) >= ROTATION_MIN || recentRole(profile.byId.get(id))),
    ); // his minutes with the games his coach sat him counted in
  const inIt = new Set([
      ...n.five,
      ...(stay ?? [...top.filter((id) => n.healthy.includes(id)), ...playing]).filter((id) => !j.kept(id)),
    ]),
    came = new Map(),
    bench = n.healthy.filter((id) => !n.five.has(id) && !none.has(id) && !j.kept(id)),
    openNow = () => bench.filter((id) => !inIt.has(id) && j.able(id));
  const comesIn = (id, u) => {
    inIt.add(id);
    came.set(id, u);
  };
  for (const u of stay ? [] : freed) {
    const pick = inIt.size < size ? inFor(u, { open: openNow() }, profile, n, j) : null;
    if (pick) comesIn(pick, u);
  }
  // the men in the rotation before the news keep their places. At most one man comes in for each man newly out, and only one who could stand in the same part of the floor, first one who plays his spot: a third centre is no
  // answer to a guard sitting. A stand-in starter from outside the rotation has taken one of those places already. Every man newly out played the last game, so a healthy sit in it does not count against the man
  // who takes his place, as in inFor
  const taken = stay ? [...n.five].filter((id) => !stay.includes(id)).length : 0;
  let empty = newly.slice(taken);
  for (const may of [(u, id) => n.playsHis?.(u, id), (u, id) => !n.otherSize?.(u, id)])
    for (const id of nextIn(openNow(), n, j)) {
      const u = empty.find((o) => may(o, id));
      if (u) comesIn(id, u);
      empty = empty.filter((o) => o !== u);
    }
  // a man of the five from outside the usual rotation makes it one more than `size`: no place is open then
  if (!stay) for (const id of nextIn(openNow(), n, j, j.sat).slice(0, Math.max(0, size - inIt.size))) comesIn(id, null);
  const seatOf = (id) => (n.five.has(id) ? "five" : inIt.has(id) ? "rotation" : none.has(id) ? "none" : "deep"),
    seat = new Map(n.healthy.map((id) => [id, seatOf(id)]));
  return {
    seat,
    ...orderTonight(profile, seat, n, j),
    size: inIt.size,
    freed,
    unmoved: n.outs.filter((id) => !freed.includes(id)),
    // the men brought in only to fill a short rotation, in no Out man's place: the first sitOut sends back out
    came: new Set(came.keys()), // every man brought in from outside the usual rotation
    filled: new Set([...came].filter(([, u]) => u === null).map(([id]) => id)),
    idle: none, // the men held at no minutes while the rotation is filled without them (R46)
    words: new Map(
      n.healthy.map((id) => [
        id,
        seatWords(id, { seat, came: new Map([...before, ...came]), size: inIt.size, idleWhy }, profile, n, j),
      ]),
    ),
  };
}

/** A real man of the team: one who usually plays this much. A man who played the last game and is out tonight opens a place for one who sat it; one who comes back closes a place. */
export const REAL_MIN = 12;

/**
 * Who gets nothing tonight with a regular Out (question M-53, Adam 12:09 PM 12-21: with only so many men left, the minutes are theirs): a man outside the usual rotation whom the coach sat healthy in the last
 * game stays out, but for as many as the real men gone since. Over 43 nights such men played 2 minutes where the app gave them 7. seats: rotationTonight's; n: its input, with `out` (Set). Changes seats (seat, order,
 * size, filled, came, words) and returns the Set of those men; a man on the injury report, marked, or dragged up by Adam is never one. Pure but for seats.
 */
export function sitOut(profile, seats, n) {
  const last = new Set(profile.last?.played ?? []),
    // a man in his comeback is never sent to 0 here either (Adam 8:33 AM 12-24, question M-107): he gets his ramp minutes
    sat = new Set(
      (profile.last?.sat ?? []).filter((id) => !sitsSayNothing(profile, n)(id) && !inComeback(profile, n, id)),
    ),
    real = (id) => profile.byId.has(id) && n.usual(id) >= REAL_MIN,
    gone = [...n.out].filter((id) => last.has(id) && real(id)).length,
    back = n.healthy.filter((id) => last.size && !last.has(id) && !sat.has(id) && real(id)).length,
    deep = (id) => seats.seat.get(id) === "deep",
    // a man who sat it and came in for a man out tonight holds one of the places the men gone opened, so he is counted first: never a place opened twice
    outside = [...seats.came, ...seats.order.filter(deep)].filter((id) => sat.has(id)),
    none = new Set(outside.slice(Math.max(0, gone - back)));
  for (const id of none) {
    if (seats.seat.get(id) === "rotation") seats.size -= 1;
    seats.filled.delete(id);
    seats.came.delete(id);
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
  return [
    ...why,
    u
      ? `takes the place of a man out in tonight's ${size}-man rotation`
      : `next man into tonight's ${size}-man rotation`,
  ].join(", ");
}
