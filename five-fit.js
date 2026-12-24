// Which arrangement of the five fits best, the five judged together (Adam 1:45 and 1:47 PM 12-15: "there's 5 starters and 5 positons so it shouldn't be that hard to figure this out"; an alert is the
// exception). The one placement: the depth chart, the Console and the Minutes page all seat the five with it (depth-cols.js balanceFive, console-tier.js seatsOf); a seat never sets a man's minutes.
// Two voices say where a man plays: Basketball-Reference's (his share of minutes at each position from its play-by-play, counting less the fewer his minutes, else its listed position) and ESPN's depth chart's
// (every list he is on, the higher his place there the more). Neither is trusted alone: the play-by-play guesses positions from who was on the floor, so it had Julius Randle at SF for a third of his
// minutes and Danny Wolf, a big, at SG. Never DraftKings' positions.
// Each man at each position costs: how little he plays there, plus how far it is from his place in the size order (his average position, PG to C). The cheapest five wins, but two
// things come before the cost: a big never takes a guard's spot while a smaller man is in a forward's or the center's, and no man stands two spots from anywhere he plays when another five avoids it. Pure
// ES module, in the browser too.

export const POSITIONS = ["PG", "SG", "SF", "PF", "C"];

/** What each step away from his place in the size order costs (squared), against 1 for a position he never plays. Set on the 250 fives of 11-17 to 12-16: from 0.31 a guard runs the point ahead of a
 *  bigger man who has hardly played there (VJ Edgecombe, not Caldwell-Pope, 11-18); from 0.38 size outweighs where Dallas's Aldama (SF) and Washington (PF) play (Adam 8:09 PM 12-14). */
export const SIZE = 0.35;
/** Two arrangements within this much of each other fit about equally well. */
export const CLOSE = 0.06;
/** Between two such arrangements ESPN's depth chart decides when its places for the men where they would stand differ by this much in all; under it, a true toss-up. */
export const ESPN_APART = 2;
/** The play-by-play's weight against ESPN's 1 is minutes / (minutes + THIN_MIN): half at this many. Its guess is unsteady: on 12-16 it rewrote most of Brooklyn's rows with not a minute played since (Danny
 *  Wolf, 477 minutes, from all at C to two thirds at SG). A working value, set on the fives of 11-17 to 12-16 (200, 350 and 500 all put Gui Santos at SF and Yaxel Lendeborg at PF, 100 does not; 350 and up
 *  leave Portland 12-15 a near tie of five ways with Toumani Camara at SG). */
export const THIN_MIN = 200;
/** Two fives ESPN cannot separate, with another man at PG: the one who passes this much more (assists a minute) runs the point, and it is no toss-up (Donovan Mitchell, not Sam Merrill, 12-01). */
export const PASSER = 1.25;
/** The place on ESPN's list of a man it does not list at a position: behind everyone. */
export const UNLISTED = 99;
/** A big has this much of him or more at PF and C, and less than BIG_GUARD of him at the guard spots. */
export const BIG_INSIDE = 0.5;
export const BIG_GUARD = 0.1;
/** This much of him at a position says he plays there, and a spot FAR_SPOTS or more from all of those is far from his. */
export const PLAYS = 0.05;
export const FAR_SPOTS = 2;

const known = (p) => POSITIONS.includes(p);
/** { P: n } made to add to 1 as [PG, SG, SF, PF, C]; null with nothing in it. */
function portions(by) {
  const at = POSITIONS.map((p) => (Number.isFinite(by?.[p]) && by[p] > 0 ? by[p] : 0)),
    sum = at.reduce((s, x) => s + x, 0);
  return sum > 0 ? at.map((x) => x / sum) : null;
}

