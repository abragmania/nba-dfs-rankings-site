// The minutes predictor's pure projection (Adam 3:17-3:21 PM 11-18; moved here 11-25 so the Console can run it in the browser for the minutes blend, Adam 9:49 AM 11-25 "let's do it"):
// projectTeam is always GIVEN the five. Minutes are predicted per PLAYER, never by slot: own role base, an Out man's minutes split by learned absorption blended with a position prior (the five taking none of it, STARTER_OUT_SHARE, issue M-5 12-09), each man's
// cap (minutes-cap.js), then 240 allocated top down (predictor-alloc.js, Adam 12:14 PM 11-27: the rotation in context, the deep bench what such men play here). A man's role tonight moves him by the role
// input's learned table (predictor-role.js).
// No file or environment reads here (the page loads this file): the learner and the box reads stay in server/minutes/minutes-predictor.js, which re-exports these.
// profileToJson / profileFromJson carry a learned team profile to the page (server/minutes/predictor-inputs.js). Pure.

// The switched-off priors (the spot-start line, availability, return from absence, chance to play, last season and the learner's past-game roster) were deleted on 12-04 with the minutes
// rebuild (Adam 10:42-10:55 AM 12-04: the predictor plus five plain rules); each was off by default after its replay, and ARCHIVE.md keeps their grades. The settings that were always on became
// plain constants the same day (Adam 2:42 PM 12-04); a test or a replay tool passes another value as an argument (null for off).
import { GAME_MAX, capOf } from "./minutes-cap.js"; // a man's cap, one copy with the board's fit (R23)
import { ALLOC_PRIOR, benchBase, allocWords, satBehind, fitTo, contextShift, seenSplit, seenWords, gapShare, coveredBy } from "./predictor-alloc.js";
import { ROLE_LEARN, roleGroups, applyRoles, roleWords as roleWordsOf } from "./predictor-role.js"; // the role input (Adam's yes to Q20, 11:54 AM 12-02)
import { closePull, fullStrength, regularsOut, personalCap } from "./close-minutes.js"; // close-game minutes (Adam 2:11-2:30 PM 12-10): the personal ceiling is on since his yes of 4:16 PM 12-10, the pull off
import { starterFigure, starterWords, holdFive, keptTop } from "./starter-figure.js"; // the starter figure (question M-15, Adam 7:50 PM 12-10): its "context" part is on since his yes of 8:47 PM 12-10
import { rampRows, rampWords } from "./return-ramp.js"; // the return ramp (Adam 10:00 PM 12-10), on since his yes of 9:35 AM 12-11
import { projectUnder } from "./absence-rules.js"; // what an absence does to the teammates (ZERO_OUT)
import { newStarterFigures, normalWords, benchCeiled } from "./normal-minutes.js"; // a new starter's minutes and a bench man's ceiling, two rules, both off
import { idleMen, IDLE_OUTS } from "./idle-bench.js"; // the men who do not really get in, off
import {
  FEW_K,
  fewGames,
  noStartFive,
  firstTimeFive,
  startsHeld,
  heldWords,
  noStartWords,
  pullWords,
  fewWords,
  spotNamed,
  splitOut,
  fitWith,
  starterUsual,
  refitWords,
  starterUsualWords,
  takersOf,
  fitWords,
} from "./predictor-few.js";
export { FEW_K, FEW_MAX, PAST_MIN_GAMES, fewGames, noStartFive, starterUsual } from "./predictor-few.js";

export { ALLOC_PRIOR, benchBase, allocate, contextShift, fitTo, benchFirst } from "./predictor-alloc.js";
export const TEAM_MIN = 240;
export const BENCH_SLOTS = 8;

// The role-change prior (roleTargets: a man new to the five leaned to a starter's level, a usual starter benched to a bench level, with its own priors) was deleted 12-04 (Adam 2:42 PM 12-04:
// one role system, the better-scoring one kept). Back-test, 30 nights 10-29 to 12-03, 4,823 men, average miss / 10+ misses: both systems 4.482 / 447 (board 4.646 / 504), the prior alone
// 4.539 / 452 (board 4.707 / 503), the learned role table alone 4.481 / 459 (board 4.639 / 511); the table stays (predictor-role.js).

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
export const ABSORB_K = 3; // learned absorption blended with the position prior
const ADJACENT = new Set(["PG-SG", "SG-SF", "SF-PF", "PF-C"]);

export function posOverlap(a, b) {
  if (!a || !b) return 0.5;
  if (a === b) return 1;
  return ADJACENT.has(`${a}-${b}`) || ADJACENT.has(`${b}-${a}`) ? 0.5 : 0.15;
}

// A man's own expected minutes in a role (s = starter, b = bench); 0 with no games for the team. His role mean is shrunk toward his all-games mean; both are over games he played (R40,
// Adam 4:05 PM 12-14: minutes-predictor.js profileFromGames reads played games only, a DNP is counted in `benched` and never as minutes).
export function baseMinutes(profile, id, role) {
  const m = profile.byId.get(id);
  if (!m) return 0;
  const n = m.roleN[role];
  return (n * m.roleMean[role] + SHRINK_K * m.pref) / (n + SHRINK_K);
}

