// The minutes predictor's pure projection (Adam 3:17-3:21 PM 11-18; moved here 11-25 so the Console can run it in the browser for the minutes blend, Adam 9:49 AM 11-25 "let's do it"):
// projectTeam is always GIVEN the five. Minutes are predicted per PLAYER, never by slot: own role base, an Out man's minutes split by learned absorption blended with a position prior (the five taking none of it, STARTER_OUT_SHARE, issue M-5 12-09), a per-man
// ceiling, then 240 allocated top down (predictor-alloc.js, Adam 12:14 PM 11-27: the rotation in context, the deep bench what such men play here). A man's role tonight moves him by the role
// input's learned table (predictor-role.js).
// No file or environment reads here (the page loads this file): the learner and the box reads stay in server/minutes/minutes-predictor.js, which re-exports these.
// profileToJson / profileFromJson carry a learned team profile to the page (server/minutes/predictor-inputs.js). Pure.

// The switched-off priors (the spot-start line, availability, return from absence, chance to play, last season and the learner's past-game roster) were deleted on 12-04 with the minutes
// rebuild (Adam 10:42-10:55 AM 12-04: the predictor plus five plain rules); each was off by default after its replay, and ARCHIVE.md keeps their grades. The settings that were always on became
// plain constants the same day (Adam 2:42 PM 12-04); a test or a replay tool passes another value as an argument (null for off).
import { ALLOC_PRIOR, benchBase, allocate, allocWords, fitTo, contextShift, rotationIds } from "./predictor-alloc.js";
import { ROLE_LEARN, roleGroups, applyRoles, roleWords as roleWordsOf } from "./predictor-role.js"; // the role input (Adam's yes to Q20, 11:54 AM 12-02)
import { closePull, fullStrength, personalCap } from "./close-minutes.js"; // close-game minutes (Adam 2:11-2:30 PM 12-10), off until his yes
import { starterFigure, starterWords, holdFive, keptTop } from "./starter-figure.js"; // the starter figure (question M-15, Adam 7:50 PM 12-10), off until his yes
import { rampRows, rampWords } from "./return-ramp.js"; // the return ramp (Adam 10:00 PM 12-10), off until his yes

export { ALLOC_PRIOR, benchBase, allocate, contextShift, fitTo, benchFirst } from "./predictor-alloc.js";
export const TEAM_MIN = 240;
export const MAX_MIN = 48;
const FALLBACK_MIN = 36; // the first cap tried when the men's ceilings cannot hold 240
export const BENCH_SLOTS = 8;

// The role-change prior (roleTargets: a man new to the five leaned to a starter's level, a usual starter benched to a bench level, with its own priors) was deleted 12-04 (Adam 2:42 PM 12-04:
// one role system, the better-scoring one kept). Back-test, 30 nights 10-29 to 12-03, 4,823 men, average miss / 10+ misses: both systems 4.482 / 447 (board 4.646 / 504), the prior alone
// 4.539 / 452 (board 4.707 / 503), the learned role table alone 4.481 / 459 (board 4.639 / 511); the table stays (predictor-role.js).

/** A usual (regular) starter (Adam 1:17 PM 12-05): he started at least half of his games this season, no minimum number of starts; the caller counts a traded or signed man's games for every
 *  team. The one copy of the rule: every place that decides a usual or regular starter calls it (minutes-predictor.js, predictor-carry.js, roles.js, minutes-plan.js, rotation/notes.js,
 *  slate/role-figures.js). Pure. */
export const isUsualStarter = (starts, games) => games > 0 && starts * 2 >= games;

// A man in tonight's five takes this share of what the Out men's split would give him, the rest to the bench rotation (starterOutShare). 0.25 from Adam's yes to question Q76 (12:18 PM 12-07);
// 0 from Adam 8:58 AM 12-09, issue M-5 ("I trust what happened in 80% of the games"): the five get none of an Out man's minutes, all of them go to the bench rotation as the split gives it.
// The testbed (tools/minutes_testbed.mjs; mean miss / men projected 28+ bias): last season 147 nights 5.79 / +2.38 at 0.25 to 5.70 / +1.55 at 0; this season 34 nights 4.58 / +1.30 to 4.60 / +0.81.
export const STARTER_OUT_SHARE = 0;

export const SPOT_SHARE_WORDS = 1 / 3; // a man in the five who started under this share of his games here is named a spot starter in his why line (G62)

// Depth-chart prior (Adam 10:06 AM 11-25, "fully inform the thing"): the team's saved depth chart as of lock (server/minutes/predictor-chart.js) gives the usual healthy order. chart:
// { oor: Set of box-score ids the chart has out of the rotation, backup: Map starter id -> his chart backup id }. k: games' weight of the chart's out-of-rotation call, pulling the man's
// all-games mean (taken over games he played only) toward 0; backup: how much more of an Out starter's position-prior share his chart backup gets (splitOut).
// Set on the replay of the 22 scored nights (tools/minutes_backtest.mjs, 11-25; 14 nights have a chart saved before lock): k 3 with backup 1 lowered the predictor 5.338 to 5.246 (10+ misses 493 to 488)
// and the three-way average 4.728 to 4.711 (367 to 366). Tried and dropped: pulling rotation men toward the chart's usual minutes (k 1 to 10: worse on both, e.g. k 3 5.57 / 541) and an
// entry at his chart minutes for a chart man with no games here (5.38 / 513: it takes minutes from the starters, and some such men never play).
export const CHART_PRIOR = Object.freeze({ k: 3, backup: 1 }); // on since 11-25: the predictor's and the three-way blend's average miss and 10+ misses all went down

