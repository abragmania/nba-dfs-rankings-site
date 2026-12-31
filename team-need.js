// Where an Out man's minutes go, team need first (Adam 11:44 AM to 12:19 PM 12-22): (1) the team's need says which spots his absence opens and who is in line there, the depth chart at that
// spot (the men whose main spot it is, then anyone who has played it, by his share there); a man the spot cannot do without is put in whatever his recent games, at a real backup's floor. (2) The man says
// how far he rises: his own minutes, the coach's view of him (a man of 24 goes further than one of 15), more when the Out man stood directly above him at his own spot; no quality figure of its own.
// (3) Only inside that, this season's boxes shape the amounts (the 300 games with one 24+ minute regular out, scratchpad calib.mjs of 12-22): of his minutes the bench men at his spot gained about 35%
// together, the starters there about 10%, the men at the spots beside it about 25%, the rest of the team about 30%; nobody takes all of them. A recent figure only orders men at a genuine toss-up.
// All of it comes out of the room the team's own claims leave of 240 (roomOf): the flow says who gets the Out men's minutes, never adds minutes the team's fitting must then take off men it did not touch.
// Pure, no file or environment reads (the page loads this file); tests/team_need.test.mjs.
import { isNum } from "./is-num.js?v=10299d201737";
import { SPOTS, SPOT_MIN, EPS, PLAYS_SPOT, mainSpot, nextTo, wrongSize } from "./team-spots.js?v=10299d201737";
import { DRESSED_SHORT } from "./role-mean.js?v=10299d201737";

/** A spot under this share of a man's minutes is a few garbage minutes, not one he covers (rounds to 0% in his hover). The one copy: pos-consensus.js reads it. */
export const SHARE_SEEN = 0.005;
/** Of an Out man's minutes at a spot: the bench men in line there gain this part together (calib.mjs, 12-22: r1 19%, r2 17%, r3 15% of 145% summed gains, so 35% normalised). */
export const FLOW_BENCH = 0.35;
/** The starters who also play the spot (13% of 145%). */
export const FLOW_FIVE = 0.1;
/** The men whose main spot is beside it (35% of 145%); the rest of his minutes are named to nobody and the team's fitting spreads them. */
export const FLOW_BESIDE = 0.25;
/** How many bench men of the line share the bench part: the first three gained about alike, the fourth half as much. */
export const BENCH_LINE = 3;
/** The most a man who plays RISE_FULL rises on the flow (Adam 12:18 PM 12-22: a backup who plays 24 can go to 30-34; calib.mjs: men blocked by the Out man at 20-28 minutes gained 8.4 at the 75th percentile, 10.4 at the 90th). */
export const RISE_MOST = 10;
/** A man who plays less rises less, in proportion to his minutes against this (Adam: a weak man who plays 15 is not taken nearly that far); minutes are the coach's view of him, no other quality figure. */
export const RISE_FULL = 24;
/** A man whose own main spot is the Out man's, the man directly above him there, weighs this much more (calib.mjs: blocked men of 12-20 minutes gained 3.8 on average, men covering from another spot 2.9; 3-12: 7.7 and 6.8). */
export const BLOCKED = 1.25;
/** What a man team need forces in plays at least (calib.mjs: deep men, under 8 a game with the Out man in, first cover at his spot, played 8.9 on average over 154 nights). */
export const FORCED_FLOOR = 9;
/** A spot this short after the rotation's own minutes and how far its men in line can rise forces a man in: under it the men already there cover it by sliding over. */
export const NEED_MIN = 6;
/** Shares this close at a spot are a toss-up between two men: then his recent figure decides. */
export const TOSS_UP = 0.1;

const sumOf = (xs) => [...xs].reduce((s, v) => s + v, 0);

/** A man's shares of his minutes by spot, every spot of SHARE_SEEN or more, adding to 1; null with none. raw: { spot: share }. Pure. */
export function coverOf(raw) {
  const some = SPOTS.filter((s) => isNum(raw?.[s]) && raw[s] >= SHARE_SEEN),
    all = sumOf(some.map((s) => raw[s]));
  return all > 0 ? Object.fromEntries(some.map((s) => [s, raw[s] / all])) : null;
}

