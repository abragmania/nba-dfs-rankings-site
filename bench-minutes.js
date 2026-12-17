// Step 3 of the projected minutes: what a man off the five plays by his own games, before any Out man's minutes (RULES R25, R40, R42).
//  A rotation man: his mean off the bench, what the learner adds, his teammates' absences taken out of it, his games before an absence or for another team when he has few here, and what men in his role
//  tonight play against that figure. A deep man: his share of the minutes this team's deep bench gets, never more than his own figure. A man at no minutes: 0.
// Pure, no file or environment reads (the page loads this file); tests/minutes_bench.test.mjs.

/**
 * k: the games that weigh as much as his all-games mean against his bench mean. ctx, ck: how much of a teammate's absence is taken out of his figure, and the games of it that count for half. seen: the
 * recency-weighted share of his games a man was away from at which that absence is in his figure. pot: the deep bench's minutes as a multiple of what its places play here. Set on the first 24 nights.
 */
export const BENCH = Object.freeze({ k: 4, ctx: 0.5, ck: 6, seen: 0.5, pot: 2.5 });

/** R25: a man with fewer games here than FEW_MAX (or since he missed ten or more) is held toward a prior that weighs as much as FEW_K games; a role mean stands as one over PAST_MIN_GAMES or more. */
export const FEW_K = 6;
export const FEW_MAX = 3;
export const PAST_MIN_GAMES = 3;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Whether tonight's Out man u was already out in most of the games man id's figure is drawn from, so that figure holds his absence (profile.away, minutes-predictor.js learnAway). Pure. */
export const seenOut = (profile, id, u) => (profile.away?.get(id)?.get(u) ?? 0) >= BENCH.seen;

/** His mean over the bench games he played, held toward his mean over all his games; 0 with no games here. Pure. */
export function benchBase(profile, id) {
  const m = profile.byId.get(id);
  if (!m) return 0;
  const n = m.roleN.b,
    own = n > 0 ? m.roleMean.b : m.pref;
  return (n * own + BENCH.k * m.pref) / (n + BENCH.k);
}

/**
 * His figure is a mean over games some teammates missed, so it moves toward his minutes with each man of `team` playing: for each (his mean without him less his mean with him) x his missed share of those games,
 * shrunk by BENCH.ck games of it, times how far their positions meet (overlap) and BENCH.ctx. skip(u): an Out man whose absence his figure holds, left in it. Returns the minutes to add. Pure.
 */
export function contextShift(profile, id, team, { overlap, skip = () => false }) {
  const row = profile.with?.get(id);
  if (!row) return 0;
  let shift = 0;
  for (const u of team) {
    const c = u === id ? null : row.get(u);
    if (!c || skip(u)) continue;
    const [nWith, mWith, nWithout, mWithout] = c;
    shift -= BENCH.ctx * overlap(id, u) * (nWithout / (nWith + nWithout)) * (mWithout - mWith) * (nWithout / (nWithout + BENCH.ck));
  }
  return shift;
}

/** R25 off the five: { n (his games that count), prior, from (words) } for a man with few games here and games before his absence or for another team to hold him to; null for the rest. Pure. */
export function fewBench(profile, id) {
  const m = profile.byId.get(id);
  if (!m || m.carried) return null; // a carried man's figure is already his other team's games
  const n = m.since ?? m.games;
  if (n === 0 || n >= FEW_MAX) return null; // back tonight from a long absence: the games before it are his figure
  if (m.pre) return { n, prior: m.pre.mean, from: "his own games here before his absence" };
  if (!(m.elsewhere > 0) || !isNum(m.elsewhereMean)) return null;
  return { n, prior: m.elsewhereMean, from: `his ${plural(m.elsewhere, "game")} this season for ${m.elsewhereFrom?.join(" and ") || "another team"}` };
}

const fewWords = (f) => `${plural(f.n, "game")} counted against ${f.from} (${f.prior.toFixed(1)}), half weight at ${FEW_K} games`;

