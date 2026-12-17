// The minutes predictor's top-down allocation of 240 (Adam 12:14 PM 11-27: "there are minutes to allocate, how are we going to allocate those minutes? In allocating them, you can use their past
// minutes played compared to the other guys at similar positions and in whatever context is appropriate, but you shouldn't assign deep bench guys minutes based SOLELY on their previous minutes,
// that's forgetting the team context"; Adam 3:00 PM 11-25: learn the coach's pecking order by position, "obvious by previous game logs").
// Before it, every healthy man got his own mean over the games he PLAYED here and the team was scaled to 240: teams came to about 284 before the fit, so the top six lost about 4.8 minutes to the
// deep bench. The allocation, as projectTeam runs it (predictor-core.js) when the setting is on:
//  1. A bench man's own figure is his bench mean over the games he played (benchBase; R40, Adam 4:05 PM 12-14: until then a game the coach sat him counted as 0). The five keep their starter base
//     (the confirmed five is the five, Adam 4:50 PM 11-25). Every man's figure then moves toward his minutes with tonight's team playing (contextShift, the teammates whose absences his mean holds).
//     This superseded the availability prior (deleted 12-04 with the other switched-off priors).
//  2. An Out man's minutes go to his teammates as before (splitOut: learned absorption blended with the position prior, with a lean to his depth chart backup); M-16 (Adam 4:29 PM 12-14): an Out
//     man already out in most of a teammate's recent games is in that teammate's figure, so neither step 1's shift nor this split moves him for it (seenOut, seenSplit). All of them together hand out only the minutes tonight's men do not already cover (gapShare, 12-15). The lean to the man next up by
//     the learned pecking order (nextUp) was cut 12-04 (Adam 2:42 PM 12-04; back-test 4.486 / 449 to 4.482 / 447 for the predictor).
//  3. The rotation is the five and the bench men ranked highest (R40, 12-14: figure times the share of his games he played, playedShare; before, by figure alone), as many as the team's usual rotation (profile.depth, men with 10+ minutes a game, plus cfg.rot). The deep bench (the rest)
//     shares what such men play here (profile.curve's slots past the rotation, times cfg.pot: garbage time and foul trouble), never more than their own figures; the rotation is fitted to what is
//     left of 240, each man held to his cap (minutes-cap.js capOf). A deep man rises into the rotation only when his figure does: when men ahead of him are Out and their minutes
//     reach him; a rotation still short of the team's usual number of men takes the next men on the depth chart (fillRotation, 12-15).
// Each man's why line says which part set his minutes (G62). Pure, no file or environment reads (the page loads this file); tests/minutes_alloc.test.mjs.

import { gateWords } from "./rotation-gate.js"; // the rotation gate's words (R40)
import { idleWords } from "./idle-bench.js"; // the words for a man held out, only with its setting on

const TEAM = 240;

// Set on the first 12 of the 24 scored nights 10-29 to 11-12 (tools/minutes_backtest.mjs with the off-board rule on, 11-27; average miss / 10+ misses, predictor and three-way blend): the first try
// (rot 0, pot 1) 4.592 / 241 and 4.509 / 215; pot 1.6 to 3 brought the 10+ misses to 203-214, rot 1 the average to 4.47-4.51; picked rot 1, pot 2.5, ctx 0.5, ck 6: 4.507 / 203 and 4.490 / 204
// (4.510 / 203 and 4.491 / 203 once nextUp kept to the Out man's own position first).
// k 2 or 8, lean 0 or 2 and ctx 0.3 moved neither by more than 0.01 or two misses; ctx 1 was worse (4.616 / 223); rise 0 (no position rule for a deep man) 4.508 / 204 and 4.491 / 203, kept on as
// Adam asked. See the allocation's note in predictor-core.js for the grade on all 24 nights.
// k: games' weight pulling a bench man's bench mean to his all-games mean (both over games he played since R40, 12-14; k was fitted while DNPs counted as 0 there); rot: men added to the usual rotation size; pot: the deep bench's pot scale;
// rise: 1 for the position rule (rotationOf), 0 for the bench by figure; ctx, ck: contextShift. (zr, weighing a bench man's games sat by recency in benchBase, was never on and was cut 12-04.)
// Refit on all 24 nights with recency on (Adam 2:09 PM 11-27, "let it learn from all the nights"; tools/minutes_backtest.mjs, 11-27; predictor, three-way blend, board): lean 1 to 0.5 took
// 4.588 / 380, 4.503 / 373, 4.539 / 385 to 4.584 / 377, 4.502 / 372, 4.538 / 385 (later 12 nights predictor 4.671 / 181 to 4.665 / 177, blend 4.526 / 167 to 4.524 / 166). Tried and left: lean 0
// (4.580 / 376, 4.500 / 373: it drops the pecking order's lean Adam asked for, 3:00 PM 11-25; the lead's call), lean 2 (4.594 / 384), pot 2 (4.561 / 378 but the blend 374) and pot 2.25 with lean
// 0.5 (4.573 / 376 but the blend 373), zr 1 (4.584 / 382), ctx 0.7 (4.589 / 380); before recency, k 2 or 8, rot 0 or 2, ctx 0.3 or 0.7 and pot 3: none lowered the predictor's and the blend's
// average and 10+ misses together.
// seen: M-16 (Adam 4:29 PM 12-14), an Out man already out in at least this recency-weighted share of a man's games here is already in that man's figure (seenOut); null or 0 for off.
export const ALLOC_PRIOR = Object.freeze({ k: 4, rot: 1, pot: 2.5, rise: 1, ctx: 0.5, ck: 6, seen: 0.5 });

