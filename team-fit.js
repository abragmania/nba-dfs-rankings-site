// Step 6 of the projected minutes: the one fit to 240 (RULES R23, R45). Over 240 the bench rotation gives up to a quarter of its minutes first, then everyone in proportion. Under it everyone goes up in
// proportion. Either way a bench man goes only as far above his usual as bench men really go, and what that leaves over goes down one ladder. The deep bench keeps its share either way. Pure, no file or environment reads (the page loads this file);
// tests/minutes_fit.test.mjs.
import { benchTop, LIFT, mostWords } from "./minutes-limits.js";
import { GAME_MAX } from "./minutes-cap.js";

export const TEAM_MINUTES = 240;
// The most the bench gives up alone before the starters share the rest of the cut (Adam 10:19 AM 12-15). Picked on the odd nights of this season's first 44 and confirmed on the even ones.
export const BENCH_GIVES = 0.25;
// What each of the five takes of what the bench cannot before the bench has the rest up to its ceilings: with many out they do not all go to their caps (2025-26, 272 starts handed 4 or more were 4.1 over).
export const FIVE_MORE = 2;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const sumOf = (xs) => [...xs].reduce((s, x) => s + x, 0);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Hands `minutes` to the takers who play, in proportion to their minutes, each to capOf(id): min (Map id -> minutes) is changed in place, what nobody could take returned. Pure but for min. */
export function giveOut(min, takers, minutes, capOf) {
  let left = minutes;
  for (let round = 0; round < 20 && left > 1e-9; round++) {
    const room = takers.filter((id) => min.get(id) > 0 && min.get(id) < capOf(id) - 1e-9),
      w = sumOf(room.map((id) => min.get(id)));
    if (!room.length || !(w > 0)) break;
    const share = left / w;
    for (const id of room) {
      const t = Math.min(min.get(id) * share, capOf(id) - min.get(id));
      min.set(id, min.get(id) + t);
      left -= t;
    }
  }
  return Math.max(0, left);
}

/**
 * Over the minutes open to them: the bench gives first, up to BENCH_GIVES of its minutes, then everyone in proportion. Each man is cut from his figure before his caps (free) and then held within them: a cap is
 * the most he may have, so one above what the cut leaves him takes nothing off him, and one under it is what he plays. men: [{ id, v (within his limits), free, seat }].
 */
function cutDown(men, open) {
  const part = (kept, all) => new Map(men.map((x) => [x.id, Math.min(x.v, x.free * (x.seat === "five" ? 1 : kept) * all)])),
    least = 1 - BENCH_GIVES;
  if (sumOf(part(least, 1).values()) <= open) return part(shareFor((k) => sumOf(part(k, 1).values()), open, least), 1);
  return part(least, shareFor((k) => sumOf(part(least, k).values()), open, 0));
}

/** The share from `low` to 1 at which total(share), which only goes up with it, comes to `open`. Pure. */
function shareFor(total, open, low) {
  let a = low,
    b = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (a + b) / 2;
    if (total(mid) > open) b = mid;
    else a = mid;
  }
  return a;
}

/** Under them: everyone up in proportion, nobody past what he is held to (a man who would pass it stays at it and the rest share the remainder). What nobody could take is left to bringUp. */
function scaleUp(men, open) {
  const fit = new Map(men.map((x) => [x.id, x.v])),
    cap = new Map(men.map((x) => [x.id, x.cap]));
  giveOut(fit, men.map((x) => x.id), open - sumOf(fit.values()), (id) => cap.get(id));
  return fit;
}

/** Each man's part (Map id -> minutes) held within his limits, a bench man to where such men really go (R45), and what is left over down the ladder. Returns { fit, lifted: Map id -> { from, to, usual, most }: the bench
 *  men held to less than their part, raised, left }. */
