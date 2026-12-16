// The predictor's few-games and no-starts rules: the men with too few games here, the spot-starter and starter-usual words, the Out split and the takers of an Out man's minutes, moved out of predictor-core.js.
import { allocate, fitTo, rotationIds, benchBase, ALLOC_PRIOR } from "./predictor-alloc.js";
import { balanceFive, POSITIONS } from "./depth-cols.js"; // the five placed one a position, one copy with the depth chart
import { factsFromList, ESPN_APART } from "./five-fit.js";
import { TEAM_MIN, SPOT_SHARE_WORDS, ABSORB_K, posOverlap, baseMinutes } from "./predictor-core.js";
import { BLOWOUT_MIN } from "./close-minutes.js";

/**
 * R25, few games (Adam 2:43 PM and 3:08 PM 12-04): a man's figure from his games here counts in proportion to how many there are, (n x figure + FEW_K x prior) / (n + FEW_K), n his games here
 * (or since he came back from LONG_GAP or more of the team's games missed in a row, minutes-predictor.js profileFromGames), so one odd game never sets his minutes. His prior: in the five, a
 * starter's level (his own starts here before the absence, else last season's starts, else this team's starter curve at his place in tonight's five); off the five, his own games here
 * before the absence, else (a traded or signed man, not carried) his games this season for his other team (12-14); none, no blend. In the five, n also counts his games this season for another team (Adam 1:17 PM 12-05: a traded or signed man's games for both teams count). Only a man with under FEW_MAX games here (or since the absence) is read. A man in the five with no games here takes the prior whole; a man off the five with no games here keeps the predictor's
 * own figure (Adam 2:43 PM 12-04). Returns Map id -> { v, n, prior, from } for each man it moved. Pure.
 */
// Back-test of 12-04 (30 nights, 4,817 men; predictor / board, average miss and 10+ misses; without R25 4.486 / 459 and 4.429 / 459): K 2 4.481 / 461 and 4.432 / 463, K 3 4.482 / 462 and
// 4.433 / 464, K 4 4.482 / 461 and 4.433 / 462, K 6 4.482 / 461 and 4.432 / 462, a tie, so the larger. Last season's minutes as the prior off the five (Adam's words) took the predictor to 4.600 /
// 499 and the board to 4.552 / 502 (249 bench man-games new here, 4.04 to 6.02), so off the five only his own games before an absence count. Read for every man, not only under 3 games, K 4:
// 4.466 / 464 and 4.424 / 465 (K 6: 4.464 / 464 and 4.425 / 469); not taken: Adam 11:09 AM 12-09 (question M-6) keeps the prior for new and returning men only.
export const FEW_K = 6; // the half-weight point in games
export const FEW_MAX = 3; // the rule reads only a man with fewer games than this here (or since his absence): Adam's "1-2 games back" (3:08 PM 12-04)
export const PAST_MIN_GAMES = 3; // last season's starter or bench mean is his prior only over this many games or more

/** A role mean's recency (Adam 7:03 PM 12-14, Coby White's ramp: 25.1 over 16 starts, his last six 30 to 33): each game one further back weighs this much of the one after it, as the rotation
 *  gate weighs its games (rotation-gate.js GATE.decay); over games he played only (R40). */
export const ROLE_DECAY = 0.85;
/** The recency-weighted mean of values listed oldest first: the newest weighs 1, each one before it ROLE_DECAY of the next; null with none. Pure. */
export function decayMean(mins, k = ROLE_DECAY) {
  let s = 0,
    w = 0,
    x = 1;
  for (let i = mins.length - 1; i >= 0; i--) {
    s += x * mins[i];
    w += x;
    x *= k;
  }
  return w > 0 ? s / w : null;
}

/** A night cut short (Adam 5:13 PM 12-15): a regular's game CUT_UNDER or more minutes under his usual, the median of his other games in the role (CUT_OTHERS or more of them), that was a blowout or was
 *  followed by an absence from his team's next game. It says nothing of his role. The usual must be CUT_USUAL or more: a bench man's short night in either is ordinary. */
export const CUT_USUAL = 20;
export const CUT_UNDER = 10;
export const CUT_OTHERS = 3;
/** What can cut a game short, in words, or null; an absence on `before` (a date) or later is not known yet. */
const cutBy = (g, before) =>
  Math.abs(g.margin) >= BLOWOUT_MIN ? "blowout" : g.missed_next && (!before || g.missed_next < before) ? "missed the next game" : null;