/** Where a man stands in line at a spot: 0 his main spot, 1 one he has played, null not his. cover: coverOf's (null: unknown). Pure. */
export function tierAt(cover, s) {
  if (!cover || !((cover[s] ?? 0) >= SHARE_SEEN)) return null;
  return mainSpot(cover) === s ? 0 : 1;
}

/** How much of an Out man's minutes are still to flow: the bench men's figures read their last DRESSED_SHORT games dressed, so each game he has already missed is taken in there. away: team games since his last. Pure. */
export const freshShare = (away) => 1 - Math.min(Math.max(0, away ?? 0), DRESSED_SHORT) / DRESSED_SHORT;

/** What a man claims of the game before the flow: a stand-in starter his upper, anyone else his normal. */
const claimOf = (m) => (m.seat === "five" && !m.usual ? m.upper : m.normal);
const inRotation = (m) => m.fixed || m.seat === "five" || m.seat === "rotation";
const standIn = (m) => m.seat === "five" && !m.usual && !m.fixed;
/** How far a stand-in starter goes before anyone else is handed his spot's minutes: a regular starter's minutes there (manOf's reach), never under his own high. Pure. */
const standInTop = (m) => Math.max(m.upper, isNum(m.reach) ? m.reach : m.upper);

/**
 * The most the flow may hand out tonight: what is still open of the team's 240 after every man in tonight's rotation claims his own (a stand-in starter as far as standInTop). The figures of the men left already
 * hold much of an Out man's minutes (his teammates' averages count the nights he was away), so his minutes are open only as far as they leave room: the flow hands out what the Out men free, never on top of
 * it, and the team's fitting has no man the flow did not touch to cut for it (Adam's yes 1:26 PM 12-22, M-90: Proctor and DeRozan rose 10 while the plain bench was scaled down). Pure.
 */
function roomOf(men) {
  const on = [...men.values()].filter((m) => inRotation(m) && !m.kept);
  return Math.max(
    0,
    SPOTS.length * SPOT_MIN - sumOf(on.map(claimOf)) - sumOf(on.filter(standIn).map((m) => standInTop(m) - m.upper)),
  );
}

/** His part of a spot tonight: a man of the five where he stands, anyone else by his shares. */
const partAt = (m, cover, s) => (m.seat === "five" && m.spot ? Number(m.spot === s) : (cover[s] ?? 0));

/**
 * The bench line at spot s: [{ m, tier, share, forced }]: his main spot first, then by share in TOSS_UP steps, then by his place in that spot's own column of the depth chart (place(id, s)), and only
 * then, a toss-up, his recent figure (f.v). The chart read across every column holds almost everyone, so it never puts a guard with 1% at a spot ahead of a wing with 40% there (code review 12-22).
 * Men of the five, held out on Adam's word (skip) or with his own number are not in it. Pure.
 */
function lineAt(s, men, coverBy, place, skip) {
  const at = (id) => place(id, s),
    rows = [...men.values()]
      .filter((m) => m.seat !== "five" && !m.fixed && !m.kept && !skip(m.id))
      .map((m) => ({ m, tier: tierAt(coverBy(m.id), s), share: coverBy(m.id)?.[s] ?? 0 }))
      .filter((r) => r.tier !== null);
  const chart = (a, b) => (isNum(at(a.m.id)) && isNum(at(b.m.id)) ? at(a.m.id) - at(b.m.id) : 0);
  return rows.sort(
    (a, b) =>
      a.tier - b.tier ||
      Math.floor(b.share / TOSS_UP) - Math.floor(a.share / TOSS_UP) ||
      chart(a, b) ||
      (b.m.f?.v ?? 0) - (a.m.f?.v ?? 0) ||
      (a.m.id < b.m.id ? -1 : 1),
  );
}