// Top-down allocation of 240 (predictor-alloc.js; Adam 12:14 PM 11-27). Graded with the off-board rule on (off-board.js) over the 24
// nights with boxes 10-29 to 11-25 (tools/minutes_backtest.mjs, 11-27, chart on, lock five on, spot off; average miss / 10+ misses), values set on the first 12: predictor 5.207 / 511 to 4.577 / 383,
// three-way blend 4.667 / 380 to 4.515 / 374, board 4.628 / 390 to 4.560 / 389; actual top six predictor 5.95 (bias -4.82) to 4.72 (-2.74), deep bench (actual rank 9 on) 4.75 (+3.00) to 4.40 (+2.10).
// Later 12 nights: predictor 5.218 / 235 to 4.654 / 180, three-way 4.689 / 167 to 4.543 but 10+ misses 167 to 171, so it fails the keep rule's later half; it is on by Adam's ruling
// of 12:14 PM 11-27 (minutes are allocated top-down, never from a man's own past alone). The allocation alone, the off-board rule off: predictor 4.794 / 442, three-way 4.561 / 386.

/** The profile with the chart prior folded in (pure; the profile given is not changed): each man the chart has out of the rotation, with games here, has his all-games mean times games / (games + k). */
export function withChart(profile, chart, cfg) {
  if (!chart || !cfg || !(cfg.k > 0)) return profile;
  const byId = new Map(profile.byId);
  for (const id of chart.oor) {
    const m = byId.get(id);
    if (m) byId.set(id, { ...m, pref: (m.games * m.pref) / (m.games + cfg.k) });
  }
  return { ...profile, byId, order: [...byId.values()].sort((a, b) => b.pref - a.pref || (a.id < b.id ? -1 : 1)) };
}

const SHRINK_K = 4; // role mean shrunk toward the all-games mean (Adam 3:21 PM 11-18)
const ABSORB_K = 3; // learned absorption blended with the position prior
const ADJACENT = new Set(["PG-SG", "SG-SF", "SF-PF", "PF-C"]);

export function posOverlap(a, b) {
  if (!a || !b) return 0.5;
  if (a === b) return 1;
  return ADJACENT.has(`${a}-${b}`) || ADJACENT.has(`${b}-${a}`) ? 0.5 : 0.15;
}

// A man's own expected minutes in a role (s = starter, b = bench); 0 with no games for the team. His role mean is shrunk toward his all-games mean.
export function baseMinutes(profile, id, role) {
  const m = profile.byId.get(id);
  if (!m) return 0;
  const n = m.roleN[role];
  return (n * m.roleMean[role] + SHRINK_K * m.pref) / (n + SHRINK_K);
}

/**
 * R25, few games (Adam 2:43 PM and 3:08 PM 12-04): a man's figure from his games here counts in proportion to how many there are, (n x figure + FEW_K x prior) / (n + FEW_K), n his games here
 * (or since he came back from LONG_GAP or more of the team's games missed in a row, minutes-predictor.js profileFromGames), so one odd game never sets his minutes. His prior: in the five, a
 * starter's level (his own starts here before the absence, else last season's starts, else this team's starter curve at his place in tonight's five); off the five, his own games here
 * before the absence; none, no blend. In the five, n also counts his games this season for another team (Adam 1:17 PM 12-05: a traded or signed man's games for both teams count). Only a man with under FEW_MAX games here (or since the absence) is read. A man in the five with no games here takes the prior whole; a man off the five with no games here keeps the predictor's
 * own figure (Adam 2:43 PM 12-04). Returns Map id -> { v, n, prior, from } for each man it moved. Pure.
 */
// Back-test of 12-04 (30 nights, 4,817 men; predictor / board, average miss and 10+ misses; without R25 4.486 / 459 and 4.429 / 459): K 2 4.481 / 461 and 4.432 / 463, K 3 4.482 / 462 and
// 4.433 / 464, K 4 4.482 / 461 and 4.433 / 462, K 6 4.482 / 461 and 4.432 / 462, a tie, so the larger. Last season's minutes as the prior off the five (Adam's words) took the predictor to 4.600 /
// 499 and the board to 4.552 / 502 (249 bench man-games new here, 4.04 to 6.02), so off the five only his own games before an absence count. Read for every man, not only under 3 games, K 4:
// 4.466 / 464 and 4.424 / 465 (K 6: 4.464 / 464 and 4.425 / 469); not taken: Adam 11:09 AM 12-09 (question M-6) keeps the prior for new and returning men only.
export const FEW_K = 6; // the half-weight point in games
export const FEW_MAX = 3; // the rule reads only a man with fewer games than this here (or since his absence): Adam's "1-2 games back" (3:08 PM 12-04)
export const PAST_MIN_GAMES = 3; // last season's starter or bench mean is his prior only over this many games or more
// skip: the men the no-start rule set (noStartFive), never read here (Adam 1:18-1:28 PM 12-06)
export function fewGames(profile, { healthy, five, base, skip = null }, k = FEW_K) {
  const out = new Map(), past = profile.past ?? null, curveAt = placeCurve(profile, healthy, five);
  for (const id of healthy) {
    if (skip?.has(id)) continue;
    // a carried man (traded or signed, minutes-predictor.js carryTraded) has no games here: his old team's count and games before an absence are not this team's (code review of 12-04)
    const m = profile.byId.get(id), carried = Boolean(m?.carried), p = past?.get(id) ?? null, starter = five.has(id), pre = carried ? null : m?.pre ?? null;
    const nHere = m && !carried ? m.since ?? m.games : 0;
    if ((!m || carried) && !starter) continue; // off the five with no games here: the predictor's own figure (his carried one for a carried man; Adam 2:43 PM 12-04)
    if (m && !carried && nHere === 0) continue; // back tonight from a long absence: his games before it are his figure already
    // Adam 1:17 PM 12-05: in the five, a traded or signed man's games this season for his other team count with his games here, as his starter figure counts their starts
    const away = starter ? m?.elsewhere ?? 0 : 0, n = nHere + away;
    if (n >= FEW_MAX) continue;
    const prior = starter ? (pre && pre.sn >= PAST_MIN_GAMES ? [pre.smean, "his own starts here before his absence"] : p && p.sn >= PAST_MIN_GAMES ? [p.s, "his starts last season"]
      : Number.isFinite(curveAt(id)) ? [curveAt(id), "this team's starter level for his place in the five"] : null)
      : pre ? [pre.mean, "his own games here before his absence"] : null;
    if (!prior) continue;
    const v = n === 0 ? prior[0] : (n * base.get(id) + k * prior[0]) / (n + k); // no games: the prior whole (and never 0 / 0)
    if (Math.abs(v - base.get(id)) >= 1e-9) out.set(id, { v, n, prior: prior[0], from: prior[1], ...(carried ? { carried: m.carried } : {}), ...(away ? { elsewhere: away } : {}) });
  }
  return out;
}
/** A man's place in tonight's five (its healthy men ranked by all-games mean, the highest first) read on this team's starter curve: id -> the curve's minutes at his place (the last slot
 *  past its end), undefined with no curve. One copy for R25's prior and the no-start rule. Pure. */
