// The minutes blend (Adam 9:49 AM 11-25, "let's do it"; TwoGun dropped 1:36 PM 12-01, "drop twogun but continue showing his minutes projection"): the board's minutes are the plain average of
// our minutes engine and the minutes predictor, fitted to 240. The nightly scoreboard (data/cache/minutes-score/latest.json, 27 nights to 11-30) had engine+predictor 4.48 average miss against
// the engine+TwoGun+predictor average 4.51 and the board 4.54. TwoGun's minutes are no input to any figure here: blendInput still ships them and each man's `models` still records them (shown
// beside ours), but no member reads them. One copy, run by the board's engine (server/minutes/personal-view.js teamPlan), the Console in the browser (console-tier.js tierScenario) and so the
// scoreboard's `board` column (tools/minutes_backtest.mjs, through the engine). The models are one list, BLEND_MEMBERS.
// Rules (the lead's rulings of 11-25 and the code review of 11-25):
//  1. Per man playing: the average of the members that have him. Our engine has him when its plan gives a figure; the predictor when his box-score id is in its team profile (a "twogun" member,
//     only in an older input or a test, has him when TwoGun's minutes are above 0 and Adam has not put him back In). Who lacks a model is counted in the team's notes (G62).
//     A man no model has keeps no figure, said; the others are fitted without him (review item 6).
//  2. The predictor runs on tonight's five (the plan's starters) and the men not playing, as the scoreboard ran it; a team it cannot run for averages the other members, said in the notes, and
//     what it ran short of (set-aside boxes, positions, raised caps, men off the board it counts as playing) is named (review item 3).
//  3. Then the team is fitted back to 240 in proportion, each man held to his cap (the engine's ceiling for him, at most 36 unless he is a starter whose own engine figure is above 36 or his cap
//     override sets it; past 36 only when 240 cannot be reached otherwise, named). Adam's yes to Q26 (8:53 PM 12-02): the starter floor and the Bench+ average are no floors here any more, so a
//     starter's or a Bench+ man's recent trend may pull him under his season figure (replay, 28 nights: those floors cost the board on the starters they held); our engine still keeps them in its
//     own figure (tiers.js rules 2 and 3b, Adam 11-17 and 11-18). A man moved into the five tonight (not in the five with no mark) keeps his starter figure as a floor (the lead's ruling of 12-02).
//     Kept as the engine has them, outside the blend: a standing usual override, a cap override at or below his figure and a minutes restriction in the news (tiers.js rules 4 and 4b; review item 10).
//     The starter line (fitTeamBlend) is off by default (STARTER_LINE: it scored worse); on, every man it or a floor moves MOVE_SAID or more is named on his row and in the team's notes (review
//     item 2). Typed minutes and standing minutes overrides replace a man's figure after this, as before (figures.js).
//  4. Adam 9:29 AM 12-02 ("minutes by role ... without any ... auto-reversions to season average"): the predictor learns from history and sees none of his marks, chart drags or the engine's spots, so
//     (a) Q34 (Adam 9:30 AM 12-03, replacing the hold at our engine's figure): a man whose role tonight differs from his usual one (roleChangeWhy) is blended like everyone else; moved up, never below
//     the higher of his new role's figure and what he shows with no mark; moved down by a mark, never above what he shows with no mark (`unmarked`: the team planned with every mark removed, the lead's ruling of 12-03, console-tier.js noMarkGuard; a
//     cap that would hold a man moved up under it is lifted to it, said);
//     (b) a plain bench man whose role changed has a role floor, our engine's figure for his spot before the fill (kept apart from the entry's `floor`), for the checks below; no other plain bench
//     man has one (the lead's ruling of 12-02, from the replay);
//     (c) a man the predictor has no games for is lacking there, never averaged with its 0; (d) a benched man with starts never above his own starter figure (sCap, capsOf);
//     (e) the final figures are checked (roleBreaches: rule R15, the start cap, the role floors), each breach named in the team's notes and carried on `role_check` for the board's self-check.
// The input (server/minutes/predictor-inputs.js blendInput) is plain JSON, so the server and the page read the same numbers. Pure; tests/minutes_blend.test.mjs. Words: minutes-blend-words.js.
import { isNum } from "./figures.js";
import { MINUTES_CAP } from "./team-fill.js";
import { predictTeamMinutes, profileFromJson, chartFromJson } from "./predictor-core.js";
import { blendNotes, manWords } from "./minutes-blend-words.js";

export { blendSummary, blendFootText } from "./minutes-blend-words.js";
export const BLEND_MEMBERS = Object.freeze(["engine", "predictor"]); // Adam 1:36 PM 12-01: TwoGun out of the blend, its minutes still shown
/**
 * The starter line, OFF (code review 11-25, item 2: kept only if it does not worsen the board's average miss). Scored 11-25 on the 22 nights with a box score (3,634 men, box-score actuals, the board
 * column as of lock): line on 4.685, bench hold only ("hold") 4.685, line off 4.679 (our engine alone 4.910, TwoGun 5.215, the predictor 5.337). The input's starter_line (true, false or "hold";
 * NBADFS_BLEND_STARTER_LINE=on|off|hold in predictor-inputs.js) sets it per run; the fit, the caps and Adam's floors stand either way.
 */
export const STARTER_LINE = false;
export const MARK_STEP = 0.25; // Q34 (Adam 9:30 AM 12-03): a man whose role a mark moved ends at least this far the way it was meant from what he shows unmarked (a 0.05 move is no move to the path sweep)
export const MOVE_SAID = 0.5; // minutes a rule must move a man before it is named on his row and in the notes (review item 2)
const TEAM = 240, EPS = 1e-9;

