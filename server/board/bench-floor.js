// The bench floor of a man moved into the five (Adam 4:02 PM 11-18: "never less than he would get off the bench"; path sweep 11-20), split out of tiers.js: each man moved into tonight's five is floored at
// his figure, team fill included, in this same team view with him on the bench and the man who would start in his place starting (standIn). Pure; runs in the browser too (the console page), so nothing is
// imported here: tiers.js passes its plan pass and its promoted-man test in. Tests: tests/slide_bench.test.mjs.

/** A man in tonight's five who would be on the bench without the move: promoted into an Out starter's place (isPromoted), or not his column's top on tonight's chart (a confirmed five's or a Starter mark's man), or with no position chart, not in the standing top five. */
const movedIn = (m, flagged, isPromoted) => m.in_five === true && (isPromoted(m, flagged) || m.chart_top === false || (m.chart_top === undefined && m.top5 === false));
/** The same man off the bench, at his place on the healthy chart (as the shadow placement reads it). */
const benchAs = (m) => ({ ...m, in_five: false, replaces: [], ...(m.depth !== undefined ? { depth: { pos: m.healthy?.pos ?? m.depth.pos ?? null, rank: m.healthy?.rank ?? null, idx: m.healthy?.idx ?? null, src: m.depth.src } } : {}) });
/** The stand-in in the five in m's place (his depth as a man of the five; m's Out starters his to replace). */
const startAs = (s, m) => ({ ...s, in_five: true, replaces: m.replaces ?? [], ...(s.depth !== undefined ? { depth: { pos: s.depth.pos ?? null, rank: null, idx: s.depth.idx ?? null, src: s.depth.src } } : {}) });

/** The man who would start in m's place were m on the bench: a healthy starter left out of the five, else a standing top-five man left out of it (the lead's ruling (b), 12-02: the man m's move
 *  displaced, so m's figure off the bench is the one he had before the move), else the first man off the bench at m's position, else the first man off the bench; none marked; null with none. */
export function standIn(men, m, spotOf) {
  const free = men.filter((y) => !y.in_five && y.tier_force == null && Number.isFinite(spotOf(y.id))).sort((a, b) => spotOf(a.id) - spotOf(b.id)), posOf = (y) => y.healthy?.pos ?? y.depth?.pos ?? (y.positions ?? [])[0] ?? null;
  // a standing top-five man out of the five next (the lead's 12-02 review: 11-02 DAL, the Starter mark on Sasser took Naji Marshall's place, so with no mark Marshall starts)
  // with no chart, the five came from the starter flags: the flagged man out of it is who started before the move
  return free.find((y) => y.healthy?.starter === true) ?? free.find((y) => y.top5 === true) ?? (men.some((y) => y.healthy) ? null : free.find((y) => y.starter_flag === true)) ?? free.find((y) => y.top5 === true) ?? free.find((y) => posOf(y) !== null && posOf(y) === posOf(m)) ?? free[0] ?? null;
}

/** A man his mark (or the news's call) puts on Bench+ (args.men's tier_force), as the Bench+ rule would place him with no mark: the plan then says whether that is a plain bench man (a move up). */
const unmarked = (m) => { const { tier_force: _t, tier_force_by: _b, ...rest } = m; return rest; };

/**
 * His floor from the plan of the team with him in his usual role (men: that plan's men): the higher of our engine's figure for him there and, with args.blend (the minutes blend the caller runs on the
 * plan, minutes-blend.js blendPlan), the blended figure he would show there (builder A2, 12-02; Adam 12-02: nobody is worse off for any promotion, a man moved up a role ends at or above his shown minutes
 * before the move). null when neither is a number.
 */
function usualFloor(args, flagged, planOnce, men, id) {
  const plan = planOnce({ ...args, flagged, men }), eng = plan.byId.get(id)?.auto;
  let shown = null;
  if (typeof args.blend === "function") shown = args.blend(plan, men)?.byId?.get(id)?.auto ?? null;
  const vs = [eng, shown].filter(Number.isFinite);
  return { floor: vs.length ? Math.max(...vs) : null, shown: Number.isFinite(shown) ? shown : null, eng: Number.isFinite(eng) ? eng : null, tier: plan.byId.get(id)?.tier ?? null };
}

