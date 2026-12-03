// The floors and caps between a man's role figures (rule b of the lead's 3:38 PM 12-01 note: Starter >= Bench+ >= Bench before the fill to 240), moved out of tiers.js unchanged on 12-01 (its 600-line
// ceiling), then the lead's 4:57 PM ruling: the spot floor never applies to a man with starts of his own. Pure; runs in the browser too (the console page; it imports only team-fill.js). Each takes tiers.js's man x and a figure r
// ({ value, floorAt, label, words, ... }) and returns the figure, raised or lowered and said, or r as it was. Tests: tests/role_figures.test.mjs and the tiers tests through tierPlan.

import { fillTeam, MINUTES_CAP } from "./team-fill.js";

const EPS = 1e-9;

/**
 * The lead's 6:21 PM 12-01 order (item 2, "his leftover stays with the bench"): the team fill (team-fill.js fillTeam) with each benched man who has starts of his own held at his own starter figure
 * (sCaps: Map id -> that figure; his fill ceiling and +1 rounds both), and what he can no longer take kept with the other bench men, Bench+ first, then the plain bench, in proportion to their figures up to
 * each one's cap, never handed to a starter: every starter's fill is what it was without the caps (Adam 3:02 PM 11-18: a starter is never moved by what the bench cannot take). What no bench man has room
 * for stays with the starters, as before (G62: `kept` counts it). items, teamMinutes, hold: fillTeam's. Returns fillTeam's answer, plus kept (the minutes moved back to the bench). Pure.
 */
export function fillKeepingBench(items, teamMinutes, hold, sCaps) {
  const capOf = (x) => (sCaps?.has(x.id) ? Math.max(sCaps.get(x.id), x.figure) : null);
  const capped = items.map((x) => (capOf(x) === null ? x : { ...x, ceiling: Math.min(x.ceiling, capOf(x)), max: Math.min(x.max ?? Infinity, capOf(x)) }));
  const fill = fillTeam(capped, teamMinutes, hold);
  if (!items.some((x) => capOf(x) !== null) || !(fill.gap > EPS)) return { ...fill, kept: 0 };
  const open = fillTeam(items, teamMinutes, hold), add = (f, id) => (f.prop.get(id) ?? 0) + (f.plus.get(id) ?? 0);
  let extra = 0;
  const was = new Map(); // each starter's fill under the caps, so what the bench has no room for goes back exactly where the capped fill had put it
  for (const x of items.filter((y) => y.starter)) { const d = add(fill, x.id) - add(open, x.id); if (d > EPS) { extra += d; was.set(x.id, { prop: fill.prop.get(x.id) ?? 0, plus: fill.plus.get(x.id) ?? 0, d }); fill.prop.set(x.id, open.prop.get(x.id) ?? 0); fill.plus.set(x.id, open.plus.get(x.id) ?? 0); } }
  let left = extra;
  const total = (x) => x.figure + add(fill, x.id), lowStarter = () => Math.min(...items.filter((y) => y.starter).map(total)); // R15: a plain bench man never above the team's lowest healthy starter
  // code review 12-01, finding 4: each Bench+ man up to his own fill ceiling, each plain bench man up to his cap and the lowest starter (R15); round after round until nobody has room
  const roomOf = (x) => Math.max(0, (x.bplus ? Math.min(x.ceiling, x.max ?? Infinity, MINUTES_CAP) : Math.min(x.max ?? MINUTES_CAP, MINUTES_CAP, lowStarter())) - total(x));
  for (const group of [items.filter((x) => x.bplus && capOf(x) === null && !x.limited), items.filter((x) => !x.starter && !x.bplus && capOf(x) === null && !x.limited)]) {
    for (let k = 0; k <= group.length && left > EPS; k++) {
      const g = group.filter((x) => roomOf(x) > EPS), w = g.reduce((s, x) => s + Math.max(x.figure, 0.1), 0);
      if (!g.length) break;
      let given = 0;
      for (const x of g) { const take = Math.min(roomOf(x), (left * Math.max(x.figure, 0.1)) / w); fill.prop.set(x.id, (fill.prop.get(x.id) ?? 0) + take); given += take; }
      left -= given;
    }
  }
  if (left > EPS) { // no bench room for it: back to the starters, each his share of what the caps had sent him (all of it: his capped fill as it was)
    const k = left / extra;
    for (const [id, w] of was) { fill.prop.set(id, (fill.prop.get(id) ?? 0) + k * (w.prop - (open.prop.get(id) ?? 0))); fill.plus.set(id, (fill.plus.get(id) ?? 0) + k * (w.plus - (open.plus.get(id) ?? 0))); }
  }
  // the notes' lists on the final totals (code review 12-01, finding 4): past the cap, past his own ceiling, a plain bench man past the lowest starter
  const hardOf = (x) => Math.max(x.hard ?? x.ceiling, x.ceiling), low = lowStarter(), got = (x) => add(fill, x.id) > EPS;
  fill.over = items.filter((x) => got(x) && total(x) > hardOf(x) + EPS).map((x) => ({ id: x.id, total: total(x) }));
  fill.pastCeiling = items.filter((x) => got(x) && total(x) > x.ceiling + EPS && total(x) <= hardOf(x) + EPS && (x.starter || x.bplus)).map((x) => ({ id: x.id, total: total(x) }));
  fill.passed = items.filter((x) => got(x) && !x.starter && !x.bplus && total(x) > low + EPS).map((x) => ({ id: x.id, total: total(x) }));
  return { ...fill, kept: extra - Math.max(0, left) };
}
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

