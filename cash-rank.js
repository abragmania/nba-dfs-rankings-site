// The cash ranks (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM, question Q78; rebuilt on optimizer share, his answer to question Q90, 10:45 AM 12-08): the night's cash plays ranked against each
// other and the locks, the men a cash lineup can't do without. It ranks players, never projects the cash line, and adjusts no projection. Pure ES module, no clock, no disk: the page runs it on the
// board as it stands at every draw (so news, starters, projection moves, his own overrides and the what-if layer rerank it), and the server runs it once at lock for the morning review
// (server/slate/cash-prelock.js).
//
// THE SCORE (Q90): the app's own Cash optimizer, on the board's projections as shown (his typed numbers and marks in; Questionable and Doubtful men left out, named at the foot), finds every distinct
// lineup within 1% of the best lineup's projected total, at most a cap of them (server/lineup/near-optimal.js; the server runs it in the optimizer's worker: lineup/cash-share-route.js). A man's
// score is the share of those near-optimal lineups he is in; ties by projection. Salary, the cap, the slots and position scarcity are the optimizer's; there is no bust risk, no starter or bench
// points and no blend (the bust-risk score of 12-07 and the tiers built on it are gone, Adam's word 10:45 AM 12-08).
// THE LOCK (pickLocks at LOCK_SHARE; Adam 2:11 PM 12-08, issue C-6): a starter tonight (role_tonight "starter") with no minutes limit who is in 90% or more of the near-optimal lineups; at most
// LOCK_MAX, the highest projections first. The record at lock also keeps, for the report only, the men in EVERY one of them (EVERY_SHARE, the rule before C-6), under the same starter and limit rule and cap.
import { isNum, outFor } from "./figures.js";

export const MIN_MINUTES = 15; // a man projected under this is not a cash play unless the near-optimal lineups use him; the rest are named at the foot (G62)
export const LOCK_MAX = 4; // Adam 10:45 AM 12-08: at most 4 locks, the highest projections when more qualify
export const LOCK_SHARE = 0.9; // the live lock rule: in 90% or more of the near-optimal lineups (Adam 2:11 PM 12-08, issue C-6; was every one)
export const EVERY_SHARE = 1; // the report-only lock version: in every near-optimal lineup (the rule before issue C-6), so the morning review still sees who was in all of them
/** The note at the view's foot that says what a Lock is. */
export const LOCK_WORDS = `Lock: a starter with no minutes limit who is in 90% or more of tonight's near-optimal lineups; at most ${LOCK_MAX}, the highest projections first.`;
export const NO_LOCK_WORDS = "No locks tonight: no starter without a minutes limit is in 90% or more of tonight's near-optimal lineups.";

/** His injury word is Questionable or Doubtful: left out of the ranks and of the near-optimal lineups (61% busts on 22 filed cash nights). */
export const isQD = (word) => /^(q|questionable|d|doubtful|gtd|game[- ]time)/i.test(String(word ?? "").trim());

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

/** The men the near-optimal lineups leave out on top of the optimizer's own Out and unknown: the Questionable and Doubtful (leftWhy), sorted dk ids. Pure. */
export function leaveOut(players, { injOf = () => null } = {}) {
  return (players ?? []).filter((p) => { const w = leftWhy(p, injOf(String(p.dk_id))); return w?.why === "Questionable" || w?.why === "Doubtful"; }).map((p) => String(p.dk_id)).sort();
}

/** How many of the n near-optimal lineups a man must be in to meet `share` (issue C-6: 9 of 10 at 90%; every one at EVERY_SHARE). Pure. */
export const lockNeed = (n, share = LOCK_SHARE) => (share >= 1 ? n : Math.ceil(share * n - 1e-9));

/** A man the lock rule can take: a starter tonight with no minutes limit. Pure. */
export const lockable = (p) => p?.role_tonight === "starter" && !p?.ours?.mr;

/**
 * The locks (Adam 10:45 AM 12-08; 90% by issue C-6, 2:11 PM 12-08): rows ({ p, k }: k the near-optimal lineups he is in) that are lockable and in at least `share` of the n lineups (LOCK_SHARE
 * the live rule, EVERY_SHARE every one), at most LOCK_MAX, the highest projections first (ties: dk id). Returns { ids (the locks, best projection first), qualified (how many met the rule before
 * the cap) }. n 0: none. Pure.
 */
export function pickLocks(rows, n, share = LOCK_SHARE) {
  if (!(Number.isInteger(n) && n > 0)) return { ids: [], qualified: 0 };
  const need = lockNeed(n, share);
  const ok = rows.filter((r) => lockable(r.p) && r.k >= need).sort((a, b) => b.p.projection - a.p.projection || String(a.p.dk_id).localeCompare(String(b.p.dk_id)));
  return { ids: ok.slice(0, LOCK_MAX).map((r) => String(r.p.dk_id)), qualified: ok.length };
}

