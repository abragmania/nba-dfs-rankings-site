// The bench order on the healthy chart (the lead's rulings of 12-02 on Adam 9:29 AM 12-02, "minutes by role ... especially for guys who have a role change", and rule R15: "an Out man's spot goes to the
// next man up, never by position"). One order, depth-cols.js benchOrder (Bench+ first, then the 2nds, the 3rds and on, by minutes inside each), built on the healthy chart: tonight's men and each recent
// Out man in his healthy place, the healthy five out of the columns, each column's bench ranked among these men only. Its places are each man's USUAL spot. TONIGHT's bench order is the same order with
// a healthy starter benched tonight put at the top of his column's bench, and the Out men and the men moved into tonight's five taken out, so an Out man's spot goes to the next man in the team's order
// and everyone below moves up one (MIA 11-18: Wiggins Out had jumped Fontecchio from spot 10 to 3, the 2nds' level, because he shared Wiggins' column). A man whose spot tonight is earlier than his usual
// one has risen; tiers.js holds him at his new spot's figure through the trim, and the minutes blend never below it. An Out man counts only with a game in the team's last RECENT_GAMES (one Out all season
// is no change tonight; out-floor.js recentOuts alike) and never when marked out of the rotation. Pure; runs in the browser too (the console page). Tests: tests/usual_spot.test.mjs.
import { benchOrder } from "./depth-cols.js";
import { benchPlusBy } from "./bench-plus-rule.js";

/** Each column's bench ranked 1, 2, ... by place (idx) among the given entries ({ key, pos, idx }); no column: no rank (benchOrder puts him last). Map key -> { rank, idx }. Pure. */
function ranksOf(list) {
  const out = new Map();
  for (const pos of new Set(list.map((e) => e.pos).filter(Boolean))) list.filter((e) => e.pos === pos).sort((a, b) => (a.idx ?? 99) - (b.idx ?? 99) || (a.top ? -1 : b.top ? 1 : 0)).forEach((e, i) => out.set(e.key, { rank: i + 1, idx: e.idx }));
  for (const e of list) if (!e.pos) out.set(e.key, { rank: null, idx: null });
  return out;
}

/**
 * The two orders: { usual: Map id -> his usual spot (1-based), tonight: [benchOrder's entries, tonight's bench men only, in tonight's order] }, or null when no man here has a healthy place (no chart).
 * xs: tiers.js's men (x.m.healthy { pos, idx, starter }, x.m.depth { pos }, x.tier, x.bp, x.rows, x.recent); outs: tonight's Out men ({ name, lid, healthy, mark, recent, bplus, blend }); h: tiers.js's
 * helpers { blendOf(rows, recent), srcOf(x, pos), standing(list), recentOf(rows, since), rowsOf(lid), since, read (box scores read) }. Pure.
 */