/**
 * M-16 (Adam 4:29 PM 12-14, "build it, check it, ship only if better"): true when tonight's Out man u was also out for most of the games man id's figure is drawn from, so u's absence is already in
 * that figure: profile.away (minutes-predictor.js learnAway) gives the recency-weighted share of id's games here that u did not play (1 when they never played a game together here), and "most"
 * is at least cfg.seen (0.5). Such an Out is neither shifted out of his figure (contextShift) nor split to him again (seenSplit); only an Out new to his recent games is. The one copy of the
 * test. false with the setting off, no table (an old saved profile) or no games here for him. Pure.
 */
export function seenOut(profile, id, u, cfg) {
  return Boolean(cfg?.seen > 0) && (profile.away?.get(id)?.get(u) ?? 0) >= cfg.seen;
}

/**
 * A bench man's own figure (step 1): his bench mean over the bench games he PLAYED, shrunk by cfg.k games toward his all-games mean (pref, also over games played). R40 (Adam 4:05 PM 12-14): a DNP
 * is never a minutes input; a game the coach sat him counts only toward whether he is in the rotation (predictor-role.js roleGroups' oor share). Until R40 each such game entered here as a 0.
 * 0 with no games here. Pure.
 */
export function benchBase(profile, id, cfg) {
  const m = profile.byId.get(id);
  if (!m) return 0;
  const n = m.roleN.b,
    prior = m.pref;
  const own = n > 0 ? m.roleMean.b : prior,
    w = n + cfg.k;
  return w > 0 ? (n * own + cfg.k * prior) / w : prior; // w is 0 only with no games and k 0 (code review 11-27, item 5): never 0 / 0
}

/**
 * His minutes in context (Adam 12:14 PM 11-27): his own figure is a mean over games some teammates missed, so it moves toward his minutes WITH each man on tonight's team (healthy or Out: an Out man's
 * minutes reach him through splitOut, from his level with that man playing). Per teammate u (profile.with, learnWith): (his mean without u - his mean with u) x u's missed share of his games, shrunk by
 * cfg.ck games of u's absence, times the position overlap and cfg.ctx; the sum taken off. 0 with no table or cfg.ctx 0. overlap: predictor-core.js posOverlap. out: tonight's Out men (a Set), when
 * given: an Out man already out in most of his recent games (seenOut, M-16, Adam 4:29 PM 12-14) is skipped, his absence already in the figure. Pure.
 */
export function contextShift(profile, id, team, { pos, overlap, out = null }, cfg) {
  const row = profile.with?.get(id);
  if (!row || !(cfg.ctx > 0)) return 0;
  let shift = 0;
  for (const u of team) {
    const c = u === id ? null : row.get(u);
    if (!c || (out?.has(u) && seenOut(profile, id, u, cfg))) continue;
    const [nW, mW, nA, mA] = c;
    shift -= cfg.ctx * overlap(pos.get(id), pos.get(u)) * (nA / (nW + nA)) * (mA - mW) * (nA / (nA + cfg.ck));
  }
  return shift;
}

