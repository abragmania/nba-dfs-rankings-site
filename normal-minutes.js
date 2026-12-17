// What a man normally plays in tonight's role (Adam 9:14 AM 12-17), two rules, each behind its own setting, both on since his yes of 10:17 AM 12-17 to the table of the men they move (question M-31; RULES R45).
//  NEW_STARTER: a man in the five with under USUAL_STARTS starts this season who has also come off the bench is projected for what such men play when they start, a line on his bench minutes (LINE).
//    His own starts take over as they grow, half the figure at OWN_STARTS of them, fewer while he has under LINE_GAMES bench games (lineWeight). It stands in place of the
//    average of his few starts (predictor-few.js startsHeld), the first-time starter's figure (noStartFive) and R25's. A man with no game at all this season takes his team's normal starter, less what a fill-in plays under it. A man who has started every game he has played is no new
//    starter, however few they are: his own starts stand, as a usual starter's do.
//  BENCH_CEILING: a man off the bench is lifted above his own bench usual (his bench mean, or his bench figure, predictor-alloc.js benchBase, where that is more: a usual starter with one odd bench game
//    is not cut to it) only as far as such men really go (LIFT), and never past BENCH_MOST, or what he has played off the bench himself this season
//    where that is more, to BENCH_TOP at most. What he cannot take goes to the other bench men of the rotation, each up to his own usual, then a little to each of the
//    five (FIVE_MORE), then back to the bench under its ceilings; when that cannot hold it the five go up to their caps (minutes-cap.js capOf) before anyone off the bench passes a ceiling, so the team stays
//    at 240.
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the server's reads are server/minutes/normal-inputs.js. Tests: tests/normal_minutes.test.mjs.
import { roleMean, starterUsual } from "./predictor-few.js";
import { ALLOC_PRIOR, benchBase } from "./predictor-alloc.js";
import { giveOut } from "./starter-figure.js";

export const NEW_STARTER = "on"; // "off" | "on"
export const BENCH_CEILING = "on"; // "off" | "on"
export const NORMAL_MODES = Object.freeze(["off", "on"]);

/** From this many starts this season on he is a usual starter, and his figure is as it was. */
export const USUAL_STARTS = 15;
// Least squares over the 1,891 starts of 2025-26 (11-01 to 04-12) by men with under 15 starts, 5 or more bench games and more of those than starts, his bench mean as his bench figure has it: 19.98 + 0.384 a
// minute (mean miss 5.14; this season's 466 such starts 4.58, bias +0.3). His team's starter level added nothing (5.13 and 4.56), nor did his position's (5.14 and 4.51).
export const LINE = Object.freeze({ at0: 20, per: 0.38 });
// The starts that weigh as much as the line. Picked on 2025-26 alone, the 2,461 starts by men with a bench game and under 15 starts: mean miss 4.833 at 2, 4.826 at 3, 4.827 at 4, 4.834 at 5, 4.856 at 8;
// this season's 841 4.547 at 3 and 4.
export const OWN_STARTS = 4;
// The bench games from which the line has that whole weight: LINE was fitted on men with this many or more, so one bench game says little and an established starter's own starts stand against it.
export const LINE_GAMES = 5;
// The 18 men of 2025-26 whose first game of the season was a start played 3.3 under their team's starters (mean miss 3.78 at 3, 4.28 at 1, 4.18 at 5); all fill-ins 1.7 under, this season's 2.4.
export const FILL_IN_UNDER = 3;

// Minutes off the bench at 240 a team, 15,492 bench games of 2025-26 and 4,799 of this season: 95% under 29.2 and 28.2, 97.5% under 31.1 and 30.3, 99% under 33.6 and 32.4.
export const BENCH_MOST = 30;
export const BENCH_TOP = 34;
// His own high level off the bench is his third-highest bench game, so one or two odd nights never set it. Men with 30 to 34 there play past 30 in 8% to 22% of their bench games, the rest in 2% to 6%.
export const HIGH_GAMES = 3;
// The part of a lift above his bench usual that really comes. Projected lift against what they played above their usual: 2025-26 3.9 / 2.2, 5.9 / 3.3, 8.3 / 4.6, 11.6 / 6.3 and 16.9 / 8.3 (2,058 bench
// man-games lifted 3 or more); this season 3.9 / 2.3, 5.9 / 3.9, 8.3 / 5.3, 11.5 / 4.9 and 16.4 / 8.1 (444). Picked on every other night of 2025-26, the lifted men's mean miss 5.325 at 0.45, 5.320 at 0.55, 5.374 at 0.65.
export const LIFT = 0.55;
// What the five take of it each before the bench has the rest back under its ceilings. With many out the five do not all go to their caps: handed 4 or more each they were 4.1 over in 2025-26 (272
// starts, mean miss 5.70 and 5.89 on the odd and even nights; 4.76 and 5.20 at 2) and 3.2 this season (47, 4.25 to 3.90). All men: 4.569 and 4.578 with the five first to their caps, 4.563 and 4.574 at 2.
export const FIVE_MORE = 2;
/** A move under this is no move: the team's fit shifts a man by hundredths. */
const SMALL = 0.05;
const ABSENT = Object.freeze({ n: 0, avg: null, high: null });

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** One man's games off the bench this season, every team's (apps: his games oldest first, [{ starter, min, ... }], minutes at 240 a team): { n, avg (the recent ones weighing most), high }. Pure. */
export function benchGames(apps) {
  const bench = (apps ?? []).filter((a) => !a.starter);
  if (!bench.length) return { ...ABSENT };
  const top = bench.map((a) => a.min).sort((a, b) => b - a);
  return { n: bench.length, avg: r3(roleMean(bench)), high: top.length >= HIGH_GAMES ? r3(top[HIGH_GAMES - 1]) : null };
}

