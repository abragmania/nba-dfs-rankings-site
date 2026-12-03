// Our minutes engine's team plan (Adam 11-12 tiers; Adam 11-17 11:40-11:58 AM: role minutes, a 36-minute cap, every team to 240), pure; tests/minutes_tiers_*.test.mjs on frozen fixtures.
//  1. Five: tonight's five (the lineup pages' confirmed or agreed five, else TwoGun's starter flags on the board, said "expected"; a short five is filled from tonight's order).
//     Tiers: Starter (the five); Bench+ (Adam 10:25 AM 11-18: a mean of BENCH_PLUS_MEAN or more, overtime-scaled, over at least BENCH_PLUS_MIN_GAMES games off the bench this season, starts never counted,
//     benchPlusBy; a starting point Adam may change with his marks, m.tier_force); Bench (everyone else).
//  12-01 (the lead's 3:38 PM note relaying Adam, "the ROLE should matter"): a man's figure follows his role, never the path into it (role-figures.js): a starter on his starts (any number), with none on all his games
//     moved by the league's starter-to-bench ratio; a Bench+ man on 5+ games off the bench, else the same ratio; a starter never below his own figure off the bench. The 11-18 top-half path for a promoted man is retired.
//     The paired, median and chart figures below stand only for a man with no game (or no ratio on file).
//  2. Starter: his own mean as a starter this season (overtime-scaled), any number of starts; no share of the Out men's minutes. With NO starts but games off the bench (12-01): those games times the league
//     ratio (role-figures.js), marked "no_starts_starter"; never below his own figure off the bench, nor a bench spot the plan gives him. With no game at all, or no ratio on file (Adam 1:19 PM 11-17, option B): the starter figure, the
//     mean of all his starts, of the Out starter at his DraftKings position he replaced (pairReplaced; Adam 1:20 PM: the man whose slot he took, m.replaced, only when they share a position; each Out starter
//     taken once); no Out starter at his position, or that man with no starts either: the team's median starter figure;
//     his row carries the mark (flag "no_starts_starter"). Degraded, with neither: his depth chart's usual (Adam 1:44 PM 12-01), else missing, flagged (TwoGun's minutes are shown, never used: Adam 1:36 PM 12-01). That figure is his FLOOR: no later step takes
//     him below it, except a cap override at or below it. A typed figure or standing minutes override replaces his figure after the plan and moves nobody else (Adam 1:33 PM 11-17; typedTotalNote says the total).
//  2b. Kept from Adam 11-13: a man with NO played game this season, matched to the box scores and Out most of the team's games (CHART_NEEDS_OUT_MOST), whose depth chart carries a usual above 0 takes that usual
//     (source "chart", flag "no_games_chart"), only when last season's majority role (m.last_gs of m.last_games) is tonight's role, or last season's role is unknown (said). Otherwise said on his row.
//  3. Bench (tonight's playing men not in the five), Adam 12:45 PM 11-17: a man's ROLE is his place on tonight's depth chart (m.chart_rank: the standing chart with Adam's moves, Out men removed, everyone below moving up; never the rotation step's re-rank, review round 1, finding 7), a man with no game
//     this season and a returning man included. Only men the chart does not place (m.off_chart) go after the charted men, among themselves by minutes per game played in the team's last RECENT_GAMES games
//     (overtime-scaled); off the chart with no game this season: last, named in the team's notes to check. The Nth takes the
//     team's BENCH-SPOT figure N (team-fill.js benchSpots). Pure role: his own mean does not set it. Retired 11-17: a returning man's own bench figure and its cut of
//     his position's bench (coverReturns); his returning words stay on his row. With no team game on file the bench keeps each man's own bench mean (a man with no game: his chart's usual where 2b allows it), else
//     his depth chart's usual wherever it has one (Adam 1:44 PM 12-01), else his minutes are missing (said; never TwoGun's, Adam 1:36 PM 12-01).
//  3b. Bench+ (Adam 9:50 AM 11-18; Adam 3:32 PM 11-20: never the starters' base): his mean over this season's games off the bench, only with 5 or more of them (Adam's "min 5 games"), his FLOOR;
//     with fewer (12-01): all his games, starts divided by the league ratio (role-figures.js); no game: his chart's usual, else Q14's standard; never below the spot he would hold as a plain bench man
//     (the lead's 4:18 PM 12-01 ruling); that is his floor. No lowest-starter ceiling for him (R15 holds for the plain bench only); 36 caps him like everyone.
//  4. Cap: nobody above MINUTES_CAP, except a starter whose own starter mean is above it (he keeps it). A standing usual override is his figure as set (his cap rises to it); a standing cap override is his cap and he
//     is "limited" (no fill). Overrides apply only in the role they were set for (ovGate).
//  4b. Minutes restriction (Adam 1:34-1:35 PM 11-19): a man the news puts on one (m.mr, minutes-restriction.js) gets the lower of his figure and its cap (the note's number, else MR_DEFAULT_CAP); every
//     ceiling of his is lowered to it, so the fill never takes him past it and never raises him to it. Cut to it, he is limited. Typed minutes still replace his figure after the plan.
//  Adam 3:02 PM 11-18: an Out man's minutes are not handed to the starters: a starter gets his starter figure only; an Out bench man's spot goes to the next man here and everyone below moves up; a man promoted into the five
//     leaves his spot; a healthy starter left out of the five is a bench man at his place (placeByChart).
//  5. Team total (team-fill.js fillTeam): under 240, the Bench+ men first, then the plain bench, then the starters, in proportion to their figures, none above his own ceiling (ownCeiling: the mean of his top quarter
//     of games this season, at most 36, Adam 3:03 PM 11-18), then rounds of +1 to starters then bench (the last pro-rated); over 240, the plain bench trimmed in proportion,
//     then Bench+ men above their floors, then starters above their floors. Every step is said in the man's why and the team's notes; what nobody can take or give is named (G62).
//  TwoGun-far-lower flag (Adam 2:00 PM 11-17: never called a limit): TwoGun far below our figure (FAR_BELOW share and FAR_BELOW_MIN minutes) marks the row; both are shown, ours stands.
// RECENT_GAMES, BENCH_PLUS_*, FAR_BELOW* are working values Adam may tune. Typed minutes and standing minutes overrides are applied after this (figures.js), never rescaled.
import { isNum } from "./figures.js";
import { MINUTES_CAP, GAME_MAX, benchSpots as spotsOf, shareOut, fillTeam, ownCeiling, seasonBlend, ordinal } from "./team-fill.js";
import { benchOrder, noGameWords, flagOrder } from "./depth-cols.js";
import { benchPlusBy, benchMean, BENCH_PLUS_MEAN, BENCH_PLUS_MIN_GAMES } from "./bench-plus-rule.js";
import { benchBlend } from "./bench-blend.js";
import { withBenchFloors } from "./bench-floor.js";
import { restrictionStep } from "./minutes-restriction.js";
import { overNotes, benchOverNotes, fillNotes, planNotes } from "./tier-notes.js"; // moved out, 12-01 and 12-02 (the 600-line ceiling)
import { ownRoleFigure } from "./role-figures.js";
import { putInApplies, putInFigure, putInNeverZero, putInBar } from "./put-in.js"; // the lead's ruling (c), 12-02
import { plainFloored, startCapped, ownBenchFloored, benchFloored, fillKeepingBench } from "./role-floors.js"; // moved out, 12-01 (the 600-line ceiling)
import { benchOrders, spotRose, setRankUsualSpots } from "./usual-spot.js"; // the lead's ruling of 12-02: a bench man whose spot rose tonight is held at his new spot's figure

export { shareOut, MINUTES_CAP, benchPlusBy, benchMean, BENCH_PLUS_MEAN, BENCH_PLUS_MIN_GAMES };

const GAME_MINUTES = 240; // no import from tools/: the console page runs this file in the browser (server/board is what the page can load)
/** Whether the chart's usual stands in only for a man Out most of the team's games. true is the lead's pick, 11-13, because Adam deferred the scope; false: any matched man with no game this season. */
export const CHART_NEEDS_OUT_MOST = true;
export const RETURN_LAST_GAMES = 20; // a returning rotation man needs this many games last season (a working value)
export const RECENT_GAMES = 10;
export const ROLE_MEANS_ON = true; // Q11 (Adam 3:32 PM 11-20; on, Adam 3:52 PM): a starter on his mean over his starts, a Bench+ man on his mean off the bench; off, both the 3:11 PM 11-18 blend; a promoted man's top half either way; tierPlan's `roleMeans` overrides it (tests)
export const BENCH_PLUS_GAMES = 6; // retired from the tier (Adam 10:25 AM 11-18); kept for callers that still read it
export const BENCH_PLUS_AVG = 15; // the returning man's words (last season's minutes a game, or his earlier games' mean)
export const FAR_BELOW = 0.4;
export const FAR_BELOW_MIN = 8;
const EPS = 1e-9;
const r1 = (v) => Math.round(v * 10) / 10;
const ROLE_WORD = { starter: "as a starter", bench: "off the bench" };
export const ROLE_OF_TIER = { starter: "starter", bench_plus: "B+", bench: "bench" };

/** The q-quantile of a list (linear between the two nearest). null when empty. */
export function quantile(values, q) {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y), p = (a.length - 1) * q, lo = Math.floor(p);
  return a[lo] + (a[Math.min(lo + 1, a.length - 1)] - a[lo]) * (p - lo);
}

/**
 * Tonight's five: { ids: Set of DraftKings ids (strings), kind: "confirmed" | "agreed" | "expected", note }. order: tonight's playing men, in order [{ id, starter_flag }]; confirmed: { ids, kind } or null
 * (the lineup pages' five). With no five from the pages, TwoGun's starter flags are the five, marked expected; a short five is filled from the top of tonight's order, a long one cut to the top of it. Pure.
 */