/** One man's average over the members that have a figure: { value (null when none has), used, lacking }. figs: { member: number or null }. Pure. */
export function blendMan(figs, members = BLEND_MEMBERS) {
  const used = members.filter((m) => isNum(figs[m])), lacking = members.filter((m) => !isNum(figs[m]));
  return { value: used.length ? used.reduce((s, m) => s + figs[m], 0) / used.length : null, used, lacking };
}

/**
 * Path sweep 12-01 (the lead's 4:57 PM order, "fix the order of steps"): the team must come down by `need`: the lift a model gave a man above our engine's own figure for him (x.eng) goes first, in
 * the engine's trim order (Adam 9:50 AM 11-18: the plain bench, then Bench+ men, then starters; x.tier), each group in proportion to its men's lifts; past every lift, all are cut in proportion to
 * what is left of them. So a floor, or a man only our engine has, never takes from a healthy teammate's own engine figure while a lift is there to give. Map id -> value, or null when nothing need
 * come down (the plain proportional fit then). Pure.
 */
function shrinkByLift(free, need) {
  if (!(need > EPS) || !free.some((x) => isNum(x.eng))) return null;
  const v = (x) => Math.max(x.v, 0), lift = (x) => (isNum(x.eng) ? Math.max(0, v(x) - x.eng) : 0), out = new Map(free.map((x) => [x.id, v(x)]));
  let left = need;
  for (const tier of ["bench", "bench_plus", "starter", null]) {
    const g = free.filter((x) => (tier === null ? !["bench", "bench_plus", "starter"].includes(x.tier) : x.tier === tier) && lift(x) > 0), s = g.reduce((a, x) => a + lift(x), 0);
    if (s <= EPS || left <= EPS) continue;
    const take = Math.min(left, s);
    for (const x of g) out.set(x.id, out.get(x.id) - (take * lift(x)) / s);
    left -= take;
  }
  if (left > EPS) { const tot = [...out.values()].reduce((a, b) => a + b, 0), k = tot > 0 ? Math.max(0, tot - left) / tot : 0; for (const [id, val] of out) out.set(id, val * k); }
  return out;
}

/**
 * Fits the free men's values in proportion to `target`, each between his floor (none: 0) and his cap: Map id -> minutes. items: [{ id, v, cap, floor }]. In rounds, the side further out of bounds
 * is held first (the men past their caps at them, or the men under their floors at them) and the rest refitted to what is left. What the caps cannot hold stays short; floors past it stay over. Pure.
 */
export function fitCapped(items, target) {
  const out = new Map(), floorOf = (x) => (isNum(x.floor) ? Math.min(Math.max(x.floor, 0), x.cap) : 0), mine = new Set();
  let free = items.filter((x) => x.v > 0 || floorOf(x) > 0);
  for (const x of items) if (!free.includes(x)) out.set(x.id, 0);
  for (let guard = 0; guard < 60 && free.length; guard++) {
    const left = Math.max(0, target - [...mine].reduce((s, id) => s + out.get(id), 0)), tot = free.reduce((s, x) => s + Math.max(x.v, 0), 0);
    const cutTo = shrinkByLift(free, tot - left); // path sweep 12-01 (the lead's 4:57 PM order): coming down, the models' lifts above our engine go first (shrinkByLift)
    const val = (x) => (cutTo ? cutTo.get(x.id) : tot > 0 ? (Math.max(x.v, 0) / tot) * left : 0);
    const over = free.filter((x) => val(x) > x.cap + EPS), under = free.filter((x) => val(x) < floorOf(x) - EPS);
    if (!over.length && !under.length) { for (const x of free) out.set(x.id, val(x)); return out; }
    const ov = over.reduce((s, x) => s + val(x) - x.cap, 0), un = under.reduce((s, x) => s + floorOf(x) - val(x), 0), capSide = ov >= un, fix = capSide ? over : under;
    for (const x of fix) { out.set(x.id, capSide ? x.cap : floorOf(x)); mine.add(x.id); }
    free = free.filter((x) => !fix.includes(x));
  }
  for (const x of free) out.set(x.id, floorOf(x)); // the guard ran out (never seen): each at his floor, so nothing is missing
  return out;
}

/** One round of the fit: the fixed and held men as they are, the free men fitted to what is left: { fit, clamped (what the kept men add past the target, 0 when none) }. Pure. */
function fitRound(men, fixed, held, target) {
  const left = target - [...fixed.values(), ...held.values()].reduce((s, v) => s + v, 0);
  const free = men.filter((m) => !fixed.has(m.id) && !held.has(m.id)).map((m) => ({ id: m.id, v: m.v, cap: m.cap, floor: m.floor, eng: m.eng, tier: m.tier })); // eng, tier: the lift above our engine goes first, in the trim order, when the team comes down (shrinkByLift)
  return { fit: new Map([...fixed, ...held, ...fitCapped(free, Math.max(0, left))]), clamped: left < -EPS ? -left : 0 }; // review item 5: never a negative share; the excess is named
}

/**
 * The team fitted to 240 (rule 3): men [{ id, v, cap, floor, tier, fixed (a value kept as is, or null), eng (our engine's own figure), top (his highest model figure) }] ->
 * { fit: Map id -> minutes, above: [ids], moved: [{ id, kind ("lift" | "hold"), from, to }], clamped, first (the fit before the line) }.
 * In rounds: (a) the starter line (starterLine true only; off by default): a starter below a plain bench man is lifted toward that man's figure, up to his own highest model figure and his cap: a
 * model that does not know he starts tonight must not pull the bench down with him; (b) always, rule R15 as a hold (the review of 692ea0ba, 12-02: with no starter floor since Q26 a starter the
 * predictor pulls down spreads his loss over every free man, plain bench men too): a free plain bench man above both the lowest starter and his own role figure (r15Bound) is held at that bound,
 * never below his floor, and the freed minutes refitted to the others, until nobody more is held. A man our engine itself had above its lowest starter is not held (roleBreaches names him); a
 * round whose refit cannot place the freed minutes (every other man at his cap) is undone, so the team still reaches 240 and roleBreaches names the breach. A man left above the lowest starter is
 * in `above`, for the notes. Pure.
 */