function within(men, part, open) {
  const bench = men.filter((x) => x.seat !== "five" && isNum(x.most)),
    five = men.filter((x) => x.seat === "five"),
    by = new Map(men.map((x) => [x.id, x])),
    top = new Map(men.map((x) => [x.id, isNum(x.most) && x.seat !== "five" ? Math.min(x.cap, benchTop(x, part.get(x.id))) : x.cap])),
    fit = new Map(men.map((x) => [x.id, Math.min(part.get(x.id), top.get(x.id))])),
    start = new Map(fit);
  const lifted = new Map(bench.filter((x) => part.get(x.id) > top.get(x.id) + 0.05).map((x) => [x.id, { from: part.get(x.id), to: top.get(x.id), usual: x.usual, most: x.most }])),
    ids = (xs) => xs.map((x) => x.id);
  const ladder = [
    [bench, (id) => top.get(id)],
    [five, (id) => Math.min(start.get(id) + FIVE_MORE, by.get(id).cap)],
    [bench, (id) => Math.min(by.get(id).most, by.get(id).cap)],
    [five, (id) => by.get(id).cap],
    [bench, (id) => by.get(id).cap],
  ];
  let left = open - sumOf(fit.values());
  for (const [who, capAt] of ladder) left = giveOut(fit, ids(who), left, capAt);
  const raised = left > 0.05;
  if (raised) left = giveOut(fit, ids(men), left, (id) => by.get(id).raised);
  return { fit, lifted, raised, left };
}

/**
 * items: [{ id, seat ("five" | "rotation" | "deep" | "none"), v (his figure within his limits and what he is handed of the Out men's; null: none), cap (what he is held to), raised (the same once 240 is out of reach),
 * usual, most (a bench man's level, minutes-limits.js; null: no bench limit), free (v before his limits; v when not given), fixed (v is Adam's own usual override: he plays it, and the others are fitted to what is left) }]. Returns { fit: Map id -> minutes adding to `target`, to the thousandth, over: the team was over it, lifted: within's, raised, short (the
 * minutes still lacking), none: [the ids with no figure, left out] }. Pure.
 */
export function fitTeam(items, target = TEAM_MINUTES) {
  const has = items.filter((x) => isNum(x.v)).map((x) => ({ ...x, v: Math.min(Math.max(0, x.v), x.cap), free: Math.max(0, x.free ?? x.v) })),
    outside = (x) => x.fixed || x.seat === "deep" || x.seat === "none",
    men = has.filter((x) => !outside(x)),
    open = Math.max(0, target - sumOf(has.filter(outside).map((x) => x.v))),
    over = sumOf(men.map((x) => x.v)) > open + 1e-6; // a team the Out men's minutes fill exactly is not over: its bench men's limits still hold
  const r = within(men, over ? cutDown(men, open) : scaleUp(men, open), open),
    fit = new Map(has.map((x) => [x.id, r3(outside(x) ? x.v : r.fit.get(x.id))])),
    short = r3(Math.max(0, r.left));
  // the rounding's last thousandths go to the highest man with room for them
  const diff = r3(target - short - sumOf(fit.values())),
    high = men.filter((x) => fit.get(x.id) > 0).sort((a, b) => fit.get(b.id) - fit.get(a.id)),
    to = high.find((x) => fit.get(x.id) + diff <= (r.raised ? x.raised : x.cap)) ?? high[0];
  if (to && diff) fit.set(to.id, r3(fit.get(to.id) + diff));
  return { fit, over, lifted: r.lifted, raised: r.raised, short: men.length ? short : r3(open), none: items.filter((x) => !isNum(x.v)).map((x) => x.id) };
}

/**
 * The fit's part of his why line, as printed, so the figures on the line add up to the minutes shown. min: his minutes; shown: the other figures the line prints; x: his fit item; F: fitTeam's answer. "" when it
 * moved him nothing. Pure.
 */
export function fitWords({ min, shown, x, F }) {
  const tenth = (v) => Number(v.toFixed(1)),
    v = tenth(tenth(min) - sumOf(shown.map(tenth))),
    lift = F.lifted.get(x.id);
  if (v === 0) return "";
  const d = `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  if (v < 0 && lift) return `${d} ${lift.to >= lift.most - 1e-9 ? mostWords(lift.most) : `as bench men go only ${Math.round(LIFT * 100)}% as far above their usual (his ${lift.usual.toFixed(1)}) as the minutes open to them`}`;
  if (v < 0 && !F.over && min >= x.cap - 0.05) return `${d} to stay at his cap of ${x.cap.toFixed(1)}`;
  return `${d} to bring the team ${v < 0 ? "down" : "up"} to ${TEAM_MINUTES}${v > 0 && F.raised && min > x.cap + 0.05 ? `, the caps raised to ${GAME_MAX} for it` : ""}`;
}