function placeCurve(profile, healthy, five) {
  const rank = healthy.filter((id) => five.has(id)).sort((a, b) => (profile.byId.get(b)?.pref ?? -1) - (profile.byId.get(a)?.pref ?? -1) || (a < b ? -1 : 1));
  return (id) => profile.starterCurve?.[Math.min(rank.indexOf(id), (profile.starterCurve?.length ?? 1) - 1)];
}

/** No starts (Adam 1:18-1:28 PM 12-06): a man in tonight's five with no start this season (starterUsual null: a traded or signed man's starts for every team count) takes this team's starter
 *  curve at his place in the five whole as his starter figure; his all-games mean is a bench man's minutes (a scout's trace of 31 nights: 35 such men with 3+ games here, 18.2 projected,
 *  28.0 played). R25 (fewGames) never reads him; a man with a start keeps his usual as a starter. Returns Map id -> minutes; a team with no starter curve gets none (today's figure stands). Pure. */
export function noStartFive(profile, { healthy, five }) {
  const out = new Map(), curveAt = placeCurve(profile, healthy, five);
  for (const id of healthy) {
    if (!five.has(id) || starterUsual(profile, id) !== null) continue;
    const v = curveAt(id);
    if (Number.isFinite(v)) out.set(id, v);
  }
  return out;
}
const noStartWords = (v) => `no starts here: this team's starter level for his place in the five (${v.toFixed(1)})`;
const pullWords = (p, e) => `${p.to - p.from >= 0 ? "+" : ""}${(p.to - p.from).toFixed(1)} toward his expected minutes by game closeness (${e.toFixed(1)}) on a full-strength night`; // close-minutes.js closePull (G62)

const fewWords = (f) => `${f.n ? `${f.n} game${f.n === 1 ? "" : "s"}${f.elsewhere ? ` this season (${f.elsewhere} for another team, Adam 1:17 PM 12-05)` : ""} counted against` : f.carried ? `no games here (his games are for ${f.carried}), so in the five` : "no games here, so"} ${f.from} (${f.prior.toFixed(1)}), half weight at ${FEW_K} games (R25)`;

const where = (m) => (m.carried ? `for ${m.carried}` : "here"); // a carried man's counts are his other team's (minutes-predictor.js carryTraded; code review 11-27, item 5)
const spotStarterWords = (m) => `spot starter (${m.starts} of ${m.games} games started ${where(m)})`;
/** A man in the five who started under SPOT_SHARE_WORDS of his games here, named in his why line (G62; Adam 4:50 PM 11-25): his starter base is his own starts' mean shrunk to his all-games mean. */
function spotNamed(profile, id, five) {
  const m = profile.byId.get(id);
  if (!m || !five.has(id) || !(m.startShare < SPOT_SHARE_WORDS)) return "";
  return `${spotStarterWords(m)}${starterUsual(profile, id) === null ? ", starter base his all-games mean" : ""}`;
}

// One Out man's base minutes split across the healthy men by weight (never to one man). lean: his chart backup's position-prior weight times (1 + lean), 0 for none (the depth-chart prior).
// full: his base (the allocation's bench base for a man not a usual starter, predictor-alloc.js benchBase); his own role base when not given.
function splitOut(profile, u, healthy, base, pos, backup = null, lean = 0, full = null) {
  const uBase = Math.max(0, full ?? baseMinutes(profile, u, profile.usual.has(u) ? "s" : "b"));
  const ov = healthy.map((j) => base.get(j) * posOverlap(pos.get(u), pos.get(j)) * (backup !== null && j === backup ? 1 + lean : 1));
  const ovSum = ov.reduce((s, x) => s + x, 0);
  const ab = profile.absorb.get(u) || { m: 0, gains: new Map() };
  const w = healthy.map((j, i) => {
    const prior = ovSum ? uBase * (ov[i] / ovSum) : 0;
    return (ab.m * (ab.gains.get(j) || 0) + ABSORB_K * prior) / (ab.m + ABSORB_K);
  });
  const wSum = w.reduce((s, x) => s + x, 0);
  return healthy.map((j, i) => (wSum ? uBase * (w[i] / wSum) : 0));
}

// The fit: the top-down allocation when its setting is on (predictor-alloc.js allocate, Adam 12:14 PM 11-27), else the plain fit to 240 with no deep bench (predictor-alloc.js fitTo, one copy:
// proportional, a man who would pass his cap held at it).
// firm: R23's over-240 rule, the starters held and the bench giving first (predictor-alloc.js benchFirst).
const fitWith = (items, profile, cfg, five, capOf, ctx, firm = null) => (cfg ? allocate(items, profile, cfg, five, capOf, cfg.rise ? ctx : null, firm)
  : { fit: fitTo(items, capOf, TEAM_MIN, firm), deep: new Set(), size: items.length, pot: 0, rose: new Map() });

/** A starter's usual minutes (Adam 4:20-4:23 PM 12-04, "give starters starter minutes"): the plain mean of all his starts this season, every start equal, at regulation scale; a traded or signed
 *  man's starts for both teams together, a carried man's included (Adam 1:17 PM 12-05; minutes-predictor.js profileFromGames' season); null with no start this season (projectTeam then takes
 *  his starter base, and R25 as before). Pure. */
