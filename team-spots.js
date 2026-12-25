// The five spots of a game, 48 minutes each, and who stands at them tonight: a man's spots are where he has really played this season, a starter stands where tonight's five needs him, and minutes over 48 at one
// spot slide to a spot that is short of them. Nothing here changes how much a man plays, only where. Pure, no file or environment reads (the page loads this file); tests/team_minutes.test.mjs.

export const SPOTS = Object.freeze(["PG", "SG", "SF", "PF", "C"]);
/** The minutes there are at one spot: a game's length. */
export const SPOT_MIN = 48;
/** How far two positions meet: the same, next to each other or one unknown, else. Used only to say which of tonight's five stands at which spot. */
export const OVERLAP = Object.freeze({ same: 1, next: 0.5, far: 0.15 });
/** Under this many minutes a spot is neither short nor over: rounding of the sums, never a basketball figure. */
export const EPS = 1e-6;

/** A man plays a spot when this part of his season's minutes was there. A wing with a few minutes at the four is no big man (Adam 12-21): each spot's 48 minutes go only to the men who play it. */
export const PLAYS_SPOT = 0.1;
export const nextTo = (a, b) => Math.abs(SPOTS.indexOf(a) - SPOTS.indexOf(b)) === 1;
const sumOf = (xs) => xs.reduce((s, v) => s + v, 0);

const BIG_SPOTS = ["PF", "C"];
/** Whether a man plays a spot for a real part of his time, or stands there tonight. */
const isAt = (m, s) => (m.plays?.[s] ?? 0) >= PLAYS_SPOT - EPS || (m.at?.[s] ?? 0) >= PLAYS_SPOT;

/**
 * Whether one man is a big and the other is not, so that minutes never pass between them: the spots they mostly fill tonight are one at forward or centre and one below it, not next to each other, and they have no spot in common. A small forward
 * and a power forward always can, and so can any two men who share a spot. men: { plays, at }. Pure.
 */
export function bigAndSmall(a, b) {
  const [his, theirs] = [a, b].map((m) => mainSpot(m.at ?? m.plays));
  return (
    BIG_SPOTS.includes(his) !== BIG_SPOTS.includes(theirs) &&
    !nextTo(his, theirs) &&
    !SPOTS.some((s) => isAt(a, s) && isAt(b, s))
  );
}
/** The same, of a man and a spot. Pure. */
export const wrongSize = (m, spot) => bigAndSmall(m, { plays: { [spot]: 1 } });

/** How far two positions meet (OVERLAP). Pure. */
export function posOverlap(a, b) {
  if (!a || !b) return OVERLAP.next;
  if (a === b) return OVERLAP.same;
  return SPOTS.includes(a) && SPOTS.includes(b) && nextTo(a, b) ? OVERLAP.next : OVERLAP.far;
}

/**
 * Where a man plays: { shares: { spot: part of his minutes }, from }. shares: the season's play-by-play ones, or null; pos: his one listed position. from: "games" (the play-by-play), "chart" (the position alone)
 * or "none" (neither is known: every spot alike). Pure.
 */
export function playsOf(shares, pos = null) {
  const some = SPOTS.filter((s) => Number.isFinite(shares?.[s]) && shares[s] > 0),
    total = sumOf(some.map((s) => shares[s])),
    has = some.filter((s) => shares[s] / total >= PLAYS_SPOT - EPS),
    all = sumOf(has.map((s) => shares[s]));
  if (all > 0) return { shares: Object.fromEntries(has.map((s) => [s, shares[s] / all])), from: "games" };
  if (SPOTS.includes(pos)) return { shares: { [pos]: 1 }, from: "chart" };
  return { shares: Object.fromEntries(SPOTS.map((s) => [s, 1 / SPOTS.length])), from: "none" };
}

/** The spot he plays most. Pure. */
export const mainSpot = (shares) =>
  SPOTS.reduce((best, s) => ((shares[s] ?? 0) > (shares[best] ?? 0) ? s : best), SPOTS[0]);

