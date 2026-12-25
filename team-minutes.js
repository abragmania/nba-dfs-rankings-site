// How a team's 240 minutes are made, from the top down: first the team (who is available, 48 minutes at each of five spots, which of them are open), then each man inside that picture. Each man of tonight's rotation
// claims his own normal at his spots; a fill-in starter then goes up to a starter's minutes at his, ahead of the bench; what the claims still leave open goes to the stand-ins and the bench first and only then to the usual starters, each by how far he can still go; what they put
// over 48 comes off the last man first. What a fill-in's rise takes from a bench man is then shared between the two as they have shared their minutes in the games both played (settleTogether).
// A big's minutes never pay for a guard's, nor a guard's for a big's (team-spots.js bigAndSmall); wings and forwards trade freely.
// A man's normal and how far he goes are means of his own games; a fill-in starter goes as far as this team's own starters at his spot have played. No number here says what anyone should play.
// Pure, no file or environment reads (the page loads this file); tests/team_minutes.test.mjs.
import {
  SPOTS,
  SPOT_MIN,
  EPS,
  PLAYS_SPOT,
  bigAndSmall,
  loadsOf,
  mainSpot,
  moveAlong,
  nextTo,
  slide,
  wayTo,
  wrongSize,
} from "./team-spots.js?v=9d2ac6c4e823";

import { CUT_OTHERS } from "./role-mean.js?v=9d2ac6c4e823";
import { trimShares } from "./team-trim.js?v=9d2ac6c4e823";

/** A team's minutes in a regulation game: five spots of a game each. */
export const TEAM_MINUTES = SPOTS.length * SPOT_MIN;
/** Nobody plays more than a game. */
export const GAME_MAX = SPOT_MIN;
/** The most a bench man gets while anybody else can still play (Adam 3:52 PM 12-21, Kevin Huerter shown 36 off the bench): what is over goes to the others, and only a team with nobody left to take it sends him past. */
export const BENCH_MAX = 34;
const ceiling = (m) => Math.min(GAME_MAX, m.limit ?? GAME_MAX);
/** The most a man gets while others can still play: a bench man BENCH_MAX, a starter or a man with Adam's own number a game, and never over his limit. Pure. */
export const mostOf = (m) => (m.seat === "five" || m.fixed ? ceiling(m) : Math.min(BENCH_MAX, ceiling(m)));
/** Two men's record together counts from this many games both played, the count every other cut keeps. */
export const TOGETHER_MIN = CUT_OTHERS;
/** How much their record together counts in splitting minutes both are after (Adam 2:30 PM 12-21: one thing to weigh, never the whole answer). The rest is that the stand-in starts tonight, which gives them to him. */
export const TOGETHER_SAY = 0.5;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const sumOf = (xs) => [...xs].reduce((s, v) => s + v, 0);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** What this team's starters at a spot have played this season, each start counted by how much its man plays that spot; with none there, all its starters'; null with no start to read. playsById(id): shares. Pure. */
export function starterMean(starts, playsById, spot) {
  const mean = (share) => {
    const n = sumOf((starts ?? []).map((m) => m.n * share(m.id)));
    return n > 0 ? sumOf(starts.map((m) => m.sum * share(m.id))) / n : null;
  };
  return mean((id) => playsById(id)?.[spot] ?? 0) ?? mean(() => 1);
}

/**
 * A man's own two figures tonight: { v (his normal), up (how far he goes), of ("s" his starts, "b" his bench games here, "all" his games, "team" what the team's starters play, null none), n, left (what was left
 * out, in words), fillIn }. A usual starter in the five: his starts. A fill-in there: his bench games, going as far as the team's starters at his spot (spotMean). Off the five: his bench games here. figs:
 * minutes-predictor.js figuresOf's { s, b, all }, or null for a man with no games. Pure.
 */
export function ownFigures(figs, { starter, usual, spotMean = null }) {
  const pick = (...keys) => keys.map((k) => (figs?.[k] ? { ...figs[k], of: k } : null)).find(Boolean) ?? null,
    fillIn = starter && !(usual && figs?.s),
    own = starter && usual ? pick("s", "all") : usual ? pick("b", "s") : pick("b", "all");
  if (!own)
    return {
      v: starter ? (spotMean ?? 0) : 0,
      up: starter ? (spotMean ?? 0) : 0,
      of: starter && isNum(spotMean) ? "team" : null,
      n: 0,
      left: "",
      fillIn,
    };
  return { ...own, up: fillIn ? Math.max(own.up, spotMean ?? 0) : own.up, fillIn };
}