/**
 * M-16 (Adam 4:29 PM 12-14) on the Out men's split: each man off the five (five(id) false; a starter's figure is his starter usual, not his recent games) whose figure already holds an Out man's
 * absence (seenOut) gets none of that man's split again, the five's given up part of it included; the minutes withheld are dropped, never handed to anyone else (his teammates' figures hold that
 * absence too, or take their own share as before), and the fit to 240 follows. per: [{ u, share (in healthy's order), five? }] after the five's cut (starterOutShare). Returns { per, extra: Map id ->
 * the split's minutes after it, held: Map id -> { outs: Out ids already in his figure, min: minutes withheld } for his why line and the notes (G62), only for a man the split gave something (code
 * review 12-14: a man with no share has nothing held back worth a word), byOut: Map Out id -> Map id -> minutes withheld, for rule 3's note }. five(id) true: untouched (the five; the caller adds a
 * man whose figure is mostly the R25 prior). Pure.
 */
export function seenSplit(profile, per, healthy, cfg, five = () => false) {
  const extra = new Map(healthy.map((id) => [id, 0])),
    held = new Map(),
    byOut = new Map();
  const seen = (id, u) => !five(id) && seenOut(profile, id, u, cfg);
  const next = per.map((p) => {
    const share = healthy.map((id, i) => {
      if (!seen(id, p.u)) return p.share[i];
      if (!(p.share[i] > 1e-9)) return 0;
      const h = held.get(id) ?? { outs: [], min: 0 };
      h.outs.push(p.u);
      h.min += p.share[i];
      held.set(id, h);
      if (!byOut.has(p.u)) byOut.set(p.u, new Map());
      byOut.get(p.u).set(id, p.share[i]);
      return 0;
    });
    share.forEach((v, i) => extra.set(healthy[i], extra.get(healthy[i]) + v));
    return { ...p, share, ...(p.five ? { five: p.five.map((f, i) => (seen(healthy[i], p.u) ? 0 : f)) } : {}) };
  });
  return { per: next, extra, held, byOut };
}

/**
 * What an absence really frees (the lead's order of 12-15): a team has 240 minutes, so teammates are handed only what the men playing do not already cover, never an Out man's whole minutes on top of a
 * team that is full without them (Andre Drummond, 11-25: base 12.9, +44.4 from teammates out, -31.2 back to 240). covered: the minutes tonight's men have by their own figures (coveredBy). When the
 * shares of all the Out men add to more than the rest of `total`, every share is scaled down to it by one factor, so who gets what part stays the split's; when they add to less they stay whole
 * and the fit to 240 brings the team up as before. per: [{ u, share (in healthy's order), five? }]. Returns { per, extra: Map id -> minutes handed to him, scale (1: nothing taken off) }. Pure.
 */
export function gapShare(per, healthy, covered, total = TEAM) {
  const asked = per.reduce((s, p) => s + p.share.reduce((a, x) => a + x, 0), 0),
    gap = Math.max(0, total - covered),
    scale = asked > gap ? gap / asked : 1;
  const next =
    scale === 1
      ? per
      : per.map((p) => ({
          ...p,
          share: p.share.map((x) => x * scale),
          ...(p.five ? { five: p.five.map((x) => x * scale) } : {}),
        }));
  return { per: next, extra: new Map(healthy.map((id, i) => [id, next.reduce((s, p) => s + p.share[i], 0)])), scale };
}

/**
 * The minutes tonight's men cover by their own figures (gapShare): the five and the rotation men whole, the deep bench only what the allocation gives it. items: each man's own figure, before any Out
 * man's minutes; a: the allocation of those figures (allocate), whose rotation is the one that takes an Out man's minutes (rotationIds) and whose `deep` men share the pot: their whole figures would
 * count minutes they do not get, and leaving them out would hand the same minutes out twice. Pure.
 */
export const coveredBy = (items, a) => items.reduce((s, x) => s + (a.deep.has(x.id) ? (a.fit.get(x.id) ?? 0) : x.min), 0);