/** The minutes standing at each spot from the five and the rotation, scaled to the team's 240 when their claims are over it. Pure. */
function covered(men, coverBy) {
  const on = [...men.values()].filter((m) => inRotation(m) && !m.kept),
    all = sumOf(on.map(claimOf)),
    k = all > SPOTS.length * SPOT_MIN ? (SPOTS.length * SPOT_MIN) / all : 1;
  return Object.fromEntries(
    SPOTS.map((s) => [s, sumOf(on.map((m) => claimOf(m) * k * partAt(m, coverBy(m.id) ?? {}, s)))]),
  );
}

/**
 * How much a man weighs in the flow's split and how far he rises on it: { w, cap }. His minutes are the coach's view of him (Adam 12:19 PM 12-22: quality shows in minutes); blocked (his main spot is the
 * Out man's, who stood directly above him there) he weighs and rises BLOCKED times more, his minutes understating him behind that man. Pure.
 */
export function riseOf(minutes, blocked) {
  const b = blocked ? BLOCKED : 1,
    mine = Math.max(0, minutes);
  return { w: mine * b, cap: RISE_MOST * Math.min(1, mine / RISE_FULL) * b };
}

/**
 * riseOf for one man, at `minutes` of his own. A starter from another team on this bench (predictor-core.js manOf's brought) already stands at a starter's minutes, not at a backup's the rise was measured on, so the
 * flow takes him as open minutes do: to his own high and no further (WAS 12-30: Draymond Green's 27 went to 37). What he cannot take goes on down the line. Pure.
 */
function riseFor(m, minutes, blocked) {
  const rise = riseOf(minutes, blocked);
  return m.brought ? { ...rise, cap: Math.min(rise.cap, Math.max(0, m.upper - minutes)) } : rise;
}

/**
 * The Out men's minutes by spot still to flow, less what each stand-in starter rises by at the spot he takes (he takes his starter's minutes first, as far as standInTop), the whole scaled down to `room`
 * (roomOf) when it is more. outs: [{ minutes, hole, cover }]; of: "minutes" (what is still to flow) or "hole" (what he plays, however long he has been away). Pure.
 */
function freedBySpot(outs, men, room, of = "minutes") {
  const freed = Object.fromEntries(
    SPOTS.map((s) => [s, sumOf(outs.map((o) => (o[of] ?? o.minutes) * (o.cover?.[s] ?? 0)))]),
  );
  for (const m of men.values())
    if (standIn(m) && m.spot) freed[m.spot] = Math.max(0, freed[m.spot] - Math.max(0, standInTop(m) - m.normal));
  const all = sumOf(SPOTS.map((s) => freed[s])),
    k = all > room ? room / all : 1;
  return Object.fromEntries(SPOTS.map((s) => [s, freed[s] * k]));
}

/**
 * The flow at one spot: { bench: [{ m, forced, w, cap }], five: [m], beside: [m] }. The bench men in line: the first BENCH_LINE of the rotation, and the men outside it walked in line order while the spot
 * is NEED_MIN or more short of SPOT_MIN after the rotation's minutes and how far its men in line can rise (each forced man counted for FORCED_FLOOR). blocked: an Out man's main spot is s. Pure.
 */
function groupsAt(s, { men, coverBy, line, have, blocked }) {
  // a man brought into the rotation only to fill its count, on next to no minutes of his own, is no cover the spot can count on: he is in line like a man outside it
  const real = (r) => r.m.seat === "rotation" && r.m.normal >= FORCED_FLOOR,
    // only the man directly below the Out man at his own spot was held down by him (code review 12-22): the first of the line whose main spot it is
    below = line.find((r) => r.tier === 0)?.m.id,
    rise = (r, minutes) => riseFor(r.m, minutes, blocked && r.m.id === below),
    rot = line
      .map((r, i) => ({ ...r, i }))
      .filter(real)
      .slice(0, BENCH_LINE)
      .map((r) => ({ ...r, forced: false, ...rise(r, r.m.normal) }));
  let need = SPOT_MIN - have - sumOf(rot.map((r) => r.cap));
  const forced = [];
  for (const [i, r] of line.entries()) {
    if (need < NEED_MIN) break;
    if (real(r)) continue;
    // a man team need forces in: his own minutes cannot hold him under a real backup's floor (teamNeed lifts him to it first), and only how far he goes above it is his own
    const own = rise(r, Math.max(r.m.normal, FORCED_FLOOR));
    forced.push({ ...r, i, forced: true, w: own.w, cap: own.cap });
    need -= FORCED_FLOOR;
  }
  const inLine = new Set([...rot, ...forced].map((r) => r.m.id));
  const five = men.five.filter((m) => m.usual && (coverBy(m.id)?.[s] ?? 0) >= PLAYS_SPOT),
    beside = [...men.five.filter((m) => m.usual), ...men.rotation].filter(
      (m) =>
        !inLine.has(m.id) && !five.includes(m) && !wrongSize(m, s) && nextTo(mainSpot(coverBy(m.id) ?? m.plays), s),
    );
  return { bench: [...rot, ...forced].sort((a, b) => a.i - b.i), five, beside };
}