/** Gives the open minutes at each spot to a group, each man by his room times how much he plays the spot, all spots at once: x (Map id -> { spot: minutes }) is changed in place. part(m, spot): 0 where he has none. */
function fill(group, x, top, part) {
  const has = (m) => sumOf(Object.values(x.get(m.id)));
  for (;;) {
    const load = loadsOf(x),
      room = new Map(group.map((m) => [m, Math.max(0, top(m) - has(m))])),
      want = new Map(group.map((m) => [m, {}]));
    for (const s of SPOTS) {
      const open = SPOT_MIN - load[s],
        all = sumOf(group.map((m) => room.get(m) * part(m, s)));
      if (open > EPS && all > EPS) for (const m of group) want.get(m)[s] = (open * room.get(m) * part(m, s)) / all;
    }
    let moved = 0;
    for (const [m, at] of want) {
      const sum = sumOf(Object.values(at)),
        scale = sum > room.get(m) ? room.get(m) / sum : 1;
      for (const [s, v] of Object.entries(at)) x.get(m.id)[s] = (x.get(m.id)[s] ?? 0) + v * scale;
      moved += sum * scale;
    }
    if (!(moved > EPS)) return;
  }
}

/** Takes up to `minutes` off a man at one spot. Returns what it took. */
function takeOff(at, spot, minutes) {
  const v = Math.min(minutes, at[spot] ?? 0);
  if (v > 0) at[spot] -= v;
  return Math.max(0, v);
}

/**
 * Brings each spot over 48 down to it: the bench men there give together, each by the minutes he has there, so no one man carries it; with no bench man left there, minutes move to a spot that still has one; only then a man of the five, a
 * fill-in before a usual starter. A big's minutes are not the ones that move for a guard's spot, nor the other way round, while a fill-in there is over his own normal. men: in order of importance. x is changed in place.
 */
function tooMany(men, x) {
  const free = men.filter((m) => !m.fixed).reverse(),
    bench = free.filter((m) => m.seat !== "five"),
    five = [...free.filter((m) => m.seat === "five" && !m.usual), ...free.filter((m) => m.seat === "five" && m.usual)];
  const over = (s) => loadsOf(x)[s] - SPOT_MIN;
  for (const s of SPOTS) {
    // the plain bench men there first, then the top of the bench
    for (const top of [false, true]) {
      const too = over(s),
        there = bench.filter((m) => (m.top === true) === top).map((m) => [m, x.get(m.id)[s] ?? 0]),
        all = sumOf(there.map(([, v]) => v));
      if (too > EPS && all > EPS) for (const [m, v] of there) takeOff(x.get(m.id), s, (Math.min(too, all) * v) / all);
    }
    const passTo = (m) => {
      while (over(s) > EPS) {
        const way = wayTo(men, x, s, (t) => (x.get(m.id)[t] ?? 0) > EPS, true);
        if (!way) break;
        const end = way.at(-1),
          moved = moveAlong(men, x, way, Math.min(over(s), x.get(m.id)[end]), true);
        if (!(moved > EPS)) break;
        takeOff(x.get(m.id), end, moved);
      }
    };
    for (const m of bench) if (!wrongSize(m, s)) passTo(m);
    for (const m of five)
      if (!m.usual && over(s) > EPS)
        takeOff(x.get(m.id), s, Math.min(over(s), Math.max(0, sumOf(Object.values(x.get(m.id))) - m.normal)));
    for (const m of bench) if (wrongSize(m, s)) passTo(m);
    for (const m of five) if (over(s) > EPS) takeOff(x.get(m.id), s, over(s));
  }
}

/** With every man as far as he goes and minutes still open: shared by the minutes each has, to `to` (his limit, or a game, when it is not given). has: Map id -> minutes, changed in place; what nobody could take is returned. */
function shareRest(group, has, minutes, to = (m) => m.most) {
  let left = minutes;
  while (left > EPS) {
    const can = group.filter((m) => has.get(m.id) > EPS && has.get(m.id) < to(m) - EPS),
      all = sumOf(can.map((m) => has.get(m.id))),
      start = left;
    if (!can.length) return left;
    for (const m of can) {
      const v = Math.min((start * has.get(m.id)) / all, to(m) - has.get(m.id));
      has.set(m.id, has.get(m.id) + v);
      left -= v;
    }
  }
  return 0;
}