/**
 * One role's games without his nights cut short. games: [{ min, margin (the final one, either sign), missed_next (the date of his team's next game when he was away from it, markMissed) }]; before: a
 * date, the games as known that day; null: every game given. All of them when fewer than CUT_OTHERS would be left: one or two long nights are too few to stand for him (Precious Achiuwa 11-02, 37.8 off
 * two starts). Pure.
 */
export function withoutCutShort(games, before = null) {
  const kept = games.filter((g) => {
    if (!cutBy(g, before)) return true;
    const others = games.filter((o) => o !== g).map((o) => o.min).sort((a, b) => a - b),
      mid = others.length >> 1,
      usual = others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2;
    return others.length < CUT_OTHERS || usual < CUT_USUAL || usual - g.min < CUT_UNDER;
  });
  return kept.length < CUT_OTHERS ? games : kept;
}
/** A man's mean in one role, his games oldest first: the recent ones weigh most and a night cut short is out; null with none. The one copy: the starter figure (minutes-predictor.js roleMeans,
 *  profileFromGames, preOf), the plan's starter mean (minutes-plan.js starterMean) and the Console's role flips (slate/role-figures.js, through roleMeans). Pure. */
export const roleMean = (games, before = null) => decayMean(withoutCutShort(games, before).map((g) => g.min));
/** Its words, so no game goes unsaid (G62), e.g. "left out: 22 min 12-05 (blowout)"; "" with none. */
export const cutShortWords = (games, before = null) => {
  const kept = new Set(withoutCutShort(games, before)),
    out = games.filter((g) => !kept.has(g)).map((g) => `${Math.round(g.min)} min ${g.date.slice(5)} (${cutBy(g, before)})`);
  return out.length ? `left out: ${out.join(", ")}` : "";
};
/** Marks, on each man's last game for the team, that he was away from this one (missed_next). last: a Map the caller keeps over the teams' games, oldest first; away: the ids away from this game (a coach's
 *  did-not-play is not away); rows: Map id -> his row of it. */
export function markMissed(last, { team = "", date, away, rows }) {
  for (const id of away) {
    const g = last.get(team)?.get(id);
    if (g) g.missed_next = date;
  }
  last.set(team, rows);
}

// skip: the men the no-start rule set (noStartFive), never read here (Adam 1:18-1:28 PM 12-06); pos: Map id -> his position (the predictor's listed one), for the team's starter level there
export function fewGames(profile, { healthy, five, base, skip = null, pos = null }, k = FEW_K) {
  const out = new Map(),
    past = profile.past ?? null,
    curveAt = placeCurve(profile, healthy, five);
  for (const id of healthy) {
    if (skip?.has(id)) continue;
    // a carried man (traded or signed, minutes-predictor.js carryTraded) has no games here: his old team's count and games before an absence are not this team's (code review of 12-04)
    const m = profile.byId.get(id),
      carried = Boolean(m?.carried),
      p = past?.get(id) ?? null,
      starter = five.has(id),
      pre = carried ? null : (m?.pre ?? null);
    const nHere = m && !carried ? (m.since ?? m.games) : 0;
    if ((!m || carried) && !starter) continue; // off the five with no games here: the predictor's own figure (his carried one for a carried man; Adam 2:43 PM 12-04)
    if (m && !carried && nHere === 0) continue; // back tonight from a long absence: his games before it are his figure already
    // Adam 1:17 PM 12-05: in the five, a traded or signed man's games this season for his other team count with his games here, as his starter figure counts their starts
    const away = starter ? (m?.elsewhere ?? 0) : 0,
      n = nHere + away;
    // off the five, a traded or signed man's 1-2 games here count against his games this season for his other team (Jordan Poole 12-14, Adam 5:00 PM 12-14: 19 NOP games, 1 BKN game of 7.6
    // minutes, predicted 7.3): those games are his prior as his games before an absence are a returning man's, and are not added to n (they are the prior). R40: their plain mean is over games he
    // played only (minutes-predictor.js seasonOf elsewhereMean); a man with games before an absence here keeps those
    const traded = !starter && !carried && m?.elsewhere > 0 && Number.isFinite(m?.elsewhereMean);
    if (n >= FEW_MAX) continue;
    const level = starter ? starterLevel(profile, id, pos, curveAt) : null; // his own position's starter level here, else his place in the five (Adam 7:03 PM 12-14)
    const prior = starter
      ? pre && pre.sn >= PAST_MIN_GAMES
        ? [pre.smean, `his own starts here before his absence${pre.scut ? ` (${pre.scut})` : ""}`]
        : p && p.sn >= PAST_MIN_GAMES
          ? [p.s, "his starts last season"]
          : level
            ? [level.v, level.from]
            : null
      : pre
        ? [pre.mean, "his own games here before his absence"]
        : traded
          ? [m.elsewhereMean, `his ${m.elsewhere} game${m.elsewhere === 1 ? "" : "s"} this season for ${m.elsewhereFrom?.join(" and ") || "another team"}`]
          : null;
    if (!prior) continue;
    const v = n === 0 ? prior[0] : (n * base.get(id) + k * prior[0]) / (n + k); // no games: the prior whole (and never 0 / 0)
    if (Math.abs(v - base.get(id)) >= 1e-9)
      out.set(id, {
        v,
        n,
        prior: prior[0],
        from: prior[1],
        ...(carried ? { carried: m.carried } : {}),
        ...(away ? { elsewhere: away } : {}),
      });
  }
  return out;
}
/** A man's place in tonight's five (its healthy men ranked by all-games mean, the highest first) read on this team's starter curve: id -> the curve's minutes at his place (the last slot
 *  past its end), undefined with no curve. One copy for R25's prior and the no-start rule. Pure. */