/** M-16's why-line words (G62): the Outs already in his figure and the split minutes not added again; "" for none. */
export function seenWords(h) {
  if (!h?.outs.length) return "";
  const n = h.outs.length;
  return `${n} of tonight's Outs already out in most of his recent games, in his figure: not shifted or split to him again${h.min >= 0.05 ? ` (${h.min.toFixed(1)} min held back)` : ""} (M-16)`;
}

// The most the bench gives up alone before the starters share the rest of the cut (Adam 10:19 AM 12-15, his order to test taking part of it from the starters; until then the bench gave it all).
// Set on the odd nights and confirmed on the even ones, this season's 44 nights of boxes, 380 games, with the first-time starter rule (predictor-few.js noStartFive); average miss / 10+ misses,
// odd then even: 0.15 4.665 / 312 and 4.537 / 409, 0.2 4.641 / 318 and 4.524 / 417, 0.25 4.630 / 316 and 4.525 / 410, 0.3 4.632 / 316 and 4.532 / 412, 0.4 4.648 / 321 and 4.539 / 419, the
// bench alone 4.651 / 323 and 4.547 / 423. A fixed share from the starters at every excess (a tenth of the bench's rate) 4.651 / 318 and 4.526 / 421.
export const BENCH_GIVES = 0.25;

/**
 * R23, over 240 (Adam 4:20 PM 12-04; 10:19 AM 12-15): when the men's figures, each held to his cap, add to more than `total`, the excess comes off the bench first (firm(x) false), each bench man
 * in proportion to his figure, up to BENCH_GIVES of the bench's minutes; what is left comes off everyone, the starters (firm) included, in proportion to what each has left. items: [{ id, min }].
 * Returns Map id -> minutes, or null when the team is not over `total` (the caller's proportional fit then runs as before). The one copy: the predictor's fitTo and the board's rule fit
 * (minutes-rules.js fitTeam) both call it. Pure; tests/minutes_alloc.test.mjs.
 */
export function benchFirst(items, capOf, total, firm) {
  const held = items
    .filter((x) => x.min > 0)
    .map((x) => ({ id: x.id, v: Math.min(x.min, capOf(x)), firm: Boolean(firm(x)) }));
  const sum = held.reduce((s, x) => s + x.v, 0),
    excess = sum - total;
  if (!(excess > 1e-9)) return null;
  const bSum = held.filter((x) => !x.firm).reduce((s, x) => s + x.v, 0),
    sSum = sum - bSum;
  const first = Math.min(excess, BENCH_GIVES * bSum), // the bench's own part, then the rest from everyone's remaining minutes
    bench = bSum > 0 ? 1 - first / bSum : 1,
    all = 1 - (excess - first) / (sSum + bSum * bench);
  return new Map(held.map((x) => [x.id, x.v * (x.firm ? 1 : bench) * all]));
}

/** Fits the free men to `total`: scale in proportion; a man who would pass his cap stays at it and the rest take the remainder. firm(x): a starter, for R23's over-240 rule (benchFirst); none: proportional both ways. Map id -> minutes. Pure. */
export function fitTo(items, capOf, total = TEAM, firm = null) {
  const over = firm ? benchFirst(items, capOf, total, firm) : null;
  if (over) return over;
  const fixed = new Map();
  let free = items.filter((x) => x.min > 0);
  for (let guard = 0; guard < 20 && free.length; guard++) {
    const left = total - [...fixed.values()].reduce((s, x) => s + x, 0);
    const tot = free.reduce((s, x) => s + x.min, 0);
    const over = free.filter((x) => (x.min / tot) * left > capOf(x));
    if (!over.length) {
      for (const x of free) fixed.set(x.id, (x.min / tot) * left);
      break;
    }
    for (const x of over) fixed.set(x.id, capOf(x));
    free = free.filter((x) => !over.includes(x));
  }
  return fixed;
}

/**
 * Step 3: { fit: Map id -> minutes, deep: Set of deep-bench ids, size (the rotation tonight), pot (the deep bench's minutes) }. items: [{ id, min (his figure with his share of the Out men), cap }];
 * five: tonight's five (always in the rotation). A profile without the team curve (an old saved one) gets the plain fit to 240 and no deep bench. Pure.
 */