export function benchOrders(xs, outs, h, plainId = null) { // plainId: a Bench+ man ordered as a plain bench man (his plain-bench spot, tiers.js plainFloored; the lead's 4:18 PM 12-01 ruling)
  if (!xs.some((x) => x.m.healthy)) return null;
  const entry = (x, top = false) => ({ key: x.m.id, name: x.m.name, x, top, bplus: x.m.id !== plainId && (x.tier === "bench_plus" || (x.tier === "starter" && x.bp?.ok === true)), blend: h.blendOf(x.rows, x.recent).key,
    ...placeOf(x, top) });
  // his healthy place; a man given no healthy place at all (a direct caller's men) keeps tonight's (x.m.depth), as tiers.js placed him before
  const placeOf = (x, top) => { const p = x.m.healthy ?? x.m.depth ?? {}; return { pos: p.pos ?? null, idx: top ? -1 : p.idx ?? null, ...h.srcOf(x, p.pos ?? null) }; };
  // an Out man's games: his rows where this engine has them (lid); a Console base Out with none carries what the board read of them (tier-inputs.js base_outs: recent, bplus, blend), so both agree
  const back = (outs ?? []).filter((o) => o.healthy && o.healthy.starter !== true && o.mark !== "oor").map((o) => ({ o, rows: !h.read ? [] : o.lid ? h.rowsOf(o.lid) ?? [] : null }))
    .map(({ o, rows }) => ({ o, rows, rec: rows ? h.recentOf(rows, h.since) : null })).filter(({ o, rec }) => (rec ? rec.n : o.recent ?? 0) > 0)
    .map(({ o, rows, rec }) => ({ key: `out:${o.name}`, name: o.name, out: true, x: { m: {}, rows: rows ?? [] }, bplus: o.mark ? o.mark === "bench_plus" : rows ? benchPlusBy(rows).ok : o.bplus === true,
      blend: rows ? h.blendOf(rows, rec).key : o.blend ?? null, pos: o.healthy.pos ?? null, idx: o.healthy.idx ?? null }));
  const healthyBench = [...xs.filter((x) => (x.m.healthy ? x.m.healthy.starter !== true : x.tier !== "starter")).map((x) => entry(x)), ...back]; // a man with no healthy place: tonight's role
  const usualOrder = h.standing(benchOrder(healthyBench, ranksOf(healthyBench))).map((e) => e.key);
  const usual = new Map(xs.filter((x) => x.tier !== "starter" && usualOrder.includes(x.m.id)).map((x) => [x.m.id, usualOrder.indexOf(x.m.id) + 1]));
  // tonight: a healthy starter on the bench tonight at the top of his column's bench (tiers.js: "a healthy starter left out of the five is a bench man at his place"), then the absent men taken out
  const withBenched = [...healthyBench, ...xs.filter((x) => x.m.healthy?.starter === true && x.tier !== "starter").map((x) => entry(x, true))];
  const onBench = new Set(xs.filter((x) => x.tier !== "starter").map((x) => x.m.id));
  const tonight = h.standing(benchOrder(withBenched, ranksOf(withBenched)).filter((e) => onBench.has(e.key))); // the standing chart's lift of a no-game man (tiers.js byStanding) counts tonight's men only, as before
  return { usual, tonight };
}

/**
 * The same usual spot on a night with no depth chart by position (tiers.js placeBench's standing-chart path, slates before 11-17): tonight's bench order (the standing chart's place, the men off it
 * after by their minutes) with each recent Out bench man back at his standing place (o.chart_rank) and each man moved into tonight's five (not a standing top-five man) back on the bench. Sets
 * x.usualSpot on tonight's bench men. orderKey(x): tiers.js benchOrderKey's { group, key } for a man here. The full sweep of 12-02 (10-29 ATL, two starters Out: Kispert, Finney-Smith). Pure on xs.
 */
export function setRankUsualSpots(xs, outs, h, orderKey) {
  const rank = (r, i) => (Number.isFinite(r) ? r : 1e6 + i);
  // builder A2, 12-02 (11-07 GSW, two starters Out: Gui Santos, a standing top-five man on the bench with them in, filled the five by TwoGun's flags, and Horford's rise from spot 4 to 3 went unseen): with the
  // five from TwoGun's flags (h.flagFive), a man in it with no flag of his own is a fill man, back on the bench here too
  const back5 = (x) => x.m.top5 === false || (h.flagFive === true && x.m.starter_flag !== true);
  const here = xs.map((x, i) => ({ id: x.m.id, r: rank(x.m.chart_rank, i), o: orderKey(x), i })).filter((e, i) => xs[i].tier !== "starter" || back5(xs[i]));
  const back = (outs ?? []).filter((o) => o.starter !== true && o.mark !== "oor" && Number.isFinite(o.chart_rank)).filter((o) => { const rows = !h.read ? [] : o.lid ? h.rowsOf(o.lid) ?? [] : null; return (rows ? h.recentOf(rows, h.since).n : o.recent ?? 0) > 0; })
    .map((o, i) => ({ id: `out:${o.name}`, r: o.chart_rank, o: { group: 0, key: 0 }, i: 1e5 + i }));
  const order = [...here, ...back].sort((a, b) => a.o.group - b.o.group || (a.o.group === 0 ? a.r - b.r : b.o.key - a.o.key) || a.i - b.i).map((e) => e.id);
  for (const x of xs) x.usualSpot = x.tier !== "starter" && order.includes(x.m.id) ? order.indexOf(x.m.id) + 1 : null;
}

/** Whether a bench man's spot rose tonight (his spot earlier than his usual one, benchOrders) or Adam's standing-chart move or depth-chart drag names him: such a man is held at his new spot's figure. Pure. */
export const spotRose = (x) => x.tier === "bench" && (x.m.chart_moved === true || x.m.depth_moved === true || (Number.isFinite(x.spot) && Number.isFinite(x.usualSpot) && x.spot < x.usualSpot));