/**
 * One man's facts from his entry in the chart's votes (pos-consensus.js teamConsensus byKey): { at: [his portion at PG, SG, SF, PF, C] or null (no source places him), places: { P: ESPN's place on that list,
 * 0 the top }, pass (his assists a minute, or null) }. vote.minutes: the minutes behind the play-by-play's shares (none given: an input made before they were kept, whole weight). Pure.
 */
export function factsOf(vote) {
  const { espn, bbr } = vote?.votes ?? {},
    places = Object.fromEntries(
      Object.entries(vote?.src ?? {})
        .filter(([p, r]) => known(p) && Number.isInteger(r?.espn))
        .map(([p, r]) => [p, r.espn]),
    );
  const lists = Object.fromEntries(Object.entries(places).map(([p, n]) => [p, 1 / (1 + n)]));
  const shares = portions(vote?.shares),
    mp = vote?.minutes,
    voices = [
      { v: shares ?? portions({ [bbr]: 1 }), w: shares && Number.isFinite(mp) ? mp / (mp + THIN_MIN) : 1 },
      { v: portions(lists) ?? portions({ [espn]: 1 }), w: 1 },
    ].filter((x) => x.v && x.w > 0),
    all = voices.reduce((s, x) => s + x.w, 0);
  return {
    at: voices.length ? POSITIONS.map((_, i) => voices.reduce((s, x) => s + x.w * x.v[i], 0) / all) : null,
    places,
    pass: Number.isFinite(vote?.pass) ? vote.pass : null,
  };
}

/** Facts from a plain list of the positions he plays, his own first (an input with no votes: the replays, a man only his chart column places). Pure. */
export function factsFromList(list, back = 0) {
  const own = (list ?? []).filter(known),
    places = Object.fromEntries(own.map((p, i) => [p, i + back]));
  return { at: portions(Object.fromEntries(own.map((p, i) => [p, 1 / (1 + i)]))), places };
}

/** His place in the size order: the average of where he plays, 0 PG to 4 C. */
const sizeOf = (at) => at.reduce((s, x, i) => s + x * i, 0);
/** A big: half or more of him at PF and C, and next to nothing at the guard spots (Julius Randle, not a wing like Boston's Jordan Walsh, whom one list calls a PF and the other an SG). Pure. */
export const isBig = (f) => f.at !== null && f.at[3] + f.at[4] >= BIG_INSIDE && f.at[0] + f.at[1] < BIG_GUARD;
/** Whether position number `p` is two or more spots from anywhere he plays (PLAYS of him or more): Donovan Mitchell at PF. Pure. */
const isFar = (f, p) => f.at !== null && f.at.every((x, i) => x < PLAYS || Math.abs(i - p) >= FAR_SPOTS);

/** His cost at position number `p` (the header's rule); a man no source places costs the same everywhere, so he takes the spot the others leave. Pure. */
export const fitCost = (f, p) => (f.at ? 1 - Math.sqrt(f.at[p]) + SIZE * (p - sizeOf(f.at)) ** 2 : 1);

/** Whether a big is at PG or SG while a man who is not one is at SF, PF or C. */
const upsideDown = (men, pick) =>
  pick.some((p, i) => p < 2 && isBig(men[i])) && pick.some((p, i) => p > 1 && men[i].at !== null && !isBig(men[i]));

/** Every way to give `n` men one free position each (position numbers); with more men than positions a position may be used twice. */
function arrangements(n, free, again = n > free.length) {
  if (n === 0) return [[]];
  return free.flatMap((p) =>
    arrangements(n - 1, again ? free : free.filter((q) => q !== p), again).map((rest) => [p, ...rest]),
  );
}

/**
 * The best arrangement of `men` ([facts]) over the `free` positions: { pick: [position per man], other: [position per man] when a second one is as good (a true toss-up), else null }. Among the arrangements
 * within CLOSE of the cheapest ESPN's places decide when they are ESPN_APART or more better than the cheapest's; when they do not, the clearly better passer runs the point (PASSER). Pure.
 */