/** Which spot each of tonight's five stands at: the arrangement that keeps them closest to where they have played, no two at one spot. plays: Map id -> shares. Map id -> spot. Pure. */
export function spotsTonight(five, plays) {
  const ids = [...five].sort(),
    fit = (id, spot) => sumOf(SPOTS.map((s) => (plays.get(id)[s] ?? 0) * posOverlap(s, spot)));
  if (ids.length > SPOTS.length) return new Map(ids.map((id) => [id, mainSpot(plays.get(id))]));
  let best = { v: -1, at: [] };
  const place = (i, v, at) => {
    if (i === ids.length) {
      if (v > best.v + EPS) best = { v, at };
      return;
    }
    for (const s of SPOTS) if (!at.includes(s)) place(i + 1, v + fit(ids[i], s), [...at, s]);
  };
  place(0, 0, []);
  return new Map(ids.map((id, i) => [id, best.at[i]]));
}

/** Where a man claims his minutes: a starter whose spot tonight is not the one he plays most claims all of them there and leaves the old one open; anyone else claims them where he has played. Pure. */
export const claimsAt = (shares, tonight = null) =>
  tonight && tonight !== mainSpot(shares) ? { [tonight]: 1 } : shares;

/** The minutes standing at each spot. x: Map id -> { spot: minutes }. Pure. */
export const loadsOf = (x) => Object.fromEntries(SPOTS.map((s) => [s, sumOf([...x.values()].map((at) => at[s] ?? 0))]));

/** Whether a man may stand at a spot: one he plays; with `near`, one next to the spot he mostly plays too: a small forward who sees a few minutes at the four is no centre; `near` "far": two away at most, for a team with nobody closer. Pure. */
export function mayStand(m, spot, near) {
  const his = (s) => (m.plays[s] ?? 0) > 0 || (m.at[s] ?? 0) > 0;
  const away = Math.abs(SPOTS.indexOf(mainSpot(m.plays)) - SPOTS.indexOf(spot));
  return his(spot) || (near && away <= (near === "far" ? STAND_FAR : 1));
}
/** How many spots from the one he mostly plays a man may stand for a team with nobody closer: two, so a team plays small or big, and never a guard at centre. */
export const STAND_FAR = 2;

/** The shortest way from one spot to one that `isEnd` accepts, each step between neighbours and only where men can make it. Array of spots, or null. Pure. */
export function wayTo(men, x, from, isEnd, near) {
  const seen = new Map([[from, null]]),
    queue = [from];
  while (queue.length) {
    const s = queue.shift();
    if (s !== from && isEnd(s)) {
      const way = [];
      for (let at = s; at !== null; at = seen.get(at)) way.unshift(at);
      return way;
    }
    for (const t of SPOTS)
      if (nextTo(s, t) && !seen.has(t) && movable(men, x, s, t, near) > EPS) {
        seen.set(t, s);
        queue.push(t);
      }
  }
  return null;
}

/** The minutes at one spot whose men could play them at the other. */
const movable = (men, x, s, t, near) =>
  sumOf(men.filter((m) => mayStand(m, t, near)).map((m) => x.get(m.id)?.[s] ?? 0));

/** Moves up to `minutes` along a way (wayTo's), the men who play the next spot most going first. x is changed in place; returns what moved. */
export function moveAlong(men, x, way, minutes, near) {
  const steps = way.slice(1).map((t, i) => [way[i], t]),
    amount = Math.min(minutes, ...steps.map(([s, t]) => movable(men, x, s, t, near)));
  for (const [s, t] of steps) {
    let left = amount;
    for (const m of men.filter((o) => mayStand(o, t, near)).sort((a, b) => (b.plays[t] ?? 0) - (a.plays[t] ?? 0))) {
      const at = x.get(m.id),
        v = Math.min(left, at?.[s] ?? 0);
      if (!(v > 0)) continue;
      at[s] -= v;
      at[t] = (at[t] ?? 0) + v;
      left -= v;
    }
  }
  return amount;
}

/** Slides minutes from the spots over 48 to the spots under it, nobody's total changed: x is changed in place. near: a man may also go to a spot next to his. */
export function slide(men, x, near = false) {
  for (;;) {
    const load = loadsOf(x),
      short = (s) => load[s] < SPOT_MIN - EPS,
      over = SPOTS.filter((s) => load[s] > SPOT_MIN + EPS),
      way = over.map((s) => wayTo(men, x, s, short, near)).find(Boolean);
    if (!way) return;
    const moved = moveAlong(men, x, way, Math.min(load[way[0]] - SPOT_MIN, SPOT_MIN - load[way.at(-1)]), near);
    if (!(moved > EPS)) return;
  }
}
