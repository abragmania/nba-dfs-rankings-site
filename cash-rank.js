// The cash ranks (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM, question Q78): the night's cash plays ranked against each other and the locks, the men a cash lineup can't do without. It ranks
// players, never lineups, and never projects the cash line. Pure ES module, no clock, no disk: the page runs it on the board as it stands at every draw (so news, starters, projection moves, his own
// overrides and the what-if layer rerank it at once), and the server runs it once at lock for the morning review (server/slate/cash-prelock.js). Nothing here is a new model input: every figure is
// the board row's or the Console inputs' own (G96: the weights below are new; Adam's go of 2:02 PM covers this first version, and each weight is reported to him).
//
// THE SCORE (cashScore): his value (projection per $1,000, the board's) times (1 - RISK_PULL x his bust risk). Bust = under 75% of his own lock projection; measured on 22 filed cash nights (12-07):
// 26% overall, Questionable or Doubtful 61% (they are left out here, named at the foot), not a starter 37%, a starter 24%, the steadiest third of minutes over his last 10 games 20%; no measurable
// effect from a questionable teammate, the spread, the total, three-point share, foul rate or a new role (so none of those enter). His risk is 26% moved by each measured gap: a starter -2 points, not
// a starter +11, the steadiest third -6, the least steady third +6 (the measurement gave only the steadiest third; the other two thirds average 29%, split evenly: an estimate), no steadiness on
// record (under STEADY_MIN_GAMES of the team's last 10) as the least steady third, and his own minutes limit +10 (an estimate: a hard cap on his minutes, not measured). RISK_PULL 0.5: each point of
// bust risk costs half a percent of his value, so a starter in the steadiest third (18%) beats a non-starter in the least steady third (43%) unless the latter's value is 16% higher; that is the
// trade Adam asked for, a point or a percent of projection given up for a higher floor (12:42 PM). Ranked safest-first among each position's top three by value, the measurement gave 23% busts
// against 30% on value alone; this score carries that weight across the whole night.
// THE LOCK (lockOf): secure minutes (he starts, no minutes limit, his steadiness on record and not in the least steady third) and a cash score at least LOCK_MARGIN (10%) above the night's
// LOCK_BAR_RANK-th best (8th: a full lineup's worth), so a lock stands clear of the men a lineup could take instead.
import { isNum, outFor } from "./figures.js";
import { recentOf } from "./minutes-plan.js";

export const BASE_RISK = 0.26;
export const RISK = Object.freeze({ starter: -0.02, bench: 0.11, steadiest: -0.06, middle: 0, least: 0.06, unknown: 0.06, limit: 0.1 });
export const RISK_PULL = 0.5;
export const MIN_MINUTES = 15; // a man projected under this is not a cash play; counted at the foot (G62)
export const STEADY_MIN_GAMES = 5;
export const LOCK_MARGIN = 0.1;
export const LOCK_BAR_RANK = 8;
/** The note at the view's foot that says what a Lock is (Adam's brief: the definition in a code comment and in one line at the foot). */
export const LOCK_WORDS = `Lock: starts, no minutes limit, steady minutes over his last 10 games, and a cash score at least ${Math.round(LOCK_MARGIN * 100)}% above the night's ${LOCK_BAR_RANK}th best.`;

/** His injury word is Questionable or Doubtful: left out of the ranks (61% busts). */
export const isQD = (word) => /^(q|questionable|d|doubtful|gtd|game[- ]time)/i.test(String(word ?? "").trim());

const sd = (xs) => { const m = xs.reduce((s, x) => s + x, 0) / xs.length; return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length); };
/**
 * Each man's minutes over the team's last 10 games, from the Console inputs (tier.men[id].rows, overtime-scaled, games he played; tiers.js recentOf: on or after the team's 10th-last game's date):
 * Map id -> { sd, n }. A man with no rows is absent. inputs: GET /console's inputs, or null. Pure.
 */
export function steadinessOf(inputs) {
  const out = new Map();
  for (const t of Object.values(inputs?.teams ?? {})) {
    const tier = t?.tier;
    if (!tier || tier.missing) continue;
    for (const [id, m] of Object.entries(tier.men ?? {})) {
      const rows = (m?.matched ? m.rows ?? [] : []).map(([min, , date]) => ({ min, date })).filter((r) => isNum(r.min));
      const rec = recentOf(rows, tier.since), mins = tier.since ? rows.filter((r) => r.date >= tier.since).map((r) => r.min) : []; // the same games recentOf counts
      if (mins.length) out.set(String(id), { sd: sd(mins), n: rec.n });
    }
  }
  return out;
}

/** The night's thirds of steadiness over the ranked men: { lo, hi } cut points of minutes SD (at or under lo: steadiest; over hi: least steady). Pure. */
export function thirdsOf(sds) {
  const v = [...sds].sort((a, b) => a - b);
  if (!v.length) return { lo: -Infinity, hi: Infinity };
  return { lo: v[Math.floor((v.length - 1) / 3)], hi: v[Math.floor(((v.length - 1) * 2) / 3)] };
}