/** Lets a man take minutes at his own spot, up to `top` (his usual high), by having the men who also play the spot next door move over to where minutes are open: x is changed in place. An opening at a guard's spot is
 *  still no big's, nor the other way round, unless `small`: then the team plays small (or big), everybody one spot over, and the opening may be at any spot. */
function makeRoom(m, men, x, top = m.upper, small = false) {
  for (;;) {
    const load = loadsOf(x),
      room = top - sumOf(Object.values(x.get(m.id))),
      his = SPOTS.filter((s) => (m.at[s] ?? 0) > 0),
      own = small ? his.find((s) => load[s] < SPOT_MIN - EPS) : null,
      way = own
        ? [own]
        : his
            .map((s) => wayTo(men, x, s, (t) => load[t] < SPOT_MIN - EPS && (small || !wrongSize(m, t)), small))
            .find(Boolean);
    if (!(room > EPS) || !way) return;
    const most = Math.min(room, SPOT_MIN - load[way.at(-1)]),
      moved = own ? most : moveAlong(men, x, way, most, small);
    if (!(moved > EPS)) return;
    x.get(m.id)[way[0]] = (x.get(m.id)[way[0]] ?? 0) + moved;
  }
}

/**
 * A short-handed night: the minutes still open go to the group's men in equal parts, a little at a time, each where he plays, the men beside him moving over to the open spot when they play it (makeRoom's way), and only then
 * at a spot next to his. Nobody goes past top(m). only(spot): when given, only at those open spots and only at one he plays himself, nobody moving over. x is changed in place.
 */
function share(group, men, x, top, only = null) {
  const has = (m) => sumOf(Object.values(x.get(m.id)));
  for (const near of only ? [false] : [false, true])
    for (let more = true; more;) {
      more = false;
      for (const m of group) {
        const load = loadsOf(x),
          open = (s) => SPOT_MIN - load[s] > EPS && (!only || only(s)),
          at = SPOTS.filter((s) => (m.at[s] ?? 0) > 0 || (near && !wrongSize(m, s) && nextTo(mainSpot(m.at), s))),
          here = at.filter(open).sort((a, b) => load[a] - load[b])[0],
          way = here ? [here] : only ? null : at.map((s) => wayTo(men, x, s, open, false)).find(Boolean),
          v = way ? Math.min(SHARE_STEP, top(m) - has(m), SPOT_MIN - load[way.at(-1)]) : 0;
        if (!(v > EPS)) continue;
        const moved = way.length > 1 ? moveAlong(men, x, way, v, false) : v;
        x.get(m.id)[way[0]] = (x.get(m.id)[way[0]] ?? 0) + moved;
        more ||= moved > EPS;
      }
    }
}
/** How little at a time the equal parts are handed out: small enough that the order of the men does not matter. */
export const SHARE_STEP = 0.1;

/** The men left over after the rotation, each by what he plays himself, the most first: each goes up to his average over his bench games for this team (teamAvg; his normal when he has none), never past top(m),
 *  before the next man gets any, standing where he plays and the team sliding over to make room (makeRoom's small). x is changed in place. */
function ownFirst(group, men, x, top) {
  // his normal leaves out his blowout nights, which for a fringe man are most of his minutes: it would put a garbage-time man ahead of one who plays in close games (Orlando, Adam 8:46 PM 12-21)
  const own = (m) => (isNum(m.teamAvg) ? m.teamAvg : m.normal);
  for (const m of [...group].sort((a, b) => own(b) - own(a))) makeRoom(m, men, x, Math.min(own(m), top(m)), true);
}

/** The open minutes, in order: the stand-in starters where they play, the bench where they play, the first man of the order first, and only then the usual starters, who already have their usual; nobody at a spot he does not play. With everybody as far as he usually goes
 *  and a spot still open, somebody has to play it: first the stand-in starters there, to a regular starter's minutes, then the men still under their highs whose own spot is full, the others there moving over (makeRoom), then the bench men who play it, the first of the order first, as far as a stand-in there would go (reach) and never past the
 *  starter he shares the spot with (one held low by a limit, his return or Adam's number is no measure of what the backup plays). The starters at other spots do not take it. Then the men left over (next: in tonight's rotation only to fill it; and the men outside it), each up to his average over his games for this team, the most first (ownFirst), and only then the short night's share. */