export function starterUsual(profile, id) {
  const m = profile.byId.get(id);
  return m && m.startN > 0 && Number.isFinite(m.startAvg) ? m.startAvg : null;
}
// a starter takes no role move; the bench's moves can leave the team under 240, and the refit back to it (in proportion, as under 240 always) is named on his line (G62)
const refitWords = (mv) => (mv && Math.abs(mv.refit) >= 0.05 ? `${mv.refit > 0 ? "+" : ""}${mv.refit.toFixed(1)} in the refit to the team's total after the bench's role moves` : "");
const starterUsualWords = (profile, id) => {
  const v = starterUsual(profile, id), m = profile.byId.get(id);
  return v !== null ? `usual as a starter: ${v.toFixed(1)} min over ${m.startN} starts${m.elsewhere > 0 ? " this season, every team's (Adam 1:17 PM 12-05)" : ""}` : "";
};

/** R22 (Adam 4:20 PM 12-04): the men who take an Out man's minutes, a predicate on id: tonight's five, and the bench men in tonight's rotation (predictor-alloc.js rotationIds, on their own
 *  figures before any Out man's minutes) whom the depth chart does not have out of the rotation (oor); never the deep bench. Pure. */
function takersOf({ healthy, base, profile, alloc, five, ctx, oor }) {
  const rot = alloc ? rotationIds(healthy.map((id) => ({ id, min: base.get(id), own: base.get(id) })), profile, alloc, five, alloc.rise ? ctx : null) : null;
  return (id) => five.has(id) || ((!rot || rot.has(id)) && !oor?.has(id));
}

// Per-player minutes for tonight: the given five are starters, everyone else healthy is bench; Out men's minutes are split.
// adjust: Map id -> minutes the learner adds to a man's base (minutes-misses.js); the profile's own when not given.
// chart: the depth-chart prior's chart (withChart), or null; chartPrior: its setting, or null for off (CHART_PRIOR when not given).
// allocPrior: the top-down allocation's setting (predictor-alloc.js, Adam 12:14 PM 11-27), or null for the plain fit (ALLOC_PRIOR when not given; a bench man's
// figure with it on already counts the games the coach sat him). roleLearn: the role input's setting, ROLE_LEARN when the profile carries the league's table (roleBias), else null.
// ramp: return-ramp.js rampOf's { floor, men: Map id -> { missed, k, share } } when its setting is on (Adam 10:00 PM 12-10); null: no ramp, as before. After the projection, a man in it is held
// at his share of his figure and what he gives up goes to his teammates in proportion, nobody pushed past 36 unless already there (R23); the ramp never raises him (return-ramp.js rampRows).
export function projectTeam(profile0, opts = {}) {
  const rows = projectOnce(profile0, opts);
  const r = opts.ramp?.men?.size ? rampRows(rows, opts.ramp, () => FALLBACK_MIN, MAX_MIN) : null;
  if (!r) return rows;
  const out = rows.map((x) => ({ ...x, min: Math.round(r.min.get(x.bbr_id) * 1000) / 1000,
    why: [x.why, r.held.has(x.bbr_id) ? rampWords(r.held.get(x.bbr_id)) : "", (r.gave.get(x.bbr_id) ?? 0) >= 0.05 ? `+${r.gave.get(x.bbr_id).toFixed(1)} from a teammate's return ramp` : ""].filter(Boolean).join(", ") }));
  const diff = Math.round((TEAM_MIN - out.reduce((s, x) => s + x.min, 0)) * 1000) / 1000, top = out.filter((x) => x.min > 0 && !r.held.has(x.bbr_id)).sort((a, b) => b.min - a.min)[0];
  if (top && diff) top.min = Math.round((top.min + diff) * 1000) / 1000; // the rounding's last thousandths, as projectOnce does
  out.notes = { ...rows.notes, ramp: [...r.held].map(([id, h]) => [id, { ...h }]) }; // the return ramp, only for a team with a man on it
  return out;
}