export function allocate(items, profile, cfg, five, capOf, ctx = null, firm = null) {
  if (!Array.isArray(profile.curve))
    return { fit: fitTo(items, capOf, TEAM, firm), deep: new Set(), size: items.length, pot: 0, rose: new Map() };
  const rested = restedMen(items, profile, five, ctx),
    { rot, rose, pulled, filled } = rotationOf(withoutRested(items, rested), five, rotationSize(items, profile, cfg, five), ctx, profile),
    inRot = new Set(rot.map((x) => x.id));
  // the men the rotation gate failed (R40), for their why lines (G62): their gate call, the deep and the pulled alike
  const gated = new Map(
    items
      .filter((x) => !passesGate(profile, x.id, five, ctx?.free ?? null))
      .map((x) => [x.id, profile.byId.get(x.id).gate]),
  );
  // the pot holds the deep men's whole figures (tried 11-27: keeping what reaches a deep man from tonight's Out men whole, outside the pot, was 4.507 / 203 to 4.511 / 204 on the first 12 nights)
  // the pot is the curve's slots past tonight's rotation as built (rot.length: the five and the usual men can pass `size` when a deep man starts), never past `size` (code review 11-27, item 2),
  // a rotation the gate made shorter is filled back to `size` (fillRotation, 12-15), so the pot starts past the men this team plays; one with too few men to fill it reads the pot from its own end
  const deep = items.filter((x) => !inRot.has(x.id)),
    want = deep.reduce((s, x) => s + x.min, 0);
  const pot = cfg.pot * profile.curve.slice(rot.length, rot.length + deep.length).reduce((s, x) => s + (x || 0), 0);
  const scale = want > pot && want > 0 ? pot / want : 1;
  // a rested man's part of the pot is nobody else's on the deep bench: it stays in what is left for the rotation
  const fit = new Map(deep.map((x) => [x.id, rested.has(x.id) ? 0 : Math.min(capOf(x), x.min * scale)]));
  const left = TEAM - [...fit.values()].reduce((s, x) => s + x, 0);
  for (const [id, v] of fitTo(rot, capOf, left, firm)) fit.set(id, v);
  return { fit, deep: new Set(deep.map((x) => x.id)), size: rot.length, pot: Math.min(pot, want), rose, pulled, filled, gated, sat: ctx?.sat, ...(rested.size ? { rested } : {}) };
}

/**
 * The men held out tonight (idle-bench.js, only with its setting on: ctx.idle, Map id -> { n, idle }): all of them while as many other healthy men of the rotation (passesGate, and not sat last game) as this
 * coach usually plays 10 or more minutes (profile.depth) are there; with fewer, nobody, and the next man plays as before. Returns a Map, empty with the setting off. Pure.
 */
function restedMen(items, profile, five, ctx) {
  const held = new Map(items.filter((x) => ctx?.idle?.has(x.id) && !ctx.his?.has(x.id)).map((x) => [x.id, ctx.idle.get(x.id)]));
  if (!held.size) return held;
  const there = (x) => !held.has(x.id) && !ctx.his?.has(x.id) && ownOf(x) > 0 && (five.has(x.id) || (!ctx.sat?.has(x.id) && passesGate(profile, x.id, five, ctx.free ?? null)));
  return items.filter(there).length >= Math.round(profile.depth) ? held : new Map();
}

const withoutRested = (items, rested) => (rested.size ? items.filter((x) => !rested.has(x.id)) : items);

const rotationSize = (items, profile, cfg, five) =>
  Math.max(items.filter((x) => five.has(x.id)).length, Math.min(items.length, Math.round(profile.depth + cfg.rot)));

/**
 * R22, who takes an Out man's minutes (Adam 4:20 PM 12-04): the ids of tonight's rotation as step 3 builds it (rotationOf), read on the men's own figures before any Out man's minutes reach them,
 * so the deep bench takes none. null when the allocation has no team curve (an old saved profile): every healthy man then. Pure.
 */
export function rotationIds(items, profile, cfg, five, ctx = null) {
  if (!Array.isArray(profile.curve)) return null;
  const size = rotationSize(items, profile, cfg, five);
  return new Set(rotationOf(withoutRested(items, restedMen(items, profile, five, ctx)), five, size, ctx, profile).rot.map((x) => x.id));
}

const byMin = (xs) => [...xs].sort((a, b) => b.min - a.min || (a.id < b.id ? -1 : 1));