// Per-player minutes for tonight: the given five are starters, everyone else healthy is bench; Out men's minutes are split.
// adjust: Map id -> minutes the learner adds to a man's base (minutes-misses.js); the profile's own when not given.
// chart: the depth-chart prior's chart (withChart), or null; chartPrior: its setting, or null for off (CHART_PRIOR when not given).
// allocPrior: the top-down allocation's setting (predictor-alloc.js, Adam 12:14 PM 11-27), or null for the plain fit (ALLOC_PRIOR when not given; a bench man's
// figure with it on is benchBase's, over the games he played: R40). roleLearn: the role input's setting, ROLE_LEARN when the profile carries the league's table (roleBias), else null.
// ramp: return-ramp.js rampOf's { floor, men: Map id -> { missed, k, share } } when its setting is on (Adam 10:00 PM 12-10); null: no ramp, as before. After the projection, a man in it is held
// at his share of his figure and what he gives up goes to his teammates in proportion, nobody pushed past his cap (menCaps) unless already there (R23); the ramp never raises him (return-ramp.js rampRows).
// absence: absence-rules.js absenceOf's { zero } when its setting is on; null: no such rule, as before.
// normal: normal-minutes.js normalOf's { starter, bench, men } when either of its settings is on; null: neither rule, as before.
// idle: idle-bench.js idleOf's Map id -> { n, idle } when its setting is on; null: no such rule, as before.
export function projectTeam(profile0, { absence = null, ...opts } = {}) {
  const run = (o) => projectCeiled(profile0, o);
  return absence ? projectUnder(opts, run) : run(opts);
}

/** The projection with the bench ceiling on it (normal-minutes.js benchCeiled), after the ramp: a man on one stays where it holds him. */
function projectCeiled(profile0, opts) {
  const rows = projectRamped(profile0, opts);
  if (!opts.normal?.bench) return rows;
  const caps = menCaps(new Set(opts.starters ?? []), new Map(rows.notes.starterMeans), opts.close ?? null),
    ramp = new Map(rows.notes.ramp ?? []);
  return benchCeiled(profile0, rows, opts.normal, (id) => (ramp.has(id) ? ramp.get(id).to : caps(id)));
}

/** The projection with the return ramp on it. */
function projectRamped(profile0, opts) {
  const rows = projectOnce(profile0, opts);
  const r = opts.ramp?.men?.size
    ? rampRows(rows, opts.ramp, menCaps(new Set(opts.starters ?? []), new Map(rows.notes.starterMeans), opts.close ?? null))
    : null;
  if (!r) return rows;
  const out = rows.map((x) => {
    const min = Math.round(r.min.get(x.bbr_id) * 1000) / 1000,
      gave = r.gave.get(x.bbr_id) ?? 0,
      printed = (Number(min.toFixed(1)) - Number(x.min.toFixed(1))).toFixed(1); // what his line's sum moves by, as printed, so it still adds up
    return {
      ...x,
      min,
      why: [
        x.why,
        r.held.has(x.bbr_id) ? rampWords(r.held.get(x.bbr_id)) : "",
        gave >= 0.05 && printed > 0 ? `+${printed} from a teammate's return ramp` : "",
      ]
        .filter(Boolean)
        .join(", "),
    };
  });
  const diff = Math.round((TEAM_MIN - out.reduce((s, x) => s + x.min, 0)) * 1000) / 1000,
    top = out.filter((x) => x.min > 0 && !r.held.has(x.bbr_id)).sort((a, b) => b.min - a.min)[0];
  if (top && diff) top.min = Math.round((top.min + diff) * 1000) / 1000; // the rounding's last thousandths, as projectOnce does
  out.notes = { ...rows.notes, ramp: [...r.held].map(([id, h]) => [id, { ...h }]) }; // the return ramp, only for a team with a man on it
  return out;
}

/**
 * Each man's cap in this fit (minutes-cap.js capOf): (id, raised) -> minutes. In the five: his own starter mean as his figure counts it (means: Map id -> minutes, the men with starts;
 * the board's fit reads the same, minutes-plan.js) and, with close-game minutes on (close), his personal ceiling over the 36. Off it: the 36. Pure.
 */
const menCaps =
  (five, means, close) =>
  (id, raised = false) =>
    five.has(id)
      ? capOf({ starterMean: means.get(id) ?? null, personal: close ? personalCap(close.e.get(id)) : null, raised })
      : capOf({ raised });

