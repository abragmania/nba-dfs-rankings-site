// Step 3 of the projected minutes: what a man off the five plays by his own games in his bench role (RULES R40, R42).
//  A rotation man: his mean off the bench here, and what the learner adds.
//  A deep man: his share of the minutes this team's deep bench gets, never more than his own figure. A man at no minutes: 0. Nothing here reads who was out in his past games (Adam 5:27 PM 12-17).
// Pure, no file or environment reads (the page loads this file); tests/minutes_bench.test.mjs.

/** pot: the deep bench's minutes as a multiple of what its places play here. Set on the first 24 nights. */
export const BENCH = Object.freeze({ pot: 2.5 });

/** His mean over the bench games he played here; with none, his mean over all his games; 0 with no games here. Pure. */
export function benchBase(profile, id) {
  const m = profile.byId.get(id);
  if (!m) return 0;
  return m.roleN.b > 0 ? m.roleMean.b : m.pref;
}

/** A man's own figure off the bench: { v, learned (what the learner added) }. adjust: Map id -> minutes the learner adds. Pure. */
export function benchOwn(profile, id, { adjust = null } = {}) {
  const learned = profile.byId.has(id) ? (adjust?.get(id) ?? 0) : 0;
  return { v: Math.max(0, benchBase(profile, id) + learned), learned };
}

/**
 * The deep bench's minutes: what this team's places past tonight's rotation play (garbage time and foul trouble), shared by the deep men's own figures. The men at no minutes and the Out men who change nobody are
 * counted in it, so none of them moves a deep man by being In or Out; the minutes such an Out man leaves are open minutes for the fit to 240. figure(id): each one's own. Returns { pot, scale: the part of his
 * figure each gets }. Pure.
 */
function deepPot(profile, seats, figure) {
  const gone = seats.unmoved.filter((id) => !profile.byId.get(id)?.carried), // a man carried from another team has had no place on this bench to leave
    men = [...[...seats.seat].filter(([, s]) => s === "deep" || s === "none").map(([id]) => id), ...gone],
    want = men.reduce((s, id) => s + figure(id), 0),
    pot = BENCH.pot * (profile.curve ?? []).slice(seats.size, seats.size + men.length).reduce((s, x) => s + (x || 0), 0),
    scale = want > pot ? pot / want : 1;
  return { pot: Math.min(pot, want), scale };
}

/**
 * Every man off the five: Map id -> { v (his minutes: what his seat leaves of his figure), own (his figure before his seat), learned }, with `pot`. seats: rotation-tonight.js's; usual(id): a man's figure in the
 * role he usually has. Pure.
 */
export function benchMinutes(profile, { seats, adjust, usual }) {
  const ids = [...seats.seat].filter(([, s]) => s !== "five").map(([id]) => id),
    own = new Map(ids.map((id) => [id, benchOwn(profile, id, { adjust })])),
    { pot, scale } = deepPot(profile, seats, (id) => own.get(id)?.v ?? usual(id)),
    part = { none: 0, deep: scale };
  const out = new Map([...own].map(([id, o]) => [id, { v: o.v * (part[seats.seat.get(id)] ?? 1), own: o.v, learned: o.learned }]));
  return Object.assign(out, { pot });
}
