// Step 6 of the projected minutes: the one fit to 240 (RULES R23, R45). Over 240 the men give by group, the least important first (rotation-tonight.js): the deep bench, one man at a time from the bottom, down to 0;
// then the plain bench men of the rotation together; then its Bench+ men together; then the five together. Inside a rotation group the men give in proportion to their minutes, none below ROTATION_LEAST, and a group
// gives only once every man of the one below it is at his least. When every man has his number and minutes are still open, the five and the bench rotation go up in proportion, a bench man only as far above his usual
// as bench men really go, and what that leaves over goes down one ladder. With a regular Out the open minutes first go to the top of the bench, split between the bigs and the guards and wings by which of them is short
// of its usual part of the 240, so an Out centre's minutes go to a big before a guard. Pure, no file or environment reads (the page loads this file); tests/minutes_starters_bench_fit.test.mjs.
import { benchTop, LIFT, mostWords } from "./minutes-limits.js";
import { GAME_MAX } from "./minutes-cap.js";
import { GATE } from "./rotation-gate.js";

export const TEAM_MINUTES = 240;
/** The most a team may go over it, and only by what its starters' own raises add (role-mean.js startRaise), so those raises are not all taken from the bench. */
export const OVER_MOST = 5;
// The least a man of the rotation is cut to: the minutes a night that the rotation test counts a man as playing. One whose own number is under it keeps his number.
export const ROTATION_LEAST = GATE.rot_min;
// What each of the five takes of what the bench cannot before the bench has the rest up to its ceilings: with many out they do not all go to their caps (2025-26, 272 starts handed 4 or more were 4.1 over).
export const FIVE_MORE = 2;
// The two groups a team's minutes divide into, with each one's part: two of the five places are a big's, so 96 of 240 minutes, and 144 are the guards' and wings'.
const GROUPS = [
  { group: new Set(["PF", "C"]), part: 2 / 5 },
  { group: new Set(["PG", "SG", "SF"]), part: 3 / 5 },
];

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
 * What each man of a group gives of `minutes`: every man keeps the same share of his number, none below his least, and a restriction or a cap override is a ceiling, never the figure he is cut from: one above what the
 * cut leaves him changes nobody, one under it is what he plays. group: [{ id, has (his minutes), free (the same with no such ceiling), least }]. Returns Map id -> minutes given. Pure.
 */
function shareCut(group, minutes) {
  const keeps = (x, share) => Math.max(x.least, Math.min(x.has, share * x.free)),
    open = sumOf(group.map((x) => x.has)) - minutes;
  let low = 0,
    high = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (sumOf(group.map((x) => keeps(x, mid))) > open) high = mid;
    else low = mid;
  }
  return new Map(group.map((x) => [x.id, minutes > 0 ? x.has - keeps(x, low) : 0]));
}

/**
 * Each man at his number (a bench man's held to where such men really go, R45), and what those numbers are over `open` taken group by group, the least important first (the head of this file). men: in the order of
 * importance, which says who gives first on the deep bench alone. Returns { fit, lifted: as within's, cut: Map id -> the number each man who gave had (empty: the team is not over), lowered: as lifted, the bench men held
 * to less than their figure and then cut }.
 */
