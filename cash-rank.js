// The cash ranks (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM, question Q78; the measured weights, 3:37-3:41 PM 12-07): the night's cash plays ranked against each other and the locks, the men a
// cash lineup can't do without. It ranks players, never lineups, and never projects the cash line. Pure ES module, no clock, no disk: the page runs it on the board as it stands at every draw (so
// news, starters, projection moves, his own overrides and the what-if layer rerank it at once), and the server runs it once at lock for the morning review (server/slate/cash-prelock.js). Every
// figure is the board row's own (G96: the weights below are Adam's order of 3:37-3:41 PM 12-07, from the scout's measure).
//
// THE SCORE (cashScore): his value (projection per $1,000, the board's) times (1 - RISK_PULL x his bust risk). Bust = under 75% of his projection. Measured by the scout on 26,391 player-games of
// 2025-26 and 2026-27, the cash-relevant men projected 25+ DK points (n 10,036; session scratchpad scout-floor/floor.mjs, 12-07): 25% overall, a starter 2 points under, not a starter 15 points over.
// Steadiness of minutes is out (about 1 point among cash-relevant men, 23.8/24.1/25.9% by thirds, and tangled with starting); a minutes limit adds no points (it cannot be measured from box scores;
// its note stays). Questionable and Doubtful men are left out (61% busts on 22 filed cash nights), named at the foot. RISK_PULL 0.5: each point of bust risk costs half a percent of his value, so a
// starter (23%, -12%) beats a non-starter (40%, -20%) unless the latter's value is about 10% higher: the point of projection Adam gives up for a higher floor (12:42 PM).
// THE TIERS (tierBreaks; Adam 3:37-3:41 PM, the lead's fix 12-07: a median step is near zero when values tie, so the step is the MEAN): down a list, a drop from one man to the next larger than
// twice that list's mean step starts a new tier, labelled with the drop as a percent of the man above. The overall list's mean step is (#1 - #20) / 19; a column's is over its top 10.
// THE LOCK (lockInputs, lockOf): every man above the overall list's FIRST tier break, when that break comes at or before the 4th spot (Adam 3:56 PM 12-07: 3-4 locks at most), who starts and has
// no minutes limit; a bench man or a limited man above it stays in the top tier but is not a lock. A first break after the 4th spot: no locks that night, said at the foot.
import { isNum, outFor } from "./figures.js";

export const BASE_RISK = 0.25;
export const RISK = Object.freeze({ starter: -0.02, bench: 0.15 });
export const RISK_PULL = 0.5;
export const MIN_MINUTES = 15; // a man projected under this is not a cash play; counted at the foot (G62)
export const LOCK_BAR_RANK = 4; // the first break must come at or before this spot for any lock: 0 to 4 locks a night (Adam 3:56 PM 12-07, "3-4 locks at most")
export const GAP_TOP = 20; // the overall list's mean step is read over its top 20
export const COLUMN_GAP_TOP = 10; // a column's over its top 10
export const GAP_TIMES = 2;
/** The note at the view's foot that says what a Lock is (Adam's brief: the definition in a code comment and in one line at the foot). */
export const LOCK_WORDS = `Lock: a starter with no minutes limit above the first real drop in the overall list (a drop more than twice the mean step of the top ${GAP_TOP}), when that drop comes in the top ${LOCK_BAR_RANK}.`;
export const NO_LOCK_WORDS = `No clear locks tonight: no real drop in the top ${LOCK_BAR_RANK}.`;

/** His injury word is Questionable or Doubtful: left out of the ranks (61% busts). */
export const isQD = (word) => /^(q|questionable|d|doubtful|gtd|game[- ]time)/i.test(String(word ?? "").trim());

/** His risk: { role, limit (his minutes limit: a note only, no points), risk } (bust risk, BASE_RISK plus his role's points, clamped 10-60%). Pure. */
export function riskOf(p) {
  const role = p.role_tonight === "starter" ? "starter" : "bench";
  return { role, limit: Boolean(p.ours?.mr), risk: Math.min(0.6, Math.max(0.1, BASE_RISK + RISK[role])) };
}

/** The cash score: value x (1 - RISK_PULL x risk). Pure. */
export const cashScore = (value, risk) => value * (1 - RISK_PULL * risk);
/** How his score was built, for the card's corner: "5.40 value · −12% starter risk" (the percent is RISK_PULL x risk). Pure. */
export const builtWords = (value, parts) => `${value.toFixed(2)} value · −${Math.round(RISK_PULL * parts.risk * 100)}% ${parts.role} risk`;

/** A list's mean step over its first `top` (best first): (first - last of them) / (count - 1), null under two. Ties cannot shrink it. Pure. */
export function meanStep(scores, top) {
  const n = Math.min(top, scores.length);
  return n >= 2 ? (scores[0] - scores[n - 1]) / (n - 1) : null;
}