function fillAll(men, x, places) {
  const free = men.filter((m) => !m.fixed),
    five = free.filter((m) => m.seat === "five"),
    bench = free.filter((m) => m.seat === "rotation"),
    deep = free.filter((m) => m.seat === "deep" && !m.kept),
    // a man held at no minutes for not really getting in is held only while the rotation is filled without him (R46), and rotation-tonight.js holds nobody when it is short: no open minute is his, the
    // leftover men's own figures (ownFirst) included, which are for a man who really plays (Adam 8:46 PM 12-21)
    none = free.filter((m) => m.seat === "none" && !m.kept && !m.idle);
  const his = (m, s) => m.at[s] ?? 0,
    near = (m, s) => (wrongSize(m, s) ? 0 : his(m, s) || (nextTo(mainSpot(m.at), s) ? his(m, mainSpot(m.at)) : 0)),
    sized = (m, s) => (wrongSize(m, s) ? 0 : 1);
  const one = bench.filter((m) => !m.next).map((m) => [m]),
    next = bench.filter((m) => m.next).map((m) => [m]),
    standIns = five.filter((m) => !m.usual),
    reach = (m) => (m.held ? m.upper : Math.min(m.most, Math.max(m.upper, m.reach ?? 0))),
    has = (m) => sumOf(Object.values(x.get(m.id))),
    under = (m) =>
      Math.max(
        m.upper,
        Math.min(
          reach(m),
          ...men
            .filter((o) => o.seat === "five" && !o.held && !o.fixed && (o.limit ?? null) === null && shareSpot(o, m))
            .map(has)
            .sort((a, b) => b - a)
            .slice(0, 1),
        ),
      );
  for (const g of [standIns, ...one]) fill(g, x, (m) => m.upper, his);
  for (const [m] of one) makeRoom(m, men, x);
  // the men the coach has not been using (next) wait for the rotation: they come in only on the short night's share below, after every rotation man has had his chance to go past his high
  fill(five, x, (m) => m.upper, his);
  fill(standIns, x, reach, his);
  for (const [m] of [...five.map((o) => [o]), ...one]) makeRoom(m, men, x);
  // only a spot that nobody who plays it can fill any further goes to the men of the spot beside it, and only then to anyone but a guard for a big's spot or a big for a guard's
  // the stand-ins and the bench first there too, the usual starters last (Adam's order: open minutes go to the stand-ins and the bench before the usual starters)
  fill(standIns, x, (m) => m.upper, near);
  for (const g of one) fill(g, x, (m) => m.upper, near);
  fill(
    five.filter((m) => m.usual),
    x,
    (m) => m.upper,
    near,
  );
  // everybody is at his usual high and minutes are still open: the team is short-handed. The bench takes them, the men who do not normally play too, so that no starter and no man at the top of the bench goes past what he
  // plays (Adam 4:19 and 4:22 PM 12-21)
  const least = Math.min(BENCH_MAX, ...five.filter((m) => !m.held && (m.limit ?? null) === null).map(has)),
    low = bench.filter((m) => !m.top && !m.held && !m.next),
    far = (m) => Math.min(m.most, Math.max(m.upper, least)),
    // as many of the men who do not normally play as this coach's usual number of men leaves places for, those who play an open spot first; the rest of them only for what these cannot take
    load = loadsOf(x),
    rest = [...deep, ...none].filter((m) => !m.held),
    there = (m) => SPOTS.some((s) => load[s] < SPOT_MIN - EPS && his(m, s) > 0),
    extra = [...rest.filter(there), ...rest.filter((m) => !there(m))].slice(
      0,
      Math.max(0, places - five.length - bench.length),
    );
  // short of men at one end of the floor the team plays small, or big, before anybody goes past his usual high and before a man the coach has not been using gets real minutes: going small or big is the
  // coach's normal choice, made first (Adam 8:36 PM 12-21). Everybody of the rotation to his normal, then to his high; nobody moves more than one spot from his own, so no guard reaches a big's spot
  for (const top of ["normal", "upper"]) for (const m of one.flat()) if (!m.held) makeRoom(m, men, x, m[top], true);
  // a man from outside the rotation never passes a rotation man on the even share, whatever spot is open: the rotation's least is his ceiling (Cleveland 11-14, Diop 21 over Porter 17)
  // with no plain bench man, the top of the bench is that measure: he too is a rotation man
  const measure = low.length ? low : one.flat().filter((m) => !m.held),
    below = (m) => (measure.includes(m) || !measure.length ? far(m) : Math.min(far(m), ...measure.map(has)));
  // the rotation as far as it goes and minutes still open: the leftover man who really plays comes first, up to his own figure, whatever his spot, the team sliding over; the man who plays the open spot but whom the
  // coach does not use only after him (Adam 8:46 PM 12-21)
  ownFirst(
    [...next.flat(), ...rest].filter((m) => !m.held),
    men,
    x,
    below,
  );
  // an open spot whose own men (the five and the rotation) can go no further there, even with the team playing small, goes to the men the coach has not been using who play it (a backup big for a centre's
  // minutes), before anybody stands at a spot he does not play: only what the rotation could not take, and never past a rotation man
  const after = loadsOf(x),
    further = (m) => (m.seat === "five" ? (m.usual ? m.upper : reach(m)) : under(m)),
    stuck = new Set(
      SPOTS.filter(
        (s) =>
          after[s] < SPOT_MIN - EPS &&
          ![...five, ...one.flat()].some((m) => !m.held && his(m, s) > 0 && has(m) < further(m) - EPS),
      ),
    );
  share(
    next.flat().filter((m) => !m.held),
    men,
    x,
    below,
    (s) => stuck.has(s),
  );
  share([...low, ...extra], men, x, below);
  share([...low, ...next.flat(), ...rest], men, x, below);
  for (const g of [five, ...one]) fill(g, x, (m) => m.upper, sized);
  for (const g of one) fill(g, x, under, his);
}