function projectOnce(
  profile0,
  {
    starters = [],
    out = new Set(),
    roster = [],
    pos = new Map(),
    adjust = profile0.adjust ?? null,
    chart = null,
    chartPrior = CHART_PRIOR,
    allocPrior = ALLOC_PRIOR,
    roleLearn = profile0.roleBias ? ROLE_LEARN : null,
    outSplit = null,
    forceRole = null,
    fewK = FEW_K,
    outShareK = STARTER_OUT_SHARE,
    close = null,
    starter = null,
    place = null,
    order = null,
    listed = null,
    normal = null,
    ramp = null,
    idle = null,
  } = {},
) {
  // listed: Set of the ids on tonight's injury report, whatever their status (predictor-inputs.js onReportTonight): the sit rule leaves them alone (predictor-alloc.js satBehind); null: nobody
  // order: the depth chart's order by id and Adam's drags on it (predictor-chart.js chartOrder): who joins a short rotation next (predictor-alloc.js nextMen); null: by rank
  // place: { seats: Map id -> where he stands in the five on the depth chart } or, with no chart, { listed: Map id -> every position he plays, moved: Set of ids Adam placed on the chart }, for the five's spots
  // (predictor-few.js spotsOf); null: first positions alone
  // close: close-minutes.js closeOf's { e: Map id -> his expected minutes by game closeness, pull } when its setting is on (Adam 2:11-2:30 PM 12-10); null: the flat 36 as before
  // starter: starter-figure.js starterOf's { parts, k, men } when its setting is on (question M-15, Adam 7:50 PM 12-10); null: the plain mean of all his starts and the fit as before
  // outSplit (the board's rule 3, minutes-plan.js runPredictor; Adam 10:53 AM and 11:26 AM 12-04): (u, healthy, share, nowOf) -> the Out man u's minutes per healthy man, replacing this split's spread;
  // forceRole: Map id -> "bp" | "b", his Bench+ or Bench mark for the role input (roleGroups). Both null: the predictor as before.
  const useChart = Boolean(chart && chartPrior),
    profile = useChart ? withChart(profile0, chart, chartPrior) : profile0,
    alloc = allocPrior ?? null;
  const five = new Set(starters);
  const healthy = roster.filter((id) => !out.has(id));
  const oorIds = new Set(
    useChart && chartPrior.k > 0 ? healthy.filter((id) => chart.oor.has(id) && profile.byId.has(id)) : [],
  ); // the men the chart prior moved: in their why lines and the notes (ids); the blend names them in the team's notes (minutes-blend-words.js)
  // a starter's figure is his usual as a starter and nothing else moves it (Adam 4:20-4:23 PM 12-04): no learned adjustment, context shift or role move on a man in the five
  const adj = (id) => (adjust && profile.byId.has(id) && !five.has(id) ? (adjust.get(id) ?? 0) : 0);
  // a bench man's own figure: his bench base, or with the allocation on benchBase's (both over the games he played: R40, a DNP is never a minutes input)
  const own = (id, inFive) =>
    alloc && !inFive ? benchBase(profile, id, alloc) : baseMinutes(profile, id, inFive ? "s" : "b");
  // with the allocation on, a bench man's figure moves to his minutes with tonight's team playing (contextShift: the men on the team tonight, Out men included, whose absences his mean holds;
  // an Out man already out in most of his recent games is not shifted: M-16, Adam 4:29 PM 12-14)
  const teamTonight = roster,
    ctxOf = (id, seen) =>
      alloc && !five.has(id) ? contextShift(profile, id, teamTonight, { pos, overlap: posOverlap, out: seen ? out : null }, alloc) : 0;
  // no start this season: his minutes come from the spot he fills, the five placed one a position (Adam 10:19 AM 12-15; predictor-few.js noStartFive)
  const spotIn = { healthy, five, pos, outs: roster.filter((id) => out.has(id)), place },
    zero = noStartFive(profile, spotIn),
    first = firstTimeFive(profile, spotIn); // what a man with starts is held toward, by how many he has (startsHeld)
  // the starter figure's parts (starter-figure.js starterFigure), only when on: his figure in place of the plain mean of all his starts; R25 below still stands for a man with few games
  const fullNight = starter
      ? fullStrength(
          profile,
          roster.filter((id) => out.has(id)),
        )
      : true,
    figs = new Map(),
    meanOf = new Map(); // his own starter mean, before his starts are counted: what R25 counts by his games instead (fewGames)
  // a new starter plays what such men play when they start (normal-minutes.js), only with its setting on: in place of the mean of his few starts, the first-time starter's figure and R25's
  const fresh = newStarterFigures(
      profile,
      healthy.filter((id) => five.has(id)),
      normal,
    ),
    noStart = (id) => zero.has(id) && !fresh.has(id);
  const startOf = (id) => {
    if (fresh.has(id)) return fresh.get(id).v;
    const su = starterUsual(profile, id),
      sf = starter && su !== null ? starterFigure(starter, id, { usual: su, full: fullNight }) : null,
      mine = sf ? sf.v : su;
    if (sf) figs.set(id, sf);
    if (mine === null) return null;
    meanOf.set(id, mine);
    return startsHeld(mine, profile.byId.get(id).startN, first.get(id));
  };
  const asR25 = (b) => new Map([...b].map(([id, v]) => [id, meanOf.get(id) ?? v]));
  const baseAt = (seen) =>
    new Map(healthy.map((id) => [id, five.has(id) ? (startOf(id) ?? zero.get(id) ?? own(id, true)) : Math.max(0, own(id, false) + adj(id) + ctxOf(id, seen(id)))]));
  // M-16 (code review 12-14): an R25 man's figure is mostly his prior (FEW_K's weight over his 1-2 games), not his recent games, so his Outs shift and split as before
  const skip = new Set([...zero.keys(), ...fresh.keys()]),
    prior = new Set(fewGames(profile, { healthy, five, base: asR25(baseAt(() => false)), skip, pos }, fewK).keys()),
    base = baseAt((id) => !prior.has(id));
  const few = fewGames(profile, { healthy, five, base: asR25(base), skip, pos }, fewK); // R25: few games here count against his prior
  for (const [id, f] of few) {
    base.set(id, f.v);
    figs.delete(id);
  } // R25's figure stands for a man with few games here
  const means = new Map([...meanOf.keys()].map((id) => [id, base.get(id)])); // R23's "his own starter mean": the men with starts, as counted above
  // close-game minutes, mode "pull" (close-minutes.js closePull): on a night with no regular Out a starter moves up toward his expected minutes; the fit below takes the extra off the bench (R23)
  const full = close
      ? fullStrength(
          profile,
          roster.filter((id) => out.has(id)),
        )
      : true,
    pulled = close ? closePull({ five, base, e: close.e, pull: close.pull, full }) : new Map();
  for (const [id, p] of pulled) base.set(id, p.to);
  // the allocation's usual rotation counts the Out men at their own figures (a usual starter's starter base, anyone else's bench base), so a deep man rises only into an Out man's place at his position
  // a carried man (traded or signed, minutes-predictor.js carryTraded) Out is no absence his new teammates' games hold: never in the usual rotation here (code review 11-27, item 1)
  const ctx = {
    outs: roster
      .filter((id) => out.has(id) && profile.byId.has(id) && !profile.byId.get(id).carried)
      .map((id) => ({ id, own: own(id, profile.usual.has(id)) })),
    pos,
    overlap: posOverlap,
    his: chart?.his ?? null, // the men Adam put out of the rotation himself
    sat: satBehind(profile, { listed, marked: forceRole, order }), // the healthy men the coach sat in the team's last game, and who played it
    playedLast: new Set(profile.last?.played ?? []),
    order,
    free: new Set(few.keys()), // R25 men keep their path past the rotation gate (predictor-alloc.js passesGate; R40, 12-14)
    // the men who do not really get in, only with the setting on: held out while the rotation is filled without them (predictor-alloc.js restedMen)
    ...(idle && regularsOut(profile, spotIn.outs) <= IDLE_OUTS
      ? { idle: idleMen(idle, profile, { listed, marked: forceRole, order }, (id) => five.has(id) || few.has(id) || Boolean(ramp?.men?.has(id))) }
      : {}),
  };
  const takes = takersOf({ healthy, base, profile, alloc, five, ctx, oor: chart?.oor ?? null }); // R22: only the rotation takes an Out man's minutes
  const split = outShares(profile, {
      healthy,
      out,
      roster,
      base,
      pos,
      useChart,
      chart,
      chartPrior,
      alloc,
      own,
      outSplit,
      takes,
    }),
    unrotated = split.unrotated;
  // the five take STARTER_OUT_SHARE of their Out share (none: Adam 8:58 AM 12-09, issue M-5), the rest to the bench rotation; outShareK: a test's or replay's other value (1: no cut, 0.25: Q76's)
  // M-16 (Adam 4:29 PM 12-14): an Out man already in a bench man's figure (seenOut) is not split to him again (seenSplit); with the allocation off, the split as cut
  const cut0 = starterOutShare(split.extra, split.per, { healthy, five, takes }, outShareK),
    seen = seenSplit(profile, cut0.per, healthy, alloc, (id) => five.has(id) || prior.has(id));
  const caps = menCaps(five, means, close), // his cap in the fit; every cap rises to 48 only when they cannot hold 240 (R23)
    capAt = (step) => (x) => caps(x.id, step === GAME_MAX);
  const firm = (x) => five.has(x.id); // R23 over 240: the bench gives first, up to BENCH_GIVES of its minutes, then the starters share the rest (benchFirst)
  // an absence frees only the minutes the men playing do not already cover (gapShare): their own figures are allocated first, with nobody's share in them, to read what they cover
  const owns = healthy.map((id) => ({ id, min: base.get(id), own: base.get(id) })),
    covered = coveredBy(owns, fitWith(owns, profile, alloc, five, capAt(null), ctx, firm)),
    handed = gapShare(seen.per, healthy, covered),
    cut = { ...cut0, per: handed.per },
    extra = handed.extra;
  const sumOf = (m) => [...m.values()].reduce((s, x) => s + x, 0),
    gapWords = handed.scale < 1 ? ` (their ${sumOf(split.extra).toFixed(1)} minutes, ${sumOf(extra).toFixed(1)} of them not already covered)` : "";
  const posMissing = pos.size
    ? [...healthy, ...roster.filter((id) => out.has(id) && profile.byId.has(id))].filter((id) => !pos.has(id))
    : [];
  const items = healthy.map((id) => ({
    id,
    min: base.get(id) + extra.get(id),
    own: base.get(id),
  }));
  const holds = (f) => sumOf(f) >= TEAM_MIN - 1e-6;
  let a = fitWith(items, profile, alloc, five, capAt(null), ctx, firm),
    short = null;
  if (!holds(a.fit)) {
    short = GAME_MAX;
    a = fitWith(items, profile, alloc, five, capAt(short), ctx, firm);
  }
  // the role input (predictor-role.js; Adam's yes to Q20, 11:54 AM 12-02): each bench man's figure moved by what men in his role tonight played against the predictor here, the team back at 240
  // bench first (R23); each man held to the cap the fit above used for him (code review of 12-02, item 3); a starter takes no role move (Adam 4:21 PM 12-04)
  const groups = roleLearn ? roleGroups(profile, { five, healthy, team: roster, force: forceRole }) : null,
    itemOf = new Map(items.map((x) => [x.id, x])),
    capFit = capAt(short);
  const benchGroups = groups ? new Map([...groups].filter(([id]) => !five.has(id))) : null,
    fitFirm = (xs, capFor, total) => fitTo(xs, capFor, total, firm),
    seat = (id) => (five.has(id) ? "five" : a.deep.has(id) ? "deep" : "bench");
  const rl = groups
    ? applyRoles(a.fit, benchGroups, profile.roleBias ?? null, roleLearn, (id) => capFit(itemOf.get(id)), fitFirm, seat)
    : { fit: a.fit, moved: new Map() };
  // the starter figure's part "firm" (starter-figure.js holdFive; question M-15), only when on: under 240 what the fit adds to a man of the five above his figure goes to the bench rotation first
  // (never the deep bench), each bench man held to his cap; what they cannot hold goes back to the five; Adam's guard's top-minute men (keptTop) take the fit as today
  const holdable = new Set([...five].filter((id) => !keptTop(starter, starterUsual(profile, id))));
  const held = starter?.parts.has("firm")
    ? holdFive(
        rl.fit,
        new Map(items.map((x) => [x.id, x.min])),
        holdable,
        healthy.filter((id) => !five.has(id) && !a.deep.has(id)),
        (id) => capAt(null)(itemOf.get(id)),
      )
    : null;
  const fit = held ? held.fit : rl.fit,
    heldBy = (id) => (held ? (fit.get(id) ?? 0) - (rl.fit.get(id) ?? 0) : 0),
    firmWords = (id) => {
      const d = heldBy(id);
      return Math.abs(d) < 0.05
        ? ""
        : five.has(id)
          ? `held at his figure in the fit to 240, ${(-d).toFixed(1)} to the bench (M-15)`
          : `+${d.toFixed(1)} from the five's rise in the fit to 240 (M-15)`;
    };
  // the moves after the base on his why line, in words and in minutes as printed (whyOf adds them up); a starter takes no role move of his own, only the refit after the bench's
  const afterOf = (id) => {
    const mv = rl.moved.get(id) ?? null,
      inFive = five.has(id),
      g = groups?.get(id) ?? null; // none for a carried man (no games here): only the refit moves him
    return {
      min: fit.get(id) || 0,
      cap: itemOf.has(id) ? capFit(itemOf.get(id)) : Infinity,
      deep: a.deep.has(id),
      moves: [inFive || !g ? refitWords(mv) : roleWordsOf(g, mv), firmWords(id)].filter(Boolean),
      moved: [mv && !inFive ? mv.own : 0, mv?.refit ?? 0, heldBy(id)].filter((v) => Math.abs(v) >= 0.05),
    };
  };
  const rows = roster.map((id) => ({
    bbr_id: id,
    min: out.has(id) ? 0 : Math.round((fit.get(id) || 0) * 1000) / 1000,
    slot: out.has(id) ? "out" : five.has(id) ? "starter" : "bench",
    why: whyOf(
      profile,
      id,
      out,
      base,
      extra,
      short,
      adj(id),
      [
        fresh.has(id)
          ? normalWords(fresh.get(id))
          : five.has(id) && !few.has(id)
            ? figs.has(id)
              ? starterWords(figs.get(id))
              : starterUsualWords(profile, id)
            : "",
        !five.has(id) ? profile.byId.get(id)?.leftOut : few.has(id) ? "" : profile.byId.get(id)?.startCut, // the games left out of his own figure, whichever one is named
        meanOf.has(id) && !few.has(id) && first.has(id)
          ? heldWords(meanOf.get(id), profile.byId.get(id).startN, first.get(id), means.get(id))
          : "",
        noStart(id) ? noStartWords(zero.get(id), zero.from.get(id), zero.mix.get(id)) : "",
        few.has(id) ? fewWords(few.get(id)) : "",
        pulled.has(id) ? pullWords(pulled.get(id), close.e.get(id)) : "",
        skip.has(id) ? "" : spotNamed(profile, id, five),
        oorIds.has(id) && !five.has(id) ? "out of the rotation on the depth chart, leans lower" : "",
        allocManWords(profile, id, a, alloc),
        seenWords(seen.held.get(id)),
      ]
        .filter(Boolean)
        .join(", "),
      out.has(id) ? null : afterOf(id),
      gapWords,
    ),
  }));
  const diff = Math.round((TEAM_MIN - rows.reduce((s, r) => s + r.min, 0)) * 1000) / 1000;
  // the rounding's last thousandths go to the highest man with room under the cap the fit used for him (a man held at 36 was pushed to 36.001, found 12-07), else under 48 as before
  const ranked = rows.filter((r) => r.min > 0).sort((a, b) => b.min - a.min);
  const top =
    ranked.find((r) => r.min + diff <= capFit(itemOf.get(r.bbr_id)) + 1e-9) ??
    ranked.find((r) => r.min + diff <= GAME_MAX);
  if (top && diff) top.min = Math.round((top.min + diff) * 1000) / 1000;
  rows.notes = {
    posMissing,
    ceilingsShort: short !== null,
    capUsed: short,
    fewGames: few.size,
    starterMeans: [...means],
    chartOor: oorIds.size,
    chartOorIds: [...oorIds],
    unrotatedIds: unrotated,
    fiveKeptOut: cut.kept,
    seenIds: [...seen.held.keys()], // M-16: the men with an Out already in their figure (seenSplit); seenHeld: per Out man, each man's minutes held back
    seenHeld: [...seen.byOut].map(([u, m]) => [u, [...m]]),
    outShares: cut.per.map(({ u, share, five: f }) => [u, healthy.map((id, i) => [id, share[i], f[i]])]), // Q76, M-5: no bench man could take the five's cut (G62); each Out man's split after it, [id, minutes, the five's part of them]
    ...(groups
      ? { roleMoved: rl.moved.size, roleMovedIds: [...rl.moved.keys()], roleTable: Boolean(profile.roleBias) }
      : {}), // the role input, only when on: the men it moved (predictor-role.js)
    ...(close ? { close: { full, pulledIds: [...pulled.keys()] } } : {}), // close-game minutes, only when on: full strength tonight and the starters the pull moved (close-minutes.js)
    ...(starter
      ? { starter: { full: fullNight, movedIds: [...figs.keys()], held: held ? Math.round(held.moved * 10) / 10 : 0 } }
      : {}), // the starter figure, only when on (starter-figure.js; M-15)
    ...(normal ? { normal: { fresh: [...fresh].map(([id, f]) => [id, f.v]), deep: [...a.deep].map((id) => [id, fit.get(id) ?? 0]) } } : {}), // normal-minutes.js: the new starters and the deep bench, whom its ceiling hands nothing
    ...(a.rested?.size ? { restedIds: [...a.rested.keys()] } : {}), // idle-bench.js: the men held out, only when there is one
    ...(alloc ? { rotation: a.size, deepBench: a.deep.size, deepPot: Math.round(a.pot * 10) / 10 } : {}),
  };
  return rows;
}