export function fitTeamBlend(men, target = TEAM, { starterLine = STARTER_LINE } = {}) {
  const fixed = new Map(men.filter((m) => isNum(m.fixed)).map((m) => [m.id, m.fixed])), held = new Map(), above = new Set(), how = new Map();
  const free = (m) => !fixed.has(m.id) && !held.has(m.id), starters = men.filter((m) => m.tier === "starter");
  const engAbove = engineAboveLow(men), total = (f) => [...f.values()].reduce((s, v) => s + v, 0);
  let r = fitRound(men, fixed, held, target);
  const first = r.fit;
  for (let round = 0; round < men.length + 8 && starters.length; round++) {
    const fit = r.fit, bench = men.filter((m) => m.tier === "bench" && free(m)), topBench = Math.max(0, ...bench.map((m) => fit.get(m.id)));
    const lift = starterLine === true ? starters.filter((s) => free(s) && fit.get(s.id) < topBench - EPS && isNum(s.top) && s.top > fit.get(s.id) + EPS) : []; // "hold" or off: part (b) only
    if (lift.length) { for (const s of lift) { held.set(s.id, Math.max(fit.get(s.id), Math.min(topBench, s.top, s.cap))); how.set(s.id, "lift"); } r = fitRound(men, fixed, held, target); continue; }
    const low = Math.min(...starters.map((s) => fit.get(s.id)));
    const over = bench.filter((m) => !engAbove(m) && fit.get(m.id) > r15Bound(m, low) + EPS);
    if (!over.length) break;
    const added = over.map((m) => ({ m, at: Math.min(fit.get(m.id), Math.max(r15Bound(m, low), isNum(m.floor) ? m.floor : 0)) })); // never below his floor (a moved man's spot figure, a put-back bar)
    for (const { m, at } of added) { held.set(m.id, at); how.set(m.id, "hold"); }
    const next = fitRound(men, fixed, held, target);
    if (total(next.fit) < total(fit) - 0.05) { for (const { m } of added) { held.delete(m.id); how.delete(m.id); } break; } // nobody can take the freed minutes: undone, 240 first
    for (const { m, at } of added) if (at > low + EPS) above.add(m.id);
    r = next;
  }
  const fit = r.fit, low = starters.length ? Math.min(...starters.map((s) => fit.get(s.id))) : null;
  if (low !== null) for (const m of men) if (m.tier === "bench" && engAbove(m) && fit.get(m.id) > low + EPS) above.add(m.id);
  const moved = [...how].map(([id, kind]) => ({ id, kind, from: first.get(id), to: fit.get(id) })).filter((x) => Math.abs(x.to - x.from) >= MOVE_SAID);
  // `above` is said only with the starter line on or "hold", as before; with it off roleBreaches' R15 note names a man past his bound (no second note for the same men)
  const sayAbove = starterLine === true || starterLine === "hold";
  return { fit, above: sayAbove ? [...above].filter((id) => low !== null && fit.get(id) > low + EPS) : [], moved, clamped: r.clamped, first };
}

/** Rule R15's bound for a plain bench man (Adam 11:41 AM 12-02): the higher of the lowest starter and his own role figure before the fill (m.own, else his entry's figure, e.figure). Pure. */
function r15Bound(m, low) {
  const own = isNum(m.own) ? m.own : isNum(m.e?.figure) ? m.e.figure : null;
  return isNum(own) ? Math.max(low, own) : low;
}

/** (m) -> true for a plain bench man our engine itself had above its lowest starter (as roleBreaches reads engine_above_low): R15 does not hold him, his team note names him. Pure. */
function engineAboveLow(men) {
  const eng = men.filter((m) => m.tier === "starter" && isNum(m.eng)).map((m) => m.eng), engLow = eng.length ? Math.min(...eng) : null;
  return (m) => m.tier === "bench" && isNum(m.eng) && engLow !== null && m.eng > engLow + SAY;
}

/**
 * The predictor's minutes for the playing men: { byId: Map dk id -> minutes, known: Set dk ids it has games for, notes: { posMissing, capUsed } } or { missing }. input: blendInput's predictor part. Pure.
 */
export function predictorFigures(pred, playing, starters) {
  if (!pred || pred.missing) return { missing: pred?.missing ?? "no predictor input was made" };
  const profile = profileFromJson(pred.profile), on = new Set(playing);
  const out = new Set([...pred.men.filter((m) => !String(m.key).startsWith("out:") && !on.has(m.key)).map((m) => m.key), ...(pred.off_out ?? [])]);
  // the depth-chart prior (Adam 10:06 AM 11-25): the input's chart and setting as the server read them (predictor-inputs.js chartPart); an input made before it carries neither, so it is off
  const res = predictTeamMinutes(profile, { men: pred.men.map((m) => ({ key: m.key, id: m.id })), five: starters, out, pos: new Map(pred.pos ?? []), chart: chartFromJson(pred.chart ?? null), chartPrior: pred.chart_prior ?? null });
  const byId = new Map(), known = new Set();
  for (const m of pred.men) if (on.has(m.key)) { byId.set(m.key, res.byKey.get(m.key).minutes); if (profile.byId.has(m.id)) known.add(m.key); }
  // the lock five (Adam 10:06 AM 11-25): the predictor runs on tonight's starters, which are the pages' confirmed five whenever one is applied; which it was is said (G62)
  const conf = pred.confirmed_five ?? null, five = !conf ? "guess" : conf.length === starters.length && conf.every((id) => starters.includes(id)) ? "confirmed" : "not the confirmed five";
  return { byId, known, notes: { posMissing: res.notes.posMissing ?? 0, capUsed: res.notes.capUsed ?? null, chartOor: res.notes.chartOor ?? 0, chartMoved: (res.notes.chartMoved ?? []).filter((k) => on.has(k)),
    returnHeld: (res.notes.returnHeld ?? []).filter((k) => on.has(k)), five, // the men the return prior held (predictor-return.js; code review 11-29, item 6)
    ...(res.notes.roleMoved ? { roleMoved: res.notes.roleMoved.filter((k) => on.has(k)) } : {}), // the men the role input moved (predictor-role.js; code review of 12-02, item 1), only when it is on
    ...(res.notes.playCalls ? { playCalls: res.notes.playCalls.filter((c) => on.has(c.key)) } : {}) } }; // the chance-to-play estimate's men with their counts (predictor-play.js), only when on
}