/**
 * R40 (Adam 4:05 PM 12-14; the lead's brief): the share of his games here he played, the games the coach sat him (`benched`) counting against it; 1 with none. A DNP is never a minutes input, so
 * a man's figure is his played-only mean; this share is where his DNPs count: in the call whether he is in the rotation (rotationOf's ranking key), never in his minutes. Each game weighs as his
 * figure weighs it (wGames, wBenched: profileFromGames' recency weights; the lead's ask of 12-14, after M-16: an early-season DNP must fade as his old games do, so a man who plays every night now
 * ranks as one); a carried man (his games for another team, the games sat here added as counts: predictor-carry.js) and an old saved profile without the weights keep the plain counts. Pure.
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
 * The rotation gate on a man (R40; the lead's brief of 12-14, Dailyn Swain at 11.6 with DNPs in 8 of his last 15): the depth build's own test (rotation-gate.js) on his last available games
 * here, profileFromGames' `gate`: false when he fails it, so he is never in the usual rotation and rises for an Out man only when no bench man at that Out's position passes (rotationOf). true
 * (he passes or may pass) for a man in the five, an R25 man (free: few games here, predictor-few.js fewGames; his path is as before), a carried man (his games were for another team), a man
 * with too few games to judge (rotation null) and an old saved profile without the gate. Pure.
 */
export function passesGate(profile, id, five = new Set(), free = null) {
  if (five.has(id) || free?.has(id)) return true;
  const m = profile?.byId?.get(id);
  return !(m && !m.carried && m.gate?.rotation === false);
}

/**
 * The men the coach sat, healthy, in the team's last game (Adam 6:11 PM 12-15: Jase Richardson, ORL, at 14.8 and 14.1 on nights he sat again): profile.last.sat, less those on tonight's injury report
 * (listed), those Adam marked Bench or Bench+ tonight (marked) and those he dragged up on the chart (order: predictor-chart.js chartOrder's): his own calls beat this rule. Off the five such a man is behind
 * the men who played it: out of the usual rotation, in it only for an Out man who did play it or once every other healthy man with minutes is in (rotationOf). His figure is untouched (R40). An old saved
 * profile holds none.
 * Plain bench men only: one healthy night off says nothing of a Bench+ man's place or a usual starter's (Jaylon Tyson, CLE, 12-15: 29, 25, 31, 28, 24 and 29, one sit, and the rule had him at 4.8). The
 * Bench+ answer is the profile's bench_plus, the field the role input reads (predictor-role.js roleGroups), and the usual five the profile's, so his role words and this rule are one answer.
 * What his drags say: an `up` pair [a, b] is a man he dragged, a, standing over b; a `down` pair [a, b] is a man he dragged, b, standing under a, and says nothing of a, whom he did not move. A man he
 * dragged down his column still stands over whoever is below him, so he has `up` pairs too: chartOrder names him in `lowered`, and he is never taken for one dragged up. Pure.
 */
export const satBehind = (profile, { listed = null, marked = null, order = null } = {}) => {
  const lowered = new Set(order?.lowered ?? []),
    raised = new Set((order?.up ?? []).map(([over]) => over).filter((id) => !lowered.has(id))),
    regular = (id) => profile.byId?.get(id)?.bench_plus === true || Boolean(profile.usual?.has(id));
  return new Set((profile?.last?.sat ?? []).filter((id) => !listed?.has(id) && !marked?.has(id) && !raised.has(id) && !regular(id)));
};

/** Men ranked for the rotation (R40): by figure times playedShare, highest first; the figure itself stays the minutes he gets. */
const byRank = (xs, profile) => {
  const key = (x) => x.min * playedShare(profile, x.id);
  return [...xs].sort((a, b) => key(b) - key(a) || b.min - a.min || (a.id < b.id ? -1 : 1));
};