/** The team's input for the predictor's (predictor-inputs.js), as plain JSON: { starter, bench (each only when on), men: [[id, benchGames']] }; null with both off. apps: Map id -> his games. Pure. */
export function normalInput({ starterMode, benchMode, apps, ids }) {
  const on = { ...(starterMode === "on" ? { starter: true } : {}), ...(benchMode === "on" ? { bench: true } : {}) };
  if (!Object.keys(on).length) return null;
  return { ...on, men: (ids ?? []).filter((id) => apps.has(id)).map((id) => [id, benchGames(apps.get(id))]) };
}

/** The input read back for projectTeam: { starter, bench, men: Map id -> { n, avg, high } }, or null with neither on. Pure. */
export function normalOf(input) {
  const starter = input?.starter === true,
    bench = input?.bench === true;
  if ((!starter && !bench) || !Array.isArray(input.men)) return null;
  return { starter, bench, men: new Map(input.men.filter(([id, m]) => id && m && isNum(m.n))) };
}

/** What a man with this bench mean plays when he starts. Pure. */
export const lineAt = (avg) => LINE.at0 + LINE.per * avg;

/** The starts the line weighs as much as, by the bench games behind it (n): OWN_STARTS from LINE_GAMES of them. Pure. */
export const lineWeight = (n) => OWN_STARTS * Math.min(1, n / LINE_GAMES);

/**
 * The new starters of tonight's five (ids): Map id -> { v (his minutes), line, w (lineWeight), from ("bench" | "team"), bench ({ n, avg }), starts, own (the mean of his starts, null with none: the line
 * alone) }; nobody with the rule off.
 * Left out, so his figure is as it was: a man with USUAL_STARTS or more, one who has started every game he has played, and one with no game on a team with no starter minutes to read. Pure.
 */
export function newStarterFigures(profile, five, normal) {
  const out = new Map();
  if (!normal?.starter) return out;
  for (const id of five) {
    const starts = profile.byId.get(id)?.startN ?? 0,
      own = starterUsual(profile, id),
      bench = normal.men.get(id) ?? ABSENT;
    if (starts >= USUAL_STARTS || (bench.n === 0 && starts > 0)) continue;
    const curve = (profile.starterCurve ?? []).filter((v) => v > 0),
      line = bench.n > 0 ? lineAt(bench.avg) : curve.length ? mean(curve) - FILL_IN_UNDER : null;
    if (!isNum(line)) continue;
    const w = lineWeight(bench.n),
      v = own === null ? line : (starts * own + w * line) / (starts + w);
    out.set(id, { v, line, w, from: bench.n > 0 ? "bench" : "team", bench: { n: bench.n, avg: bench.avg }, starts, own });
  }
  return out;
}

/** His why-line words. Pure. */
export function normalWords(f) {
  const games = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`,
    line = f.line.toFixed(1);
  if (f.from === "team") return `new starter with no games this season: his team's normal starter less ${FILL_IN_UNDER} (${line})`;
  const norm = `a man with his ${f.bench.avg.toFixed(1)} over ${games(f.bench.n, "bench game")} plays ${line} when he starts`;
  return f.own === null
    ? `new starter: ${norm}`
    : `new starter: ${norm}, his own ${games(f.starts, "start")} (${f.own.toFixed(1)}) counted against it, half weight at ${Number(f.w.toFixed(1))} (${f.v.toFixed(1)})`;
}

/** The most a man is projected for off the bench, from his games there (benchGames'; none: BENCH_MOST). Pure. */
export const ceilingOf = (m) => Math.min(BENCH_TOP, Math.max(BENCH_MOST, m?.high ?? 0));

/** Where a bench man at v minutes is held: above his usual by LIFT of what v is above it, never past `most`; under his usual, up to it (what he may take from the others). Pure. */
export const benchTop = ({ usual, most }, v) => Math.min(most, v > usual ? usual + LIFT * (v - usual) : usual);