function giveWay(men, open) {
  const numberOf = (x, v) => (benchLimited(x) && x.seat !== "deep" ? Math.min(v, benchTop(x, v)) : v),
    fit = new Map(men.map((x) => [x.id, numberOf(x, x.v)])),
    cut = new Map();
  let over = sumOf(fit.values()) - open;
  const give = (id, minutes) => {
    if (!(minutes > 1e-6)) return;
    cut.set(id, fit.get(id));
    fit.set(id, fit.get(id) - minutes);
    over -= minutes;
  };
  for (const x of men.filter((m) => m.seat === "deep").reverse()) give(x.id, Math.min(over, fit.get(x.id)));
  // then the men brought in only to fill a short rotation, the last first: a man who has not been playing gives before one who plays every night
  for (const x of men.filter((m) => m.seat === "rotation" && m.filled && !m.plus).reverse()) give(x.id, Math.max(0, Math.min(over, fit.get(x.id))));
  const rotation = men.filter((x) => x.seat === "rotation"),
    inGroup = (x) => ({ id: x.id, has: fit.get(x.id), free: numberOf(x, x.free), least: x.seat === "five" ? Math.min(fit.get(x.id), x.least ?? 0) : Math.min(fit.get(x.id), ROTATION_LEAST) }); // a starter held to the starter floor (predictor-core.js) is never cut under it
  for (const group of [rotation.filter((x) => !x.plus), rotation.filter((x) => x.plus), men.filter((x) => x.seat === "five")])
    for (const [id, minutes] of shareCut(group.map(inGroup), over)) give(id, minutes);
  const lifted = new Map(men.filter((x) => !cut.has(x.id) && x.v > fit.get(x.id) + 0.05).map((x) => [x.id, { from: x.v, to: fit.get(x.id), usual: x.usual, most: x.most }])),
    lowered = new Map(rotation.filter((x) => cut.has(x.id)).map((x) => [x.id, { from: x.free, to: numberOf(x, x.free), usual: x.usual, most: x.most }]).filter(([, l]) => l.from > l.to + 0.05 || l.to === l.most));
  return { fit, lifted, cut, lowered };
}

/**
 * Minutes still open go first to the bench rotation, each man up to his own usual (the most he is held to when lower); only then may a starter go above his own number (his floor, his own starts or his
 * fill-in figure). Returns the men with those numbers. Pure.
 */
function benchFirst(men, open) {
  const fit = new Map(men.map((x) => [x.id, x.v])),
    // a man brought in only to fill the rotation is not raised to his usual here: his usual is over the few games he played, and he is reached only when the others are full (topFirst)
    bench = men.filter((x) => x.seat === "rotation" && isNum(x.usual) && !x.filled);
  giveOut(fit, bench.map((x) => x.id), open - sumOf(fit.values()), (id) => {
    const x = bench.find((b) => b.id === id);
    return Math.min(x.usual, x.cap);
  });
  return men.map((x) => ({ ...x, v: fit.get(x.id) }));
}

/** `minutes` down the order, each man keeping LIFT of what reaches him up to the most he may play: fit (Map id -> minutes) is changed in place, what is left over returned. Pure but for fit. */
function walkDown(fit, order, minutes) {
  let left = minutes;
  for (const x of order) {
    if (!(left > 1e-9)) break;
    const keep = Math.min(Math.max(0, Math.min(x.most ?? x.cap, x.cap) - fit.get(x.id)), LIFT * left);
    fit.set(x.id, fit.get(x.id) + keep);
    left -= keep;
  }
  return left;
}

/**
 * How the open minutes split between the bigs and the guards and wings: in proportion to how far each group's men (players: [{ pos, v }]) are short of its part of `target`. Returns [{ group (Set of positions), share }],
 * or [] when a man's position is not known or neither group is short: nothing then says whose minutes are open. Pure.
 */
function groupShares(players, target) {
  if (players.some((x) => !GROUPS.some((g) => g.group.has(x.pos)))) return [];
  const lacks = GROUPS.map(({ group, part }) => Math.max(0, part * target - sumOf(players.filter((x) => group.has(x.pos)).map((x) => x.v)))),
    all = sumOf(lacks);
  return all > 1e-9 ? GROUPS.map(({ group }, i) => ({ group, share: lacks[i] / all })) : [];
}

/**
 * With a regular Out, the minutes left once every bench man is at his own usual go to the top of the bench first: the Bench+ men, then the rest of the rotation in order, the men brought in to fill it
 * last. They are split between the bigs and the guards and wings first (groupShares), so a centre's minutes go to the backup big before a guard who stands above him; what a group's men leave goes down the whole
 * order. Each keeps LIFT of what reaches him, as R45 has a bench man keep of a lift, up to the most bench men play, and the rest goes on to the next. others: the men the fit does not move here (the deep bench,
 * Adam's fixed men), whose minutes count in their group's. Returns the men with those numbers, each bench man's usual at his new number so the ladder after it does not take the lift back. Pure.
 */