/** Splits `amount` over men by weight, each to his cap: Map id -> minutes (what nobody could take is left to the team's fitting). rows: [{ id, w, cap }]. Pure. */
function splitBy(rows, amount) {
  const got = new Map(rows.map((r) => [r.id, 0]));
  let left = amount;
  for (
    let open = rows.filter((r) => r.w > EPS && r.cap > EPS);
    left > EPS && open.length;
    open = open.filter((r) => got.get(r.id) < r.cap - EPS)
  ) {
    const all = sumOf(open.map((r) => r.w)),
      start = left;
    for (const r of open) {
      const v = Math.min((start * r.w) / all, r.cap - got.get(r.id));
      got.set(r.id, got.get(r.id) + v);
      left -= v;
    }
    if (!(start - left > EPS)) break;
  }
  return got;
}

/**
 * The flow of tonight's Out men's minutes: Map id -> { add (minutes he rises by), forced (team need puts him in), spots ({ spot: minutes of add there }), at (the spots he is needed at) }. men: manOf's by id;
 * outs: [{ id, minutes (what he plays, as much as is still to flow: freshShare), hole (what he plays, however long away; minutes when not given), cover (coverOf's) }]; coverBy(id): coverOf's for a healthy man; order: the chart's { cols: { spot: ids top down } } (predictor-chart.js chartOrder); skip(id): Adam's own word on him.
 * add holds all he is given, a forced man's lift to FORCED_FLOOR first. Everything handed out comes out of the room the team's own claims leave (roomOf), the lifts first. Nobody out: an empty Map. Pure.
 */
export function teamNeed(men, { outs = [], coverBy = () => null, order = null, skip = () => false } = {}) {
  const cols = new Map(Object.entries(order?.cols ?? {}).map(([s, ids]) => [s, new Map(ids.map((id, i) => [id, i]))])),
    place = (id, s) => cols.get(s)?.get(id) ?? Infinity,
    have = covered(men, coverBy),
    free = [...men.values()].filter((m) => !m.fixed && !m.held && !m.kept && !skip(m.id)),
    groups = { five: free.filter((m) => m.seat === "five"), rotation: free.filter((m) => m.seat === "rotation") },
    out = new Map();
  const put = (id, v, s, forced = false) => {
    const e = out.get(id) ?? { add: 0, forced: false, spots: {}, at: [] };
    e.add += v;
    e.spots[s] = (e.spots[s] ?? 0) + v;
    e.forced ||= forced;
    if (!e.at.includes(s)) e.at.push(s);
    out.set(id, e);
  };
  // which spots the Out men open and who is in line there do not hang on how much room is left, nor on how long a man has been away: his spot stays a hole the team fills by position (Adam 1:52 PM 12-22,
  // Banchero), and a spot the team cannot cover still forces a man in
  const open = freedBySpot(outs, men, Infinity, "hole"),
    at = SPOTS.filter((x) => open[x] > EPS).map((s) => {
      const line = lineAt(s, new Map(free.map((m) => [m.id, m])), coverBy, place, skip),
        blocked = outs.some((o) => o.cover && mainSpot(o.cover) === s);
      return [s, groupsAt(s, { men: groups, coverBy, line, have: have[s], blocked })];
    });
  // a forced man's lift to the floor comes out of the room first; one who was outside the rotation claims his whole backup's role there, his own minutes being in nobody's claim yet (code review 12-22)
  const lift = new Map();
  for (const [s, g] of at)
    for (const r of g.bench.filter((x) => x.forced))
      if (!lift.has(r.m.id))
        lift.set(r.m.id, {
          s,
          v: Math.max(0, FORCED_FLOOR - r.m.normal),
          takes: inRotation(r.m) ? Math.max(0, FORCED_FLOOR - r.m.normal) : Math.max(r.m.normal, FORCED_FLOOR),
        });
  const freed = freedBySpot(outs, men, Math.max(0, roomOf(men) - sumOf([...lift.values()].map((l) => l.takes))));
  for (const [id, { s, v }] of lift) put(id, v, s, true);
  // one running total per man over every spot, each man to the most he rises from any of them: a man in line at two spots never rises twice (code review 12-22)
  const rows = at.map(([s, g]) => [s, g, rowsAt(s, g, coverBy)]),
    capOf = new Map(),
    got = new Map();
  for (const [, , r] of rows)
    for (const x of [...r.line.flat(), ...r.five, ...r.beside]) capOf.set(x.id, Math.max(capOf.get(x.id) ?? 0, x.cap));
  for (const [s, g, r] of rows) splitAt(s, g, r, freed[s], { put, got, capOf });
  return out;
}