/**
 * A man's caps in the fit (rule 3): cap, the engine's ceiling for him held at 36, unless he is a starter whose own engine figure is above 36 (then that figure) or his standing cap override sets the
 * ceiling (e.used has "cap"; then it is his cap as set); wide, the engine's ceiling and figure unheld, used only when 240 cannot be reached under the caps. e: the plan's entry. Pure.
 */
export function capsOf(e) {
  const ceil = isNum(e.ceiling) ? e.ceiling : MINUTES_CAP, auto = isNum(e.auto) ? e.auto : 0;
  // Adam 9:29 AM 12-02 (item 3; the lead's 4:38 PM 12-01 ruling, "nobody gains minutes by being benched"): a benched man with starts is never fitted above his own starter figure (e.sCap), nor above our engine's figure when that is higher
  const hi = e.tier !== "starter" && isNum(e.sCap) ? Math.max(e.sCap, auto) : Infinity, held = (c) => ({ cap: Math.min(c.cap, hi), wide: Math.min(c.wide, hi) });
  if (Array.isArray(e.used) && e.used.includes("cap") && isNum(e.ceiling)) return held({ cap: e.ceiling, wide: e.ceiling });
  const cap = Math.min(ceil, MINUTES_CAP);
  return held({ cap: e.tier === "starter" && auto > MINUTES_CAP ? Math.max(cap, auto) : cap, wide: Math.max(ceil, auto, cap) });
}

/**
 * Adam 9:29 AM 12-02 (item 1): why a playing man's role tonight differs from his usual one, from our engine's inputs (the plan's men and entry), never TwoGun's flags; null when it does not or cannot be
 * told. m: the plan's input man (tier_force, chart_moved, in_five, healthy { starter, pos, rank }, top5, depth { pos, rank }); e: his plan entry. His usual starter role is the healthy chart's (our chart with
 * tonight's Out men in their places), else the standing top five; with neither on him, a starter or a benched starter is not called. Pure.
 */
export function roleChangeWhy(m, e) {
  return roleHold(m, e)?.why ?? null;
}

/**
 * roleChangeWhy's answer with how he is held: { why, kind }. kind "role" (a mark, a move into or out of the five): our engine's figure for his role stands, outside the blend; kind "spot" (a move along
 * the bench: his drag or standing move, a spot earlier than his usual one, a rise in his column; the lead's ruling of 12-02): blended as any man, never below our engine's figure for his new spot (his
 * role floor) in the fit or the board's self-check, so the fit takes from him only what is above it. null with no change. Pure.
 */
export function roleHold(m, e) {
  if (!m || !e || !isNum(e.auto)) return null;
  const role = (why) => ({ why, kind: "role" }), spot = (why) => ({ why, kind: "spot" });
  if (m.tier_force !== undefined && m.tier_force !== null) return role(m.tier_force_by === "news" ? "the lineup news's role call" : "your role mark");
  const usual = m.healthy ? m.healthy.starter === true : typeof m.top5 === "boolean" ? m.top5 : null;
  if (usual === false && e.tier === "starter") return role("moved into tonight's five");
  if (usual === true && e.tier !== "starter") return role("a usual starter on the bench tonight");
  if (e.tier === "starter") return null;
  if (m.chart_moved === true) return spot("your depth-chart move names him");
  if (m.depth_moved === true) return spot("your drag on our depth chart moves him");
  // the lead's ruling of 12-02: a bench spot earlier than his usual one (tiers.js usual_spot, the healthy chart with the recent Out men back) is a role change whatever column moved
  if (Number.isFinite(e.spot) && Number.isFinite(e.usual_spot) && e.spot < e.usual_spot) return spot(`moved up the bench (spot ${e.usual_spot} to ${e.spot})`);
  const now = m.depth?.rank, was = m.healthy?.rank; // bench places in his column, the five left out (depth-cols.js depthPlaces): higher tonight than on the healthy chart = men above him are Out or in the five
  if (Number.isFinite(now) && Number.isFinite(was) && now < was && m.depth.pos === m.healthy.pos) return spot(`risen on our depth chart tonight (${m.depth.pos} bench ${was} to ${now})`);
  return null;
}

/** The fit under the caps; when the team cannot reach 240 under them, again with the wide caps, the men then past 36 in `past` (named in the notes). rows: blendPlan's. Pure. */
export function fitWithCaps(rows, opts = {}) {
  const first = fitTeamBlend(rows, TEAM, opts), sum = (f) => [...f.values()].reduce((s, v) => s + v, 0);
  if (sum(first.fit) > TEAM - 0.05 || !rows.some((r) => r.wide > r.cap + EPS)) return { ...first, past: [] };
  const second = fitTeamBlend(rows.map((r) => ({ ...r, cap: r.wide })), TEAM, opts);
  return { ...second, past: rows.filter((r) => !isNum(r.fixed) && second.fit.get(r.id) > r.cap + EPS && second.fit.get(r.id) > MINUTES_CAP + EPS).map((r) => r.id) };
}