export function bestFive(men, free) {
  const tried = arrangements(
    men.length,
    free.map((p) => POSITIONS.indexOf(p)),
  ).map((pick) => ({
    pick,
    wrong: (upsideDown(men, pick) ? 1 : 0) + pick.filter((p, i) => isFar(men[i], p)).length,
    cost: Math.round(pick.reduce((s, p, i) => s + fitCost(men[i], p), 0) * 1e6) / 1e6,
    rank: pick.reduce((s, p, i) => s + (men[i].places[POSITIONS[p]] ?? UNLISTED), 0),
  }));
  tried.sort((a, b) => a.wrong - b.wrong || a.cost - b.cost || a.rank - b.rank);
  const close = tried.filter((x) => x.wrong === tried[0].wrong && x.cost - tried[0].cost < CLOSE),
    espn = close.reduce((a, b) => (b.rank < a.rank ? b : a)),
    fit = tried[0].rank - espn.rank >= ESPN_APART ? espn : tried[0],
    even = close.filter((x) => x.rank - fit.rank < ESPN_APART),
    passAt = (x) => men[x.pick.indexOf(0)]?.pass ?? null,
    runs = (x, y) => passAt(x) !== null && passAt(y) !== null && passAt(x) > 0 && passAt(x) >= PASSER * passAt(y),
    best = even.reduce((a, x) => (runs(x, a) ? x : a), fit),
    other = even.find((x) => x !== best && !runs(best, x)) ?? null;
  const named = (x) => x.pick.map((p) => POSITIONS[p]);
  return { pick: named(best), other: other ? named(other) : null };
}

/**
 * The starters the app is truly unsure of: [{ key, to, why, or? }], why "none" (no source gives him a position) or "tie" (another arrangement fits about as well and has him at `or`). men: [{ key, facts }] he
 * has not placed himself; `pick` and `other` from bestFive. A team with a "none" man names him alone. Pure.
 */
export function unsureOf(men, { pick, other }) {
  const none = men
    .map(({ key, facts }, i) => ({ key, to: pick[i], why: "none", at: facts.at }))
    .filter((u) => u.at === null);
  if (none.length) return none.map(({ key, to, why }) => ({ key, to, why }));
  if (!other) return [];
  return men.map(({ key }, i) => ({ key, to: pick[i], why: "tie", or: other[i] })).filter((u) => u.to !== u.or);
}

/**
 * His drag to the top of a column, made to stand at the top: it goes above the first of tonight's men the standing chart holds there (standing: depth-cols.js tonightCols of the chart before the five are spread
 * over the positions), not above the man shown next. The display may have that first man in another column, and he would then stand over the man dragged and take his start. Any other move is returned as it
 * is. Pure.
 */
export function anchorTop(move, standing) {
  if (!move || move.after !== null) return move;
  return { ...move, before: (standing?.[move.pos] ?? []).find((k) => k !== move.key) ?? null };
}

const and = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** The Problems block's one line for a team, or null with nobody unsure: what the app did and how he settles it. team: its name; unsure: unsureOf's; nameOf(key); readOnly: the public site. Pure. */
export function unsureLine(team, unsure, nameOf, { readOnly = false } = {}) {
  if (!unsure?.length) return null;
  const ties = unsure.filter((u) => u.why === "tie"),
    said = unsure
      .filter((u) => u.why === "none")
      .map((u) => `no source gives ${nameOf(u.key)} a position, so he is shown at ${u.to}, the spot left open`);
  if (ties.length)
    said.push(
      `${and(ties.map((u) => `${nameOf(u.key)} at ${u.to}`))} could be ${ties.length === 2 ? "swapped" : "rearranged"}, both ways fit about equally well`,
    );
  return `${team}: ${said.join("; ")}. Drag ${unsure.length === 1 ? "him" : "one of them"} on the Console's depth chart${readOnly ? " in the app" : ""} to settle it; dropping him in place confirms it.`;
}