/**
 * The rule on a team's minutes (min: Map id -> minutes): each man of `bench` above his benchTop is held at it and what is left over goes to the other bench men but the deep ones (deep: a Set) up to
 * theirs, then to the five, FIVE_MORE each at most, then back to the bench, to each man's `most`, then to the five to their caps (capOf(id)), and only then past a bench man's `most`, to his cap, the last
 * of it to whom it came from. levelOf(id): { usual, most }. Returns { min, held: Map id -> { from, top, usual, most } }, or null when nobody is above his. The team's total is unchanged. Pure.
 */
export function holdBench(min, { five, bench, deep, levelOf, capOf }) {
  const out = new Map(min),
    held = new Map(),
    tops = new Map(bench.map((id) => [id, benchTop(levelOf(id), min.get(id) ?? 0)]));
  for (const id of bench)
    if (out.get(id) > tops.get(id) + SMALL) {
      held.set(id, { from: out.get(id), top: tops.get(id), ...levelOf(id) });
      out.set(id, tops.get(id));
    }
  if (!held.size) return null;
  const over = [...held.values()].reduce((s, h) => s + h.from - h.top, 0),
    rotation = bench.filter((id) => !deep.has(id));
  let left = giveOut(out, rotation, over, (id) => Math.min(tops.get(id), capOf(id)));
  left = giveOut(out, five, left, (id) => Math.min((min.get(id) ?? 0) + FIVE_MORE, capOf(id)));
  left = giveOut(out, rotation, left, (id) => Math.min(levelOf(id).most, capOf(id)));
  left = giveOut(out, five, left, capOf);
  left = giveOut(out, rotation, left, capOf);
  if (left > 1e-9) for (const [id, h] of held) out.set(id, out.get(id) + (left * (h.from - h.top)) / over);
  return { min: out, held };
}

/** What a move of his minutes prints as, each side rounded as printed, so his why line still adds up. */
const printed = (from, to) => (Number(to.toFixed(1)) - Number(from.toFixed(1))).toFixed(1);

/** The words for what the rule did to him; "" when it moved him under a tenth. h: his holdBench `held`, or undefined. */
function heldWords(from, to, h) {
  const d = printed(from, to);
  if (Number(d) === 0) return "";
  if (!h) return `+${d} from bench men held to what they normally play`;
  const why =
    h.top >= h.most - 1e-9
      ? h.most > BENCH_MOST
        ? `to his own high level off the bench, ${h.most.toFixed(1)}`
        : `to the most a bench man normally plays, ${h.most.toFixed(1)}`
      : `as bench men go only ${Math.round(LIFT * 100)}% as far above their usual (his ${h.usual.toFixed(1)}) as the minutes open to them`;
  return `${d} ${why}${to > h.top + SMALL ? ", some of it back to reach 240" : ""}`;
}

/** The predictor's rows (predictor-core.js projectTeam's) with the rule on them: holdBench, their why lines and, in notes.normal, held: [id, his minutes before it]. capOf(id): his cap. Pure. */
export function benchCeiled(profile, rows, normal, capOf) {
  const of = (slot) => rows.filter((r) => r.slot === slot).map((r) => r.bbr_id),
    min = new Map(rows.map((r) => [r.bbr_id, r.min])),
    deep = new Set((rows.notes.normal?.deep ?? []).map(([id]) => id)),
    // his figure holds few bench games toward his all-games mean, which is no lift; with no bench game of his there is no usual to be above, and nothing is handed to him
    usualOf = (id, avg) => (isNum(avg) ? Math.max(avg, benchBase(profile, id, ALLOC_PRIOR)) : min.get(id)),
    levelOf = (id) => ({ usual: usualOf(id, normal.men.get(id)?.avg), most: ceilingOf(normal.men.get(id)) });
  const h = holdBench(min, { five: of("starter"), bench: of("bench"), deep, levelOf, capOf });
  if (!h) return rows;
  const total = rows.reduce((s, r) => s + r.min, 0),
    mins = new Map([...h.min].map(([id, v]) => [id, r3(v)])),
    top = [...mins].filter(([id]) => !h.held.has(id)).sort((a, b) => b[1] - a[1])[0];
  if (top) mins.set(top[0], r3(top[1] + total - [...mins.values()].reduce((s, v) => s + v, 0))); // the rounding's last thousandths
  const out = rows.map((r) => {
    const to = mins.get(r.bbr_id);
    return { ...r, min: to, why: [r.why, heldWords(r.min, to, h.held.get(r.bbr_id))].filter(Boolean).join(", ") };
  });
  out.notes = { ...rows.notes, normal: { ...rows.notes.normal, held: [...h.held].map(([id, x]) => [id, x.from]) } };
  return out;
}

/** A bench man's level for the board's own fit (minutes-plan.js), which runs on the predictor's figures (v: his): the rule has been on them once, so only a lift above v is held again. Pure. */
export const levelAfter = (m, v) => ({ usual: Math.max(m?.avg ?? 0, v), most: Math.max(ceilingOf(m), v) });