/**
 * The men's own averages often add to more than a game has, as each holds nights when somebody else was away, and a stand-in going up adds more. What the averages alone are over is given as this team's own
 * crowded nights show (crowd: team-trim.js crowdedNights'; Adam 9:28 to 9:31 PM 12-24, question M-115), each man by what he gave on them, a starter without a record of his own keeping his normal. With no
 * crowd, or a team whose record cannot say, and for what the record could not place: the usual starters and the top of the bench (top) keep their normals, and the plain bench men and the stand-ins give, each
 * the same part of his. What a stand-in went up by (rises: Map id -> minutes) is given by him, down to his own normal, and the plain bench men, each the same part, but never by a big for a guard or a guard for
 * a big (bigAndSmall): what those cannot give, he does not get. Only when all that is not enough does the top of the bench give, each the same part. x is changed in place. Returns the trim (team-trim.js
 * trimShares' with `extra`, what the averages were over), or null when they were not over or no crowd was given.
 */
function fitTeam(men, x, rises, crowd = null) {
  const has = (m) => sumOf(Object.values(x.get(m.id))),
    total = () => sumOf(men.map(has)),
    standIn = (m) => m.seat === "five" && !m.usual,
    give = (group, floor, fits = TEAM_MINUTES) => {
      const over = () => total() - fits;
      for (let more = true; more;) {
        const can = group.filter((m) => has(m) > floor(m) + EPS),
          all = sumOf(can.map(has)),
          off = Math.min(over(), all);
        more = false;
        if (!(off > EPS && all > EPS)) return;
        for (const m of can) {
          const v = has(m),
            to = Math.max(floor(m), v * (1 - off / all));
          if (to > v * (1 - off / all) + EPS) more = true; // he stops at his floor: what he does not give, the others do
          for (const s of Object.keys(x.get(m.id))) x.get(m.id)[s] *= to / v;
        }
      }
    };
  const plain = men.filter((m) => !m.fixed && m.seat === "rotation" && !m.top),
    wentUp = sumOf(rises.values()),
    extra = total() - (TEAM_MINUTES + wentUp);
  // what the averages alone are over, first as this team's own crowded nights show who gives it (Adam 9:28 to 9:31 PM 12-24, question M-115: the old rule kept every starter whole and took it all from the bench)
  let trim = null;
  if (crowd && extra > EPS) {
    const free = men.filter((m) => !m.fixed && has(m) > EPS);
    trim = {
      extra,
      ...trimShares(
        crowd,
        free.map((m) => ({ id: m.id, has: has(m), floor: m.floor ?? 0, starter: m.seat === "five" && m.usual })),
        extra,
      ),
    };
    if (trim.team)
      for (const m of free) {
        const off = trim.by.get(m.id) ?? 0,
          v = has(m);
        if (off > EPS) for (const s of Object.keys(x.get(m.id))) x.get(m.id)[s] *= (v - off) / v;
      }
  }
  // what is still over (all of it with no record to read), the plain bench and the stand-ins give in the same proportion; every usual starter keeps his usual (Adam 6:10 PM 12-21, through the rules repo: the starters' minutes are the ones to get right)
  // a man team need forced in keeps a real backup's floor (predictor-core.js flowOuts): what the spot needs of him is no average to scale down
  give([...plain, ...men.filter((m) => !m.fixed && standIn(m))], (m) => m.floor ?? 0, TEAM_MINUTES + wentUp);
  const over = Math.min(wentUp, total() - TEAM_MINUTES);
  if (over > EPS)
    for (const u of men.filter((m) => standIn(m) && rises.get(m.id) > EPS)) {
      // his own normal is the floor, never what is left after the first give has already scaled him down
      const floor = new Map([[u.id, Math.min(has(u), u.normal)]]);
      give(
        [u, ...plain.filter((m) => !bigAndSmall(m, u))],
        (m) => floor.get(m.id) ?? m.floor ?? 0,
        total() - (over * rises.get(u.id)) / wentUp,
      );
    }
  give(
    men.filter((m) => !m.fixed && m.seat === "rotation" && m.top),
    () => 0,
  );
  return trim;
}