function topFirst(men, open, others, target) {
  const fit = new Map(men.map((x) => [x.id, x.v])),
    bench = men.filter((x) => x.seat === "rotation" && isNum(x.usual)),
    order = [...bench.filter((x) => !x.filled), ...bench.filter((x) => x.filled)],
    minutes = open - sumOf(fit.values());
  let left = minutes;
  for (const { group, share } of groupShares([...men, ...others.filter((x) => x.v > 0)], target)) {
    const part = minutes * share;
    left += walkDown(fit, order.filter((x) => group.has(x.pos)), part) - part;
  }
  walkDown(fit, order, left);
  return men.map((x) => (bench.includes(x) ? { ...x, v: fit.get(x.id), usual: Math.max(x.usual, fit.get(x.id)), topped: true } : x));
}

/**
 * Minutes still open: everyone up in proportion, nobody past what he is held to (a man who would pass it stays at it and the rest share the remainder). A man the starter floor lifted takes none of it
 * (floored): the floor already raised him; a bench man the top of the bench took first takes none either (topped). What nobody could take is left to within.
 */
function scaleUp(men, open) {
  const fit = new Map(men.map((x) => [x.id, x.v])),
    cap = new Map(men.map((x) => [x.id, x.cap]));
  giveOut(fit, men.filter((x) => !x.floored && !x.topped).map((x) => x.id), open - sumOf(fit.values()), (id) => cap.get(id));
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
  // the men the starter floor lifted take more only once every other man is at his limit (a bench man at the most bench men play, a starter at his cap): the ladder without them, then as before
  const unlifted = (xs) => xs.filter((x) => !x.floored && !x.filled); // a man brought in to fill the rotation waits with them
  for (const [who, capAt] of ladder.slice(0, 4)) left = giveOut(fit, ids(unlifted(who)), left, capAt);
  for (const [who, capAt] of ladder) left = giveOut(fit, ids(who), left, capAt);
  const raised = left > 0.05;
  if (raised) left = giveOut(fit, ids(men), left, (id) => by.get(id).raised);
  return { fit, lifted, raised, left };
}

/** How far over `minutes` this team may stay: what its numbers come to over it without the deep bench, up to its starters' raises (up) and OVER_MOST. Pure. */
function overBy(items, minutes) {
  const numbers = items.filter((x) => isNum(x.v) && x.seat !== "none" && x.seat !== "deep").map((x) => Math.min(Math.max(0, x.v), x.cap));
  return r3(Math.max(0, Math.min(OVER_MOST, sumOf(items.map((x) => x.up ?? 0)), sumOf(numbers) - minutes)));
}

/**
 * items, in the order of importance (rotation-tonight.js order): [{ id, seat ("five" | "rotation" | "deep" | "none"), plus (a rotation man who gives with the Bench+ men; not given: with the plain bench), v (his number: his figure within his limits and what he is handed of the Out men's; null: none), free (the same before a restriction or a cap override; v when not given),
 * cap (what he is held to), raised (the same once 240 is out of reach), least (a starter's floor: the cut never takes him under it; none: 0), floored (the floor lifted him: he takes more only after every other man is at his limit), usual, most (a bench man's level, minutes-limits.js; null: no bench limit), fixed (v is Adam's own usual override: he plays it, and the others
 * are fitted to what is left), pos (his one position, PG to C; null: not known, and the bench is then filled in order with no regard to position), up (a starter's raise in v, role-mean.js startRaise; none: 0) }]. regularOut: a regular is Out tonight, so what the bench's usuals leave open goes to the top of the bench first (topFirst). Returns { fit: Map id -> minutes adding to `target` (240, or up to OVER_MOST more by the starters' raises), to the thousandth, target, over: the numbers came to more than it, cut and lowered: giveWay's, lifted: within's, raised, short (the minutes still
 * lacking), none: [the ids with no figure, left out] }. Pure.
 */