function placeCurve(profile, healthy, five) {
  const rank = healthy
    .filter((id) => five.has(id))
    .sort((a, b) => (profile.byId.get(b)?.pref ?? -1) - (profile.byId.get(a)?.pref ?? -1) || (a < b ? -1 : 1));
  return (id) => profile.starterCurve?.[Math.min(rank.indexOf(id), (profile.starterCurve?.length ?? 1) - 1)];
}

/**
 * A man new to the five's starter level (Adam 7:03 PM 12-14, Santi Aldama: a PF put in an Out PG's open place took the place curve's 19.0, a bench number): he goes by his own position (the
 * predictor's listed one, pos; never DraftKings', Adam 11-17), and his level is this team's starters' there this season (profile.posStart, predictor-inputs.js positionStarters: each team game's
 * top starter at that position, played games only, R40, widened to the neighbouring positions when thin). Only with no such figure (no position, or the team has no starter games there) does he
 * take this team's starter curve at his place in the five, as before. spot: the position he fills in tonight's five (spotsOf; noStartFive), read first when it is another than his own. { v, from
 * (his why line's words) } or null with neither. Pure.
 */
export function starterLevel(profile, id, pos, curveAt, spot = null) {
  const p = pos?.get(id) ?? null,
    levelAt = (q) => (q && Number.isFinite(profile.posStart?.[q]?.mean) ? profile.posStart[q] : null),
    other = spot && spot !== p ? levelAt(spot) : null,
    t = other ?? levelAt(p);
  if (t)
    return {
      v: t.mean,
      from: `${other ? `the spot he fills, ${spot}` : `placed at his own position, ${p}`}: this team's ${t.label} level this season, over ${t.games} games`,
    };
  const v = curveAt(id);
  if (!Number.isFinite(v)) return null;
  const base = "this team's starter level for his place in the five";
  if (!profile.posStart) return { v, from: base }; // an input with no position levels (a replay's or an older cache's): as before
  return { v, from: `${base}, ${!p ? "no position for him" : `this team has no starter games at ${p}`}` };
}

/** The five's spots' input with no depth chart (predictor-inputs.js placeInput, plain JSON) as spotsOf reads it; null with none (an input made before 12-15). One copy: minutes-plan.js and the back-test. Pure. */
export const placeOf = (j) => (j ? { listed: new Map(j.listed ?? []), moved: new Set(j.moved ?? []) } : null);