/**
 * Rounds to the thousandth, the team's sum kept: the last thousandths go to the man with the most who has room for them, first among the men the fitting already moved off what they claimed, so a man held
 * at his own figure (a starter at his usual) is never nudged a thousandth under it (minutes_alloc: a1's 36 came out 35.999). claim: Map id -> what he claimed, none: every man is a candidate alike.
 */
function rounded(men, has, total, claim = null) {
  const min = new Map([...has].map(([id, v]) => [id, r3(v)])),
    diff = r3(total - sumOf(min.values())),
    room = men
      .filter((m) => !m.fixed && min.get(m.id) > 0 && min.get(m.id) + diff <= m.most)
      .sort((a, b) => min.get(b.id) - min.get(a.id)),
    to = room.find((m) => claim && Math.abs(has.get(m.id) - (claim.get(m.id) ?? 0)) > EPS) ?? room[0];
  if (to && diff) min.set(to.id, r3(min.get(to.id) + diff));
  return min;
}

/**
 * One team's minutes. men, in order of importance (rotation-tonight.js): [{ id, seat ("five" | "rotation" | "deep" | "none"), usual (a usual starter of this team), plays ({ spot: share }: where he has played), at
 * (where he claims tonight, team-spots.js claimsAt), normal, upper (both as eased in and limited), teamAvg (his average over his bench games for this team, or null: what a leftover man is ordered and capped by, ownFirst), next (in the rotation only to fill it), reach (how far he goes when his spot is still open with everybody at his usual high, or none), limit (a ceiling, or null), held (he is on the return ramp: beyond his upper he is asked last), kept (Adam put him out of the rotation: no open minutes are his), idle (R46 holds him at no minutes: no open minutes are his either), fixed (normal is
 * Adam's own usual for him: he plays it, whatever the team needs) }]. Returns { min: Map id -> minutes, claim: Map id -> what he claimed, open: { spot: minutes the claims left open }, short: what nobody
 * could take, trim: fitTeam's }. The minutes add to 240 less short. crowd: team-trim.js crowdedNights' for this team, or null (the older fit). Pure.
 */