export function chooseFive(order, confirmed, chartTops = null, fill = []) {
  const here = new Set(order.map((o) => String(o.id)));
  let ids = [], kind = "expected", note = null;
  if (confirmed?.ids?.length) {
    ids = confirmed.ids.map(String).filter((id) => here.has(id)); kind = confirmed.kind;
    if (ids.length > 5) { // a pages' five longer than five is cut to the first five on tonight's order, said
      note = `the lineup pages' five names ${ids.length} men; the first 5 on tonight's order are used`;
      ids = order.map((o) => String(o.id)).filter((id) => ids.includes(id)).slice(0, 5);
    }
  } else if (chartTops?.length) { // Adam 11-17: with no five from the pages, the top man at each position on our depth chart starts (never TwoGun's flags)
    ids = chartTops.map(String).filter((id) => here.has(id)).slice(0, 5); kind = "chart";
  } else { // the last fallback, kept (Adam 9:29 AM 12-02, item 6): no pages' five and no depth view, so TwoGun's flags pick who starts, never anyone's minutes; planOnce's "Starters: expected, TwoGun's starter flags" note says so
    const flagged = flagOrder(order.filter((o) => o.starter_flag)); // a man promoted into an Out man's place keeps his own place among the flags: a bench man's Out never changes who starts (12-02 afternoon round, 11-05 ORL; builder A2, 11-04 ATL)
    ids = flagged.slice(0, 5);
    if (flagged.length > 5) note = `TwoGun flags ${flagged.length} starters; the first 5 on tonight's order are used`;
  }
  if (ids.length < 5) {
    // position for position (Adam 1:19 PM, the lead 11-17): a short five takes first the top man of each column our chart has nobody of the five in (fill), then tonight's order
    const add = [...new Set([...fill.map(String).filter((id) => here.has(id)), ...order.map((o) => String(o.id))])].filter((id) => !ids.includes(id)).slice(0, 5 - ids.length);
    if (add.length) note = `${note ? `${note}; ` : ""}${kind === "expected" ? "TwoGun flags" : kind === "chart" ? "the depth chart's tops name" : `the lineup pages' five names`} ${ids.length} available starter${ids.length === 1 ? "" : "s"}: ${add.length} filled from the top of tonight's order`;
    ids = [...ids, ...add];
  }
  return { ids: new Set(ids), kind, note };
}

/** A man's recent games: his own games (any team) dated on or after `since`, the date of the team's RECENT_GAMES-th last game (null: none). { n (played), total, avg (when he played), big (games of BENCH_PLUS_AVG minutes or more) }. Rows' minutes are overtime-scaled already (roleRows). Pure. */
export function recentOf(rows, since) {
  const mine = since ? rows.filter((r) => r.date >= since) : [];
  const total = mine.reduce((s, r) => s + r.min, 0);
  return { n: mine.length, total, avg: mine.length ? total / mine.length : null, big: mine.filter((r) => r.min >= BENCH_PLUS_AVG).length };
}

/**
 * The role a standing override applies in (Adam 11-12): meta { role: "starter" | "bench" | null, set: "YYYY-MM-DD" }. Its stored role; with none, the role he held most often in his games before the set date
 * (started in more than half of them: starter, else bench); null (applies in any role) when there is no such game. rows: [{ started, date }]. Pure.
 */
export function overrideRole(meta, rows) {
  if (meta?.role === "starter" || meta?.role === "bench") return meta.role;
  const before = meta?.set ? rows.filter((r) => r.date < meta.set) : [];
  return before.length ? (before.filter((r) => r.started).length * 2 > before.length ? "starter" : "bench") : null;
}

/** Whether a standing override (value, meta) applies in tonight's role ("starter" | "bench"): { ok, for_role, text (when it does not) }. Pure. */
export function ovGate(value, meta, rows, role) {
  const forRole = overrideRole(meta, rows);
  if (!forRole || forRole === role) return { ok: true, for_role: forRole, text: null };
  return { ok: false, for_role: forRole, text: `your override of ${value} is for his ${forRole} role; tonight he ${role === "starter" ? "starts" : "is on the bench"}` };
}

/**
 * One man's figure for a role from his rows ({ min, started }): { value, n, source: "role" | "none" }. Pure. (The chart exception for a man with no games is tierPlan's.) TwoGun's minutes are never an input
 * (Adam 1:36 PM 12-01: "drop twogun but continue showing his minutes projection"): with no game in the role, none here; the role's level figure from the team's curve (a bench spot, the paired or median starter) stands.
 */
export function roleFigure(rows, role) {
  const mine = rows.filter((r) => r.started === (role === "starter")).map((r) => r.min);
  if (mine.length) return { value: mine.reduce((s, v) => s + v, 0) / mine.length, n: mine.length, source: "role" };
  return { value: null, n: 0, source: "none" };
}

const POS_EXPAND = { G: ["PG", "SG"], F: ["SF", "PF"] };
const posSet = (m) => new Set((m.positions ?? []).flatMap((p) => POS_EXPAND[p] ?? [p]).filter((p) => p !== "UTIL"));
const poss = (n) => (/s$/i.test(n) ? `${n}'` : `${n}'s`);

/** A man's standing minutes override in force for his plan entry `e`: its value in any tier, Bench included (the lead's answer for Adam, 11-18: his minutes changes are never undone), when its role gate passed
 *  (ovGate), else null. One copy for figures.js, console-tier.js and typedTotalNote. */
export const ovMinutesIn = (ov, e) => (isNum(ov) && e && e.minutes_gate?.ok !== false ? ov : null);

/**
 * Adam 1:33 PM 11-17: minutes Adam types, and his standing minutes overrides, replace that man's figure and move nobody else (the plan is worked as if he typed nothing), so the team may come to more or less
 * than 240. men: [{ name, auto (the plan's figure or null), typed (or null), ov (the override in force, ovMinutesIn, or null) }]. Returns the team note saying the total plainly, or null (nothing typed or
 * overridden, the total 240 within a tenth, or a figure missing: the plan's own note says that). Pure.
 */
export function typedTotalNote(men, teamMinutes = GAME_MINUTES) {
  const typed = men.filter((m) => isNum(m.typed)), ov = men.filter((m) => !isNum(m.typed) && isNum(m.ov));
  if (!typed.length && !ov.length) return null;
  if (men.some((m) => !isNum(m.typed) && !isNum(m.ov) && !isNum(m.auto))) return null;
  const total = men.reduce((s, m) => s + (isNum(m.typed) ? m.typed : isNum(m.ov) ? m.ov : m.auto), 0), diff = total - teamMinutes;
  if (Math.abs(diff) < 0.05) return null;
  const whose = [typed.length ? "your typed minutes" : null, ov.length ? "your standing minutes overrides" : null].filter(Boolean).join(" and ");
  const held = typed.filter((m) => !isNum(m.auto)).map((m) => m.name); // review round 2, finding 6: the plan has no figure for him, so its fill is held (ruling 5), not because of the typing
  if (held.length) return `With ${whose} this team adds to ${r1(total)}: the fill to ${teamMinutes} is held because ${held.join(", ")} ha${held.length === 1 ? "s" : "ve"} no figure of ours, not because of your typing`;
  return `With ${whose} this team adds to ${r1(total)} (${r1(Math.abs(diff))} ${diff > 0 ? "over" : "under"} ${teamMinutes}): nobody else's minutes move for them`;
}

const tierWords = { starter: "Starter", bench_plus: "Bench+", bench: "Bench" };

/** A man in tonight's five who takes an Out starter's place, or who is in it while a standing top-five man plays off it (the promoted man). */
// Adam 9:29 AM 12-02 (item 6; Adam 1:36 PM 12-01: TwoGun's figures are never an input): "promoted" is read from our own five and chart only. benched: a standing top-five man (m.top5) playing tonight
// is out of tonight's five; a regular starter (top five of the standing chart) is never promoted (Adam 1:37 PM 12-01, MIA Antetokounmpo)
const isPromoted = (m, benched = false) => m.in_five === true && ((m.replaces ?? []).length > 0 || (benched && m.top5 !== true));
/**
 * Tonight's minutes for one team. men: [{ id, key, name, lid (ledger id or null), tg (TwoGun's minutes or null), positions, in_five, replaces: [names of the Out starters he takes the place of], last_mpg (last
 * season's minutes a game, for a man with no games this season; last_missing: true when last season's minutes are not on file), ov: { usual, cap } (standing overrides' values, or {}) }]; rowsOf(lid) -> this season's played games [{ min, started }]; games: the team's ledger
 * games (null: none read); teamMinutes: what the team's men share (240; Adam's typed minutes never come off it, Adam 1:33 PM 11-17); outs: [{ name, lid, positions, starter }] (Out for a reason); five: { kind, note }; boxNote: why games are unusable, or null.
 * ov may carry `meta` ({ usual, cap, minutes: { role, set } }) and `minutes` (the standing minutes override's value): each override applies only in the role it was set for (ovGate); the entry's `skipped`
 * lists those it did not apply [{ field, text }] and `minutes_gate` is the minutes override's gate (null with none; its use stays with figures.js and console-tier.js).
 * benchSpots: the team's bench-spot figures (team-fill.js benchSpots; the console's payload carries them, its games being null); omitted, they are read from `games`; null: none on file.
 * typed: Map id -> Adam's typed minutes, read only for the notes' wording (a typed man the plan has no figure for); never a figure here (Adam 1:33 PM 11-17).
 * Returns { byId: Map id -> { auto (null when missing), figure, computed, ceiling (his cap tonight), computed_ceiling, floor (a starter's), spot (a bench man's spot or null), tier, basis, why, used, skipped, minutes_gate, flag, n,
 * label (the why in short, for the console's Basis column: { kind: starts | paired | median | spot | off_chart | own | chart | twogun | none | override, value, n, name, pos, spot, role, returning, fill, trim,
 * capped (minutes the 36 cap took), limit (his cap override when it limits him, else null) }) }, notes,
 * total (null when a figure is missing), pot }. Pure.
 */
export function tierPlan(args) {
  // Adam 4:02 PM 11-18: a man promoted into the five is known to the plan by `flagged`: a standing top-five man playing tonight is out of tonight's five, so a man in it off the standing top five was
  // promoted (Adam 9:29 AM 12-02, item 6: our own five and chart, never TwoGun's starter flags)
  const flagged = args.men.some((m) => !m.in_five && m.top5 === true);
  return withBenchFloors(args, flagged, planOnce, isPromoted); // bench-floor.js: a man moved into the five never below his figure off the bench (Adam 4:02 PM 11-18; path sweep 11-20)
}

function planOnce({ flagged = false, benchFloors = null, men, rowsOf, games, outs = [], five, boxNote = null, teamMinutes: TEAM_MINUTES = GAME_MINUTES, since: sinceIn, teamGames: teamGamesIn, chartNeedsOutMost = CHART_NEEDS_OUT_MOST, benchSpots: spotsIn, typed: typedIn = new Map(), roleMeans = ROLE_MEANS_ON, benchPlusStd = null }) { // benchPlusStd: Q14's standard Bench+ figure (personal-view.js benchPlusStandard)
  // since / teamGames: given by the console's payload (no ledger games there); else read from `games`
  const notes = [], by = new Map(), since = sinceIn === undefined ? (games ?? []).slice(-RECENT_GAMES)[0]?.date ?? null : sinceIn, teamGames = teamGamesIn ?? (games ?? []).length;
  if (five?.note) notes.push(five.note);
  const pagesWhy = five.why ? `the lineup pages' five was not used: ${five.why}` : "the lineup pages have not posted a five";
  notes.push(`Starters: ${five.kind === "expected" ? `expected, TwoGun's starter flags (${pagesWhy})` : five.kind === "chart" ? `the top man at each position on our depth chart (${pagesWhy})` : `the lineup pages' ${five.kind} five`}`);
  const chartSays = chartDisagrees(men, five);
  if (chartSays) notes.push(chartSays);
  if (boxNote) notes.push(boxNote);
  // Adam 11-13: the team's median starter figure tonight (the five's own starter-role means), the stand-in when an Out starter's own figure is unknown
  const fiveFigs = boxNote ? [] : men.filter((m) => m.in_five && m.lid && !(m.replaces ?? []).length).map((m) => roleFigure(rowsOf(m.lid) ?? [], "starter", null)).filter((r) => r.source === "role").map((r) => r.value);
  // the review of 11-18 (money): bench spots with no usable game (every game left out for a missing start flag) are no spots: each bench man keeps his own mean, as with no game on file
  const spots0 = boxNote ? null : spotsIn !== undefined ? spotsIn : spotsOf(games), spots = spots0 && spots0.games > 0 ? spots0 : null;
  const c = { flagged, fiveKind: five?.kind ?? null, roleMeans, bpStd: benchPlusStd, ratio: benchPlusStd?.ratio ?? null, rowsOf, boxNote, since, teamGames, chartNeedsOutMost, outs: outs.map((o) => ({ ...o })), spots, unflagged: spots0?.unflagged ?? 0, medianStarter: quantile(fiveFigs, 0.5), unmatched: [], chartMen: [], chartFall: [], chartRoleOff: [], meet: [], putIn: [], blowKept: [], blowUnknown: [], noLast: [], noRatio: [], noLastStarts: [], noBbrStarts: [] };
  const xs = men.map((m) => manBase(m, c));
  for (const x of xs) if (benchFloors?.has(x.m.id) && (x.tier === "starter" || x.tier === "bench_plus")) x.benchFloor = benchFloors.get(x.m.id); // tierPlan: his figure off the bench in this team view (a Bench+ man his mark moved up: as a plain bench man, builder A2 12-02)
  placeBench(xs, spots, c);
  pairReplaced(xs, outs);
  for (const x of xs) by.set(x.m.id, manFinish(x, c));
  // Adam 1:33 PM 11-17: typed minutes and standing minutes overrides never enter the plan (no pin, no shift to his position's bench men): his figure is replaced after it (figures.js, console-tier.js)
  const all = [...by.values()], known = all.filter((x) => isNum(x.figure)), missing = all.filter((x) => !isNum(x.figure));
  // the lead's 6:21 PM 12-01 order: a benched man with starts takes fill only to his own starter figure, what he cannot take staying with the bench (role-floors.js fillKeepingBench)
  const sCaps = new Map(known.filter((x) => isNum(x.sCap)).map((x) => [x.m.id, x.sCap]));
  const fill = fillKeepingBench(known.map((x) => ({ id: x.m.id, starter: x.tier === "starter", bplus: x.tier === "bench_plus", keep: x.m.put_in === true && x.tier === "bench", usualFig: x.heldOwn ? x.figure /* a benched starter gives no more than the forced trim takes (builder A2) */ : isNum(x.usualSpot) && c.spots ? c.spots.figs[x.usualSpot - 1] ?? 0 : 0, figure: x.figure, ceiling: x.fillCeiling, hard: x.ceiling, floor: x.floor, limited: x.limited, max: x.max })), TEAM_MINUTES, missing.length > 0, sCaps);
  if (fill.kept > 0.05) notes.push(`${r1(fill.kept)} minutes of the fill a benched man with starts could not take (he never passes his own starter figure on the bench) stayed with the bench, never handed to a starter`);
  notes.push(...planNotes(c, xs, known), ...fillNotes(fill, missing, outs, TEAM_MINUTES, typedIn, new Map(known.map((x) => [x.m.id, x.m.name]))), ...overNotes(fill, known, TEAM_MINUTES));
  const out = new Map(), sumOf = (mp) => [...mp.values()].reduce((s, v) => s + v, 0);
  for (const x of known) out.set(x.m.id, entryOf(x, fill, TEAM_MINUTES));
  if (!missing.length) notes.push(...benchOverNotes(known, out, TEAM_MINUTES));
  for (const x of missing) out.set(x.m.id, { auto: null, figure: null, computed: null, ceiling: null, computed_ceiling: null, floor: null, spot: x.spot, tier: x.tier, basis: x.basis, used: x.used, skipped: x.skipped, minutes_gate: x.minutes_gate, flag: x.flag, n: 0, restriction: restrictionOf(x), label: { ...x.label, ...spotOf(x), fill: 0, trim: 0 }, why: x.words });
  const pot = { sum: r1(fill.sum), gap: r1(fill.gap), out: outs.map((o) => o.name),
    capped: known.filter((x) => x.capped > EPS).map((x) => ({ name: x.m.name, minutes: r1(x.capped) })), proportional: sumOf(fill.prop), rounds: fill.rounds, round_minutes: sumOf(fill.plus), trimmed: fill.trimmed, unassigned: fill.unassigned, untrimmed: fill.untrimmed };
  return { byId: out, notes, total: missing.length ? null : fill.sum + pot.proportional + pot.round_minutes - sumOf(fill.cut), pot };
}

// Every bench man's label carries his bench spot (a Bench+ man's own-mean label has none of its own), so the Console's bench list sorts by the engine's spot, Bench+ first (Adam 2:14 PM 11-17).
/** His minutes restriction on the plan entry (minutes-restriction.js), with the minutes its cap took (0 when he was under it); null with none. */
const restrictionOf = (x) => (x.mr ? { ...x.mr, cut: r1(x.mr_cut ?? 0) } : null);
const spotOf = (x) => (isNum(x.spot) && !isNum(x.label?.spot) ? { spot: x.spot } : {});

/** One man's plan entry: his figure through the fill and trim, with a why naming each step (Adam 11-17). */
function entryOf(x, fill, T) {
  const id = x.m.id, e = fill.prop.get(id) ?? 0, p = fill.plus.get(id) ?? 0, cut = fill.cut.get(id) ?? 0, auto = x.figure + e + p - cut;
  const shown = (v) => v >= 0.05; // under a tenth's rounding: in the figure, not worded as "+0" or "-0"
  const fillWords = `${shown(e) ? `; +${r1(e)} to reach ${T} (in proportion to his figure, none above ${r1(x.fillCeiling)})` : ""}${shown(p) ? `; +${r1(p)} in +1 rounds to reach ${T} (starters, then bench, the last round pro-rated)` : ""}`;
  const how = fill.how.get(id), trimWords = shown(cut) ? `; -${r1(cut)}: the team's figures are over ${T} (${how === "starter" ? "the bench could not absorb it all, so starters were trimmed above their floors" : how === "bench_plus" ? "the plain bench could not absorb it all, so Bench+ men were trimmed above their typical minutes" : how === "spot" ? "the men moved up the bench gave from their new spot's figure in proportion to it" : "the plain bench trimmed in proportion to their figures"})` : "";
  return { auto, figure: x.figure, computed: x.computed, ceiling: p > 1e-6 ? Math.max(x.ceiling, auto) : x.ceiling, computed_ceiling: x.computed_ceiling, floor: x.floor, top_ceiling: x.fillCeiling, spot: x.spot, tier: x.tier, basis: x.basis, used: x.used,
    ...(isNum(x.sCap) ? { sCap: x.sCap } : {}), // the lead, 12-02: a benched man's cap at his own starter figure (manFinish), for the minutes blend; absent for everyone else
    ...(isNum(x.usualSpot) ? { usual_spot: x.usualSpot } : {}), ...(isNum(x.putInBar) ? { put_in_bar: x.putInBar } : {}), // put_in_bar: the review of 12-02 (put-in.js putInBar) // the lead's ruling of 12-02: his spot on the healthy chart (usual-spot.js), for the minutes blend's role test
    skipped: x.skipped, minutes_gate: x.minutes_gate, flag: x.flag, n: x.n, restriction: restrictionOf(x), label: { ...x.label, ...spotOf(x), fill: shown(e + p) ? r1(e + p) : 0, trim: shown(cut) ? r1(cut) : 0 }, why: `${x.words}${fillWords}${trimWords} = ${r1(auto)}` };
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const meanOf = (rows) => (rows.length ? rows.reduce((s, r) => s + r.min, 0) / rows.length : null);

/** Pass 1 for one man: his rows, recent minutes, returning state, tier, role, own role figure and the chart's stand-in (step 2b). c: tierPlan's context (collects unmatched and noLast). */
function manBase(m, c) {
  const { boxNote, teamGames } = c, rows = boxNote || !m.lid ? [] : c.rowsOf(m.lid) ?? [], recent = recentOf(rows, c.since);
  if (!boxNote && !m.lid) c.unmatched.push(m.name);
  // Adam 10:25 AM 11-18: Bench+ by default is benchPlusBy (20+ a game over 5+ games off the bench this season); a man under it is Bench unless Adam marks him. A returning rotation man (Out for most of this
  // season with a real last season, or back from an injury that kept him Out for most of the last 10) no longer takes Bench+ from that: his words stay on his row, so Adam can mark him
  const bp = benchPlusBy(rows, { read: !boxNote && Boolean(m.lid) }); // no box-score game read is said as such, never "0 games off the bench"
  let returning = null, noFile = false;
  if (!m.in_five && !bp.ok && !boxNote) {
    const allMean = meanOf(rows), window = Math.min(RECENT_GAMES, teamGames), outMost = !rows.length && teamGames > 0 && (m.out_season ?? 0) * 2 > teamGames;
    if (outMost && m.last_unknown) c.noLast.push(m.name);
    noFile = outMost && m.last_missing === true; // last season's minutes are not on file: said on his row, never read as Bench silently
    if (outMost && (m.last_games ?? 0) >= RETURN_LAST_GAMES && isNum(m.last_mpg) && m.last_mpg >= BENCH_PLUS_AVG)
      returning = `returning rotation man: ${r1(m.last_mpg)} a game over ${m.last_games} games last season, Out for ${m.out_season} of the team's ${teamGames} games this season`;
    else if (rows.length && window > 0 && (m.out_recent ?? 0) * 2 > window && allMean >= BENCH_PLUS_AVG)
      returning = `back from injury: ${r1(allMean)} a game over ${rows.length} earlier game${rows.length === 1 ? "" : "s"} this season, Out for ${m.out_recent} of the team's last ${window}`;
  }
  const tier = m.tier_force ?? (m.in_five ? "starter" : bp.ok ? "bench_plus" : "bench"), marked = m.tier_force !== undefined && m.tier_force !== null;
  const role = tier === "starter" ? "starter" : "bench";
  // Adam 3:38 PM 12-01 (through the lead): one method for every man, his own games in the role, else all his games moved by the league's ratio between the roles (role-figures.js); "ratio" reads as "role" below
  const own = (r) => { const o = ownRoleFigure(rows, r, c.ratio, r === "starter" ? m.last_starts : null); return o.source === "none" ? { value: null, n: 0, source: "none" } : { ...o, source: "role", how: o.source }; };
  let f = own(role);
  // his own figure off the bench, only on BENCH_PLUS_MIN_GAMES games there or the league ratio (never a mean of one or two games): a starter's floor (rule b) and a Bench+ man's figure
  const ob = own("bench"), obOk = ob.source === "role" && (ob.how === "ratio" || ob.n >= BENCH_PLUS_MIN_GAMES || (isNum(c.ratio?.value) && ob.nRole === ob.n)); // with the ratio on file, every game of his off the bench counts
  // no game at all this season (a known man, boxes read): his depth chart's usual, unless the box scores (m.seen_played) or the chart's own basis (m.chart_games) show a game, or the scope switch excludes him
  const noGames = !rows.length && Boolean(m.lid) && !boxNote, usable = isNum(m.chart_usual) && m.chart_usual > 0;
  const mismatch = m.seen_played ? "the season's box scores show a game of his, so the depth chart's usual is not used" : (m.chart_games ?? 0) > 0 ? `his depth chart's own usual rests on ${m.chart_games} game${m.chart_games === 1 ? "" : "s"} this season, so "no games" is not trusted and the chart's usual is not used` : null;
  const inScope = !c.chartNeedsOutMost || (m.out_season ?? 0) * 2 > teamGames;
  // Adam 11-13: the chart's usual is last season's minutes whatever the role, so it stands in only when last season's majority role (games started over half) is tonight's role; last_gs unknown: it stands, said
  const lastRole = isNum(m.last_gs) && isNum(m.last_games) && m.last_games > 0 ? (m.last_gs * 2 > m.last_games ? "starter" : "bench") : null, chartBase = noGames && usable && !mismatch && inScope, roleMismatch = chartBase && lastRole !== null && lastRole !== role;
  const chartOk = chartBase && !roleMismatch;
  const roleOff = roleMismatch || (usable && f.source === "none" && lastRole !== null && lastRole !== role) ? `his chart usual ${r1(m.chart_usual)} is last season's ${lastRole === "starter" ? "starter" : "bench"} minutes and ${role === "starter" ? "he starts" : "he is on the bench"} tonight, so it is not used` : null;
  const outText = isNum(m.out_season) ? `Out for only ${m.out_season} of the team's ${teamGames} games` : "his Out count is not on file";
  const tail = noGames && usable && mismatch ? mismatch : noGames && !usable ? NO_USUAL : noGames && usable && !inScope ? `no games this season but ${outText}, so his depth chart's usual (${r1(m.chart_usual)}) is not used: only an injured or inactive man takes it` : roleOff; // said on the TwoGun-number row
  if (chartOk) f = { value: m.chart_usual, n: 0, source: "chart" };
  // Adam 1:44 PM 12-01 ("we should do the projecting there ... last year + previous years"): no figure of his role and TwoGun's never stands in (1:36 PM), so his depth chart's usual (this season blended with last) is his own figure wherever the depth file has one; missing only with none
  // Adam 9:29 AM 12-02 (item 4): the role check holds here too: a usual from last season's other role is never his figure tonight; the Bench+ standard or his spot stands (manFinish), named (planNotes)
  else if (f.source === "none" && usable && (lastRole === null || lastRole === role)) f = { value: m.chart_usual, n: 0, source: "chart", degraded: true };
  else if (f.source === "none" && usable) c.chartRoleOff.push(`${m.name} (chart ${r1(m.chart_usual)}, last season's ${lastRole === "starter" ? "starter" : "bench"} minutes)`);
  // with no game of his, his chart's usual is his own figure in every role (so Bench+ and Bench stay in order, rule b)
  // code review 12-01, item 5 (G62): with no league ratio on file, a man whose role needs it is counted for the team's note
  if (c.bpStd?.last_starts_problem && tier === "starter" && rows.filter((r) => r.started === true).length < BENCH_PLUS_MIN_GAMES) c.noLastStarts.push(m.name); // q7: last season's starts unread (G62)
  else if (m.last_starts_unmatched && tier === "starter" && rows.filter((r) => r.started === true).length < BENCH_PLUS_MIN_GAMES) c.noBbrStarts.push(m.name); // code review 12-01, finding 5 (G62)
  if (!isNum(c.ratio?.value) && !boxNote && rows.length && ((tier === "starter" && !f.pooled && rows.filter((r) => r.started === true).length < BENCH_PLUS_MIN_GAMES) || (tier === "bench_plus" && ob.n < BENCH_PLUS_MIN_GAMES))) c.noRatio.push(m.name);
  const ownB = obOk ? ob : f.source === "chart" && !rows.length ? { ...f, how: "chart", words: `his depth chart's usual ${r1(f.value)} (no game this season)` } : null, bpOwn = tier === "starter" ? ownB : null;
  const blend = boxNote ? null : seasonBlend(rows.map((r) => r.min)), isProm = isPromoted(m, c.flagged); // a man promoted into the five: placed as if on the bench too (shadowOf); his figure is his own starter figure like any man's (12-01)
  const sOwn = tier !== "starter" && rows.some((r) => r.started === true) ? own("starter") : null; // his own starter figure: startCapped's cap for every benched man with a start ("never gains by being benched")
  // Adam 9:56 AM 12-02 (G62): blowouts kept because without them he is under the role's minimum, and games with no readable final score kept, named in the team's notes (role-figures.js ownRoleFigure)
  const benchedStarter = Boolean(sOwn) && realStarter(m, rows), usedFigs = (tier === "starter" ? [f, ownB] : tier === "bench_plus" ? [f, sOwn] : [benchedStarter ? ownB : null, sOwn]).filter((o) => o?.blowouts); // the figures his minutes read (manFinish)
  const unread = Math.max(0, ...usedFigs.map((o) => o.blowouts.unknown ?? 0));
  if (usedFigs.some((o) => o.blowouts.kept)) c.blowKept.push(m.name);
  if (unread) c.blowUnknown.push(`${m.name} (${unread})`);
  const sMark = !sOwn && marked && tier !== "starter" && rows.length && m.was_starter === true ? own("starter") : null; // only a man the mark took out of the five with no mark (was_starter: a move down), never a bench man marked up (IND Kobe Brown) // the lead's 12-02 round (IND 11-18, McConnell): a man his mark puts on the bench, with no start this season, never gains by it either: his fill stops at his own starter figure
  return { m, rows, blend, offBlend: c.roleMeans ? null : blend, isProm, recent, returning, noFile, tier, role, f, bpOwn, ownB, sOwn, sMark, benchedStarter, noGames, tail, lastRole, chartOk, boxNote, teamGames, bp, marked }; // offBlend: the 3:11 PM 11-18 base, ROLE_MEANS_ON off
}
/**
 * Adam 9:29 AM 12-02 (item 1): a real benched starter, the only man on the bench who takes his own figure off the bench (the lead's 4:57 PM 12-01 ruling): a healthy chart starter (m.healthy.starter) or
 * standing top-five man (m.top5) left out of tonight's five, or a man with BENCH_PLUS_MIN_GAMES or more starts this season who started most of his games (a game with no start flag not counted). One start
 * alone never makes him one: everyone else on the bench takes his spot figure, still capped at his starter figure (startCapped). Pure.
 */
export function realStarter(m, rows) {
  if (m.in_five !== true && (m.healthy?.starter === true || m.top5 === true)) return true;
  const starts = rows.filter((r) => r.started === true).length, flagged = rows.filter((r) => r.started === true || r.started === false).length;
  return starts >= BENCH_PLUS_MIN_GAMES && starts * 2 > flagged;
}
const NO_USUAL = "No games this season and his depth chart has no usual above 0";

/**
 * A bench man's place (step 3, Adam 12:45 PM 11-17: role is his place on tonight's depth chart): { group (0: on the chart, 1: off it with a game in the team's last RECENT_GAMES, 2: off it, games but none lately,
 * 3: off it, no game this season), key (his blend of last 10 and season minutes a game, bench-blend.js benchBlend, Adam 11:40 AM 11-18; 0 with no game), words }. On the chart, tonight's order alone
 * decides (key 0). Pure.
 */
export function benchOrderKey(offChart, rows, recent) {
  if (!offChart) return { group: 0, key: 0 };
  const b = blendOf(rows, recent);
  if (recent.n > 0) return { group: 1, key: b.key, words: b.words };
  return rows.length ? { group: 2, key: b.key, words: b.words } : { group: 3, key: 0, words: b.words };
}
/** His bench-order blend (Adam 11:40 AM 11-18) from his rows and his last-10 read (recentOf): { key, words, ... }. */
const blendOf = (rows, recent) => benchBlend(rows ?? [], recent?.n ? recent.avg : null);

/**
 * Step 3: the bench men in tonight's depth-chart order: each charted man by his place on the standing chart (m.chart_rank: Adam's moves applied, Out men simply absent, so everyone below moves up; review round 1,
 * finding 7: never the rotation step's re-rank by own minutes), the men the chart does not place (m.off_chart) after them (benchOrderKey); the Nth takes spot N (0 past the team's deepest bench).
 */
/** A man promoted into the five who has a blend (lead, review of 11-18), placed as a plain bench man: a Bench+ man too since the lead's ruling (b) of 12-02 ("never worse off for being promoted":
 *  his starter figure at least his Bench+ figure, which his plain-bench spot floors; role-floors.js ownBenchFloored reads that spot). */
const shadowOf = (x) => x.tier === "starter" && x.isProm && Boolean(x.blend);
function placeBench(xs, spots, c) {
  if (!spots) return;
  const ordOf = (plainId = null) => benchOrders(xs, c.outs, { blendOf, srcOf: srcFields, standing: byStanding, recentOf, rowsOf: c.rowsOf, since: c.since, read: !c.boxNote }, plainId);
  if (xs.some((x) => x.m.depth !== undefined)) return placeByChart(xs, spots, ordOf(), ordOf);
  const rank = (x, i) => (Number.isFinite(x.m.chart_rank) ? x.m.chart_rank : 1e6 + i); // no rank given (direct callers): tonight's order
  const bench = xs.map((x, i) => ({ x, i, r: rank(x, i), o: benchOrderKey(x.m.off_chart === true, x.rows, x.recent) })).filter(({ x }) => x.tier !== "starter" || shadowOf(x));
  bench.sort((a, b) => a.o.group - b.o.group || (a.o.group === 0 ? a.r - b.r : b.o.key - a.o.key) || a.i - b.i);
  let k = 0; // a promoted man (shadowOf) is placed as if on the bench to know his bench figure (promotedFigure), but holds no real spot
  bench.forEach(({ x, o }, j) => {
    if (x.tier === "starter") { x.benchSpot = j + 1; x.benchFig = spots.figs[j] ?? 0; return; }
    x.spot = k + 1; x.spotFig = spots.figs[k] ?? 0; x.order = o; x.plainSpot = x.spot; x.plainFig = x.spotFig; k++; // no Bench+-first order here: his plain-bench spot is his spot
  });
  setRankUsualSpots(xs, c.outs, { recentOf, rowsOf: c.rowsOf, since: c.since, read: !c.boxNote, flagFive: c.fiveKind === "expected" /* builder A2, 12-02 */ }, (x) => benchOrderKey(x.m.off_chart === true, x.rows, x.recent)); // the full sweep of 12-02: his usual spot here too
}

/**
 * Step 3 on our depth chart by position (Adam 2:14 PM 11-17; Adam 3:02 PM 11-18: only the men here tonight count): the bench men in depth-cols.js benchOrder: Bench+ first, then every 2nd, then every 3rd and below,
 * ties by a blend of last 10 and season minutes a game (Adam 11:40 AM 11-18, bench-blend.js); men with no position last. m.depth is tonight's place (Out men absent, the five out of the columns), so an Out bench man's
 * spot goes to the next man and everyone below moves up; a man promoted into the five leaves the list; a healthy starter left out of the five is a bench man at his place. The Nth takes spot N.
 */
function placeByChart(xs, spots, ord = null, ordOf = null) { // ord: usual-spot.js benchOrders (the healthy chart's order; R15 and the lead's ruling of 12-02: an Out man's spot goes to the next man up, never by position)
  const list = xs.filter((x) => x.tier !== "starter").map((x) => ({ key: x.m.id, name: x.m.name, x, bplus: x.tier === "bench_plus", blend: blendOf(x.rows, x.recent).key, rank: x.m.depth?.pos ? x.m.depth.rank ?? null : null, idx: x.m.depth?.idx ?? null, pos: x.m.depth?.pos ?? null, ...srcFields(x, x.m.depth?.pos) }));
  const places = new Map(list.map((e) => [e.key, { rank: e.rank, idx: e.idx }]));
  // lead, review of 11-18: a man promoted into the five (a plain bench man by the rule) is also placed in the order as if he were on the bench, to know what he would have there (promotedFigure); the real spots below ignore him
  const shadow = xs.filter(shadowOf).map((x) => ({ key: x.m.id, name: x.m.name, x, bplus: false, blend: blendOf(x.rows, x.recent).key, rank: x.m.healthy?.pos ? x.m.healthy.rank ?? null : null, idx: x.m.healthy?.idx ?? null, pos: x.m.healthy?.pos ?? null, ...srcFields(x, x.m.healthy?.pos) }));
  if (shadow.length) {
    const all = [...list, ...shadow], pl = new Map([...places, ...shadow.map((e) => [e.key, { rank: e.rank, idx: e.idx }])]);
    byStanding(benchOrder(all, pl)).forEach((e, i) => { if (shadow.some((d) => d.key === e.key)) { e.x.benchSpot = i + 1; e.x.benchFig = spots.figs[i] ?? 0; } });
  }
  for (const x of xs) x.usualSpot = ord?.usual.get(x.m.id) ?? null;
  (ord ? ord.tonight : byStanding(benchOrder(list, places))).forEach((e, i) => {
    const fromFive = e.x.m.healthy?.starter === true && e.pos; // a healthy starter out of tonight's five
    setSpot(e.x, i + 1, spots.figs[i] ?? 0, e.group === 0, e.pos, fromFive ? `on our depth chart (${e.x.m.healthy.pos} starter out of tonight's five)` : e.standing ?? null, noGameWords(e));
  });
  // the lead's 4:18 PM 12-01 ruling: each Bench+ man's spot were he a plain bench man (the others as they are), his Bench+ floor (plainFloored); a plain bench man's is his own spot
  for (const e of list) {
    if (!e.bplus) { e.x.plainSpot = e.x.spot; e.x.plainFig = e.x.spotFig; continue; }
    const i = ord && ordOf ? ordOf(e.key).tonight.findIndex((y) => y.key === e.key) : byStanding(benchOrder(list.map((y) => (y === e ? { ...y, bplus: false } : y)), places)).findIndex((y) => y.key === e.key); // the same order his spot comes from
    if (i >= 0) { e.x.plainSpot = i + 1; e.x.plainFig = spots.figs[i] ?? 0; }
  }
}
/**
 * A bench entry's depth-source fields at column pos for benchOrder (Adam 1:19 PM 12-01): src (the mean of his sources' places there, m.depth.src from pos-consensus.js; null: none), srcBy, and nog only for a man
 * whose games were read and number none (x.noGames; the review of 12-01, finding 1), why "moved" when Adam's standing-chart move names him (finding 2) or "unread" when the read carries no places (finding 5).
 */
function srcFields(x, pos) {
  const all = x.m.depth?.src, by = pos && all ? all[pos] ?? null : null, vals = by ? Object.values(by).filter(Number.isInteger) : [];
  const nog = x.noGames && x.m.seen_played !== true ? { why: x.m.chart_moved === true ? "moved" : all === undefined || all === null ? "unread" : null } : undefined;
  return { src: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, srcBy: by, nog };
}

/**
 * Path sweep 11-20 (LAC 11-19 Ingram, 33.8 a game last season, at bench spot 12 = 0): a man with no game this season has no blend to place him in his level, and the position sources rank a man Out all season
 * low, as they do a man our feeds have Out whom he put back In (m.put_in; CHI 11-18 Caleb Wilson, 30 a game, SF 5th): such a man takes the place his standing chart gives him (m.chart_rank, Adam's moves on) when it is
 * higher than his own: the count of tonight's bench men above him on that chart, said on his row; never lower. Each other man keeps his order. The rules give a bench man his place's figure, never his own minutes (retired 11-17), so his figure is
 * that place's. A man with no standing chart place keeps his place as before. Pure on the list.
 */
function byStanding(ordered) {
  const why = (e) => (e.x.m.put_in === true ? "you put him back In over our feeds' Out, so placed by that place: the position sources rank a man Out low" : !e.x.m.lid && !e.x.boxNote ? "not matched to the box scores, so no games of his were read and he is placed by that place, not last in his level" : "no game this season, so placed by that place, not last in his level");
  const placed = (e) => !e.bplus && Number.isFinite(e.x.m.chart_rank) && (e.blend === null || e.x.m.put_in === true), lift = ordered.filter(placed);
  if (!lift.length) return ordered;
  // the money review of 11-20, finding 1: each man's place is counted against the men not lifted only, and the lifted men go in from the highest place down (ties by standing chart place), so one lift never moves another
  const out = ordered.filter((e) => !placed(e)), above = (y, e) => Number.isFinite(y.x.m.chart_rank) && y.x.m.chart_rank < e.x.m.chart_rank, at = new Map(ordered.map((e, i) => [e, i]));
  const ks = lift.map((e) => { const own = out.filter((y) => at.get(y) < at.get(e)).length; return { e, own, k: Math.min(own, out.filter((y) => above(y, e)).length) }; }); // only ever up
  for (const { e, own, k } of ks) if (k < own) e.standing = `on his standing chart place (${ordinal(e.x.m.chart_rank + 1)} on the team's chart; ${e.pos ? `${e.pos} ${ordinal((e.x.m.depth?.rank ?? 0) + 1)} on our depth chart, ` : ""}${why(e)}; the place's figure, never his own minutes)`;
  for (const { e, k } of ks.sort((a, b) => b.k - a.k || b.e.x.m.chart_rank - a.e.x.m.chart_rank)) out.splice(k, 0, e);
  return out;
}

/** A bench man's spot, its figure and the words of his label. */
function setSpot(x, k, fig, bplus, pos, words = null, how = null) { // how: a man with no game this season, placed in his level by the depth sources (depth-cols.js noGameWords)
  x.spot = k; x.spotFig = fig;
  x.order = pos ? { group: 0, key: 0 } : benchOrderKey(true, x.rows, x.recent); // the label's words: on the chart, or how a man with no position was placed
  x.chartWords = words ?? (pos ? `on our depth chart (${bplus ? "Bench+, " : ""}${pos} ${ordinal((x.m.depth?.rank ?? 0) + 1)}, ${how ?? blendOf(x.rows, x.recent).words})` : null); // his tiebreak in his level, said (Adam 11:40 AM 11-18)
}

/** The team note when the lineup pages' five is not the top man at each position on our chart (Adam 11-17: the pages still name tonight's five; say when they disagree). men carry chart_top. */
function chartDisagrees(men, five) {
  if (five.kind === "chart" || five.kind === "expected" || !men.some((m) => m.chart_top !== undefined)) return null;
  const tops = men.filter((m) => m.chart_top === true), out = tops.filter((m) => !five.ids.has(String(m.id))).map((m) => m.name), inn = men.filter((m) => five.ids.has(String(m.id)) && m.chart_top !== true).map((m) => m.name);
  if (!out.length && !inn.length) return null;
  return `The lineup pages' ${five.kind} five is not your depth chart's: they start ${inn.join(", ") || "no one else"}${out.length ? `, and your chart's top man ${out.join(", ")} ${out.length === 1 ? "is" : "are"} on the bench tonight` : ""}`;
}

/**
 * Adam 1:19-1:20 PM 11-17 (option B, by position): the figure a starter with no starts takes: the starter figure (the mean of all his starts) of the Out starter at his DraftKings position he was paired with
 * (pairReplaced), else the team's median starter figure, the reason said (that man has no starts either, or why no Out starter was paired: x.noPair); null when neither is known. Never his own minutes.
 */
function viaOf(x, c) {
  const p = x.pair, nm = p?.out.name ?? null, fig = p?.out.starter_fig, median = isNum(c.medianStarter) ? c.medianStarter : null;
  if (isNum(fig)) return { v: fig, source: "replaces", mark: `took ${poss(nm)} starting minutes (${p.pos})`, words: `${poss(nm)} starter figure ${r1(fig)}, the mean of his starts (the Out starter at his position, ${p.pos}, he replaced)` };
  const why = nm ? `${nm}, the Out starter at his position, ${p.pos}, has no starts either` : x.noPair ?? "no Out starter tonight shares his position";
  if (median !== null) return { v: median, source: "median", mark: `team's typical starter minutes (${why})`, words: `the team's median starter figure ${r1(median)} (${why})` };
  x.noVia = why;
  return null;
}

/**
 * Adam 1:20 PM 11-17: each starter with no starts is paired with the Out starter who plays his DraftKings position (G covers PG and SG, F covers SF and PF): the man whose chart slot he took (m.replaced, the
 * rotation step's promoted_for) when they share a position, else an Out starter sharing one, the most positions in common first; each Out starter is taken once, men with a promoted_for match first, then
 * tonight's order. Sets x.pair = { out, pos (the shared positions) }, or x.noPair = why none was paired (review round 2, finding 5: his position not on file; the Out starter at his position taken by another man;
 * no Out starter sharing it). Pure on xs.
 */
function pairReplaced(xs, outs) {
  const all = outs.filter((o) => o.starter === true), free = [...all], takenBy = new Map(), common = (x, o) => [...posSet(x.m)].filter((p) => posSet(o).has(p));
  const need = xs.filter((x) => x.tier === "starter" && x.f.source !== "role" && !startingBlend(x)), first = need.filter((x) => free.some((o) => o.name === x.m.replaced?.name && common(x, o).length));
  for (const x of [...first, ...need.filter((y) => !first.includes(y))]) {
    if (!posSet(x.m).size) { x.noPair = `${poss(x.m.name)} position is not on file`; continue; }
    const own = free.find((o) => o.name === x.m.replaced?.name && common(x, o).length);
    const pick = own ?? free.filter((o) => common(x, o).length).sort((a, b) => common(x, b).length - common(x, a).length || String(a.name).localeCompare(String(b.name)))[0];
    if (!pick) {
      const gone = all.find((o) => common(x, o).length && takenBy.has(o.name));
      x.noPair = gone ? `the Out starter at his position (${gone.name}) was taken by ${takenBy.get(gone.name)}; each Out starter is used once` : "no Out starter tonight shares his position";
      continue;
    }
    x.pair = { out: pick, pos: common(x, pick).join("/") };
    takenBy.set(pick.name, x.m.name);
    free.splice(free.indexOf(pick), 1);
  }
}

/** Step 2 (Adam 11-17): a starter's figure and cap: { value (null: missing), cap, source, basis, n, words, mark, markKind (the row flag's kind when not "no_starts_starter") }; a man moved into the five never below his bench floor. */
function starterFigure(x, c) {
  return benchFloored(x, ownBenchFloored(x, starterBase(x, c)));
}


function starterBase(x, c) {
  const { m, f } = x, bl = startingBlend(x);
  if (bl) { // ROLE_MEANS_ON off: the 3:11 PM 11-18 all-games blend; his own starter mean above 36 still raises his cap
    return { value: bl.value, cap: f.source === "role" && f.value > MINUTES_CAP ? f.value : MINUTES_CAP, source: "role", basis: (m.replaces ?? []).length ? "replaces" : "starter", n: bl.n, blended: true, floorAt: bl.season, label: blendLabel(bl, "starter"), words: `Starter: ${blendWords(bl)}` };
  }
  if (f.source === "role") {
    const keep = f.value > MINUTES_CAP && f.how !== "ratio"; // only his own starter mean above 36 is kept past the cap
    const noStarts = (f.how === "ratio" || f.pooled) && f.nRole === 0; // code review 12-01, item 5: a starter with no start keeps his "No starts" mark, saying how his figure is made
    return { value: f.value, cap: keep ? f.value : MINUTES_CAP, source: "role", basis: (m.replaces ?? []).length ? "replaces" : "starter", n: f.n, ...(noStarts ? { mark: f.pooled ? `his ${f.n} starts last season` : `his ${f.n} games off the bench moved by the league's ratio ${f.ratio.toFixed(2)}` } : {}), label: f.how === "ratio" ? { kind: "ratio", role: "starter", value: r1(f.value), n: f.n, ratio: f.ratio } : { kind: "starts", value: r1(f.value), n: f.n },
      words: `${f.how === "ratio" || f.pooled || ownWords(f) ? `Starter: ${f.words}` : `Starter: mean ${r1(f.value)} over ${plural(f.n, "start")} this season`}${keep ? `, above ${MINUTES_CAP}: his own starter mean, so he keeps it` : ""}` }; // the keep words on every path (a blowout-cleaned mean too, sweep 12-02)
  }
  const via = viaOf(x, c), tg = `TwoGun has ${isNum(m.tg) ? m.tg : "none"} (not used)`;
  if (via) return { value: via.v, cap: MINUTES_CAP, source: via.source, basis: via.source, n: 0, mark: via.mark, label: via.source === "replaces" ? { kind: "paired", value: r1(via.v), name: x.pair.out.name, pos: x.pair.pos } : { kind: "median", value: r1(via.v) }, words: `Starter, no starts this season: ${via.words}: ${r1(via.v)}; ${tg}` };
  // review round 2, finding 4: no paired Out starter's figure and no team median: never his own minutes; missing, said (RULES R1). TwoGun's minutes are never used (Adam 1:36 PM 12-01), only shown
  const why = `no starter figure of an Out starter at his position (${x.noVia}) and no team median on file`;
  if (f.source === "chart") return { value: f.value, cap: MINUTES_CAP, source: "chart", basis: "chart", n: 0, degraded: f.degraded === true, label: { kind: "chart", value: r1(f.value) }, markKind: "no_games_chart", mark: `${why}, so his depth chart's usual ${r1(f.value)} (this season blended with last) is used`, words: `Starter, no starts this season: ${why}, so his depth chart's usual ${r1(f.value)} minutes (this season blended with last; Adam 1:44 PM 12-01)` };
  return { value: null, cap: null, source: "none", basis: "none", n: 0, label: { kind: "none" }, markKind: "no_figure", mark: `${why}: his minutes are missing`, words: `Starter, no starts this season: ${why}: minutes missing, not guessed (RULES R1; TwoGun's are shown, never used)` };
}

/** The blend a starter is built on (null: his own starter figure): ROLE_MEANS_ON off only, the 3:11 PM 11-18 all-games blend. A man promoted into the five takes his own starter figure like any man (the lead's 3:38 PM
 *  12-01 note: the role, never the path; the top-half path of 11-18 retired), with the bench floor (bench-floor.js) and his own figure off the bench under it. The pairing step skips every man on a blend. */
const startingBlend = (x) => x.offBlend ?? null;
const blendWords = (b) => `${r1(b.value)}: blend of his top-half mean ${r1(b.topHalf)} and season mean ${r1(b.season)} (${plural(b.n, "game")})`;
const blendLabel = (b, role) => ({ kind: "blend", role, value: r1(b.value), top_half: r1(b.topHalf), season: r1(b.season), n: b.n });

/** Step 3: a bench man's role figure from his spot. */
function spotFigure(x, c) {
  const { m, spot: k, spotFig: v } = x, games = c.spots.games;
  const o = x.order, last = `last ${Math.min(RECENT_GAMES, x.teamGames)}`, unmatched = !m.lid && !c.boxNote ? "; not matched to the box scores, so no games of his were read" : "";
  const where = x.chartWords ? x.chartWords : o.group === 0 ? "on tonight's depth chart" : o.group === 1 ? `(not placed on tonight's depth chart: after the charted men, by ${o.words})`
    : o.group === 2 ? `(not placed on tonight's depth chart: after the charted men with a game in the team's ${last}, by ${o.words})` : "(not placed on tonight's depth chart and no game this season: last)";
  const plus = x.tier === "bench_plus" ? `Bench+${x.marked ? `, ${markWord(x)}` : ""}: ${x.bp.words}, so his bench spot's figure (his own mean needs ${BENCH_PLUS_MIN_GAMES} games off the bench${c.bpStd ? `; no standard Bench+ figure: ${c.bpStd.missing ?? "none on file"}` : ""}): ` : "";
  return { value: v, cap: MINUTES_CAP, source: "spot", basis: "bench_spot", n: games, label: { kind: o.group === 0 ? "spot" : "off_chart", spot: k, value: r1(v), n: games }, words: `${prefixOf(x)}${plus}Bench spot ${k} ${where}: the team's ${ordinal(k)} man off the bench averages ${r1(v)} (${plural(games, "game")})${unmatched}` };
}

/** Step 3b (Adam 9:50 AM 11-18; PROJECT.md Part 3; Adam 3:32 PM 11-20): a Bench+ man's typical minutes: his mean over this season's games off the bench (x.f, role "bench"), at BENCH_PLUS_MIN_GAMES or more (Adam's "min 5 games"); his floor. With fewer, his spot's figure. */
function benchPlusFigure(x) {
  const { f, offBlend: bl } = x, spot = x.spot ? `; his bench spot ${x.spot} (${r1(x.spotFig)}) is not used for a Bench+ man` : ""; // ROLE_MEANS_ON: his mean off the bench; off: the 3:11 PM 11-18 blend
  if (bl) return { value: bl.value, cap: MINUTES_CAP, source: "role", basis: "bench_plus", n: bl.n, blended: true, floorAt: bl.season, label: blendLabel(bl, "bench_plus"), words: `${prefixOf(x)}Bench+${x.marked ? `, ${markWord(x)}` : ""}: ${blendWords(bl)}, his typical minutes${spot}` };
  return { value: f.value, cap: MINUTES_CAP, source: "role", basis: "bench_plus", n: f.n, label: ownLabel(x), words: `${prefixOf(x)}Bench+${x.marked ? `, ${markWord(x)}` : ""}: ${f.how === "ratio" || ownWords(f) ? f.words : `${r1(f.value)} a game in ${plural(f.n, "game")} off the bench this season`}, his typical minutes${spot}` };
}

const stdFigure /* Q14 (Adam 3:52 PM 11-20): a Bench+ man with under BENCH_PLUS_MIN_GAMES games off the bench takes the one standard Bench+ figure, the league median of this season's Bench+ men; his floor */ = (x, std) => ({ value: std.value, cap: MINUTES_CAP, source: "standard", basis: "bench_plus_std", n: std.n, label: { kind: "std", value: r1(std.value), n: std.n }, words: `${prefixOf(x)}Bench+${x.marked ? `, ${markWord(x)}` : ""}: ${x.bp.words}, so the standard Bench+ figure ${r1(std.value)}: league median of ${std.n} Bench+ men` });
/** The lead's 4:57 PM 12-01 ruling: a man with starts this season, on the bench (Bench+ or Bench), takes his own figure off the bench (x.ownB: 5+ games there, else his games by the league ratio); startCapped caps it. */
const benchedOwn = (x) => ({ value: x.ownB.value, cap: MINUTES_CAP, source: "role", basis: x.tier, n: x.ownB.n, label: { kind: x.ownB.how === "ratio" ? "ratio" : "own", role: x.tier, value: r1(x.ownB.value), n: x.ownB.n },
  words: `${prefixOf(x)}${tierWords[x.tier]}${x.marked ? `, ${markWord(x)}` : ""}: a man with starts this season, on his own figure off the bench, ${x.ownB.how === "ratio" || ownWords(x.ownB) ? x.ownB.words : `${r1(x.ownB.value)} (${x.ownB.words})`}${x.spot ? `; his bench spot ${x.spot} (${r1(x.spotFig)}) is his place in the order, not his figure` : ""}` });
/** Whose mark forced his tier (m.tier_force_by): the lineup news's role call (Adam 9:30 AM 11-20) or his own. */
const markWord = (x) => (x.m.tier_force_by === "news" ? "the lineup news's call" : "your mark");
const prefixOf = (x) => (x.returning ? `${x.returning}; ` : x.noFile ? "last season's minutes are not on file, so he cannot be recognized as a returning rotation man; " : "");

/** A man's own figure in his role (a returning man; a bench with no spot figures; a starter with nothing of ours known): { value, cap, source, basis, n, words }. */
function ownFigure(x) {
  const { m, tier, role, f, tail } = x, pre = prefixOf(x), takes = (m.replaces ?? []).length && tier === "starter" ? ` (takes ${m.replaces.join(", ")}'s place in the five)` : "";
  let words;
  if (f.source === "role") words = `${pre}${tierWords[tier]}: ${f.how === "ratio" || ownWords(f) ? f.words : `mean ${r1(f.value)} over ${plural(f.n, "game")} he played ${ROLE_WORD[role]} this season`}`;
  else if (f.source === "chart" && f.degraded) words = `${pre}${tierWords[tier]}${x.marked && tier !== "starter" ? `, ${markWord(x)}` : ""}${takes}: no figure of ours for his role (${x.noGames ? "no games this season" : `no games ${ROLE_WORD[role]} this season`} and no bench-spot figures), so his depth chart's usual ${r1(f.value)} minutes (this season blended with last; Adam 1:44 PM 12-01)`;
  else if (f.source === "chart") words = `${pre}${tierWords[tier]}${takes}: no games this season, so his depth chart's usual ${r1(f.value)} minutes; TwoGun has ${isNum(m.tg) ? m.tg : "none"}`;
  else words = `${pre}${tierWords[tier]}: no games ${ROLE_WORD[role]} this season and no figure of ours for his role: minutes missing, not guessed (RULES R1; TwoGun's are shown, never used, Adam 1:36 PM 12-01)${tail ? `; ${tail}` : ""}`;
  return { value: f.value, cap: MINUTES_CAP, source: f.source, basis: f.source === "role" ? tier : f.source, n: f.n, words, label: ownLabel(x), degraded: f.degraded === true };
}

/** His own figure says itself (role-figures.js words) when it is the weighted mix (Adam 9:54 AM 12-02) or leaves out or keeps blowouts (Adam 9:56 AM 12-02). */
const ownWords = (f) => Boolean(f.mix || f.blowouts?.left || f.blowouts?.kept);

/** The short basis of an own figure (ownFigure): his role mean, the chart's usual, or none (never TwoGun's, Adam 1:36 PM 12-01). */
function ownLabel(x) {
  const { f, tier } = x;
  if (f.source === "role") return { kind: f.how === "ratio" ? "ratio" : "own", role: tier, value: r1(f.value), n: f.n, returning: Boolean(x.returning) };
  return f.source === "chart" ? { kind: "chart", value: r1(f.value) } : { kind: "none" };
}

/** Pass 2 for one man: his figure (steps 2-3), his standing overrides in tonight's role, the cap (step 4) and his flag. */
function manFinish(x, c) {
  const { m, tier, role, rows } = x, ov = m.ov ?? {};
  // the lead's 3:38 PM 12-01 note: a Bench+ man on his own figure off the bench (role-figures.js; Q14's flat standard only with no game and no chart usual of his); a plain bench man on his spot (Adam 11-17, 3:34 PM 11-18)
  // the lead's 4:57 PM 12-01 ruling: a benched man with starts of his own (Bench+ or Bench) takes his own figure off the bench, no spot and no spot floor, capped at his starter figure; with no
  // start, Bench+ keeps the spot floor and Bench its spot (Adam 11-17, 3:34 PM 11-18)
  // Adam 9:29 AM 12-02 (item 1): only a real benched starter (realStarter) takes his own figure off the bench; any other man with a start takes his role's figure (Bench+ with its spot floor, Bench its spot), capped
  // the lead's ruling (c), 12-02: a man put back In with under 5 games this season on last season's role mean, else the team's lowest rotation spot (put-in.js); never past his starter figure
  const pin = putInApplies(x) ? putInFigure(x, c.spots, MINUTES_CAP) : null;
  if (putInApplies(x)) c.putIn.push(pin ? `${m.name} ${r1(pin.value)} (${pin.label.role ? `last season ${pin.label.role === "starter" ? "as a starter" : "off the bench"}, ${pin.n} games` : "the team's lowest rotation spot"})` : `${m.name} (neither on file: his place's figure stands)`);
  const fig = pin ? startCapped(x, pin) : startCapped(x, putInNeverZero(x, (tier === "starter" ? starterFigure(x, c) : x.benchedStarter && x.ownB?.source === "role" ? startCapped(x, benchFloored(x, benchedOwn(x))) /* a Bench+ mark up from the plain bench: his blended plain-bench figure (bench-floor.js; 11-06 CHA Sion James) */ : tier === "bench_plus" ? startCapped(x, benchFloored(x, plainFloored(x.benchedStarter ? x : { ...x, sOwn: null }, (x.offBlend || x.ownB?.source === "role" ? benchPlusFigure(x) : x.f.source === "chart" ? ownFigure(x) : isNum(c.bpStd?.value) ? stdFigure(x, c.bpStd) : x.spot ? spotFigure(x, c) : null) ?? ownFigure(x)))) : x.spot ? startCapped(x, spotFigure(x, c)) : null) ?? ownFigure(x), c.spots)); // putInNeverZero: put back In, he plays (the 12-02 afternoon round)
  let value = fig.value, cap = fig.cap, limited = false, words = fig.words, capped = 0;
  if (tier === "bench") words += x.marked ? `; Bench: ${markWord(x)}` : `; Bench: ${x.bp.words}`; // Adam 10:25 AM 11-18: why he is not Bench+
  const used = [], meta = ov.meta ?? {}, skipped = [], ovNow = {};
  for (const k of ["usual", "cap"]) {
    if (!isNum(ov[k])) continue;
    const g = ovGate(ov[k], meta[k], rows, role);
    if (g.ok) ovNow[k] = ov[k]; else skipped.push({ field: k, text: g.text });
  }
  const minutesGate = isNum(ov.minutes) ? ovGate(ov.minutes, meta.minutes, rows, role) : null;
  if (isNum(ovNow.usual)) { value = ovNow.usual; used.push("usual"); }
  // review round 1, finding 6: a cap override at or below his figure is a limit (no fill); above it, it is his ceiling: proportional fill up to it, and the +1 rounds never pass it (max)
  if (isNum(ovNow.cap)) { cap = ovNow.cap; limited = !isNum(value) || ovNow.cap <= value + EPS; used.push("cap"); } else if (isNum(ovNow.usual) && ovNow.usual > cap) { cap = ovNow.usual; used.push("cap"); } // his usual as set is never capped
  if (used.length) words += `; your standing override sets his ${used.map((u) => (u === "usual" ? "figure" : "ceiling")).join(" and ")}`;
  if (skipped.length) words += `; ${skipped.map((s) => s.text).join("; ")}`;
  // Adam 3:03, 3:34 and 3:3x PM 11-18: a starter's or Bench+ man's own ceiling for the fill: the higher of this season's top-quarter mean and last season's minutes a game (10 or more games), at most his cap; the plain bench has none
  // (team needs set it: his cap, and the lowest-starter rule in fillTeam); a cap override of his own wins; the figure itself is never cut to it
  // Adam 9:29 AM 12-02 (item 8): the ceiling reads his games in tonight's role; with fewer than BENCH_PLUS_MIN_GAMES there, all his games, said
  const inRole = rows.filter((r) => r.started === (role === "starter")), roleRows = inRole.length >= BENCH_PLUS_MIN_GAMES ? inRole : rows, roleWord = roleRows === inRole ? ` ${ROLE_WORD[role]}` : "";
  const oc = ownCeiling(roleRows.map((r) => r.min), cap), lastOk = isNum(m.last_mpg) && (m.last_games ?? 0) >= 10 && m.last_missing !== true, lastC = lastOk ? Math.min(cap, m.last_mpg) : null;
  // review of 11-18 (lead): under 4 games this season his ceiling is the higher of his figure and last season's minutes a game (10+ games), at most his cap, never an open 36
  // the lead's ruling (b), 12-02: a Bench+ man floored to his plain-bench spot fills like the plain bench (no personal ceiling), so he never ends below what the plain bench would give him
  const spotFloored = tier === "bench_plus" && !x.benchedStarter && isNum(fig.label?.bench_floor);
  // a plain bench man marked Bench+ keeps the plain bench's ceiling: nobody worse off for a promotion (the lead, 12-02)
  const personal = tier !== "bench" && !isNum(ovNow.cap) && !spotFloored && !(tier === "bench_plus" && x.marked && !x.bp.ok && x.m.was_starter !== true), base =oc.top ? oc.value : Math.min(cap, isNum(value) ? value : 0), fillCeiling = personal ? Math.max(base, lastC ?? 0) : cap;
  const lastSet = personal && lastC !== null && lastC > base + EPS;
  const thisSeason = oc.top ? `mean of his top ${oc.top} of ${oc.of} games${roleWord} this season${roleWord ? "" : ` (all his games: ${inRole.length} ${ROLE_WORD[role]}, under ${BENCH_PLUS_MIN_GAMES})`}` : `fewer than 4 games this season, so his figure ${r1(base)}`;
  const ceilWords = `ceiling ${r1(fillCeiling)}: ${isNum(ovNow.cap) ? "your cap override" : spotFloored ? "Bench+ on his plain-bench spot, so he fills like the plain bench (the lead's ruling (b), 12-02)" : !personal ? "plain bench, set by the team's needs, not his own minutes" : lastSet ? `last season's minutes a game (${m.last_games} games), above his ${oc.top ? `top-quarter mean ${r1(oc.value)}` : `figure ${r1(base)} (fewer than 4 games this season)`}` : `${thisSeason}${lastOk ? `; last season's ${r1(m.last_mpg)} a game is not higher` : "; no last-season minutes (10 or more games) on file, this season alone"}`}`; // on the Console row, in the tooltip
  if (isNum(value) && value > cap + EPS) { capped = value - cap; value = cap; words += `; capped at ${r1(cap)} ${limited ? "by your cap override" : `(nobody above ${MINUTES_CAP} but a starter whose own starter mean is)`}: -${r1(capped)}`; }
  // Adam 1:34-1:35 PM 11-19: a minutes restriction in the news is a ceiling only, never a figure: the lower of his figure and its cap, every limit lowered to it (minutes-restriction.js restrictionStep)
  const limOv = limited, R = restrictionStep(m.mr, { value, cap, fillCeiling, max: isNum(ovNow.cap) ? ovNow.cap : GAME_MAX, limited, standing: used.includes("usual") });
  value = R.value; cap = R.cap; limited = R.limited; words += R.words;
  const ceilSaid = R.fillCeiling < fillCeiling - EPS ? `ceiling ${r1(R.fillCeiling)}: his minutes restriction (${ceilWords})` : ceilWords;
  // the lead's ruling of 12-02: a plain bench man whose spot rose tonight (usual-spot.js spotRose) is never trimmed below his new spot's figure; the trim takes from the men who did not move
  const overridden = used.includes("usual"), heldOwn = !overridden && !pin && tier === "bench" && x.benchedStarter && x.ownB?.source === "role", floored = tier === "starter" || tier === "bench_plus" || heldOwn || (!overridden && (spotRose(x) || x.m.put_in === true)); // heldOwn (builder A2, 12-02; Adam 12-02, minutes follow role): a benched starter on his own figure off the bench holds it as the Bench+ men hold theirs, so the trim of a team over 240 never lands on him alone (11-04 NOP, Matkovic benched: 13.9 trimmed to 9.8 while every other man held) // put_in: Adam put him back In, so he plays: the trim never takes him to 0 (the 12-02 afternoon round, CLE Tomlin) // a Bench+ man's figure before the fill is his floor, whatever its source (Adam 9:50 AM 11-18; review: a spot-figure Bench+ man too)
  const label = { ...(overridden ? { kind: "override", value: r1(ovNow.usual) } : fig.label), ceil: r1(R.fillCeiling), ceil_words: ceilSaid, ceil_top: isNum(ovNow.cap) ? 0 : oc.top, ceil_of: oc.of, capped: capped > EPS && !limOv ? r1(capped) : 0, limit: limOv ? r1(cap) : null, ...(m.mr ? { mr: { cap: m.mr.cap, cut: r1(R.cut) } } : {}) };
  // the lead's ruling (a), 12-02: his starter and bench figures pin each other (the bench floor of a starter, or the starter cap of a bench man), so a role move between them leaves his minutes as they are; named
  if (!overridden && isNum(fig.value) && (tier === "starter" ? isNum(fig.label?.bench_floor) : isNum(fig.label?.start_cap))) c.meet.push(`${m.name}: his starter and bench figures meet at ${r1(fig.value)}`);
  if (!overridden && fig.source === "chart" && fig.degraded) c.chartFall.push(`${m.name} ${r1(fig.value)}`);
  else if (!overridden && fig.source === "chart") c.chartMen.push(`${m.name} (chart ${r1(fig.value)}, TwoGun ${isNum(m.tg) ? m.tg : "none"})`);
  return { m, tier, recent: x.recent, skipped, minutes_gate: minutesGate, sCap: tier !== "starter" && !overridden && isNum(x.sOwn?.value) ? x.sOwn.value : tier !== "starter" && !overridden && isNum(x.sMark?.value) ? x.sMark.value : null /* item 2 (6:21 PM 12-01): his fill stops at his own starter figure */, figure: value, computed: fig.value, ceiling: cap, fillCeiling: R.fillCeiling, computed_ceiling: fig.cap, floor: floored && isNum(value) ? (isNum(fig.floorAt) ? Math.min(value, fig.floorAt) : value) : null, limited, max: R.max, mr: m.mr ?? null, mr_cut: R.cut, capped: isNum(ovNow.cap) ? 0 : capped, spot: x.spot ?? null, usualSpot: x.usualSpot ?? null, heldOwn, putInBar: putInBar({ ...x, marked: x.marked }, value, c.spots),
    basis: overridden ? "override" : fig.basis, label, words, used, flag: flagOf(x, fig, value, overridden, used.includes("cap") ? cap : null), n: fig.n, source: fig.source, returning: Boolean(x.returning) || fig.source === "chart" };
}

/** His row's flag: TwoGun far lower than our figure, the chart's stand-in, missing, or not matched. */
function flagOf(x, fig, value, overridden, ovCap) {
  const { m, tail, noGames, lastRole, boxNote } = x, src = fig.source;
  let flag = null;
  // review round 1, finding 4: a bench man's spot figure is flagged too; the flag is a warning only, it never holds a man out of the fill (only a cap override at or below his figure does)
  if (["role", "chart", "replaces", "median", "season", "spot"].includes(src) && isNum(m.tg) && isNum(value) && m.tg < value * (1 - FAR_BELOW) && value - m.tg >= FAR_BELOW_MIN)
    flag = { kind: "twogun_far_below", twogun: m.tg, own: r1(value), text: `TwoGun far lower: TwoGun has ${m.tg}, ours ${r1(value)}` }; // Adam 2:00 PM 11-17: not a limit (only a cap override or a news restriction is one); the rule (FAR_BELOW share and FAR_BELOW_MIN minutes) is unchanged
  if (overridden) return flag;
  if (fig.mark) return { kind: fig.markKind ?? "no_starts_starter", twogun: m.tg ?? null, own: isNum(value) ? r1(value) : null, text: `Starter with no starts this season: ${fig.mark}${flag ? `; ${flag.text}` : ""}` }; // Adam 1:19 PM 11-17: a visible mark on his row
  if (src === "chart" && fig.degraded) return { kind: noGames ? "no_games_chart" : "chart_usual", twogun: m.tg ?? null, own: r1(value), text: `No figure of ours for his role: his depth chart's usual ${r1(fig.value)} (this season blended with last)${ovCap !== null ? `, capped by your override at ${r1(ovCap)},` : ""} is used${flag ? `; ${flag.text}` : ""}` }; // Adam 1:44 PM 12-01
  if (src === "chart") return { kind: "no_games_chart", twogun: m.tg ?? null, own: r1(value), text: `No games this season: his depth chart's usual ${r1(fig.value)}${ovCap !== null ? `, capped by your override at ${r1(ovCap)},` : ""} is used; TwoGun has ${isNum(m.tg) ? m.tg : "none"}${flag ? `; ${flag.text}` : ""}${lastRole === null ? "; last season's role is not on file, so the chart's usual is not checked against tonight's role" : ""}` };
  if (src === "none") return m.lid || boxNote ? { kind: "no_figure", twogun: m.tg ?? null, own: null, text: `${noGames ? "No games this season" : "No games in this role"} and no figure of ours for his role: his minutes are missing${tail && tail !== NO_USUAL ? `; ${tail}` : ""}` } : { kind: "not_matched", twogun: m.tg ?? null, own: null, text: "Not matched to the box scores, so no games of his were read and no figure of ours: his minutes are missing" }; // TwoGun's never stands in (Adam 1:36 PM 12-01)
  if (!m.lid && !boxNote && src === "spot") return { kind: "not_matched", twogun: m.tg ?? null, own: null, text: `Not matched to the box scores, so no games of his were read: his bench spot comes from his place, never his games${flag ? `; ${flag.text}` : ""}` }; // review round 2, finding 8
  return flag;
}