/**
 * Tonight's five one a position (Adam 10:19 AM 12-15: a first-time starter fills one spot): Map id -> the position he fills. five: Set of ids; pos: Map id -> his first position; place: { seats } on the board
 * and the Console, where each man of the five stands on the depth chart (console-tier.js seatsOf), taken as they are so the minutes and the page never differ. With no chart (both replays) place is { listed
 * (Map id -> every position he plays), moved (Set of ids Adam placed on the chart, never moved off it) } or null, and the same fit (depth-cols.js balanceFive) runs on those lists; two men it cannot
 * tell apart are then split by who has started: firsts, the men starting for the first time, leave a starter his own position and fill the open one. Pure.
 */
export function spotsOf(five, pos, place = null, firsts = []) {
  const men = [...five];
  if (place?.seats && men.every((id) => place.seats.has(id))) return new Map(men.map((id) => [id, place.seats.get(id)]));
  const at = (id) => pos?.get(id) ?? null,
    cols = Object.fromEntries(POSITIONS.map((p) => [p, men.filter((id) => at(id) === p)]));
  const chart = {
    cols,
    none: men.filter((id) => !POSITIONS.includes(at(id))),
    posOf: new Map(men.map((id) => [id, at(id)])),
    moved: place?.moved ?? new Set(),
  };
  const facts = Object.fromEntries(
    men.map((id) => [id, factsFromList(place?.listed?.get(id) ?? [at(id)], firsts.includes(id) ? ESPN_APART : 0)]),
  );
  return balanceFive(chart, five, five, facts, (id) => id).chart.posOf;
}

/**
 * No starts: a man in tonight's five with no start this season (starterUsual null: a traded or signed man's starts for every team count) takes his minutes from the spot he fills (Adam 10:19 AM 12-15,
 * after Santi Aldama, a PF beside a starting PF, was handed a second full PF share, 31.4, and played 15.0; before it, Adam 1:18 PM 12-06 and 7:03 PM 12-14, the level whole for every such man). The
 * five are placed one a position (spotsOf); his spot's level is this team's starters' there (starterLevel). He takes it whole only when he steps into an absent usual starter's spot at his own
 * position and no other man of the five who has started plays there; otherwise NO_START_OWN of his own bench figure (benchBase) and the rest of the level. A man with no games takes it whole (R25).
 * R25 (fewGames) never reads him; a man with starts is held toward the same figure by how many he has (startsHeld). outs: the ids Out tonight. Returns Map id -> minutes, its `from` Map id -> the words of
 * where the level came from and `mix` Map id -> { own, level } for the men on a mix; a man with no level gets none (today's figure stands). Pure.
 */
// Set on the odd nights and confirmed on the even ones (this season's 44 nights of boxes, 128 such men; their average miss / 10+ misses / projected less played, odd then even): the level whole 7.98 /
// 17 / +4.9 and 6.20 / 18 / +4.3; 0.4 6.07 / 12 / +1.4 and 5.44 / 10 / +0.7; 0.5 5.91 / 10 / +0.7 and 5.54 / 9 / 0.0; 0.6 5.80 / 9 / -0.1 and 5.84 / 13 / -0.7. All men: whole 4.690 / 328 and
// 4.558 / 430, 0.4 4.654 / 325 and 4.542 / 424, 0.5 4.651 / 323 and 4.547 / 423, 0.6 4.653 / 323 and 4.553 / 429.
export const NO_START_OWN = 0.5;
export function noStartFive(profile, o) {
  const all = firstTimeFive(profile, o),
    none = (m) => new Map([...m].filter(([id]) => starterUsual(profile, id) === null));
  return Object.assign(none(all), { from: none(all.from), mix: none(all.mix) });
}