/** A man's own figure off the bench, before his role's correction: { v, few (fewBench's, or null), learned (what the learner added) }. adjust: Map id -> minutes the learner adds; shift: contextShift's. Pure. */
export function benchOwn(profile, id, { adjust = null, shift = 0 } = {}) {
  const learned = profile.byId.has(id) ? (adjust?.get(id) ?? 0) : 0,
    own = Math.max(0, benchBase(profile, id) + learned + shift),
    few = fewBench(profile, id);
  return { v: few ? (few.n * own + FEW_K * few.prior) / (few.n + FEW_K) : own, few, learned };
}

/**
 * The deep bench's minutes: what this team's places past tonight's rotation play (garbage time and foul trouble), shared by the deep men's own figures. The men at no minutes and the Out men who change nobody are
 * counted in it, so none of them moves a deep man by being In or Out. figure(id): each one's own. Returns { pot, scale: the part of his figure each gets, outShare: Map id -> what each of those Out men would have had }.
 * Pure.
 */
function deepPot(profile, seats, figure) {
  const gone = seats.unmoved.filter((id) => !profile.byId.get(id)?.carried), // a man carried from another team has had no place on this bench to leave
    men = [...[...seats.seat].filter(([, s]) => s === "deep" || s === "none").map(([id]) => id), ...gone],
    want = men.reduce((s, id) => s + figure(id), 0),
    pot = BENCH.pot * (profile.curve ?? []).slice(seats.size, seats.size + men.length).reduce((s, x) => s + (x || 0), 0),
    scale = want > pot ? pot / want : 1;
  return { pot: Math.min(pot, want), scale, outShare: new Map(gone.map((id) => [id, figure(id) * scale])) };
}

/**
 * Every man off the five: Map id -> { v (his minutes), own (his figure before his seat and his role), share (what his seat leaves of it), role (his role's correction), back (what the corrections took from the bench,
 * his part), learned, few (words) }, with `pot` and `outShare`: Map id -> the deep-bench minutes each Out man outside the rotation would have had (out-minutes.js hands them to the bench rotation).
 * seats: rotation-tonight.js's; team: every man of the team, gone: the Out men whose place is open (a Set); overlap(a, b): how far two men's positions meet; roles: predictor-role.js roleGroups'; usual(id): a man's
 * figure in the role he usually has. Pure.
 */
export function benchMinutes(profile, { seats, team, gone, overlap, adjust, roles, usual }) {
  const ids = [...seats.seat].filter(([, s]) => s !== "five").map(([id]) => id);
  // a man held to his prior (R25) is not drawn from his recent games, so no absence is in his figure
  const skipFor = (id) => (fewBench(profile, id) ? () => false : (u) => gone.has(u) && seenOut(profile, id, u)),
    own = new Map(ids.map((id) => [id, benchOwn(profile, id, { adjust, shift: contextShift(profile, id, team, { overlap, skip: skipFor(id) }) })])),
    { pot, scale, outShare } = deepPot(profile, seats, (id) => own.get(id)?.v ?? usual(id));
  const out = new Map();
  for (const [id, o] of own) {
    const seat = seats.seat.get(id),
      share = seat === "none" ? 0 : seat === "deep" ? o.v * scale : o.v,
      bias = share > 0 ? (profile.roleBias?.[roles.get(id)?.key] ?? 0) : 0,
      v = Math.max(0, share + bias);
    out.set(id, { v, own: o.v, share, role: v - share, back: 0, learned: o.learned, few: o.few ? fewWords(o.few) : "" });
  }
  handBack([...out].filter(([id]) => seats.seat.get(id) === "rotation").map(([, b]) => b), [...out.values()].reduce((s, b) => s + b.role, 0));
  return Object.assign(out, { pot, outShare });
}

/** What the role corrections took from the bench, all of them together, goes back to the bench rotation in proportion, so the five, who take no correction, are handed none of it (R23). men: the rotation's entries,
 *  changed in place; net: the corrections' sum (0 or more: nothing was taken). */
function handBack(men, net) {
  const all = men.reduce((s, b) => s + b.v, 0);
  if (!(net < 0) || !(all > 0)) return;
  for (const b of men) {
    b.back = (-net * b.v) / all;
    b.v += b.back;
  }
}