function projectOnce(profile0, { starters = [], out = new Set(), roster = [], pos = new Map(), adjust = profile0.adjust ?? null, chart = null, chartPrior = CHART_PRIOR,
  allocPrior = ALLOC_PRIOR, roleLearn = profile0.roleBias ? ROLE_LEARN : null, outSplit = null, forceRole = null, fewK = FEW_K, outShareK = STARTER_OUT_SHARE, close = null, starter = null } = {}) {
  // close: close-minutes.js closeOf's { e: Map id -> his expected minutes by game closeness, pull } when its setting is on (Adam 2:11-2:30 PM 12-10); null: the flat 36 as before
  // starter: starter-figure.js starterOf's { parts, k, men } when its setting is on (question M-15, Adam 7:50 PM 12-10); null: the plain mean of all his starts and the fit as before
  // outSplit (the board's rule 3, minutes-plan.js runPredictor; Adam 10:53 AM and 11:26 AM 12-04): (u, healthy, share, nowOf) -> the Out man u's minutes per healthy man, replacing this split's spread;
  // forceRole: Map id -> "bp" | "b", his Bench+ or Bench mark for the role input (roleGroups). Both null: the predictor as before.
  const useChart = Boolean(chart && chartPrior), profile = useChart ? withChart(profile0, chart, chartPrior) : profile0, alloc = allocPrior ?? null;
  const five = new Set(starters);
  const healthy = roster.filter((id) => !out.has(id));
  const oorIds = new Set(useChart && chartPrior.k > 0 ? healthy.filter((id) => chart.oor.has(id) && profile.byId.has(id)) : []); // the men the chart prior moved: in their why lines and the notes (ids); the blend names them in the team's notes (minutes-blend-words.js)
  // a starter's figure is his usual as a starter and nothing else moves it (Adam 4:20-4:23 PM 12-04): no learned adjustment, context shift or role move on a man in the five
  const adj = (id) => (adjust && profile.byId.has(id) && !five.has(id) ? adjust.get(id) ?? 0 : 0);
  // a bench man's own figure: his bench base, or with the allocation on his minutes when available here (the games the coach sat him count 0; benchBase)
  const own = (id, inFive) => (alloc && !inFive ? benchBase(profile, id, alloc) : baseMinutes(profile, id, inFive ? "s" : "b"));
  // with the allocation on, a bench man's figure moves to his minutes with tonight's team playing (contextShift: the men on the team tonight, Out men included, whose absences his mean holds)
  const teamTonight = roster, ctxOf = (id) => (alloc && !five.has(id) ? contextShift(profile, id, teamTonight, { pos, overlap: posOverlap }, alloc) : 0);
  const zero = noStartFive(profile, { healthy, five }); // no start this season: the team's starter level for his place in the five (Adam 1:18-1:28 PM 12-06)
  // the starter figure's parts (starter-figure.js starterFigure), only when on: his figure in place of the plain mean of all his starts; R25 below still stands for a man with few games
  const fullNight = starter ? fullStrength(profile, roster.filter((id) => out.has(id))) : true, figs = new Map();
  const startOf = (id) => { const su = starterUsual(profile, id), sf = starter && su !== null ? starterFigure(starter, id, { usual: su, full: fullNight }) : null; if (sf) figs.set(id, sf); return sf ? sf.v : su; };
  const base = new Map(healthy.map((id) => [id, five.has(id) ? startOf(id) ?? zero.get(id) ?? own(id, true) : Math.max(0, own(id, false) + adj(id) + ctxOf(id))]));
  const few = fewGames(profile, { healthy, five, base, skip: zero }, fewK); // R25: few games here count against his prior
  for (const [id, f] of few) { base.set(id, f.v); figs.delete(id); } // R25's figure stands for a man with few games here
  // close-game minutes, mode "pull" (close-minutes.js closePull): on a night with no regular Out a starter moves up toward his expected minutes; the fit below takes the extra off the bench (R23)
  const full = close ? fullStrength(profile, roster.filter((id) => out.has(id))) : true, pulled = close ? closePull({ five, base, e: close.e, pull: close.pull, full }) : new Map();
  for (const [id, p] of pulled) base.set(id, p.to);
  // the allocation's usual rotation counts the Out men at their own figures (a usual starter's starter base, anyone else's bench base), so a deep man rises only into an Out man's place at his position
  // a carried man (traded or signed, minutes-predictor.js carryTraded) Out is no absence his new teammates' games hold: never in the usual rotation here (code review 11-27, item 1)
  const ctx = { outs: roster.filter((id) => out.has(id) && profile.byId.has(id) && !profile.byId.get(id).carried).map((id) => ({ id, own: own(id, profile.usual.has(id)) })), pos, overlap: posOverlap };
  const takes = takersOf({ healthy, base, profile, alloc, five, ctx, oor: chart?.oor ?? null }); // R22: only the rotation takes an Out man's minutes
  const split = outShares(profile, { healthy, out, roster, base, pos, useChart, chart, chartPrior, alloc, own, outSplit, takes }), unrotated = split.unrotated;
  // the five take STARTER_OUT_SHARE of their Out share (none: Adam 8:58 AM 12-09, issue M-5), the rest to the bench rotation; outShareK: a test's or replay's other value (1: no cut, 0.25: Q76's)
  const cut = starterOutShare(split.extra, split.per, { healthy, five, takes }, outShareK), extra = cut.extra;
  const posMissing = pos.size ? [...healthy, ...roster.filter((id) => out.has(id) && profile.byId.has(id))].filter((id) => !pos.has(id)) : [];
  const items = healthy.map((id) => ({ id, min: base.get(id) + extra.get(id), own: base.get(id), cap: Math.max(profile.byId.get(id)?.ceiling ?? 0, few.get(id)?.v ?? 0, zero.get(id) ?? 0, pulled.get(id)?.to ?? 0) })); // his cap in the fit: his ceiling (topQuarterMean), 0 with no games here; never under his R25, no-start or pulled figure
  const holds = (f) => [...f.values()].reduce((s, x) => s + x, 0) >= TEAM_MIN - 1e-6;
  // the first raised cap: 36, or with close-game minutes on a starter's own expected minutes when above it (close-minutes.js personalCap, never under 36: Adam 5:35 PM 12-10)
  const fallbackOf = (id) => (close && five.has(id) && close.e.has(id) ? personalCap(close.e.get(id)) : FALLBACK_MIN);
  const capAt = (step) => (step === null ? (x) => x.cap : step === FALLBACK_MIN ? (x) => Math.max(x.cap, fallbackOf(x.id)) : () => MAX_MIN);
  const firm = (x) => five.has(x.id); // R23 over 240: the bench gives first, a starter never below his figure (benchFirst)
  let a = fitWith(items, profile, alloc, five, capAt(null), ctx, firm), short = null;
  // ceilings cannot hold 240: each man's cap rises to 36 (his own ceiling when higher) first, and only if that cannot hold 240 either to 48 (review 11-18: IND's 11-02 man projected 48)
  if (!holds(a.fit)) { short = FALLBACK_MIN; a = fitWith(items, profile, alloc, five, capAt(short), ctx, firm); }
  if (!holds(a.fit)) { short = MAX_MIN; a = fitWith(items, profile, alloc, five, capAt(short), ctx, firm); }
  // the role input (predictor-role.js; Adam's yes to Q20, 11:54 AM 12-02): each bench man's figure moved by what men in his role tonight played against the predictor here, the team back at 240
  // bench first (R23); each man held to the cap the fit above used for him (code review of 12-02, item 3); a starter takes no role move (Adam 4:21 PM 12-04)
  const groups = roleLearn ? roleGroups(profile, { five, healthy, team: roster, force: forceRole }, roleLearn) : null, itemOf = new Map(items.map((x) => [x.id, x])), capFit = capAt(short);
  const benchGroups = groups ? new Map([...groups].filter(([id]) => !five.has(id))) : null, fitFirm = (xs, capOf, total) => fitTo(xs, capOf, total, firm);
  const rl = groups ? applyRoles(a.fit, benchGroups, profile.roleBias ?? null, roleLearn, (id) => capFit(itemOf.get(id)), fitFirm) : { fit: a.fit, moved: new Map() };
  // the starter figure's part "firm" (starter-figure.js holdFive; question M-15), only when on: under 240 what the fit adds to a man of the five above his figure goes to the bench rotation first
  // (never the deep bench), each bench man held to his own ceiling; what they cannot hold goes back to the five; Adam's guard's top-minute men (keptTop) take the fit as today
  const holdable = new Set([...five].filter((id) => !keptTop(starter, starterUsual(profile, id))));
  const held = starter?.parts.has("firm") ? holdFive(rl.fit, new Map(items.map((x) => [x.id, x.min])), holdable, healthy.filter((id) => !five.has(id) && !a.deep.has(id)), (id) => Math.min(MAX_MIN, itemOf.get(id).cap)) : null;
  const fit = held ? held.fit : rl.fit, heldWords = (id) => {
    const d = held ? (fit.get(id) ?? 0) - (rl.fit.get(id) ?? 0) : 0;
    return Math.abs(d) < 0.05 ? "" : five.has(id) ? `held at his figure in the fit to 240, ${(-d).toFixed(1)} to the bench (M-15)` : `+${d.toFixed(1)} from the five's rise in the fit to 240 (M-15)`;
  };
  const rows = roster.map((id) => ({
    bbr_id: id,
    min: out.has(id) ? 0 : Math.round((fit.get(id) || 0) * 1000) / 1000,
    slot: out.has(id) ? "out" : five.has(id) ? "starter" : "bench",
    why: whyOf(profile, id, out, base, extra, short, adj(id), [five.has(id) && !few.has(id) ? (figs.has(id) ? starterWords(figs.get(id)) : starterUsualWords(profile, id)) : "", heldWords(id), zero.has(id) ? noStartWords(zero.get(id)) : "", few.has(id) ? fewWords(few.get(id)) : "", pulled.has(id) ? pullWords(pulled.get(id), close.e.get(id)) : "", zero.has(id) ? "" : spotNamed(profile, id, five), oorIds.has(id) ? "out of the rotation on the depth chart, leans lower" : "",
      allocManWords(profile, id, a, alloc, five), five.has(id) ? refitWords(rl.moved.get(id)) : roleWordsOf(groups?.get(id), rl.moved.get(id))].filter(Boolean).join(", ")),
  }));
  const diff = Math.round((TEAM_MIN - rows.reduce((s, r) => s + r.min, 0)) * 1000) / 1000;
  // the rounding's last thousandths go to the highest man with room under the cap the fit used for him (a man held at 36 was pushed to 36.001, found 12-07), else under 48 as before
  const ranked = rows.filter((r) => r.min > 0).sort((a, b) => b.min - a.min);
  const top = ranked.find((r) => r.min + diff <= Math.min(MAX_MIN, capFit(itemOf.get(r.bbr_id))) + 1e-9) ?? ranked.find((r) => r.min + diff <= MAX_MIN);
  if (top && diff) top.min = Math.round((top.min + diff) * 1000) / 1000;
  rows.notes = { posMissing, ceilingsShort: short !== null, capUsed: short, fewGames: few.size, chartOor: oorIds.size, chartOorIds: [...oorIds], unrotatedIds: unrotated,
    fiveKeptOut: cut.kept, outShares: cut.per.map(({ u, share, five: f }) => [u, healthy.map((id, i) => [id, share[i], f[i]])]), // Q76, M-5: no bench man could take the five's cut (G62); each Out man's split after it, [id, minutes, the five's part of them]
    ...(groups ? { roleMoved: rl.moved.size, roleMovedIds: [...rl.moved.keys()], roleTable: Boolean(profile.roleBias) } : {}), // the role input, only when on: the men it moved (predictor-role.js)
    ...(close ? { close: { full, pulledIds: [...pulled.keys()] } } : {}), // close-game minutes, only when on: full strength tonight and the starters the pull moved (close-minutes.js)
    ...(starter ? { starter: { full: fullNight, movedIds: [...figs.keys()], held: held ? Math.round(held.moved * 10) / 10 : 0 } } : {}), // the starter figure, only when on (starter-figure.js; M-15)
    ...(alloc ? { rotation: a.size, deepBench: a.deep.size, deepPot: Math.round(a.pot * 10) / 10 } : {}) };
  return rows;
}