/**
 * Tonight's rotation (step 3): { rot: items, rose: Map riser id -> the Out man whose place he took }. With no ctx: the five, then the bench by rank, `size` men. With ctx ({ outs: [{ id, own }], pos,
 * overlap }): the team's usual rotation is the `size` men with the highest own ranks (items' `own`, the Out men's included); tonight's is the five and the healthy usual men, and each Out usual man's
 * place goes to the healthy deep man at his position (overlap 0.5 or more) who is next in (nextMen), at most `size` men (a deep man rises only when a man ahead of him at his position is Out).
 * Rank (R40): figure times the share of his games he played (byRank), so a man who plays every game outranks one with a higher played mean who sits most games.
 * The gate (passesGate; R40, the lead's brief of 12-14): a bench man who fails the depth build's rotation test is in neither the usual rotation nor tonight's, and takes an Out man's place
 * only when no healthy bench man at that Out's position (the predictor's own positions, overlap 0.5 or more; never DraftKings', Adam 11-17) passes it and nobody else
 * outside the rotation does either (12-15: a man who barely plays was taken over one who passes it); then the next of them in rises, named in `pulled` (riser id -> the Out man). ctx.free: the R25 men, who keep the path as before. A rotation still short of `size` is then filled from the depth chart (fillRotation), the men added
 * in `filled` (a Set of ids). Pure.
 */
function rotationOf(everyone, five, size, ctx, profile = null) {
  // a man off the five whom Adam put out of the rotation himself (ctx.his) is in none of it, whatever the gate says: his own call is never overridden. One the depth build put out is not among them
  const items = everyone.filter((x) => five.has(x.id) || !ctx?.his?.has(x.id)),
    rose = new Map(),
    pulled = new Map(),
    ok = (id) => passesGate(profile, id, five, ctx?.free ?? null),
    sat = (id) => !five.has(id) && Boolean(ctx?.sat?.has(id));
  if (!ctx)
    return {
      rot: [
        ...byMin(items.filter((x) => five.has(x.id))),
        ...byRank(items.filter((x) => !five.has(x.id) && ok(x.id)), profile),
      ].slice(0, size),
      rose,
      pulled,
    };
  const all = [
    ...items.map((x) => ({ id: x.id, min: x.own ?? x.min })),
    ...ctx.outs.map((o) => ({ id: o.id, min: o.own, out: true })),
  ];
  const usual = byRank(
      all.filter((x) => ok(x.id) && (x.out || !sat(x.id))),
      profile,
    ).slice(0, size),
    usualIds = new Set(usual.map((x) => x.id));
  const rot = byMin(items.filter((x) => five.has(x.id) || usualIds.has(x.id))),
    inRot = new Set(rot.map((x) => x.id));
  for (const u of usual.filter((x) => x.out)) {
    if (rot.length >= size) break;
    // a man the coach sat behind this Out man's absence already takes no place for it: only an Out man who played the team's last game opens one for him
    const atPos = (x) => !five.has(x.id) && (!sat(x.id) || ctx.playedLast?.has(u.id)) && ctx.overlap(ctx.pos.get(u.id), ctx.pos.get(x.id)) >= 0.5,
      open = items.filter((x) => !inRot.has(x.id) && !five.has(x.id) && ownOf(x) > 0),
      passers = open.filter((x) => ok(x.id)),
      noneLeft = !items.some((x) => atPos(x) && ok(x.id)); // no bench man at his position passes, in the rotation or not
    // a man who fails the gate is taken only when nobody outside the rotation passes it: a passing man at another position is the next man in instead (fillRotation)
    const pick = nextMen((passers.length ? passers : noneLeft ? open : []).filter(atPos), ctx.order ?? null, ok, profile)[0];
    if (pick) {
      rot.push(pick);
      inRot.add(pick.id);
      rose.set(pick.id, u.id);
      if (!ok(pick.id)) pulled.set(pick.id, u.id);
    }
  }
  const on = rot.filter((x) => five.has(x.id) || (x.own ?? x.min) > 0), // a bench man with no minutes of his own holds no place in it
    filled = fillRotation(on, items, size, ctx.order ?? null, ok, profile, sat);
  return { rot: [...on, ...filled], rose, pulled, filled: new Set(filled.map((x) => x.id)) };
}

const ownOf = (x) => x.own ?? x.min; // a man's own figure, before any Out man's minutes

/**
 * Who is next in, the one order for a short rotation and for an Out man's place (12-15). open: items outside the rotation. The men who pass the rotation gate first, then those who fail it, each
 * group by the gate's own recency-weighted mean, in which a game the coach sat him is a 0 (R40 allows it: it only says who is in the rotation), the chart's order only between equals: on 12-14 the
 * chart had Isaac Jones (0.4 a game) over Tolu Smith, who had just played 21 and 24 (DET), and Jahmai Mashack over Javon Small, who plays every night (MEM). A man with no games for the gate to read
 * goes by his own figure; one the chart does not hold is after those it does, by rank, when all else is equal. Adam's own drags stand over all of it (byDrags). order: predictor-chart.js chartOrder's, or null. Returns the items in order. Pure.
 */