/** "in 37 of 48 near-optimal lineups": a card's corner line. Pure. */
export const shareWords = (k, n) => `in ${k} of ${n} near-optimal lineup${n === 1 ? "" : "s"}`;
/** The share as the card's big figure: "77%". Pure. */
export const sharePct = (score) => (isNum(score) ? `${Math.round(score * 100)}%` : "—");

/** The near-optimal answer as the ranks keep it (null when none has come yet). Pure. */
const nearSummary = (near) => (near ? { n: near.lineups ?? 0, best: near.best ?? null, floor: near.floor ?? null, pct: near.pct ?? null, games: near.games ?? null, bands: near.bands ?? null, cap: near.cap ?? null, capped: near.capped === true, proven: near.proven !== false, error: near.error ?? null, pool: near.pool ?? null, skipped: near.skipped ?? null } : null);

/**
 * The ranks: { rows: [{ p, rank, k, score (k / n, the share), seats ([PG, SG, SF, PF, C]: the lineups he sits at each, near.seats; null with none), parts: { role, limit }, lock (the live rule), lockEvery (report only) }] best first, left: [{ id, name, team, why, src }] (named at the foot), under (how many men under
 * MIN_MINUTES), unknownPlay, underMen, unknownMen, outMen (each of those men named: [{ id, name, team, minutes? }], the under-15 men by our minutes, highest first; G62), near (nearSummary: the
 * lineups' count, the best total, the bar, the cap; null before the first answer), locks: { all (the live locks: pickLocks at LOCK_SHARE, 90%+), every (report only: pickLocks at every lineup) } }. A man under MIN_MINUTES whom the near-optimal
 * lineups use is ranked. Every board man is in exactly one of rows, left, underMen, unknownMen and outMen. players: the board's rows (with the what-if layer laid on when it is on); injOf(id) ->
 * word; near: the near-optimal answer for these players (lineup/near-optimal.js nearOptimal: { lineups, counts, best, floor, pct, cap, capped, proven, error }), or null. Pure.
 */
export function cashRanks(players, { injOf = () => null, near = null } = {}) {
  const left = [], pool = [], underMen = [], unknownMen = [], outMen = [], counts = near?.counts ?? {};
  for (const p of players ?? []) {
    const w = leftWhy(p, injOf(String(p.dk_id))), who = { id: String(p.dk_id), name: p.name, team: p.team };
    if (w?.skip) { outMen.push(who); continue; }
    if (w?.unknown) { unknownMen.push(who); continue; }
    if (w?.under && !(counts[String(p.dk_id)] > 0)) { underMen.push({ ...who, minutes: isNum(p.minutes) ? p.minutes : null }); continue; }
    if (w && !w.under) { left.push({ ...who, why: w.why, src: w.src }); continue; }
    pool.push(p);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  underMen.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1) || byName(a, b)); unknownMen.sort(byName); outMen.sort(byName);
  const n = near && !near.error ? near.lineups ?? 0 : 0;
  const rows = pool.map((p) => { const k = counts[String(p.dk_id)] ?? 0; return { p, k, score: near ? (n > 0 ? k / n : 0) : null, seats: near?.seats?.[String(p.dk_id)] ?? null, parts: { role: p.role_tonight === "starter" ? "starter" : "bench", limit: Boolean(p.ours?.mr) } }; })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.p.projection - a.p.projection || String(a.p.dk_id).localeCompare(String(b.p.dk_id)));
  // issue C-6 (Adam 2:11 PM 12-08): the live locks at LOCK_SHARE (90%); the every-lineup version is kept for the report only
  const all = pickLocks(rows, n, LOCK_SHARE), every = pickLocks(rows, n, EVERY_SHARE), isLock = new Set(all.ids), isEvery = new Set(every.ids);
  rows.forEach((r, i) => { r.rank = i + 1; r.lock = isLock.has(String(r.p.dk_id)); r.lockEvery = isEvery.has(String(r.p.dk_id)); });
  return { rows, left: left.sort((a, b) => a.why.localeCompare(b.why) || a.name.localeCompare(b.name)), under: underMen.length, unknownPlay: unknownMen.length, underMen, unknownMen, outMen,
    near: nearSummary(near), locks: { all, every } };
}

/** The DraftKings positions a chip takes (G: PG or SG, F: SF or PF, UTIL or ALL: everyone), by his own eligibility. Pure. */
export const inPos = (p, tab) => !tab || tab === "ALL" || tab === "UTIL" || (Array.isArray(p.positions) && (p.positions.includes(tab) || (tab === "G" && p.positions.some((x) => x === "PG" || x === "SG")) || (tab === "F" && p.positions.some((x) => x === "SF" || x === "PF"))));
