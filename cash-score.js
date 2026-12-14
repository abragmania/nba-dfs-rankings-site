// The new cash score (Adam 8:48 PM and 9:35 PM 12-10: the near-optimal share must stop driving the cash ranks; the cash picks of the DraftKings user youdacao are the benchmark, so where his
// picks sit off our ranking, our ranking is wrong). Fitted on his 15 cash lineups of 11-04 to 12-07 (one a night, 120 picks): the weights that put the most of his picks in each night's top 8
// and top 15, fitted on alternate nights and checked on the others, then refitted on all 15; few weights, none tuned per night.
// THE SCORE, in points: minus how far his projection sits below the night's value frontier (the best projection at or under his salary), plus VALUE_W per point of value (projected points per
// $1K) above 5, plus STARTER_W when he starts tonight, plus SHARE_W times his share of the night's near-optimal Cash lineups (lineup/near-optimal.js: one input, no longer the driver).
// The projection it reads is the board's own, ours, as the Player list shows it (Adam 9:22-9:24 AM 12-11, question C-10: TwoGun's projections are poor and ours will soon be better, so TwoGun's
// is no long-term input): his typed projection, bump or minutes in (rule R21), the what-if layer's change in (it moves the board's figure). TwoGun's, moved by the what-if's change, only for a
// man with no projection of ours, counted at the foot (G62). On the 15 nights the weights below were refit on ours and no round set did clearly better held out, so they stand (the builder's
// report of 12-11). Salary enters only through value and the frontier (Adam 9:37 PM 12-10: never salary spent, left over or a salary tier). No ownership figure is an input (rule R29). Opened
// minutes from Out teammates and projected minutes were tested and earned no weight beyond the projection.
// The setting (CASH_SCORE, the server's NBADFS_CASH_SCORE override: lineup/cash-share-route.js): "new" ranks by this score and its locks (Adam's yes, questions C-10 and C-11, 12-11); "share"
// ranks as before; "compare" ranks by the share and shows this score beside it. Pure ES module, no clock, no disk: the page and the record at lock run it (board/cash-rank.js).
import { isNum } from "./figures.js";

/** The setting: "new" (Adam's yes 9:22-9:24 AM 12-11, questions C-10 and C-11). The server's NBADFS_CASH_SCORE overrides it (lineup/cash-share-route.js cashScoreNow); the public site has no
 *  such override, so it ranks by this. */
export const CASH_SCORE = "new";
export const CASH_SCORE_MODES = Object.freeze(["share", "new", "compare"]);
/** The fitted weights (15 nights, 12-10; checked again on our projection 12-11 and kept). Points of score per unit. */
export const VALUE_W = 4; // per point of value (projected points per $1K) above VALUE_MID
export const VALUE_MID = 5;
export const STARTER_W = 4; // a starter tonight
export const SHARE_W = 5; // in every near-optimal lineup (share 1)

/** The projection the score reads for a man, and where it came from: "typed" (his own number, bump or minutes: the board's), "ours" (the board's), "twogun" (ours is missing: TwoGun's with the
 *  what-if's change), "none" (neither: no score). Pure. */
export function scoreProjection(p) {
  if ((p?.ovr && (p.ovr.projection != null || p.ovr.steps)) || p?.base_minutes !== undefined)
    return { proj: isNum(p.projection) ? p.projection : null, from: "typed" };
  if (isNum(p?.projection)) return { proj: p.projection, from: "ours" };
  if (isNum(p?.tg_projection))
    return { proj: p.tg_projection + (isNum(p.whatif?.dproj) ? p.whatif.dproj : 0), from: "twogun" };
  return { proj: null, from: "none" };
}

/** Each man's frontier gap: the best projection among the men at or under his salary, minus his own (0 on the frontier). men: [{ id, salary, proj }]. Map id -> gap. Pure. */
export function frontierGaps(men) {
  const by = [...men].filter((m) => isNum(m.proj) && Number.isInteger(m.salary)).sort((a, b) => a.salary - b.salary),
    out = new Map();
  let best = -Infinity;
  for (let i = 0; i < by.length;) {
    let j = i;
    while (j < by.length && by[j].salary === by[i].salary) j++;
    for (let t = i; t < j; t++) best = Math.max(best, by[t].proj); // men at one salary share one bar
    for (let t = i; t < j; t++) out.set(String(by[t].id), Math.max(0, best - by[t].proj));
    i = j;
  }
  return out;
}

const r2 = (v) => Math.round(v * 100) / 100;
/**
 * The scores: Map id -> { score, parts: { gap, value, starter, share }, from } for the men `rank` (their ids), the frontier drawn over `field` (every man who could be played tonight: board rows).
 * share(id): his share of the near-optimal lineups (0 to 1), or null before they are in (then no man has a score: score null). counts: { ours, typed, twogun, none } (G62: how many ranked men
 * took which projection; twogun: ours missing, TwoGun's read; none: neither, no score). Pure.
 */
export function cashScores(field, rank, share) {
  const read = new Map((field ?? []).map((p) => [String(p.dk_id), { p, ...scoreProjection(p) }]));
  const gaps = frontierGaps([...read.values()].map((x) => ({ id: x.p.dk_id, salary: x.p.salary, proj: x.proj })));
  const out = new Map(),
    counts = { ours: 0, typed: 0, twogun: 0, none: 0 };
  for (const id of rank ?? []) {
    const x = read.get(String(id));
    if (!x) continue;
    counts[x.from]++;
    const sh = share(String(id)),
      value = isNum(x.proj) && Number.isInteger(x.p.salary) && x.p.salary > 0 ? (x.proj * 1000) / x.p.salary : null;
    if (!isNum(sh) || !isNum(value) || !gaps.has(String(id))) {
      out.set(String(id), { score: null, parts: null, from: x.from });
      continue;
    }
    const parts = {
      gap: r2(0 - gaps.get(String(id))) /* 0 - g: never -0 on the frontier */,
      value: r2(VALUE_W * (value - VALUE_MID)),
      starter: x.p.role_tonight === "starter" ? STARTER_W : 0,
      share: r2(SHARE_W * sh),
    };
    out.set(String(id), { score: r2(parts.gap + parts.value + parts.starter + parts.share), parts, from: x.from });
  }
  return { scores: out, counts };
}

/** The score's words for the foot and a card's hover. Pure. */
export const SCORE_WORDS = `New score, in points: minus how far his projection (ours, as the Player list shows it) sits below the best projection at or under his salary, plus ${VALUE_W} per point of value over ${VALUE_MID}, plus ${STARTER_W} if he starts, plus ${SHARE_W} times his share of the near-optimal lineups.`;
/** A card's hover for his new score: the parts. Pure. */
export const partsWords = (s) =>
  s?.parts
    ? `${s.score} = frontier ${s.parts.gap} + value ${s.parts.value} + starter ${s.parts.starter} + share ${s.parts.share}${s.from === "typed" ? " (your projection)" : s.from === "twogun" ? " (no projection of ours: TwoGun's)" : ""}`
    : "no new score yet";