export function settle(men, places = 0, crowd = null) {
  const all = men
      .map((m) => ({ ...m, most: mostOf(m) }))
      .map((m) => ({ ...m, normal: Math.min(m.normal, m.most), upper: Math.min(Math.max(m.upper, m.normal), m.most) })),
    claims = (m) => m.fixed || m.seat === "five" || m.seat === "rotation",
    claim = new Map(all.map((m) => [m.id, claims(m) ? m.normal : 0])),
    x = new Map(
      all.map((m) => [m.id, Object.fromEntries(Object.entries(m.at).map(([s, v]) => [s, claim.get(m.id) * v]))]),
    );
  if (!all.length) return { min: new Map(), x, claim, open: {}, short: TEAM_MINUTES, trim: null };
  const load = loadsOf(x),
    open = Object.fromEntries(SPOTS.map((s) => [s, Math.max(0, SPOT_MIN - load[s])]));
  // a fill-in starter goes up first, on what the five leave of his spot: he claimed only what he plays off the bench, and starter minutes are not the bench's to take from him
  const starting = all.filter((m) => m.seat === "five" || m.fixed);
  const standIns = starting.filter((m) => !m.usual && !m.fixed),
    had = (m) => sumOf(Object.values(x.get(m.id)));
  // at his own spots, then at the one he fills tonight, then beside his own: with his own spot full of starters he still plays a starter's minutes, the others moving over
  const byFive = new Map(starting.map((m) => [m.id, x.get(m.id)]));
  for (const part of [
    (m, s) => m.at[s] ?? 0,
    (m, s) => (s === m.spot && !wrongSize(m, s) ? 1 : 0),
    (m, s) => (nextTo(mainSpot(m.at), s) && !wrongSize(m, s) ? 1 : 0),
  ])
    fill(standIns, byFive, (m) => m.upper, part);
  const asked = r3(sumOf([...x.values()].map((at) => sumOf(Object.values(at))))); // what the team's men come to before anything is fitted
  const trim = fitTeam(all, x, new Map(standIns.map((m) => [m.id, had(m) - claim.get(m.id)])), crowd);
  slide(all, x);
  // a spot too many one place over from a spot too few is no reason to cut a man: he plays a few minutes there (one spot from those he plays, never two)
  slide(all, x, true);
  // nobody plays the short spot or the one beside it: the team plays small (or big), two spots over at most, and no guard is cut because a big is missing
  slide(all, x, "far");
  tooMany(all, x);
  fillAll(all, x, places);
  const has = new Map(all.map((m) => [m.id, sumOf(Object.values(x.get(m.id)))])),
    free = all.filter((m) => !m.fixed);
  let left = TEAM_MINUTES - sumOf(has.values());
  // first the men who could stand at the open spot, a starter as far as this team's five go and a bench man no further than the starter with the fewest; anybody only when they cannot take it all
  const five = all.filter((m) => m.seat === "five"),
    far = Math.max(0, ...five.map((m) => m.upper)),
    least = Math.min(
      far,
      ...five.filter((m) => !m.held && !m.fixed && (m.limit ?? null) === null).map((m) => has.get(m.id)),
    ),
    still = loadsOf(x);
  // a man from outside the rotation never passes a rotation man here either, while one can still take the minutes (Adam 12-21, through the rules repo)
  const rot = free.filter((m) => m.seat === "rotation" && !m.held && !m.next),
    capped = (to) => (m) =>
      (m.seat === "deep" || m.seat === "none") && rot.length
        ? Math.min(to(m), ...rot.map((r) => has.get(r.id)))
        : to(m);
  for (const s of SPOTS) {
    const here = Math.min(left, SPOT_MIN - still[s]);
    if (here > EPS)
      left -=
        here -
        shareRest(
          free.filter((m) => !m.held && !wrongSize(m, s)),
          has,
          here,
          capped((m) => Math.min(m.most, m.seat === "five" ? far : least)),
        );
  }
  left = shareRest(
    free.filter((m) => !m.held),
    has,
    left,
    capped((m) => m.most),
  );
  // before the bench goes past BENCH_MAX, a man on the way back takes some too, but never more than a bench man would
  left = shareRest(
    free.filter((m) => m.held),
    has,
    left,
    (m) => Math.min(m.most, BENCH_MAX),
  );
  // too few men for the game with the bench at BENCH_MAX: the minutes still have to be played, so the bench goes on
  left = shareRest(
    free.filter((m) => !m.held),
    has,
    left,
    ceiling,
  );
  left = shareRest(
    free.filter((m) => m.held),
    has,
    left,
    ceiling,
  );
  const short = left > EPS ? r3(left) : 0;
  return {
    x,
    asked,
    min: rounded(all, has, TEAM_MINUTES - short, claim),
    claim: new Map([...claim].map(([id, v]) => [id, r3(v)])),
    open,
    short,
    trim,
  };
}