/** Why a man is kept as the engine has him, outside the blend (rule 3, review item 10), or null: his standing usual override, a minutes restriction, his cap override at or below his figure. */
function keptWhy(e) {
  if (!isNum(e.auto)) return null;
  if (e.label?.kind === "override") return "your standing usual override is kept as set, outside the blend";
  if (e.restriction) return "his minutes restriction holds him as our engine has him, outside the blend";
  if (e.limited || isNum(e.label?.limit)) return "your cap override at or below his figure is a fixed limit, outside the blend";
  return null;
}

/** The blend's rows for the fit: one per playing man of the plan, with his figures, caps, floor and what keeps him. */
function blendRows(plan, men, input, members, pred) {
  const lacking = Object.fromEntries(members.map((m) => [m, []])), rows = [];
  for (const m of men.filter((x) => plan.byId.has(x.id))) {
    const e = plan.byId.get(m.id), tg = input.tg?.[m.id];
    // Adam 9:29 AM 12-02 (item 2, replacing the path sweep of 12-01): a man the predictor has no box-score games for (an injury returner, a call-up, a new signing) is lacking there, so his figure is our
    // engine's alone, never averaged with the predictor's 0; the lifts the predictor gave his teammates come off first when the team comes down (shrinkByLift); named in the team's notes (G62)
    const own = pred.known?.has(m.id) && isNum(pred.byId.get(m.id)) ? pred.byId.get(m.id) : null;
    const figs = { engine: isNum(e.auto) ? e.auto : null, twogun: !m.put_in && isNum(tg) && tg > 0 ? tg : null, predictor: own };
    const b = blendMan(figs, members), engineKept = keptWhy(e), hold = engineKept ? null : roleHold(m, e), role = hold?.why ?? null;
    // Q34 (Adam 9:30 AM 12-03, "delete the earlier rule that a man whose role i change is held at the engine's figure"): a role change is blended like everyone else; the guard below keeps the move
    // the way it was meant (up: never below what he shows unmarked; down: never above it; bench-floor.js `unmarked`). A move along the bench (the lead's ruling of 12-02) is held at its spot figure
    const kept = engineKept;
    for (const k of b.lacking) lacking[k].push(m.name);
    // Adam's yes to Q26 (8:53 PM 12-02): no starter floor and no Bench+ average here; a starter and a Bench+ man take the plain blend like everyone else. Adam 9:29 AM 12-02 with the lead's rulings
    // of 12-02: the plain bench's spot figure only for a man whose role or spot changed (the replay: on every plain bench man it held deep men the chance-to-play estimate rightly had near 0, all men
    // 4.50 to 4.74), so the fit and the board's self-check hold him to it
    // Q34: a move up (into the five, or a Bench+ mark from the plain bench) is held at the higher of his new role's figure (before the fill, as the path sweep reads it) and what he shows unmarked;
    // the move up is bench-floor.js's call (e.unmarked.dir, made inside tierPlan), the one calculation the board and the Console both run
    const up = e.unmarked?.dir === "up", movedIn = up && e.tier === "starter" && isNum(e.floor);
    // MARK_STEP: the guard holds him a step past what he shows unmarked, so the mark moves him (the path sweep's role-move checks)
    // the step never takes him past 36 (MINUTES_CAP) unless his figure with no mark is already past it (the narrowed sweep of 12-03, 11-14 CLE: men moved into the five from a no-mark 36.0)
    const guardUp = up && isNum(e.unmarked?.fig) ? Math.min(e.unmarked.fig + MARK_STEP, Math.max(e.unmarked.fig, MINUTES_CAP)) : null;
    const ups = up ? [movedIn ? e.floor : null, e.figure, guardUp].filter(isNum) : [], upFig = ups.length ? Math.max(...ups) : null;
    // the spot floor only for a move along the bench, never for a role change down (a starter marked Bench+ was floored at our engine's Bench+ figure, above his blend; Q34: a mark down never raises
    // him); a plain bench man whose role changed with no mark of his (a usual starter on the bench tonight: 11-04 OKC Cason Wallace, spot 2 to 1 with two starters Out) keeps the 12-02 role floor
    const markDown = !up && m.tier_force !== undefined && m.tier_force !== null;
    const floor0 = up && isNum(upFig) ? upFig : hold?.kind === "spot" || (role && e.tier === "bench" && !markDown) ? roleFloorOf(e) : null;
    const downCap = e.unmarked?.dir === "down" && isNum(e.unmarked.fig) ? Math.max(0, e.unmarked.fig - MARK_STEP) : null; // Q34: a move down never above what he shows unmarked
    // never above our engine's own final figure (its trim past every floor, said in its notes, MEM 11-18): the floors then add to no more than the engine's 240, so the fit always reaches it
    // the review of 12-02: a man Adam put back In never below his bar (tiers.js put_in_bar: the lower of his place's figure and the lowest rotation spot, above 0)
    const barWins = isNum(e.put_in_bar) && !(isNum(floor0) && floor0 > e.put_in_bar);
    // a move up's floor is not held to our engine's final figure (10-30 CHA O'Neale B -> B+: 20.98 to 21.0, the step lost to that cap); his cap still holds it (fitCapped)
    const floor1 = isNum(e.put_in_bar) ? Math.max(floor0 ?? 0, e.put_in_bar) : floor0, floorRaw = isNum(floor1) && isNum(e.auto) && !up ? Math.min(floor1, e.auto) : floor1;
    // the lead's ruling of 12-03 (Q34): a man moved up never ends below his figure with no mark plus the step; where his cap (his own starter figure on the bench, or his ceiling) would hold him under
    // that, the guard wins and the cap is lifted to it, said on his row (movedWords) and read by the start-cap check (roleBreaches)
    const caps0 = capsOf(e);
    const lift = isNum(guardUp) && caps0.cap < guardUp - EPS ? { from: caps0.cap, to: guardUp, kind: e.tier !== "starter" && isNum(e.sCap) && caps0.cap <= e.sCap + EPS ? "his own starter figure" : "his ceiling" } : null;
    const caps = lift ? { cap: guardUp, wide: Math.max(caps0.wide, guardUp) } : caps0, capped = isNum(downCap) ? { cap: Math.min(caps.cap, downCap), wide: Math.min(caps.wide, downCap) } : caps;
    // the floor the fit, the notes and the board's self-check read is held to his cap (the fit already does: fitCapped); floorRaw only says a move up's figures meet
    const floor = isNum(floorRaw) ? Math.min(floorRaw, capped.cap) : floorRaw;
    rows.push({ m, e, figs, b, kept, role, spot: hold?.kind === "spot", moved: up ? "up" : isNum(downCap) ? "down" : null, lift, id: m.id, v: b.value, ...capped, floor, floorRaw, floorKind: barWins ? BAR_FLOOR : up ? UP_FLOOR : SPOT_FLOOR, tier: e.tier, fixed: kept ? e.auto : null, eng: isNum(e.auto) ? e.auto : null, top: b.used.length ? Math.max(...b.used.map((k) => figs[k])) : null }); // floorKind: which floor holds him, for his words (floorMoves)
  }
  return { rows, lacking };
}

