// Step 6 of the projected minutes: the one fit to 240 (RULES R23, R45). Over 240 the men at the bottom of the order (rotation-tonight.js) give first: the deep bench, down to 0; then the last man of the rotation and
// the next one up, none below ROTATION_LEAST; the five only when all of the bench is there. When every man has his number and minutes are still open, the five and the bench rotation go up in proportion, a bench man
// only as far above his usual as bench men really go, and what that leaves over goes down one ladder. Pure, no file or environment reads (the page loads this file); tests/minutes_starters_bench_fit.test.mjs.
import { benchTop, LIFT, mostWords } from "./minutes-limits.js";
import { GAME_MAX } from "./minutes-cap.js";
import { GATE } from "./rotation-gate.js";

export const TEAM_MINUTES = 240;
// The least a man of the rotation is cut to: the minutes a night that the rotation test counts a man as playing. One whose own number is under it keeps his number.
export const ROTATION_LEAST = GATE.rot_min;
// What each of the five takes of what the bench cannot before the bench has the rest up to its ceilings: with many out they do not all go to their caps (2025-26, 272 starts handed 4 or more were 4.1 over).
export const FIVE_MORE = 2;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const sumOf = (xs) => [...xs].reduce((s, x) => s + x, 0);
const r3 = (v) => Math.round(v * 1000) / 1000;
const benchLimited = (x) => x.seat !== "five" && isNum(x.most);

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
 * Each man at his number (a bench man's held to where such men really go, R45), and what those numbers are over `open` taken from the bottom of the order up; the five, when it comes to them, give in proportion. men:
 * in the order of importance. Returns { fit, lifted: as within's, cut: Map id -> the number each man who gave had (empty: the team is not over) }.
 */
function giveWay(men, open) {
  const fit = new Map(men.map((x) => [x.id, benchLimited(x) && x.seat !== "deep" ? Math.min(x.v, benchTop(x, x.v)) : x.v])),
    cut = new Map();
  let over = sumOf(fit.values()) - open;
  const give = (id, minutes) => {
    if (!(minutes > 1e-6)) return;
    cut.set(id, fit.get(id));
    fit.set(id, fit.get(id) - minutes);
    over -= minutes;
  };
  for (const x of men.filter((m) => m.seat !== "five").reverse()) {
    const least = x.seat === "deep" ? 0 : Math.min(fit.get(x.id), ROTATION_LEAST);
    give(x.id, Math.min(over, fit.get(x.id) - least));
  }
  const five = men.filter((x) => x.seat === "five"),
    all = sumOf(five.map((x) => fit.get(x.id))),
    share = all > 0 ? Math.min(1, over / all) : 0;
  for (const x of five) give(x.id, share * fit.get(x.id));
  const lifted = new Map(men.filter((x) => !cut.has(x.id) && x.v > fit.get(x.id) + 0.05).map((x) => [x.id, { from: x.v, to: fit.get(x.id), usual: x.usual, most: x.most }]));
  return { fit, lifted, cut };
}

/** Minutes still open: everyone up in proportion, nobody past what he is held to (a man who would pass it stays at it and the rest share the remainder). What nobody could take is left to within. */
function scaleUp(men, open) {
  const fit = new Map(men.map((x) => [x.id, x.v])),
    cap = new Map(men.map((x) => [x.id, x.cap]));
  giveOut(fit, men.map((x) => x.id), open - sumOf(fit.values()), (id) => cap.get(id));
  return fit;
}

/** Each man's part (Map id -> minutes) held within his limits, a bench man to where such men really go (R45), and what is left over down the ladder. Returns { fit, lifted: Map id -> { from, to, usual, most }: the bench
 *  men held to less than their part, raised, left }. */
function within(men, part, open) {
  const bench = men.filter(benchLimited),
    five = men.filter((x) => x.seat === "five"),
    by = new Map(men.map((x) => [x.id, x])),
    top = new Map(men.map((x) => [x.id, benchLimited(x) ? Math.min(x.cap, benchTop(x, part.get(x.id))) : x.cap])),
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
 * items, in the order of importance (rotation-tonight.js order): [{ id, seat ("five" | "rotation" | "deep" | "none"), v (his number: his figure within his limits and what he is handed of the Out men's; null: none),
 * cap (what he is held to), raised (the same once 240 is out of reach), usual, most (a bench man's level, minutes-limits.js; null: no bench limit), fixed (v is Adam's own usual override: he plays it, and the others
 * are fitted to what is left) }]. Returns { fit: Map id -> minutes adding to `target`, to the thousandth, over: the numbers came to more than it, cut: giveWay's, lifted: within's, raised, short (the minutes still
 * lacking), none: [the ids with no figure, left out] }. Pure.
 */
export function fitTeam(items, target = TEAM_MINUTES) {
  const has = items.filter((x) => isNum(x.v)).map((x) => ({ ...x, v: Math.min(Math.max(0, x.v), x.cap) })),
    outside = (x) => x.fixed || x.seat === "none",
    line = has.filter((x) => !outside(x)),
    men = line.filter((x) => x.seat !== "deep"),
    open = Math.max(0, target - sumOf(has.filter(outside).map((x) => x.v))),
    down = giveWay(line, open),
    over = down.cut.size > 0,
    rest = open - sumOf(line.filter((x) => x.seat === "deep").map((x) => down.fit.get(x.id)));
  const r = over ? { fit: down.fit, lifted: down.lifted, raised: false, left: 0 } : within(men, scaleUp(men, rest), rest),
    fit = new Map(has.map((x) => [x.id, r3(outside(x) ? x.v : (r.fit.get(x.id) ?? down.fit.get(x.id)))])),
    short = r3(Math.max(0, r.left));
  // the rounding's last thousandths go to the highest man with room for them
  const diff = r3(target - short - sumOf(fit.values())),
    high = men.filter((x) => fit.get(x.id) > 0).sort((a, b) => fit.get(b.id) - fit.get(a.id)),
    to = high.find((x) => fit.get(x.id) + diff <= (r.raised ? x.raised : x.cap)) ?? high[0];
  if (to && diff) fit.set(to.id, r3(fit.get(to.id) + diff));
  return { fit, over, cut: down.cut, lifted: r.lifted, raised: r.raised, short: men.length ? short : r3(open), none: items.filter((x) => !isNum(x.v)).map((x) => x.id) };
}

const GAVE = {
  deep: "the deep bench gives before the rotation does",
  rotation: `the last men of the rotation give first, none below ${ROTATION_LEAST}`,
  five: "all of the bench has given what it can",
};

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
  if (v < 0 && F.cut.has(x.id)) return `${d} to bring the team down to ${TEAM_MINUTES}: ${GAVE[x.seat]}`;
  if (v < 0 && lift) return `${d} ${lift.to >= lift.most - 1e-9 ? mostWords(lift.most) : `as bench men go only ${Math.round(LIFT * 100)}% as far above their usual (his ${lift.usual.toFixed(1)}) as the minutes open to them`}`;
  if (v < 0 && min >= x.cap - 0.05) return `${d} to stay at his cap of ${x.cap.toFixed(1)}`;
  return `${d} to bring the team ${v < 0 ? "down" : "up"} to ${TEAM_MINUTES}${v > 0 && F.raised && min > x.cap + 0.05 ? `, the caps raised to ${GAME_MAX} for it` : ""}`;
}