/**
 * The plan with each moved man's bench floor (tiers.js tierPlan). args: tierPlan's (args.blend: optional, (plan, men) -> the blended plan); flagged: tiers.js's; planOnce(args) -> plan (tiers.js's one pass; reads
 * args.benchFloors: Map id -> floor); isPromoted(m, flagged). A man moved into the five takes his figure with him on the bench and the stand-in starting; a man his mark puts on Bench+ whom the Bench+ rule
 * makes a plain bench man takes his figure as that plain bench man (builder A2, 12-02: 11-12 PHI, Jabari Walker marked Bench+ fell 15.39 to 15.29). A moved man with no man to start in his place (standIn
 * null) gets no floor, said in the team's notes (G62). Returns the plan.
 */
export function withBenchFloors(args, flagged, planOnce, isPromoted) {
  const moved = args.men.filter((m) => movedIn(m, flagged, isPromoted)), marked = args.men.filter((m) => m.tier_force === "bench_plus" && m.in_five !== true && m.was_starter !== true); // was_starter: a mark that moved him down out of the five is no move up
  // Q34's guard for a role his marks moved (up or down) is judged on the team with no mark at all, one shared pass (console-tier.js noMarkGuard, the lead's ruling of 12-03); these floors are our engine's own
  if (!moved.length && !marked.length) return planOnce({ ...args, flagged });
  const first = planOnce({ ...args, flagged }), spotOf = (id) => first.byId.get(id)?.spot ?? Infinity, benchFloors = new Map(), noStandIn = [], unmarkedOf = new Map();
  for (const m of moved) {
    const s = standIn(args.men, m, spotOf);
    if (!s) { noStandIn.push(m.name); unmarkedOf.set(m.id, { fig: null, dir: "up" }); continue; }
    // builder A2, 12-02 (11-14 CLE, Diop marked Starter; 11-18 PHI, Philon in a confirmed five): the man his move put on the bench is not always the stand-in the rule names, so the first man off
    // the bench tonight stands in too, and the higher of the two figures is his floor (nobody is worse off for a promotion)
    const first1 = args.men.filter((y) => !y.in_five && y.tier_force == null && Number.isFinite(spotOf(y.id))).sort((a, b) => spotOf(a.id) - spotOf(b.id))[0];
    const offs = [s, ...(first1 && first1 !== s ? [first1] : [])].map((t) => usualFloor(args, flagged, planOnce, args.men.map((y) => (y === m ? benchAs(m) : y === t ? startAs(t, m) : y)), m.id));
    const floors = offs.map((o) => o.floor).filter(Number.isFinite), shown = offs.map((o) => o.shown).filter(Number.isFinite);
    if (floors.length) benchFloors.set(m.id, Math.max(...floors));
    // Q34: the blend never puts him below what he shows off the bench; every man moved in is stamped (fig null without the blend)
    unmarkedOf.set(m.id, { fig: shown.length ? Math.max(...shown) : null, dir: "up" });
  }
  for (const m of marked) {
    const off = usualFloor(args, flagged, planOnce, args.men.map((y) => (y === m ? unmarked(m) : y)), m.id);
    // only a move up (the Bench+ rule would leave him a plain bench man), and only the blended figure he would show there: our engine's own Bench+ floors stand as they were (plainFloored)
    if (off.tier === "bench" && Number.isFinite(off.shown)) { benchFloors.set(m.id, off.shown); unmarkedOf.set(m.id, { fig: off.shown, dir: "up" }); }
  }
  const plan = benchFloors.size ? planOnce({ ...args, flagged, benchFloors }) : first;
  for (const [id, u] of unmarkedOf) if (plan.byId.has(id)) plan.byId.set(id, { ...plan.byId.get(id), unmarked: u }); // read by the minutes blend (minutes-blend.js blendRows); a man his marks moved takes the no-mark pass's instead
  if (noStandIn.length) plan.notes.push(`No man off the bench could start in the place of ${noStandIn.join(", ")}, so ${noStandIn.length === 1 ? "his" : "their"} figure off the bench is not known and no bench floor is set (Adam 4:02 PM 11-18)`);
  return plan;
}