/** Adam 9:29 AM 12-02 (item 1; read only for a man whose role changed, the lead's ruling of 12-02): a plain bench or Bench+ man's role floor, our engine's figure for his spot before the fill (e.figure), never above its final figure (a team over 240 trims the plain bench first); null for a starter or with no figure. Pure. */
export function roleFloorOf(e) {
  // a Bench+ man moved up the bench too (the sweep after Q34, 11-20 NOP Derik Queen with three starters Out: 27.24 under his new spot's 27.45): Q26 lets only a man in his own place dip
  return (e.tier === "bench" || e.tier === "bench_plus") && isNum(e.figure) && isNum(e.auto) ? Math.min(e.figure, e.auto) : null;
}

/** The men a floor moved: at their floor after the fit and MOVE_SAID or more above where the fit without floors had them. Pure. */
function floorMoves(rows, fit, opts) {
  const withFloor = rows.filter((r) => isNum(r.floor) && !isNum(r.fixed));
  if (!withFloor.length) return [];
  const loose = fitWithCaps(rows.map((r) => ({ ...r, floor: null })), opts).fit;
  return withFloor.filter((r) => Math.abs(fit.get(r.id) - r.floor) < 0.05 && fit.get(r.id) - loose.get(r.id) >= MOVE_SAID)
    .map((r) => ({ id: r.id, kind: r.floorKind, from: loose.get(r.id), to: fit.get(r.id) })); // Q26 (12-02): a moved man's starter or spot figure, or the put-back bar, the only floors left
}
const SPOT_FLOOR = "bench spot"; // the lead's ruling of 12-02: a plain bench man moved along the bench, held at our engine's figure for his new spot (worded here; minutes-blend-words.js words the other floors)
const BAR_FLOOR = "put-back bar"; // the review of 12-02: a man Adam put back In, held at his bar (tiers.js put_in_bar; worded in minutes-blend-words.js)
const UP_FLOOR = "new role's figure"; // Q34 (Adam 9:30 AM 12-03) and the lead's ruling of 12-02: a man moved up a role, held at his new role's figure or what he shows unmarked (worded in minutes-blend-words.js)
/** Q34 (Adam 9:30 AM 12-03): a role change's words on his row: blended, and the guard that holds him (up: his floor, named by floorMoves when it moved him; down: his cap). Pure. */
function movedWords(r) {
  // the lead's ruling of 12-03: the cap the guard lifted, said on his row
  const lifted = r.lift ? `; ${r.lift.kind} (${r1(r.lift.from)}) would hold him under his figure with no mark plus a step, so the guard wins and his cap is lifted to ${r1(r.lift.to)} (the lead's ruling of 12-03 on Q34)` : "";
  if (r.kept || r.spot || !(r.role || r.moved)) return lifted;
  const what = r.role ?? (r.moved === "up" ? "moved up a role tonight" : "moved down a role tonight");
  if (r.moved === "down") return `; ${what}: blended like everyone else, never above ${r1(r.cap)}, a step under what he shows with no mark (Adam 9:30 AM 12-03)`;
  return `; ${what}: blended like everyone else${r.moved === "up" ? ", never below what he shows with no mark or his new role's figure" : ""} (Adam 9:30 AM 12-03)${lifted}`;
}
const SPOT_WORDS = "kept at our engine's figure for his new bench spot (the lead's ruling of 12-02: a man moved up the bench never below it)";
const r1 = (v) => Math.round(v * 10) / 10;
const SAY = 0.05; // a breach smaller than this is rounding, not said
const listOf = (xs) => xs.join(", ");

/**
 * Adam 9:29 AM 12-02 (item 4): the blend's final figures against the role rules: rule R15 (no plain bench man above the team's lowest starter), the start cap (a benched man with starts never above his own
 * starter figure, e.sCap) and each man's role floor (a man moved into the five: his starter figure; a moved plain bench man: his spot figure; the put-back bar; no floor for a man in his own role since Q26, 12-02). rows: blendRows'; valOf(row) -> his final figure or null. Returns { notes (one per
 * kind of breach, the men named, G62), check: Map id -> role_check { floor, start_cap, plain, engine_above_low (our engine's own figure for him already above its lowest starter's) } }. Pure.
 */