/** The spot's groups as rows to split: { line: [the men whose main spot it is, the men who have only played it], five, beside }, each row { id, w, cap }. Pure. */
function rowsAt(s, g, coverBy) {
  const row = (r) => ({ id: r.m.id, w: r.w, cap: r.cap });
  return {
    // the men whose main spot it is before the men who have only played it (Cain, 16% of his minutes at power forward, behind Vucevic, whose main spot it is)
    line: [g.bench.filter((r) => r.tier === 0).map(row), g.bench.filter((r) => r.tier !== 0).map(row)],
    five: g.five.map((m) => ({ id: m.id, w: (coverBy(m.id)?.[s] ?? 0) * m.normal, cap: riseOf(m.normal, false).cap })),
    beside: g.beside.map((m) => ({ id: m.id, ...riseFor(m, m.normal, false) })),
  };
}

/**
 * The spot's freed minutes split over its groups by the boxes' measure, the starters there their FLOW_FIVE part. The bench part goes down the line: the men whose main spot it is first, each as far as he
 * rises, then the men who have only played it. The part of the men beside the spot goes first to the men of the line still under how far they rise, and only then to the men beside it (Adam 1:52 and 1:53 PM
 * 12-22: with the power forward out, the man whose main spot is power forward is ahead of a wing who plays it now and then). The starters' part with none of them goes to the bench men in line. The rest is
 * left to the team's fitting. rows: rowsAt's; got: what each man has been given at every spot so far, capOf: the most he rises (teamNeed's, changed here). Calls put for each share; forced men are named at s.
 */
function splitAt(s, g, { line, five, beside }, amount, { put, got, capOf }) {
  // each group in turn takes what it can of `part`, each man to what is left of how far he rises; returns what nobody took
  const inTurn = (groups, part) => {
    let left = part;
    for (const rows of groups)
      for (const [id, v] of splitBy(
        rows.map((r) => ({ ...r, cap: capOf.get(r.id) - (got.get(r.id) ?? 0) })),
        left,
      ))
        if (v > EPS) {
          got.set(id, (got.get(id) ?? 0) + v);
          put(id, v, s);
          left -= v;
        }
    return left;
  };
  // the beside part needs no such passing on: the men of the line come first in it already
  inTurn(line, (FLOW_BENCH + (five.length ? 0 : FLOW_FIVE)) * amount);
  inTurn([five], FLOW_FIVE * amount);
  inTurn([...line, beside], FLOW_BESIDE * amount);
  for (const r of g.bench.filter((x) => x.forced)) put(r.m.id, 0, s, true);
}