// The Out men's minutes split across the healthy men (splitOut): { extra: Map id -> minutes, unrotated: the Out men (ids) whose minutes no rotation man could take, split as the coach has, deep
// bench included (rotationOnly's degrade, named in the team's notes, G62), per: [{ u, share }] each Out man's own split (share in healthy's order) for starterOutShare }. The lean goes to the depth
// chart's backup when the chart prior names one (the pecking order's lean, cut 12-04).
function outShares(profile, { healthy, out, roster, base, pos, useChart, chart, chartPrior, alloc, own, outSplit = null, takes = () => true }) {
  const extra = new Map(healthy.map((id) => [id, 0])), unrotated = [], per = [];
  const outKnown = roster.filter((id) => out.has(id) && profile.byId.has(id) && !profile.byId.get(id).carried); // a carried man's old-team minutes are none of this team's to split (code review 11-27, item 1)
  for (const u of outKnown) {
    const chartUp = useChart ? chart.backup?.get(u) ?? null : null, lean = chartUp !== null ? chartPrior.backup ?? 0 : 0;
    const full = alloc && !profile.usual.has(u) ? own(u, false) : null;
    const { share: share0, degraded } = rotationOnly(splitOut(profile, u, healthy, base, pos, chartUp, lean, full), healthy, takes);
    if (degraded) unrotated.push(u);
    const share = outSplit ? outSplit(u, healthy, share0, (j) => base.get(j) + extra.get(j)) : share0; // the board's rule 3 (minutes-plan.js): the coach's split as is, or down his column in these proportions
    healthy.forEach((j, i) => extra.set(j, extra.get(j) + share[i]));
    per.push({ u, share });
  }
  return { extra, unrotated, per };
}