export function roleBreaches(rows, valOf) {
  const starters = rows.filter((r) => r.tier === "starter" && isNum(valOf(r))), low = starters.length ? starters.reduce((a, r) => (valOf(r) < valOf(a) ? r : a)) : null;
  const engStarters = rows.filter((r) => r.tier === "starter" && isNum(r.eng)), engLow = engStarters.length ? Math.min(...engStarters.map((r) => r.eng)) : null;
  const check = new Map(), above = [], overCap = [], under = [];
  for (const r of rows) {
    const v = valOf(r), plain = r.tier === "bench", cap = r.tier !== "starter" && isNum(r.e.sCap) ? Math.max(r.e.sCap, r.lift ? r.lift.to : -Infinity) : null /* a cap the Q34 guard lifted (the lead's ruling of 12-03) */, floor = isNum(r.floor) ? r.floor : null;
    const engAbove = plain && isNum(r.eng) && engLow !== null && r.eng > engLow + SAY;
    // Adam 11:41 AM 12-02 (R15 read again): a plain bench man may sit above the lowest starter on his own role figure (his spot's or his own games' figure before the fill, e.figure); only minutes
    // added on top of it (the fill, an Out man's share, a model's lift) may not take him there. own: that figure, for the board's self-check and the path sweep
    const own = plain && isNum(r.e.figure) ? r.e.figure : null;
    check.set(r.id, { floor, start_cap: cap, plain, engine_above_low: engAbove, ...(plain ? { own } : {}), ...(isNum(r.e.put_in_bar) ? { put_in_bar: r.e.put_in_bar } : {}) });
    if (!isNum(v)) continue;
    if (plain && low && v > Math.max(valOf(low), own ?? -Infinity) + SAY) above.push(`${r.m.name} ${r1(v)}${engAbove ? " (our engine had him above its lowest starter too)" : ""}`);
    if (cap !== null && v > cap + SAY) overCap.push(`${r.m.name} ${r1(v)} (his starter figure ${r1(cap)})`);
    if (floor !== null && v < floor - SAY) under.push(`${r.m.name} ${r1(v)} (his floor ${r1(floor)})`);
  }
  const notes = [];
  if (above.length) notes.push(`Minutes blend: plain bench men above the team's lowest starter (${low.m.name} ${r1(valOf(low))}; rule R15): ${listOf(above)}`); // one wording for any count, the R15 sentence the path sweep reads (tools/path_sweep_checks.mjs SENTENCES.r15)
  if (overCap.length) notes.push(`Minutes blend: benched ${overCap.length === 1 ? "man" : "men"} with starts above ${overCap.length === 1 ? "his" : "their"} own starter figure (nobody gains minutes by being benched): ${listOf(overCap)}`);
  if (under.length) notes.push(`Minutes blend: below ${under.length === 1 ? "his" : "their"} role floor (a new starter's figure, the bench spot's figure or the put-back bar): ${listOf(under)}`);
  return { notes, check };
}

/**
 * The plan with the blend on (rules 1-3): each playing man's `auto` becomes his blended, fitted figure, with `engine_auto` (the engine's own), `models` ({ member: figure or null }), `blend_used` and a why
 * line added; the plan's notes gain the blend's notes and `blend` sums it up ({ members, lacking: { member: [names] }, predictor_missing, predictor_gaps, none, moved }). input: blendInput's answer
 * ({ off: true } or none leaves the plan as it is; starter_line false turns the starter line off). men: the plan's input men ({ id, name, put_in }). plan: tiers.js tierPlan's answer.
 * allow: the models the blend may run, BLEND_MEMBERS; only tests pass another list (the blend's mechanics on other members). An input naming a model outside it (a stale Console page, a baked
 * or cached input from before 12-01 naming TwoGun) runs without it and says so in one team note and `blend.ignored`, so the board and the Console can never blend differently (code review 12-01). Pure.
 */