export function fitTeam(items, minutes = TEAM_MINUTES, { regularOut = false } = {}) {
  const target = minutes + overBy(items, minutes);
  const has = items.filter((x) => isNum(x.v)).map((x) => ({ ...x, v: Math.min(Math.max(0, x.v), x.cap), free: Math.max(0, x.free ?? x.v) })),
    outside = (x) => x.fixed || x.seat === "none",
    line = has.filter((x) => !outside(x)),
    men = line.filter((x) => x.seat !== "deep"),
    open = Math.max(0, target - sumOf(has.filter(outside).map((x) => x.v))),
    down = giveWay(line, open),
    over = down.cut.size > 0,
    rest = open - sumOf(line.filter((x) => x.seat === "deep").map((x) => down.fit.get(x.id)));
  const first = over ? men : benchFirst(men, rest),
    others = [...has.filter(outside), ...line.filter((x) => x.seat === "deep").map((x) => ({ ...x, v: down.fit.get(x.id) }))],
    up = over || !regularOut ? first : topFirst(first, rest, others, target),
    r = over ? { fit: down.fit, lifted: down.lifted, raised: false, left: 0 } : within(up, scaleUp(up, rest), rest),
    fit = new Map(has.map((x) => [x.id, r3(outside(x) ? x.v : (r.fit.get(x.id) ?? down.fit.get(x.id)))])),
    short = r3(Math.max(0, r.left));
  // the rounding's last thousandths go to the highest man with room for them
  const diff = r3(target - short - sumOf(fit.values())),
    high = men.filter((x) => fit.get(x.id) > 0).sort((a, b) => fit.get(b.id) - fit.get(a.id)),
    to = high.find((x) => fit.get(x.id) + diff <= (r.raised ? x.raised : x.cap)) ?? high[0];
  if (to && diff) fit.set(to.id, r3(fit.get(to.id) + diff));
  return { fit, target, over, cut: down.cut, lowered: down.lowered, lifted: r.lifted, raised: r.raised, short: men.length ? short : r3(open), none: items.filter((x) => !isNum(x.v)).map((x) => x.id) };
}

const GAVE = {
  deep: "the deep bench gives before the rotation does",
  filled: "a man brought in to fill the rotation gives before the men who play every night",
  rotation: `the bench rotation shares it, none below ${ROTATION_LEAST}`,
  plus: `the Bench+ men and those who play every night share it once the rest of the bench has given, none below ${ROTATION_LEAST}`,
  five: "all of the bench has given what it can",
};

const benchWords = (l) =>
  l.to >= l.most - 1e-9 ? mostWords(l.most) : `as bench men go only ${Math.round(LIFT * 100)}% as far above their usual (his ${l.usual.toFixed(1)}) as the minutes open to them`;

/**
 * The fit's part of his why line, as printed, so the figures on the line add up to the minutes shown: a bench man held to where such men go and then cut has a figure for each. min: his minutes; shown: the other figures
 * the line prints; x: his fit item; F: fitTeam's answer. "" when it moved him nothing. Pure.
 */
export function fitWords({ min, shown, x, F }) {
  const tenth = (v) => Number(v.toFixed(1)),
    v = tenth(tenth(min) - sumOf(shown.map(tenth))),
    lift = F.lifted.get(x.id);
  if (v === 0) return "";
  const d = `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  if (v < 0 && F.cut.has(x.id)) {
    const low = F.lowered.get(x.id),
      held = low ? Math.max(v, Math.min(0, tenth(tenth(low.to) - sumOf(shown.map(tenth))))) : 0, // what the bench limit took, the rest is the cut's
      gave = tenth(v - held);
    return [held < 0 ? `${held.toFixed(1)} ${benchWords(low)}` : "", gave < 0 ? `${gave.toFixed(1)} to bring the team down to ${tenth(F.target ?? TEAM_MINUTES)}: ${GAVE[x.seat === "rotation" && x.plus ? "plus" : x.seat === "rotation" && x.filled ? "filled" : x.seat]}` : ""]
      .filter(Boolean)
      .join(", ");
  }
  if (v < 0 && lift) return `${d} ${benchWords(lift)}`;
  if (v < 0 && min >= x.cap - 0.05) return `${d} to stay at his cap of ${x.cap.toFixed(1)}`;
  return `${d} to bring the team ${v < 0 ? "down" : "up"} to ${tenth(F.target ?? TEAM_MINUTES)}${v > 0 && F.raised && min > x.cap + 0.05 ? `, the caps raised to ${GAME_MAX} for it` : ""}`;
}