/**
 * The five's share of the Out minutes (Adam 12:18 PM 12-07, his yes to question Q76; Adam 8:58 AM 12-09, issue M-5): each man in tonight's five keeps only k (STARTER_OUT_SHARE, 0: none) of what
 * the Out men's split gave him; the rest of it (all of it at 0) goes to the bench men who take Out minutes (takes: R22's rotation, never the deep bench), in the split's own proportions among them
 * (equal when the split gave them none); the fit to 240 follows as before. No division by k, so 0 is safe. Acts on the whole team's Out minutes after the split (OUT_SPLIT "column" too), as the
 * replays that set it did (Q76: 32 nights, men projected 28+ over by +2.22 minutes; M-5: the testbed, last season and this).
 * extra: Map id -> the split's minutes; per: outShares' [{ u, share }]. Returns { extra, per (each Out man's split after the cut, the same sums, with five: per healthy man the part of it that is
 * the five's given up minutes, 0 for the five and the deep bench, for his why line and the team's notes, G62), kept: true when the five gave something up but no bench man could take it, so the
 * five keep their full share (named in the team's notes, G62) }. Pure.
 */
export function starterOutShare(extra, per, { healthy, five, takes }, k = STARTER_OUT_SHARE) {
  const bench = healthy.filter((id) => !five.has(id) && takes(id)), inFive = (id) => five.has(id), none = per.map(({ u, share }) => ({ u, share, five: healthy.map(() => 0) }));
  const freedOf = (share) => healthy.reduce((s, id, i) => s + (inFive(id) ? share[i] * (1 - k) : 0), 0);
  const freed = freedOf(healthy.map((id) => extra.get(id)));
  if (Math.abs(freed) < 1e-9) return { extra, per: none, kept: false };
  if (!bench.length) return { extra, per: none, kept: freed >= 0.05 };
  const bSum = bench.reduce((s, id) => s + Math.max(0, extra.get(id)), 0), onBench = new Set(bench);
  const wOf = (id) => (bSum > 1e-9 ? Math.max(0, extra.get(id)) / bSum : 1 / bench.length);
  const fiveOf = (f) => healthy.map((id) => (onBench.has(id) ? f * wOf(id) : 0)); // the five's given up minutes each bench rotation man takes
  const cut = (share, add) => healthy.map((id, i) => (inFive(id) ? share[i] * k : share[i] + add[i]));
  const all = cut(healthy.map((id) => extra.get(id)), fiveOf(freed));
  return { extra: new Map(healthy.map((id, i) => [id, all[i]])), per: per.map(({ u, share }) => { const add = fiveOf(freedOf(share)); return { u, share: cut(share, add), five: add }; }), kept: false };
}

/** R22 (Adam 4:20 PM 12-04): one Out man's split (share, per healthy man) kept only for the men who take it (takes(id)), in the coach's proportions among them, the same total; with none of them
 *  given anything the split stays as it was (degrade, never drop the minutes) and degraded is true, so the team's notes say so (G62). Returns { share, degraded }. Pure. */
export function rotationOnly(share, healthy, takes) {
  const total = share.reduce((s, x) => s + x, 0), kept = healthy.map((id, i) => (takes(id) ? share[i] : 0)), k = kept.reduce((s, x) => s + x, 0);
  return k > 1e-9 ? { share: kept.map((x) => (x * total) / k), degraded: false } : { share, degraded: total > 1e-9 };
}

// The allocation's words for his why line (G62): deep bench and its pot, a deep man risen into an Out man's place, a bench man's games sat counted; "" with the allocation off.
function allocManWords(profile, id, a, alloc, five) {
  if (!alloc || !profile.byId.has(id)) return "";
  const m = profile.byId.get(id);
  const sat = `sat ${m.benched} of ${m.games + m.benched} games he was available for ${m.carried ? `with ${m.carried}${m.satHere ? ` and here (${m.satHere} here)` : ""}` : "here"}, counted as 0`;
  return [!five.has(id) && (m.benched ?? 0) > 0 ? sat : "", allocWords(id, a)].filter(Boolean).join(", ");
}

function whyOf(profile, id, out, base, extra, short, adj = 0, role = "") {
  if (out.has(id)) return "out tonight";
  const m = profile.byId.get(id);
  if (!m) return base.get(id) > 0 ? `no games for this team: base ${base.get(id).toFixed(1)} min (${role})` : "no games for this team: base 0";
  const gain = extra.get(id);
  const learned = Math.abs(adj) >= 0.05 ? `, ${adj > 0 ? "+" : ""}${adj.toFixed(1)} learned from misses` : "";
  const games = m.carried ? `${m.games} games for ${m.carried}, none here yet` : `${m.games} games here`; // carried: a man traded or signed, his games for his other team (minutes-predictor.js carryTraded)
  return `base ${base.get(id).toFixed(1)} min (${games}${role ? `, ${role}` : ""}${learned})${gain > 0.05 ? `, +${gain.toFixed(1)} from teammates out` : ""}${short ? `, ${short} cap used` : ""}`;
}

/**
 * One team's predictor minutes: projectTeam (the five given, Adam 3:20 PM 11-18) with the men's ids from predictorIds (tools/minutes_backtest_core.mjs). profile: the team's profile of its games before the night;
 * men: [{ key, id }]; five: keys of the five; out: Set of keys not playing (board men Out and the Out list's men off the board); pos: Map id -> position. project: projectTeam (this file's;
 * a caller may pass another). Returns { byKey: Map key -> { minutes, why }, notes: { posMissing, ceilingsShort, capUsed, chartOor (how many men the depth-chart prior moved), chartMoved (their keys) } }. Pure.
 */