export function blendPlan(plan, men, input, { allow = BLEND_MEMBERS } = {}) {
  if (!input || input.off) return plan;
  const { members, ignored } = membersOf(input.members, allow), playing = men.map((m) => m.id).filter((id) => plan.byId.has(id)), opts = { starterLine: [true, false, "hold"].includes(input.starter_line) ? input.starter_line : STARTER_LINE };
  const starters = playing.filter((id) => plan.byId.get(id).tier === "starter");
  const pred = members.includes("predictor") ? predictorFigures(input.predictor, playing, starters) : { byId: new Map(), known: new Set() };
  const { rows: rows0, lacking } = blendRows(plan, men, input, members, pred);
  // the full sweep on 99ec0a03 (10-30 ORL, the predictor missing): with no model but our engine for any man, every man shows our engine's own figure; the guard, the floors and R15's hold move nobody.
  // Only when our engine's own figures make the team's 240: a team they leave short (no box scores read, the depth charts' usuals alone: tests/tonight_feed_outs.test.mjs, DET at 162.8) is fitted to 240 as before
  const engSum = rows0.reduce((s, r) => s + (isNum(r.e.auto) ? r.e.auto : 0), 0);
  const engineOnly = Boolean(pred.missing) && rows0.every((r) => r.b.used.every((k) => k === "engine")) && Math.abs(engSum - TEAM) < 0.05, rows = engineOnly ? rows0.map((r) => (isNum(r.e.auto) ? { ...r, fixed: r.e.auto, floor: isNum(r.floor) ? Math.min(r.floor, r.e.auto) : r.floor } : r)) : rows0; // floor: never above the figure shown
  const fitted = rows.filter((r) => isNum(r.v) || isNum(r.fixed)), none = rows.filter((r) => !isNum(r.v) && !isNum(r.fixed)); // review item 6: a man no model has is fitted around
  const res = fitted.length ? fitWithCaps(fitted, opts) : { fit: new Map(), above: [], past: [], moved: [], clamped: 0 }, fit = res.fit;
  const floors = floorMoves(fitted, fit, opts), total = [...fit.values()].reduce((s, v) => s + v, 0), byId = new Map(plan.byId);
  const movedOf = new Map([...res.moved, ...floors].map((x) => [x.id, x])), valOf = (r) => (isNum(r.fixed) ? r.fixed : fit.has(r.id) ? fit.get(r.id) : null);
  const breaches = roleBreaches(rows, valOf); // Adam 9:29 AM 12-02 (item 4): checked on the blend's final figures, named in the notes and carried for the board's self-check
  for (const r of rows) {
    const v = valOf(r), mv = movedOf.get(r.id), atSpot = mv?.kind === SPOT_FLOOR;
    const why = `${manWords(r, v, atSpot ? undefined : mv)}${r.spot ? `; ${r.role}` : ""}${atSpot ? `; ${r1(mv.from)} to ${r1(mv.to)}: ${SPOT_WORDS}` : ""}${movedWords(r)}`;
    byId.set(r.id, { ...r.e, auto: v, engine_auto: r.e.auto, models: r.figs, blend_used: r.kept ? ["engine"] : r.b.used, why, role_check: breaches.check.get(r.id) });
  }
  const engineHad = rows.filter((r) => !isNum(r.e.auto) && isNum(r.v)).map((r) => r.m.name); // our engine had no figure, another model has one (review item 6)
  const keptNotes = engineHad.length && !none.length ? plan.notes.filter((n) => !/nothing is handed out while .* no figure|has no figure of ours \(your typed/.test(n)) : plan.notes;
  const gaps = { ...(input.predictor?.gaps ?? {}), pos_missing: pred.notes?.posMissing ?? 0, cap_raised: pred.notes?.capUsed ?? null, five: pred.notes?.five ?? null,
    chart_moved: (pred.notes?.chartMoved ?? []).map((k) => men.find((m) => m.id === k)?.name ?? k), // the men the depth-chart prior lowered, by name (code review 11-25, item 3)
    // the men the return prior held, by name, only when there are any (code review 11-29, item 6)
    ...(pred.notes?.returnHeld?.length ? { return_held: pred.notes.returnHeld.map((k) => men.find((m) => m.id === k)?.name ?? k) } : {}),
    ...(pred.notes?.roleMoved?.length ? { role_moved: pred.notes.roleMoved.map((k) => men.find((m) => m.id === k)?.name ?? k) } : {}), // the role input's men, by name, only when any (code review of 12-02, item 1)
    ...(pred.notes?.playCalls?.length ? { play_calls: pred.notes.playCalls.map((c) => ({ ...c, name: men.find((m) => m.id === c.key)?.name ?? c.key })) } : {}) }; // the chance-to-play estimate, only when it set or kept someone
  const notes = blendNotes({ members, lacking, missing: pred.missing ?? null, gaps, rows, fit, res, floors: floors.filter((x) => x.kind !== SPOT_FLOOR), none, engineHad, total, ignored });
  const spotMen = rows.filter((r) => r.spot).map((r) => `${r.m.name} (${r.role})`); // the lead's ruling of 12-02, named (G62)
  if (spotMen.length) notes.push(`Minutes blend: ${spotMen.length === 1 ? "1 man moved along the bench tonight is" : `${spotMen.length} men moved along the bench tonight are`} never below our engine's figure for ${spotMen.length === 1 ? "his" : "their"} new spot in the fit (the lead's ruling of 12-02): ${listOf(spotMen)}`);
  // Q34 (Adam 9:30 AM 12-03): the role changes, blended like everyone else with the guard, and every breach of the role rules, named (G62); a man the predictor lacks is in its `lacking` line above
  const roleMen = rows.filter((r) => !r.kept && !r.spot && (r.role || r.moved)).map((r) => `${r.m.name} (${r.role ?? (r.moved === "up" ? "moved up a role tonight" : "moved down a role tonight")})`), nameOf = (id) => rows.find((r) => r.id === id).m.name;
  if (roleMen.length) notes.push(`Minutes blend: ${roleMen.length === 1 ? "1 man whose role tonight is not his usual one is" : `${roleMen.length} men whose role tonight is not their usual one are`} blended like everyone else, a move up never below what he shows with no mark, a move down never above it (Adam 9:30 AM 12-03): ${listOf(roleMen)}`);
  // Q34: a move up whose step his own cap stops (the start cap at his starter figure, or his ceiling) leaves his minutes where they were; said in the words the path sweep reads (figuresMeet;
  // 11-19 GSW Richard B -> B+: his starter figure 23.91 is his figure unmarked)
  for (const r of rows.filter((x) => x.moved === "up" && isNum(x.floorRaw) && x.floorRaw > x.cap + 0.01 && !isNum(x.fixed))) notes.push(`Minutes blend: ${r.m.name}: his starter and bench figures meet (${r1(r.cap)}), so a role move leaves his minutes (his own cap stops the step a move up takes; Adam 9:30 AM 12-03)`);
  notes.push(...breaches.notes);
  return { ...plan, byId, total: none.length ? null : total, notes: [...keptNotes, ...notes],
    blend: { members: [...members], lacking, predictor_missing: pred.missing ?? null, predictor_gaps: gaps, none: none.map((r) => r.m.name), moved: [...movedOf.values()].map((x) => ({ name: nameOf(x.id), kind: x.kind, from: x.from, to: x.to })),
      ...(ignored.length ? { ignored } : {}) } };
}

/**
 * The members a blend runs: the input's list kept to `allow` (BLEND_MEMBERS), in the input's order; none given, `allow` itself. ignored: the input's models outside `allow` (said by the caller, G62).
 * An input whose models are all outside `allow` runs `allow`. Pure.
 */
export function membersOf(asked, allow = BLEND_MEMBERS) {
  if (!Array.isArray(asked)) return { members: [...allow], ignored: [] };
  const kept = asked.filter((m) => allow.includes(m)), ignored = asked.filter((m) => !allow.includes(m));
  return { members: kept.length ? kept : [...allow], ignored };
}