/**
 * The tier breaks down a list of scores in the order shown: [{ at (the index that starts a new tier), drop (relative to the man above, 0.18 for −18%), gap (the drop in points) }], a drop counting
 * when it is larger than GAP_TIMES x step. A rise (a lock above a better-scoring man in a column) never breaks. step: the list's mean step. Pure.
 */
export function tierBreaks(scores, step) {
  if (step === null || !(step > 0)) return [];
  const out = [];
  for (let i = 1; i < scores.length; i++) { const d = scores[i - 1] - scores[i]; if (d > GAP_TIMES * step && scores[i - 1] > 0) out.push({ at: i, drop: d / scores[i - 1], gap: d }); }
  return out;
}

/** The lock rule's inputs over the ranked scores (best first): { step (the top 20's mean step), first (the first tier break or null), clear (it comes at or before the 4th spot, Adam 3:56 PM 12-07), above (how many men above it, 0 when not clear) }. Pure. */
export function lockInputs(scores) {
  const step = meanStep(scores, GAP_TOP), first = tierBreaks(scores, step)[0] ?? null, clear = Boolean(first) && first.at <= LOCK_BAR_RANK;
  return { step, first, clear, above: clear ? first.at : 0 };
}
/** A Lock (LOCK_WORDS): above a clear first break (index i in the ranked list), a starter, no minutes limit. Pure. */
export const lockOf = (r, i, li) => li.clear && i < li.above && r.parts.role === "starter" && !r.parts.limit;
/** "−18%": a tier break's label. Pure. */
export const dropWords = (b) => `−${Math.round(b.drop * 100)}%`;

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
 * The ranks: { rows: [{ p, rank, score, risk, parts, lock, tier }] best first, left: [{ id, name, team, why, src }] (named at the foot), under (how many men under MIN_MINUTES), unknownPlay (how many
 * men whose playing is not known), underMen, unknownMen, outMen (each of those men named: [{ id, name, team, minutes? }], the under-15 men by our minutes, highest first; G62: on 12-07 five men TwoGun
 * had at 15+ minutes were under 15 by ours and only counted, so the record and the foot named nobody), lock: lockInputs' answer, breaks: the overall list's tier breaks, topNotLocks: the men above a
 * clear first break who are not locks (a bench man or a limited man) }. Every board man is in exactly one of rows, left, underMen, unknownMen and outMen. Each row's tier counts from 1 down the
 * overall list. players: the board's rows (with the what-if layer laid on when it is on); injOf(id) -> word. Pure.
 */
export function cashRanks(players, { injOf = () => null } = {}) {
  const left = [], pool = [], underMen = [], unknownMen = [], outMen = [];
  for (const p of players ?? []) {
    const w = leftWhy(p, injOf(String(p.dk_id))), who = { id: String(p.dk_id), name: p.name, team: p.team };
    if (w?.skip) { outMen.push(who); continue; }
    if (w?.unknown) { unknownMen.push(who); continue; }
    if (w?.under) { underMen.push({ ...who, minutes: isNum(p.minutes) ? p.minutes : null }); continue; }
    if (w) { left.push({ ...who, why: w.why, src: w.src }); continue; }
    pool.push(p);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  underMen.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1) || byName(a, b)); unknownMen.sort(byName); outMen.sort(byName);
  const under = underMen.length, unknownPlay = unknownMen.length;
  const scored = pool.map((p) => { const parts = riskOf(p); return { p, parts, risk: parts.risk, score: cashScore(p.value, parts.risk) }; })
    .sort((a, b) => b.score - a.score || b.p.projection - a.p.projection || String(a.p.dk_id).localeCompare(String(b.p.dk_id)));
  const scores = scored.map((r) => r.score), lock = lockInputs(scores), breaks = tierBreaks(scores, lock.step), starts = new Set(breaks.map((b) => b.at));
  let tier = 1;
  scored.forEach((r, i) => { if (starts.has(i)) tier++; r.rank = i + 1; r.tier = tier; r.lock = lockOf(r, i, lock); }); // in score order: the locks are the starters of the top tier, so the numbers run down the page
  return { rows: scored, left: left.sort((a, b) => a.why.localeCompare(b.why) || a.name.localeCompare(b.name)), under, unknownPlay, underMen, unknownMen, outMen, lock, breaks, topNotLocks: scored.filter((r, i) => lock.clear && i < lock.above && !r.lock) };
}

/** The DraftKings positions a chip takes (G: PG or SG, F: SF or PF, UTIL or ALL: everyone), by his own eligibility. Pure. */
export const inPos = (p, tab) => !tab || tab === "ALL" || tab === "UTIL" || (Array.isArray(p.positions) && (p.positions.includes(tab) || (tab === "G" && p.positions.some((x) => x === "PG" || x === "SG")) || (tab === "F" && p.positions.some((x) => x === "SF" || x === "PF"))));