/** The first-time starter figure (noStartFive's, above) for every man of tonight's five, those with starts too: what he would get in his spot tonight had he never started. The same Map and parts. Pure. */
export function firstTimeFive(profile, { healthy, five, pos = null, outs = [], place = null }) {
  const out = new Map(),
    from = new Map(),
    mix = new Map(),
    curveAt = placeCurve(profile, healthy, five),
    playing = healthy.filter((id) => five.has(id)),
    firsts = playing.filter((id) => starterUsual(profile, id) === null);
  const spots = spotsOf(new Set(playing), pos, place, firsts),
    at = (id) => pos?.get(id) ?? null,
    vacant = (p) => outs.some((u) => at(u) === p && profile.usual?.has(u) && !profile.byId.get(u)?.carried);
  for (const id of playing) {
    const p = at(id),
      spot = spots.get(id) ?? p,
      lv = starterLevel(profile, id, pos, curveAt, spot);
    if (!lv) continue;
    from.set(id, lv.from);
    const held = playing.some((j) => j !== id && at(j) === p && starterUsual(profile, j) !== null),
      whole = p !== null && spot === p && vacant(p) && !held;
    if (whole || !profile.byId.has(id)) {
      out.set(id, lv.v);
      continue;
    }
    const own = benchBase(profile, id, ALLOC_PRIOR);
    mix.set(id, { own, level: lv.v });
    out.set(id, NO_START_OWN * own + (1 - NO_START_OWN) * lv.v);
  }
  return Object.assign(out, { from, mix });
}
/**
 * The starts that weigh as much as the whole first-time figure (startsHeld). 1: a start is a direct look at the role he has tonight, while the figure is only an estimate of it from his bench minutes and
 * his spot, so one start counts as much as all of that: 1 start 50%, 2 67%, 5 83%, 10 91%. FEW_K's 6 is for games (R25), most of them in another role, and held Jordan Walsh, five recent starts of
 * 13 to 19 minutes, at 23.6 on 12-14. Set by how coaches use a man, not by the replay.
 */
export const START_K = 1;
/**
 * A starter's own mean counts by his starts (the lead's order of 12-15): starts / (starts + START_K) of it, the rest the first-time starter figure of his spot tonight (firstTimeFive). Every starter goes
 * by it, so nothing jumps at any count. usual: his own starter mean; n: his starts this season, every team's; first: his first-time figure, or undefined (no level to be had: his own mean whole). Pure.
 */
export const startsHeld = (usual, n, first) =>
  Number.isFinite(first) ? (n * usual + START_K * first) / (n + START_K) : usual;
/** Its why-line words (G62): what his own mean was held toward; "" when it moved him under a tenth. */
export const heldWords = (usual, n, first, v) =>
  Math.abs(v - usual) < 0.05
    ? ""
    : `held to ${v.toFixed(1)}: ${n} start${n === 1 ? "" : "s"} counted against ${first.toFixed(1)}, a first-time starter's figure in his spot tonight, half weight at ${START_K} start`;
export const noStartWords = (v, from = "this team's starter level for his place in the five", mix = null) =>
  mix
    ? `no starts here: halfway between his own bench figure (${mix.own.toFixed(1)}) and ${from.replace(/^placed at /, "")} (${mix.level.toFixed(1)})`
    : `no starts here: ${from} (${v.toFixed(1)})`;
export const pullWords = (p, e) =>
  `${p.to - p.from >= 0 ? "+" : ""}${(p.to - p.from).toFixed(1)} toward his expected minutes by game closeness (${e.toFixed(1)}) on a full-strength night`; // close-minutes.js closePull (G62)

export const fewWords = (f) =>
  `${f.n ? `${f.n} game${f.n === 1 ? "" : "s"}${f.elsewhere ? ` this season (${f.elsewhere} for another team, Adam 1:17 PM 12-05)` : ""} counted against` : f.carried ? `no games here (his games are for ${f.carried}), so in the five` : "no games here, so"} ${f.from} (${f.prior.toFixed(1)}), half weight at ${FEW_K} games (R25)`;