// The Out men's minutes split across the healthy men (splitOut): { extra: Map id -> minutes, unrotated: the Out men (ids) whose minutes no rotation man could take, split as the coach has, deep
// bench included (rotationOnly's degrade, named in the team's notes, G62), per: [{ u, share }] each Out man's own split (share in healthy's order) for starterOutShare }. The lean goes to the depth
// chart's backup when the chart prior names one (the pecking order's lean, cut 12-04).
function outShares(
  profile,
  { healthy, out, roster, base, pos, useChart, chart, chartPrior, alloc, own, outSplit = null, takes = () => true },
) {
  const extra = new Map(healthy.map((id) => [id, 0])),
    unrotated = [],
    per = [];
  const outKnown = roster.filter((id) => out.has(id) && profile.byId.has(id) && !profile.byId.get(id).carried); // a carried man's old-team minutes are none of this team's to split (code review 11-27, item 1)
  for (const u of outKnown) {
    const chartUp = useChart ? (chart.backup?.get(u) ?? null) : null,
      lean = chartUp !== null ? (chartPrior.backup ?? 0) : 0;
    const full = alloc && !profile.usual.has(u) ? own(u, false) : null;
    const { share: share0, degraded } = rotationOnly(
      splitOut(profile, u, healthy, base, pos, chartUp, lean, full),
      healthy,
      takes,
    );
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
  const bench = healthy.filter((id) => !five.has(id) && takes(id)),
    inFive = (id) => five.has(id),
    none = per.map(({ u, share }) => ({ u, share, five: healthy.map(() => 0) }));
  const freedOf = (share) => healthy.reduce((s, id, i) => s + (inFive(id) ? share[i] * (1 - k) : 0), 0);
  const freed = freedOf(healthy.map((id) => extra.get(id)));
  if (Math.abs(freed) < 1e-9) return { extra, per: none, kept: false };
  if (!bench.length) return { extra, per: none, kept: freed >= 0.05 };
  const bSum = bench.reduce((s, id) => s + Math.max(0, extra.get(id)), 0),
    onBench = new Set(bench);
  const wOf = (id) => (bSum > 1e-9 ? Math.max(0, extra.get(id)) / bSum : 1 / bench.length);
  const fiveOf = (f) => healthy.map((id) => (onBench.has(id) ? f * wOf(id) : 0)); // the five's given up minutes each bench rotation man takes
  const cut = (share, add) => healthy.map((id, i) => (inFive(id) ? share[i] * k : share[i] + add[i]));
  const all = cut(
    healthy.map((id) => extra.get(id)),
    fiveOf(freed),
  );
  return {
    extra: new Map(healthy.map((id, i) => [id, all[i]])),
    per: per.map(({ u, share }) => {
      const add = fiveOf(freedOf(share));
      return { u, share: cut(share, add), five: add };
    }),
    kept: false,
  };
}

/** R22 (Adam 4:20 PM 12-04): one Out man's split (share, per healthy man) kept only for the men who take it (takes(id)), in the coach's proportions among them, the same total; with none of them
 *  given anything the split stays as it was (degrade, never drop the minutes) and degraded is true, so the team's notes say so (G62). Returns { share, degraded }. Pure. */
export function rotationOnly(share, healthy, takes) {
  const total = share.reduce((s, x) => s + x, 0),
    kept = healthy.map((id, i) => (takes(id) ? share[i] : 0)),
    k = kept.reduce((s, x) => s + x, 0);
  return k > 1e-9 ? { share: kept.map((x) => (x * total) / k), degraded: false } : { share, degraded: total > 1e-9 };
}

// The allocation's words for his why line (G62): deep bench and its pot, a deep man risen into an Out man's place; "" with the allocation off. The games the coach sat him are no longer said
// here: since R40 (Adam 4:05 PM 12-14) they are no minutes input (benchBase), only the rotation call's (predictor-role.js), which says its own words.
function allocManWords(profile, id, a, alloc) {
  if (!alloc || !profile.byId.has(id)) return "";
  return allocWords(id, a);
}

// His line reads as a sum (map fault 2, 12-15; G62): his base, with what it is made of in the brackets, then each move after it: the minutes from teammates out, the fit to 240 (fitWords) and the
// moves after the fit (moves: his role's words and the starter figure's hold, whose printed minutes are `moved`). Every printed figure outside the brackets adds up to the minutes shown.
// gap: in brackets after the minutes from teammates out, how many of theirs the team did not already cover (gapShare), "" when all were handed out.
function whyOf(profile, id, out, base, extra, short, adj = 0, role = "", after = null, gap = "") {
  if (out.has(id)) return "out tonight";
  const m = profile.byId.get(id),
    b = base.get(id),
    gain = extra.get(id) > 0.05 ? extra.get(id) : 0;
  const fitted = after ? fitWords({ ...after, shown: [b, gain, ...after.moved] }) : "";
  const tail = [gain ? `+${gain.toFixed(1)} from teammates out${gap}` : "", fitted, ...(after?.moves ?? []), m && short ? `${short} cap used` : ""]
    .filter(Boolean)
    .map((x) => `, ${x}`)
    .join("");
  if (!m) return b > 0 ? `no games for this team: base ${b.toFixed(1)} min (${role})${tail}` : `no games for this team: base 0${tail}`;
  const learned = Math.abs(adj) >= 0.05 ? `, ${adj > 0 ? "+" : ""}${adj.toFixed(1)} learned from misses` : "";
  const games = m.carried ? `${m.games} games for ${m.carried}, none here yet` : `${m.games} games here`; // carried: a man traded or signed, his games for his other team (minutes-predictor.js carryTraded)
  return `base ${b.toFixed(1)} min (${games}${role ? `, ${role}` : ""}${learned})${tail}`;
}

/**
 * One team's predictor minutes: projectTeam (the five given, Adam 3:20 PM 11-18) with the men's ids from predictorIds (tools/minutes_backtest_core.mjs). profile: the team's profile of its games before the night;
 * men: [{ key, id }]; five: keys of the five; out: Set of keys not playing (board men Out and the Out list's men off the board); pos: Map id -> position. project: projectTeam (this file's;
 * a caller may pass another). Returns { byKey: Map key -> { minutes, why }, notes: { posMissing, ceilingsShort, capUsed, chartOor (how many men the depth-chart prior moved), chartMoved (their keys) } }. Pure.
 */
export function predictTeamMinutes(
  profile,
  {
    men,
    five,
    out,
    pos = new Map(),
    project = projectTeam,
    chart = null,
    chartPrior,
    outSplit = null,
    forceRole = null,
    close = null,
    starter = null,
    ramp = null,
    place = null,
    order = null,
    listed = null,
    absence = null,
    normal = null,
    idle = null,
  },
) {
  const idOf = new Map(men.map((m) => [m.key, m.id])),
    outIds = new Set([...out].map((k) => idOf.get(k)).filter(Boolean)),
    keyOf = new Map(men.map((m) => [m.id, m.key]));
  const starters = [...five]
    .filter((k) => !out.has(k))
    .map((k) => idOf.get(k))
    .filter(Boolean);
  // outSplit, forceRole (the board's rules, minutes-rules.js) by key here, by box-score id inside projectTeam
  const split = outSplit
    ? (u, healthy, share, nowOf) =>
        outSplit(
          keyOf.get(u),
          healthy.map((j) => keyOf.get(j)),
          share,
          (k) => nowOf(idOf.get(k)),
        )
    : null;
  const force = forceRole ? new Map([...forceRole].map(([k, r]) => [idOf.get(k), r]).filter(([id]) => id)) : null;
  // chart, chartPrior: the depth-chart prior (projectTeam); chartPrior left out takes the project's own default; close: close-game minutes by box-score id (close-minutes.js closeOf), only when on;
  // starter: the starter figure by box-score id (starter-figure.js starterOf), only when on (M-15)
  const rows = project(profile, {
    starters,
    out: outIds,
    roster: men.map((m) => m.id),
    pos,
    chart,
    ...(chartPrior !== undefined ? { chartPrior } : {}),
    ...(split ? { outSplit: split } : {}),
    ...(force ? { forceRole: force } : {}),
    ...(close ? { close } : {}),
    ...(starter ? { starter } : {}),
    ...(ramp ? { ramp } : {}),
    ...(place ? { place } : {}),
    ...(order ? { order } : {}), // the depth chart's order and his drags, by box-score id
    ...(listed ? { listed } : {}), // the men on tonight's injury report, by box-score id
    ...(absence ? { absence } : {}), // the absence rule (absence-rules.js absenceOf), only when on
    ...(normal ? { normal } : {}), // a new starter's minutes and the bench ceiling by box-score id (normal-minutes.js normalOf), only when one is on
    ...(idle ? { idle } : {}), // each man's sits and token nights here by box-score id (idle-bench.js idleOf), only when on
  });
  const byId = new Map(rows.map((r) => [r.bbr_id, r]));
  return {
    byKey: new Map(men.map((m) => [m.key, { minutes: byId.get(m.id).min, why: byId.get(m.id).why }])),
    notes: {
      posMissing: rows.notes.posMissing.length,
      ceilingsShort: rows.notes.ceilingsShort,
      capUsed: rows.notes.capUsed ?? null,
      starterMeans: new Map((rows.notes.starterMeans ?? []).map(([id, v]) => [keyOf.get(id), v])), // each starter's own mean as his figure counts it, for the board's cap (R23)
      chartOor: rows.notes.chartOor ?? 0,
      chartMoved: men.filter((m) => (rows.notes.chartOorIds ?? []).includes(m.id)).map((m) => m.key),
      unrotated: men.filter((m) => (rows.notes.unrotatedIds ?? []).includes(m.id)).map((m) => m.key), // R22's degrade: the Out men no rotation man could take (rotationOnly)
      // Q76 and issue M-5 (starterOutShare): the five kept their full Out share as no bench man could take it; each Out man's split after the five's cut, by key, for rule 3's words
      // outFive: by Out man, each man's part of his figure that is the five's given up minutes (Q76, M-5), so the coach is never credited with it (code review 12-07)
      fiveKeptOut: Boolean(rows.notes.fiveKeptOut),
      outShares: new Map(
        (rows.notes.outShares ?? []).map(([u, pairs]) => [
          keyOf.get(u),
          new Map(pairs.map(([id, v]) => [keyOf.get(id), v])),
        ]),
      ),
      seenHeld: new Map((rows.notes.seenHeld ?? []).map(([u, p]) => [keyOf.get(u), new Map(p.map(([id, v]) => [keyOf.get(id), v]))])), // M-16: by Out man, each man's minutes held back
      outFive: new Map(
        (rows.notes.outShares ?? []).map(([u, pairs]) => [
          keyOf.get(u),
          new Map(pairs.map(([id, , f]) => [keyOf.get(id), f ?? 0])),
        ]),
      ),
      ...(rows.notes.roleMovedIds
        ? { roleMoved: men.filter((m) => rows.notes.roleMovedIds.includes(m.id)).map((m) => m.key) }
        : {}), // the men the role input moved (predictor-role.js), only when on
      ...(rows.notes.close
        ? {
            close: {
              full: rows.notes.close.full,
              pulled: men.filter((m) => rows.notes.close.pulledIds.includes(m.id)).map((m) => m.key),
            },
          }
        : {}), // close-game minutes, only when on
      ...(rows.notes.starter
        ? {
            starter: {
              full: rows.notes.starter.full,
              moved: men.filter((m) => rows.notes.starter.movedIds.includes(m.id)).map((m) => m.key),
              held: rows.notes.starter.held,
            },
          }
        : {}), // the starter figure, only when on (M-15)
      ...(rows.notes.ramp
        ? { ramp: new Map(rows.notes.ramp.filter(([id]) => keyOf.has(id)).map(([id, h]) => [keyOf.get(id), h])) }
        : {}),
      // the normal-minutes rules, only with one on: the new starters' figures, the bench men held with their minutes before it, the deep bench, each by key
      ...(rows.notes.normal
        ? {
            normal: Object.fromEntries(
              Object.entries(rows.notes.normal).map(([k, list]) => [k, list.map(([id, v]) => [keyOf.get(id), v])]),
            ),
          }
        : {}),
      ...(rows.notes.restedIds ? { rested: rows.notes.restedIds.map((id) => keyOf.get(id)) } : {}), // the men held out (idle-bench.js), only when there is one
      // the absence rule, only when it found one: the Out men who would play nothing if they were in (their keys)
      ...(rows.notes.zeroOutIds ? { zeroOuts: rows.notes.zeroOutIds.map((id) => keyOf.get(id)) } : {}),
    },
  }; // the return ramp: by key, each man's { missed, k, share, from, to }
}

/** A depth-chart prior's chart (withChart) as plain JSON for the page, and back. Pure. */
export const chartToJson = (c) => (c ? { oor: [...c.oor], his: [...(c.his ?? [])], backup: [...c.backup] } : null);
export const chartFromJson = (j) => (j ? { oor: new Set(j.oor), his: new Set(j.his ?? []), backup: new Map(j.backup) } : null);

/** A team profile (minutes-predictor.js teamProfile) as plain JSON for the page: its Maps and Set as lists; the learner's summary is left out (the server keeps it). Pure. */
export function profileToJson(p) {
  return {
    games: p.games,
    starterCurve: p.starterCurve,
    benchCurve: p.benchCurve,
    depth: p.depth,
    order: p.order,
    usual: [...p.usual],
    absorb: [...p.absorb].map(([u, a]) => [u, a.m, [...a.gains]]),
    adjust: p.adjust ? [...p.adjust] : null,
    // the allocation's inputs (predictor-alloc.js): the team curve and the with-and-without table (contextShift); the settings are projectTeam's constants, never a copy here (12-04)
    ...(p.curve ? { curve: p.curve } : {}),
    ...(p.with ? { with: [...p.with].map(([a, row]) => [a, [...row]]) } : {}),
    ...(p.away ? { away: [...p.away].map(([a, row]) => [a, [...row]]) } : {}), // M-16's table (seenOut)
    ...(p.roleBias ? { roleBias: p.roleBias } : {}), // the league's learned role table, plain numbers, only when learned (predictor-role.js)
    ...(p.past?.size ? { past: [...p.past] } : {}), // last season's minutes for tonight's men (R25, fewGames)
    ...(p.last ? { last: p.last } : {}), // the team's last game: who played and whom the coach sat healthy, lists of ids (the sit rule)
    ...(p.posStart ? { posStart: p.posStart } : {}),
  }; // posStart: this team's starter level at each position (predictor-few.js starterLevel; Adam 7:03 PM 12-14), plain numbers
}

/** The profile back from profileToJson's form, as projectTeam reads it. Pure. */
export function profileFromJson(j) {
  return {
    games: j.games,
    starterCurve: j.starterCurve,
    benchCurve: j.benchCurve,
    depth: j.depth,
    order: j.order,
    byId: new Map(j.order.map((m) => [m.id, m])),
    usual: new Set(j.usual),
    absorb: new Map(j.absorb.map(([u, m, g]) => [u, { m, gains: new Map(g) }])),
    adjust: j.adjust ? new Map(j.adjust) : null,
    ...(j.curve ? { curve: j.curve } : {}),
    ...(j.with ? { with: new Map(j.with.map(([a, row]) => [a, new Map(row)])) } : {}),
    ...(j.away ? { away: new Map(j.away.map(([a, row]) => [a, new Map(row)])) } : {}),
    ...(j.roleBias ? { roleBias: j.roleBias } : {}),
    ...(Array.isArray(j.past) ? { past: new Map(j.past) } : {}),
    ...(j.last ? { last: j.last } : {}),
    ...(j.posStart && typeof j.posStart === "object" ? { posStart: j.posStart } : {}),
  };
}
