// A team's order for a page to show: who usually starts when healthy, and every other man's number on the team, the first man off the bench 6, then 7 and on (Adam 12-28). It is each man's usual place, not
// tonight's: a fill-in who starts tonight keeps his bench number, and a hurt man is in it. Nothing in the minutes reads it.
// A man with no game this season has no profile entry and goes by last season's figures (`last`, predictorPart's `no_profile`); with none he has no number, never a number off a zero.
// Pure, no file or environment reads (the page can load this file); tests/bench_claims.test.mjs, tests/bench_order.test.mjs.
import { STARTER_SHARE, byDrags } from "./rotation-tonight.js?v=512d7f8b3916";
import { usualMinutes } from "./predictor-core.js?v=512d7f8b3916";
import { FIVE } from "./minutes-rules.js?v=512d7f8b3916";

/** A man keeps his place among the usual five through this many team games missed in a row (server/minutes/usual-role.js, which reads it from here). */
export const GONE = 20;

/**
 * The usual starters when everyone is healthy, at most five ids. The usual five (profile.usual, the surest first) gives a place up once its man has missed more than GONE games in a row; here he has it back
 * when he started most of his games for the team, and the least sure of the five, who holds it while he is away, goes to the bench.
 *
 * A man with no game this season is a usual starter too when he started most of his games last season (last: [{ id, games, sn (starts), mean }]). A team can then have more starters than places (Golden
 * State, 12-28: three such men beside four who have started every game), so they go to those who play most: a man of the five who has not started most of his games gives way first, then the fewest
 * minutes, last season's for a man with no game. roster: ids. Pure.
 */
export function healthyFive(profile, roster, last = []) {
  const here = new Set(roster),
    five = [...(profile.usual ?? [])].filter((id) => here.has(id)),
    back = roster.filter((id) => {
      const m = profile.byId.get(id);
      return m && !m.carried && !five.includes(id) && (m.away ?? 0) > GONE && (m.startShare ?? 0) > STARTER_SHARE;
    }),
    places = [...back, ...five].slice(0, FIVE),
    before = lastBy(last),
    unplayed = roster.filter((id) => {
      const p = profile.byId.has(id) ? undefined : before.get(id);
      return p !== undefined && p.sn / p.games > STARTER_SHARE;
    });
  if (!unplayed.length) return places;
  const usually = { ...profile, usual: new Set(places) },
    claim = (id) => {
      const m = profile.byId.get(id);
      if (!m) return { sure: 1, plays: before.get(id).mean };
      return { sure: (m.startShare ?? 1) > STARTER_SHARE ? 1 : 0, plays: usualMinutes(usually, id) };
    };
  return [...places, ...unplayed]
    .map((id) => ({ id, ...claim(id) }))
    .sort((a, b) => b.sure - a.sure || b.plays - a.plays)
    .slice(0, FIVE)
    .map((c) => c.id);
}

/** Last season's figures by man, those with a game in them. */
const lastBy = (last) => new Map((last ?? []).filter((p) => p.games > 0).map((p) => [p.id, p]));

/**
 * Every man of the roster, the usual starters first: [{ id, starter (he usually starts when healthy), number (null for a starter, else 6 and on) }]. The bench goes by what each man usually plays in his usual
 * role by his own games (predictor-core.js usualMinutes), then his place on the chart, with Adam's drags on top; a man with no game this season goes by his minutes a game last season, and one with neither
 * comes last with no number. roster: ids, the hurt men included; order: chart-read.js chartOrder's, or null; last: healthyFive's. Pure.
 */
export function teamOrder(profile, { roster, order = null, last = [] }) {
  const five = healthyFive(profile, roster, last),
    before = lastBy(last),
    usually = { ...profile, usual: new Set(five) }, // a man who only holds a hurt starter's place is ranked by his bench figure
    plays = new Map(
      roster.map((id) => [id, profile.byId.has(id) ? usualMinutes(usually, id) : (before.get(id)?.mean ?? null)]),
    ),
    place = new Map((order?.ids ?? []).map((id, i) => [id, i])),
    at = (id) => place.get(id) ?? place.size,
    others = roster.filter((id) => !five.includes(id)),
    bench = others
      .filter((id) => plays.get(id) !== null)
      .sort((a, b) => plays.get(b) - plays.get(a) || at(a) - at(b) || (a < b ? -1 : 1));
  return [
    ...five.map((id) => ({ id, starter: true, number: null })),
    ...byDrags(bench, { up: order?.over ?? [] }).map((id, i) => ({ id, starter: false, number: FIVE + 1 + i })),
    ...others.filter((id) => plays.get(id) === null).map((id) => ({ id, starter: false, number: null })),
  ];
}