function nextMen(open, order, ok, profile, sat = () => false) {
  const ids = order?.ids ?? [],
    place = new Map(ids.map((id, i) => [id, i])),
    at = (id) => place.get(id) ?? ids.length,
    itemOf = new Map(open.map((x) => [x.id, x])),
    mean = (id) => {
      const g = profile?.byId?.get(id)?.gate;
      return g?.n > 0 ? g.mean : ownOf(itemOf.get(id));
    };
  const ranked = byRank(
    open.map((x) => ({ id: x.id, min: ownOf(x) })),
    profile,
  )
    .map((x) => x.id)
    .sort((a, b) => Number(sat(a)) - Number(sat(b)) || Number(ok(b)) - Number(ok(a)) || mean(b) - mean(a) || at(a) - at(b));
  return byDrags(ranked, order).map((id) => itemOf.get(id));
}

/**
 * The order with Adam's drags on the chart kept (R24: his moves on it are standing): a man he dragged goes in right before the first man he put him over, and waits for the men he put him under.
 * ids: the order; up, down: chartOrder's pairs [over, under] with the dragged man first (up) or second (down). Drags that contradict each other (each man to go before the other, straight or round a
 * ring) leave the order as it was given. Pure.
 */
function byDrags(ids, order) {
  const left = [...ids],
    out = [],
    over = (pairs, id) => left.find((y) => (pairs ?? []).some(([a, b]) => b === id && a === y));
  // who goes in when `id` is up: a man dragged over him; null when he was dragged under a man still to come (he waits), unless he is himself being put in over someone (sent)
  // also null when the way to him comes back to a man already on it (passed): those drags contradict each other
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
    if (!id) return [...ids]; // everyone left waits for someone: a contradiction
    out.push(...left.splice(left.indexOf(id), 1));
  }
  return out;
}

/**
 * The next men in (the lead's order of 12-15): a coach still plays his usual number of men when some are Out, so a rotation the gate and the Outs left short of `size` (the men this team plays, from
 * its own boxes: rotationSize) is filled with the healthy men outside it who have minutes of their own, in nextMen's order, until `size` men with minutes are in. Left short, BOS's 30.9 uncovered
 * minutes of 12-14 went to three men, and the empty places' minutes were given to the deep bench as its pot (NYK 51.8 on 11-25). Adam's Out and out-of-rotation marks hold: such a man is Out here,
 * never among the items. Returns the items. Pure.
 */
function fillRotation(rot, items, size, order, ok, profile, sat) {
  const inRot = new Set(rot.map((x) => x.id)),
    short = size - rot.filter((x) => ownOf(x) > 0).length;
  if (short <= 0) return [];
  return nextMen(
    items.filter((x) => !inRot.has(x.id) && ownOf(x) > 0),
    order,
    ok,
    profile,
    sat,
  ).slice(0, short);
}

/** A deep man's why-line words (G62), or a deep man risen into the rotation for an Out man at his position; "" for a usual rotation man. */
export function allocWords(id, a) {
  if (a.rested?.has(id)) return idleWords(a.rested.get(id));
  const g = a.gated?.get(id),
    gate = `${a.sat?.has(id) ? "sat the last game healthy, behind the men who played, " : ""}${g ? `${gateWords(g)}, ` : ""}`;
  if (a.pulled?.has(id))
    return `${gate}pulled into tonight's ${a.size}-man rotation in place of a man out at his position: no bench man there passes the rotation test`;
  if (a.rose?.has(id)) return `${a.sat?.has(id) ? "sat the last game healthy, " : ""}in tonight's ${a.size}-man rotation in place of a man out at his position`;
  if (a.filled?.has(id)) return `${gate}next man into tonight's ${a.size}-man rotation, filled to the number of men this team plays`;
  if (!a.deep.has(id)) return "";
  return `${gate}deep bench (outside tonight's ${a.size}-man rotation): shares the ${a.pot.toFixed(1)} minutes this team's deep bench plays`;
}