/** The lead's 4:18 PM 12-01 ruling (Bench+ >= Bench, the spot rule of Adam 11-17 and 3:34 PM 11-18 kept): a Bench+ man with no start never below the figure of the spot he would hold as a plain bench man (x.plainFig); his floor; said. */
export function plainFloored(x, r) {
  const lo = x.plainFig;
  if (!r || x.sOwn || !isNum(lo) || !isNum(r.value) || r.value >= lo - EPS) return r; // 4:57 PM: a man with starts takes his own figure off the bench, no spot floor
  return { ...r, value: lo, floorAt: lo, label: { ...r.label, bench_floor: r1(lo) }, words: `${r.words}; never less than he would get as a plain bench man (bench spot ${x.plainSpot}: ${r1(lo)}), so ${r1(lo)}` };
}

/**
 * The lead's 4:38 PM 12-01 ruling ("a man never gains minutes by being benched"): a bench or Bench+ man with starts this season (x.sOwn, his own starter figure) is capped at it; a bench man with no
 * start is unchanged (his spot's figure, Adam 11-17 and 3:34 PM 11-18). Also his floor when lowered; said. null stays null.
 */
export function startCapped(x, r) {
  const hi = x.sOwn?.value;
  if (!r || !isNum(hi) || !isNum(r.value) || r.value <= hi + EPS) return r;
  return { ...r, value: hi, floorAt: isNum(r.floorAt) ? Math.min(r.floorAt, hi) : r.floorAt, label: { ...r.label, value: r1(hi), start_cap: r1(r.value) }, words: `${r.words}; never more than his own figure as a starter, ${r1(hi)} (${x.sOwn.words}): nobody gains minutes by being benched, so ${r1(hi)}` };
}

/** Rule b of the lead's 3:38 PM 12-01 note: his figure as a starter never below his own figure off the bench (x.bpOwn, the same method); also his trim floor; said. */
export function ownBenchFloored(x, r) {
  // a starter with no start the plan also places on the bench (the shadow placement, x.benchFig: a man moved into the five; Adam 4:02 PM 11-18) is never below that spot's figure either (code review
  // 12-01, item 2); a man with starts would take his own figure off the bench there (the lead's 4:57 PM ruling), and a regular starter has no bench place in the plan
  const hasStarts = x.rows.some((g) => g.started === true), own = x.bpOwn?.value, spot = !hasStarts && isNum(x.benchFig) && x.benchFig > 0 ? x.benchFig : null, lo = Math.max(isNum(own) ? own : -Infinity, isNum(spot) ? spot : -Infinity);
  if (!isNum(lo) || !isNum(r.value) || r.value >= lo - EPS) return r;
  const why = isNum(spot) && spot >= lo - EPS ? `the figure he would have off the bench, bench spot ${x.benchSpot} (${r1(spot)})` : `his own figure off the bench, ${x.bpOwn.how === "ratio" ? x.bpOwn.words : `${r1(lo)} (${x.bpOwn.words})`}`;
  return { ...r, value: lo, floorAt: lo, label: { ...r.label, bench_floor: r1(lo) }, words: `${r.words}; never less than ${why}, so ${r1(lo)}` };
}

/**
 * Adam 4:02 PM 11-18 (path sweep 11-20): a man moved into the five (movedIn) takes at least x.benchFloor, his figure off the bench in this team view (tierPlan), also his trim floor; said; missing stays missing.
 * Builder A2, 12-02 (Adam 12-02: nobody is worse off for any promotion): that figure is the higher of our engine's and the blended one he would show there (bench-floor.js usualFloor), and a Bench+ man his
 * mark moved up from the plain bench takes his figure as that plain bench man the same way.
 */
export function benchFloored(x, r) {
  const lo = x.benchFloor;
  // builder A2, 12-02 (11-14 CLE, Khalifa Diop: 25.26 off the bench, moved into the five by Tyson's Out with no starter figure of ours, went to 0; Adam 12-02: no healthy teammate loses minutes when a man
  // goes Out, over every other rule): with no starter figure, his own figure off the bench tonight is the one figure of ours for him, used and said, never a guess (RULES R1)
  if (isNum(lo) && lo > 0 && x.tier === "starter" && !isNum(r.value)) return { ...r, value: lo, cap: isNum(r.cap) ? r.cap : MINUTES_CAP, floorAt: lo, label: { ...r.label, bench_floor: r1(lo) }, markKind: "no_starts_starter", mark: `no starter figure of ours, so his figure off the bench tonight, ${r1(lo)} (a man moved into the five never gets less)`, words: `Starter: no starter figure of ours, so his figure off the bench tonight, ${r1(lo)} (with the team fill, as shown): a man moved into the five never gets less` };
  if (!isNum(lo) || !isNum(r.value)) return r;
  if (r.value >= lo - EPS) return { ...r, floorAt: Math.max(isNum(r.floorAt) ? r.floorAt : r.value, lo) };
  const where = x.tier === "bench_plus" ? "as a plain bench man tonight" : "off the bench tonight";
  return { ...r, value: lo, floorAt: lo, label: { ...r.label, bench_floor: r1(lo) }, words: `${r.words}; never less than he would get ${where}: ${r1(lo)} (his figure there with the team fill), so ${r1(lo)}` };
}
