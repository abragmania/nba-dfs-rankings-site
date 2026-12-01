// The floors and caps between a man's role figures (rule b of the lead's 3:38 PM 12-01 note: Starter >= Bench+ >= Bench before the fill to 240), moved out of tiers.js unchanged on 12-01 (its 600-line
// ceiling), then the lead's 4:57 PM ruling: the spot floor never applies to a man with starts of his own. Pure; runs in the browser too (the console page). Each takes tiers.js's man x and a figure r
// ({ value, floorAt, label, words, ... }) and returns the figure, raised or lowered and said, or r as it was. Tests: tests/role_figures.test.mjs and the tiers tests through tierPlan.

const EPS = 1e-9;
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

/** Adam 4:02 PM 11-18 (path sweep 11-20): a man moved into the five (movedIn) takes at least x.benchFloor, his figure off the bench in this team view (tierPlan), also his trim floor; said; missing stays missing. */
export function benchFloored(x, r) {
  const lo = x.benchFloor;
  if (!isNum(lo) || !isNum(r.value)) return r;
  if (r.value >= lo - EPS) return { ...r, floorAt: Math.max(isNum(r.floorAt) ? r.floorAt : r.value, lo) };
  return { ...r, value: lo, floorAt: lo, label: { ...r.label, bench_floor: r1(lo) }, words: `${r.words}; never less than he would get off the bench tonight: ${r1(lo)} (his figure there with the team fill), so ${r1(lo)}` };
}