const signed1 = (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
/**
 * The fit's part of a why line (map fault 2, 12-15; G62): what the fit to 240 took from him or gave him, so the figures on his line add up to the minutes shown. min: his minutes after everything;
 * shown: the other figures the line prints (his base, the minutes from teammates out, his role's moves), each rounded as printed, so this one carries the rounding; cap: the cap the fit used for
 * him; deep: he is on the deep bench. "" when the fit moved him less than 0.05. Pure.
 */
export function fitWords({ min, shown, cap = Infinity, deep = false }) {
  const moved = min - shown.reduce((s, x) => s + x, 0),
    tenth = (x) => Number(x.toFixed(1)),
    v = tenth(tenth(min) - shown.reduce((s, x) => s + tenth(x), 0));
  if (Math.abs(moved) < 0.05 || v === 0) return "";
  if (deep && v < 0) return `${signed1(v)} to his share of the deep bench's minutes`;
  if (v < 0 && min >= cap - 0.05) return `${signed1(v)} to stay at his cap of ${cap.toFixed(1)}`;
  return `${signed1(v)} to bring the team ${v < 0 ? "down" : "up"} to 240`;
}

const where = (m) => (m.carried ? `for ${m.carried}` : "here"); // a carried man's counts are his other team's (minutes-predictor.js carryTraded; code review 11-27, item 5)
const spotStarterWords = (m) => `spot starter (${m.starts} of ${m.games} games started ${where(m)})`;
/** A man in the five who started under SPOT_SHARE_WORDS of his games here, named in his why line (G62; Adam 4:50 PM 11-25): his starter base is his own starts' mean shrunk to his all-games mean. */
export function spotNamed(profile, id, five) {
  const m = profile.byId.get(id);
  if (!m || !five.has(id) || !(m.startShare < SPOT_SHARE_WORDS)) return "";
  return `${spotStarterWords(m)}${starterUsual(profile, id) === null ? ", starter base his all-games mean" : ""}`;
}

// One Out man's base minutes split across the healthy men by weight (never to one man). lean: his chart backup's position-prior weight times (1 + lean), 0 for none (the depth-chart prior).
// full: his base (the allocation's bench base for a man not a usual starter, predictor-alloc.js benchBase); his own role base when not given.
export function splitOut(profile, u, healthy, base, pos, backup = null, lean = 0, full = null) {
  const uBase = Math.max(0, full ?? baseMinutes(profile, u, profile.usual.has(u) ? "s" : "b"));
  const ov = healthy.map(
    (j) => base.get(j) * posOverlap(pos.get(u), pos.get(j)) * (backup !== null && j === backup ? 1 + lean : 1),
  );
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
// firm: R23's over-240 rule, the bench giving first and the starters sharing what is past its part (predictor-alloc.js benchFirst).
export const fitWith = (items, profile, cfg, five, capOf, ctx, firm = null) =>
  cfg
    ? allocate(items, profile, cfg, five, capOf, cfg.rise ? ctx : null, firm)
    : { fit: fitTo(items, capOf, TEAM_MIN, firm), deep: new Set(), size: items.length, pot: 0, rose: new Map() };

/** A starter's usual minutes (Adam 4:20-4:23 PM 12-04, "give starters starter minutes"): the mean of all his starts this season at regulation scale, weighted by recency (Adam 7:03 PM
 *  12-14: a ramp's early starts fade, each start back ROLE_DECAY of the next) with his nights cut short out (roleMean); a traded or signed man's starts for both teams together, a carried man's included (Adam 1:17 PM 12-05;
 *  minutes-predictor.js profileFromGames' season); null with no start this season (projectTeam then takes his starter base, and R25 as before). Pure. */
export function starterUsual(profile, id) {
  const m = profile.byId.get(id);
  return m && m.startN > 0 && Number.isFinite(m.startAvg) ? m.startAvg : null;
}
// a starter takes no role move; the bench's moves can leave the team under 240, and the refit back to it (in proportion, as under 240 always) is named on his line (G62)
export const refitWords = (mv) =>
  mv && Math.abs(mv.refit) >= 0.05
    ? `${mv.refit > 0 ? "+" : ""}${mv.refit.toFixed(1)} in the refit to the team's total after the bench's role moves`
    : "";
export const starterUsualWords = (profile, id) => {
  const v = starterUsual(profile, id),
    m = profile.byId.get(id);
  return v !== null
    ? `usual as a starter: ${v.toFixed(1)} min over ${m.startN} starts${m.elsewhere > 0 ? " this season, every team's (Adam 1:17 PM 12-05)" : ""}${m.startN > 1 ? ", the recent ones weighing most" : ""}`
    : "";
};

/** R22 (Adam 4:20 PM 12-04): the men who take an Out man's minutes, a predicate on id: tonight's five, and the bench men in tonight's rotation (predictor-alloc.js rotationIds, on their own
 *  figures before any Out man's minutes), the next men who fill a short one included (fillRotation); never the deep bench. oor, the men the depth chart has out of the rotation, is read only when no
 *  rotation can be built (no allocation, or an old saved profile). Pure. */
export function takersOf({ healthy, base, profile, alloc, five, ctx, oor }) {
  const rot = alloc
    ? rotationIds(
        healthy.map((id) => ({ id, min: base.get(id), own: base.get(id) })),
        profile,
        alloc,
        five,
        alloc.rise ? ctx : null,
      )
    : null;
  return (id) => five.has(id) || (rot ? rot.has(id) : !oor?.has(id));
}