/** His risk parts and total: { role, steady, limit, risk } (bust-risk points, BASE_RISK plus each part). st: steadinessOf's entry or undefined; cut: thirdsOf's. Pure. */
export function riskOf(p, st, cut) {
  const role = p.role_tonight === "starter" ? "starter" : "bench";
  const steady = !st || st.n < STEADY_MIN_GAMES ? "unknown" : st.sd <= cut.lo ? "steadiest" : st.sd > cut.hi ? "least" : "middle";
  const limit = Boolean(p.ours?.mr);
  const risk = Math.min(0.6, Math.max(0.1, BASE_RISK + RISK[role] + RISK[steady] + (limit ? RISK.limit : 0)));
  return { role, steady, limit, risk };
}

/** The cash score: value x (1 - RISK_PULL x risk). Pure. */
export const cashScore = (value, risk) => value * (1 - RISK_PULL * risk);

/**
 * Why a man on the board is not ranked, or null when he is ranked: { skip } (Out: not a cash play and not a drop, the Player list's Out view holds him), { unknown } (whether he plays is not known:
 * counted, G62), { why, src, named } or { under }. injWord: his injury word as the Player list's badge shows it (Monster news); p.nba_status: the NBA report's Questionable (code review 12-07, R1). Pure.
 */
export function leftWhy(p, injWord) {
  if (outFor(p, { engine: true })) return { skip: true };
  if (p.play_unknown === true) return { unknown: true };
  if (isQD(injWord)) return { why: /^d/i.test(String(injWord).trim()) ? "Doubtful" : "Questionable", src: "news", named: true };
  if (p.nba_status === "Questionable") return { why: "Questionable", src: "NBA report", named: true };
  const missing = [!isNum(p.projection) && "projection", !Number.isInteger(p.salary) && "salary", isNum(p.projection) && Number.isInteger(p.salary) && !isNum(p.value) && "value"].filter(Boolean);
  if (missing.length) return { why: "a figure missing", src: `no ${missing.join(", no ")}`, named: true }; // R2: which field is missing, named
  if (!isNum(p.minutes) || p.minutes < MIN_MINUTES) return { under: true };
  return null;
}

/**
 * The ranks: { rows: [{ p, rank, score, risk, parts, lock }] in the order shown (the locks first, so the numbers run 1, 2, 3 down the page: visual QA 12-07, V7), left: [{ id, name, team, why, src }]
 * (named at the foot), under (men under MIN_MINUTES), unknownPlay (men whose playing is not known), steadyUnknown (ranked men scored with steadiness unknown), bar (the lock bar's score or null) }.
 * players: the board's rows (with the what-if layer laid on when it is on); inputs: the Console inputs (steadiness), or null (every man then "unknown": said by the caller); injOf(id) -> word. Pure.
 */
export function cashRanks(players, { inputs = null, injOf = () => null } = {}) {
  const st = steadinessOf(inputs), left = [], pool = [];
  let under = 0, unknownPlay = 0;
  for (const p of players ?? []) {
    const w = leftWhy(p, injOf(String(p.dk_id)));
    if (w?.skip) continue;
    if (w?.unknown) { unknownPlay++; continue; }
    if (w?.under) { under++; continue; }
    if (w) { left.push({ id: String(p.dk_id), name: p.name, team: p.team, why: w.why, src: w.src }); continue; }
    pool.push(p);
  }
  const cut = thirdsOf(pool.map((p) => st.get(String(p.dk_id))).filter((x) => x && x.n >= STEADY_MIN_GAMES).map((x) => x.sd));
  const scored = pool.map((p) => { const parts = riskOf(p, st.get(String(p.dk_id)), cut); return { p, parts, risk: parts.risk, score: cashScore(p.value, parts.risk) }; })
    .sort((a, b) => b.score - a.score || b.p.projection - a.p.projection || String(a.p.dk_id).localeCompare(String(b.p.dk_id)));
  const bar = scored.length >= LOCK_BAR_RANK ? scored[LOCK_BAR_RANK - 1].score : null;
  scored.forEach((r) => { r.lock = lockOf(r, bar); });
  const rows = [...scored.filter((r) => r.lock), ...scored.filter((r) => !r.lock)];
  rows.forEach((r, i) => { r.rank = i + 1; });
  return { rows, left: left.sort((a, b) => a.why.localeCompare(b.why) || a.name.localeCompare(b.name)), under, unknownPlay, steadyUnknown: rows.filter((r) => r.parts.steady === "unknown").length, bar };
}

/** A Lock (LOCK_WORDS): secure minutes and a score clear of the bar. Pure. */
export const lockOf = (r, bar) => bar !== null && r.parts.role === "starter" && !r.parts.limit && (r.parts.steady === "steadiest" || r.parts.steady === "middle") && r.score >= bar * (1 + LOCK_MARGIN);

/** The DraftKings positions a chip takes (G: PG or SG, F: SF or PF, UTIL or ALL: everyone), by his own eligibility. Pure. */
export const inPos = (p, tab) => !tab || tab === "ALL" || tab === "UTIL" || (Array.isArray(p.positions) && (p.positions.includes(tab) || (tab === "G" && p.positions.some((x) => x === "PG" || x === "SG")) || (tab === "F" && p.positions.some((x) => x === "SF" || x === "PF"))));