export function predictTeamMinutes(profile, { men, five, out, pos = new Map(), project = projectTeam, chart = null, chartPrior, outSplit = null, forceRole = null, close = null, starter = null, ramp = null }) {
  const idOf = new Map(men.map((m) => [m.key, m.id])), outIds = new Set([...out].map((k) => idOf.get(k)).filter(Boolean)), keyOf = new Map(men.map((m) => [m.id, m.key]));
  const starters = [...five].filter((k) => !out.has(k)).map((k) => idOf.get(k)).filter(Boolean);
  // outSplit, forceRole (the board's rules, minutes-rules.js) by key here, by box-score id inside projectTeam
  const split = outSplit ? (u, healthy, share, nowOf) => outSplit(keyOf.get(u), healthy.map((j) => keyOf.get(j)), share, (k) => nowOf(idOf.get(k))) : null;
  const force = forceRole ? new Map([...forceRole].map(([k, r]) => [idOf.get(k), r]).filter(([id]) => id)) : null;
  // chart, chartPrior: the depth-chart prior (projectTeam); chartPrior left out takes the project's own default; close: close-game minutes by box-score id (close-minutes.js closeOf), only when on;
  // starter: the starter figure by box-score id (starter-figure.js starterOf), only when on (M-15)
  const rows = project(profile, { starters, out: outIds, roster: men.map((m) => m.id), pos, chart, ...(chartPrior !== undefined ? { chartPrior } : {}), ...(split ? { outSplit: split } : {}), ...(force ? { forceRole: force } : {}), ...(close ? { close } : {}), ...(starter ? { starter } : {}), ...(ramp ? { ramp } : {}) });
  const byId = new Map(rows.map((r) => [r.bbr_id, r]));
  return { byKey: new Map(men.map((m) => [m.key, { minutes: byId.get(m.id).min, why: byId.get(m.id).why }])),
    notes: { posMissing: rows.notes.posMissing.length, ceilingsShort: rows.notes.ceilingsShort, capUsed: rows.notes.capUsed ?? null, chartOor: rows.notes.chartOor ?? 0,
      chartMoved: men.filter((m) => (rows.notes.chartOorIds ?? []).includes(m.id)).map((m) => m.key),
      unrotated: men.filter((m) => (rows.notes.unrotatedIds ?? []).includes(m.id)).map((m) => m.key), // R22's degrade: the Out men no rotation man could take (rotationOnly)
      // Q76 and issue M-5 (starterOutShare): the five kept their full Out share as no bench man could take it; each Out man's split after the five's cut, by key, for rule 3's words
      // outFive: by Out man, each man's part of his figure that is the five's given up minutes (Q76, M-5), so the coach is never credited with it (code review 12-07)
      fiveKeptOut: Boolean(rows.notes.fiveKeptOut), outShares: new Map((rows.notes.outShares ?? []).map(([u, pairs]) => [keyOf.get(u), new Map(pairs.map(([id, v]) => [keyOf.get(id), v]))])),
      outFive: new Map((rows.notes.outShares ?? []).map(([u, pairs]) => [keyOf.get(u), new Map(pairs.map(([id, , f]) => [keyOf.get(id), f ?? 0]))])),
      ...(rows.notes.roleMovedIds ? { roleMoved: men.filter((m) => rows.notes.roleMovedIds.includes(m.id)).map((m) => m.key) } : {}), // the men the role input moved (predictor-role.js), only when on
      ...(rows.notes.close ? { close: { full: rows.notes.close.full, pulled: men.filter((m) => rows.notes.close.pulledIds.includes(m.id)).map((m) => m.key) } } : {}), // close-game minutes, only when on
      ...(rows.notes.starter ? { starter: { full: rows.notes.starter.full, moved: men.filter((m) => rows.notes.starter.movedIds.includes(m.id)).map((m) => m.key), held: rows.notes.starter.held } } : {}), // the starter figure, only when on (M-15)
      ...(rows.notes.ramp ? { ramp: new Map(rows.notes.ramp.filter(([id]) => keyOf.has(id)).map(([id, h]) => [keyOf.get(id), h])) } : {}) } }; // the return ramp: by key, each man's { missed, k, share, from, to }
}

/** A depth-chart prior's chart (withChart) as plain JSON for the page, and back. Pure. */
export const chartToJson = (c) => (c ? { oor: [...c.oor], backup: [...c.backup] } : null);
export const chartFromJson = (j) => (j ? { oor: new Set(j.oor), backup: new Map(j.backup) } : null);

/** A team profile (minutes-predictor.js teamProfile) as plain JSON for the page: its Maps and Set as lists; the learner's summary is left out (the server keeps it). Pure. */
export function profileToJson(p) {
  return { games: p.games, starterCurve: p.starterCurve, benchCurve: p.benchCurve, depth: p.depth, order: p.order, usual: [...p.usual],
    absorb: [...p.absorb].map(([u, a]) => [u, a.m, [...a.gains]]), adjust: p.adjust ? [...p.adjust] : null,
    // the allocation's inputs (predictor-alloc.js): the team curve and the with-and-without table (contextShift); the settings are projectTeam's constants, never a copy here (12-04)
    ...(p.curve ? { curve: p.curve } : {}), ...(p.with ? { with: [...p.with].map(([a, row]) => [a, [...row]]) } : {}),
    ...(p.roleBias ? { roleBias: p.roleBias } : {}), // the league's learned role table, plain numbers, only when learned (predictor-role.js)
    ...(p.past?.size ? { past: [...p.past] } : {}) }; // last season's minutes for tonight's men (R25, fewGames)
}

/** The profile back from profileToJson's form, as projectTeam reads it. Pure. */
export function profileFromJson(j) {
  return { games: j.games, starterCurve: j.starterCurve, benchCurve: j.benchCurve, depth: j.depth, order: j.order, byId: new Map(j.order.map((m) => [m.id, m])), usual: new Set(j.usual),
    absorb: new Map(j.absorb.map(([u, m, g]) => [u, { m, gains: new Map(g) }])), adjust: j.adjust ? new Map(j.adjust) : null, ...(j.curve ? { curve: j.curve } : {}),
    ...(j.with ? { with: new Map(j.with.map(([a, row]) => [a, new Map(row)])) } : {}), ...(j.roleBias ? { roleBias: j.roleBias } : {}),
    ...(Array.isArray(j.past) ? { past: new Map(j.past) } : {}) };
}
