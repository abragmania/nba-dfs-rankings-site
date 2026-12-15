// The predictor's few-games and no-starts rules: the men with too few games here, the spot-starter and starter-usual words, the Out split and the takers of an Out man's minutes, moved out of predictor-core.js.
import { allocate, fitTo, rotationIds } from "./predictor-alloc.js";
import { TEAM_MIN, SPOT_SHARE_WORDS, ABSORB_K, posOverlap, baseMinutes } from "./predictor-core.js";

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
/** The recency-weighted mean of minutes listed oldest first: the newest game weighs 1, each one before it ROLE_DECAY of the next; null with none. The one copy: the starter figure (minutes-predictor.js
 *  roleMeans, profileFromGames, preOf), the plan's starter mean (minutes-plan.js starterMean) and the Console's role flips (slate/role-figures.js, through roleMeans). Pure. */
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
        ? [pre.smean, "his own starts here before his absence"]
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
 * take this team's starter curve at his place in the five, as before. { v, from (his why line's words) } or null with neither. Pure.
 */
export function starterLevel(profile, id, pos, curveAt) {
  const p = pos?.get(id) ?? null,
    t = p ? (profile.posStart?.[p] ?? null) : null;
  if (t && Number.isFinite(t.mean))
    return {
      v: t.mean,
      from: `placed at his own position, ${p}: this team's ${t.label} level this season, over ${t.games} games`,
    };
  const v = curveAt(id);
  if (!Number.isFinite(v)) return null;
  const base = "this team's starter level for his place in the five";
  if (!profile.posStart) return { v, from: base }; // an input with no position levels (a replay's or an older cache's): as before
  return { v, from: `${base}, ${!p ? "no position for him" : `this team has no starter games at ${p}`}` };
}

/** No starts (Adam 1:18-1:28 PM 12-06): a man in tonight's five with no start this season (starterUsual null: a traded or signed man's starts for every team count) takes this team's starter
 *  level at his own position (starterLevel; Adam 7:03 PM 12-14), else its starter curve at his place in the five, whole as his starter figure; his all-games mean is a bench man's minutes (a
 *  scout's trace of 31 nights: 35 such men with 3+ games here, 18.2 projected, 28.0 played). R25 (fewGames) never reads him; a man with a start keeps his usual as a starter. Returns Map id ->
 *  minutes, its `from` Map id -> the words of where the figure came from; a man with neither figure gets none (today's figure stands). Pure. */
export function noStartFive(profile, { healthy, five, pos = null }) {
  const out = new Map(),
    from = new Map(),
    curveAt = placeCurve(profile, healthy, five);
  for (const id of healthy) {
    if (!five.has(id) || starterUsual(profile, id) !== null) continue;
    const lv = starterLevel(profile, id, pos, curveAt);
    if (!lv) continue;
    out.set(id, lv.v);
    from.set(id, lv.from);
  }
  return Object.assign(out, { from });
}
export const noStartWords = (v, from = "this team's starter level for his place in the five") =>
  `no starts here: ${from} (${v.toFixed(1)})`;
export const pullWords = (p, e) =>
  `${p.to - p.from >= 0 ? "+" : ""}${(p.to - p.from).toFixed(1)} toward his expected minutes by game closeness (${e.toFixed(1)}) on a full-strength night`; // close-minutes.js closePull (G62)

export const fewWords = (f) =>
  `${f.n ? `${f.n} game${f.n === 1 ? "" : "s"}${f.elsewhere ? ` this season (${f.elsewhere} for another team, Adam 1:17 PM 12-05)` : ""} counted against` : f.carried ? `no games here (his games are for ${f.carried}), so in the five` : "no games here, so"} ${f.from} (${f.prior.toFixed(1)}), half weight at ${FEW_K} games (R25)`;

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
// firm: R23's over-240 rule, the starters held and the bench giving first (predictor-alloc.js benchFirst).
export const fitWith = (items, profile, cfg, five, capOf, ctx, firm = null) =>
  cfg
    ? allocate(items, profile, cfg, five, capOf, cfg.rise ? ctx : null, firm)
    : { fit: fitTo(items, capOf, TEAM_MIN, firm), deep: new Set(), size: items.length, pot: 0, rose: new Map() };

/** A starter's usual minutes (Adam 4:20-4:23 PM 12-04, "give starters starter minutes"): the mean of all his starts this season at regulation scale, weighted by recency (decayMean, Adam 7:03 PM
 *  12-14: a ramp's early starts fade, each start back ROLE_DECAY of the next); a traded or signed man's starts for both teams together, a carried man's included (Adam 1:17 PM 12-05;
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
 *  figures before any Out man's minutes) whom the depth chart does not have out of the rotation (oor); never the deep bench. Pure. */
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
  return (id) => five.has(id) || ((!rot || rot.has(id)) && !oor?.has(id));
}