/** Whether two men can fill one position: a spot each plays for a real part of his time (PLAYS_SPOT), or stands at tonight. A wing who had a few minutes at the four is no rival of a centre's. Pure. */
const shareSpot = (a, b) => {
  const there = (m, s) => (m.plays[s] ?? 0) >= PLAYS_SPOT || (m.seat === "five" && (m.at[s] ?? 0) >= PLAYS_SPOT);
  return SPOTS.some((s) => there(a, s) && there(b, s));
};

/** Two men's record together: { games (how many both played), share (the first man's part of the minutes the two played in them) }, or null under TOGETHER_MIN games. together: minutes-predictor.js togetherOf's, or nothing. Pure. */
export function pairShare(together, id, other) {
  const his = together?.[id],
    theirs = together?.[other];
  if (!his || !theirs) return null;
  const both = his.map((v, i) => [v, theirs[i]]).filter(([a, b]) => a > 0 && b > 0),
    mine = sumOf(both.map(([a]) => a));
  return both.length < TOGETHER_MIN
    ? null
    : { games: both.length, share: mine / (mine + sumOf(both.map(([, b]) => b))) };
}

/**
 * settle's answer with the minutes in dispute shared: what a bench man of the rotation loses of his own normal because the stand-in starters went up (what he gets with them left at their own normal, less what he gets now) is
 * split between him and each of them he can really fill a position with (shareSpot), by how much each went up, weighing how the two have split their minutes in the games both played (TOGETHER_SAY) with his starting tonight. A stand-in is never left under his own normal, and nobody else moves. Returns settle's, with `first` (the
 * minutes before this) and `shared` (Map id -> [{ other, delta, share (the bench man's), games, lost (what the bench man had lost to this stand-in) }]). men, together: settle's, pairShare's; crowd: settle's. Pure.
 */
export function settleTogether(men, together, places = 0, crowd = null) {
  const S = settle(men, places, crowd),
    normalOf = (m) => Math.min(m.normal, mostOf(m)),
    standIn = (m) => m.seat === "five" && !m.usual && !m.fixed,
    ups = men
      .filter(standIn)
      .map((m) => ({ id: m.id, m, rise: S.min.get(m.id) - normalOf(m) }))
      .filter((u) => u.rise > EPS),
    min = new Map(S.min),
    shared = new Map();
  if (!ups.length || !together) return { ...S, first: S.min, shared };
  const left = settle(
      men.map((m) => (standIn(m) ? { ...m, upper: m.normal } : m)),
      places,
      crowd,
    ).min,
    // the fit takes a man's minutes for every stand-in's going up but one of the other size (bigAndSmall), so each answers for his own part of it alone
    wentUp = (m) => Math.max(0, S.min.get(m.id) - left.get(m.id)),
    allUp = (b) => sumOf(men.filter((m) => standIn(m) && !bigAndSmall(m, b)).map(wentUp)),
    // only what he is short of his own normal: open minutes past it were never his
    lostBy = (m) => Math.min(left.get(m.id), normalOf(m)) - S.min.get(m.id),
    losers = men
      .filter((m) => m.seat === "rotation" && !m.fixed && !m.kept)
      .map((m) => ({ id: m.id, m, lost: lostBy(m) }))
      .filter((b) => b.lost > EPS);
  const put = (id, other, delta, pair) => {
    min.set(id, r3(min.get(id) + delta));
    shared.set(id, [...(shared.get(id) ?? []), { other, delta, ...pair }]);
  };
  for (const u of ups) {
    const asks = losers
        .filter((b) => shareSpot(b.m, u.m))
        .map((b) => ({ ...b, pair: pairShare(together, b.id, u.id) }))
        .filter((b) => b.pair)
        .map((b) => ({ ...b, lost: allUp(b.m) > EPS ? (b.lost * wentUp(u.m)) / allUp(b.m) : 0 }))
        .map((b) => ({ ...b, back: b.lost * b.pair.share * TOGETHER_SAY })),
      scale = Math.min(1, u.rise / sumOf(asks.map((b) => b.back)));
    for (const b of asks) {
      // rounded down, so what he gives never passes what he went up
      const back = Math.floor(b.back * scale * 1000) / 1000;
      if (!(back > 0)) continue;
      put(b.id, u.id, back, { ...b.pair, lost: b.lost });
      put(u.id, b.id, -back, { ...b.pair, lost: b.lost });
    }
  }
  return { ...S, min, first: S.min, shared };
}
