// The cash ranks (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM, question Q78; rebuilt on optimizer share, his answer to question Q90, 10:45 AM 12-08): the night's cash plays ranked against each
// other and the locks, the men a cash lineup can't do without. It ranks players, never projects the cash line, and adjusts no projection. Pure ES module, no clock, no disk: the page runs it on the
// board as it stands at every draw (so news, starters, projection moves, his own overrides and the what-if layer rerank it), and the server runs it once at lock for the morning review
// (server/slate/cash-prelock.js).
//
// QUESTIONABLE MEN (Adam 1:12 PM 12-16, question C-13): ranked like anyone else, in the near-optimal lineups and scored the same, each row carrying the fact so his card shows a Q; never a lock,
// because a lock is a man a lineup can't do without and he may not play. They were left out from 12-07 until a 45% owned man was missing from the list on 12-15 only for his tag. Doubtful men stay
// left out and named at the foot.
// THE SCORE (Q90): the app's own Cash optimizer, on the board's projections as shown (his typed numbers and marks in; Doubtful men left out, named at the foot), finds every distinct
// lineup within 1% of the best lineup's projected total, at most a cap of them (server/lineup/near-optimal.js; the server runs it in the optimizer's worker: lineup/cash-share-route.js). A man's
// score is the share of those near-optimal lineups he is in; ties by projection. Salary, the cap, the slots and position scarcity are the optimizer's; there is no bust risk, no starter or bench
// points and no blend (the bust-risk score of 12-07 and the tiers built on it are gone, Adam's word 10:45 AM 12-08).
// THE LOCK under the new score (pickScoreLocks; Adam 9:22-9:24 AM 12-11, question C-11: locks follow the new order): a starter tonight with no minutes limit whose new score is the best at one
// of PG, SG, SF, PF and C (the men who can play there) by LOCK_GAP or more points over the next man there; at most LOCK_MAX, the highest scores first. Under "share" and "compare" the lock is the
// share's (pickLocks at LOCK_SHARE; Adam 2:11 PM 12-08, issue C-6): a starter tonight (role_tonight "starter") with no minutes limit who is in 90% or more of the near-optimal lineups; at most
// LOCK_MAX, the highest projections first. The record at lock also keeps, for the report only, the men in EVERY one of them (EVERY_SHARE, the rule before C-6), under the same starter and limit rule and cap.
import { isNum, outFor } from "./figures.js";
import { CASH_SCORE, CASH_SCORE_MODES, cashScores } from "./cash-score.js";
import { qOdds } from "./q-odds.js";

export const MIN_MINUTES = 15; // a man projected under this is not a cash play unless the near-optimal lineups use him; the rest are named at the foot (G62)
export const LOCK_MAX = 4; // Adam 10:45 AM 12-08: at most 4 locks, the highest projections when more qualify
export const LOCK_SHARE = 0.9; // the share's lock rule: in 90% or more of the near-optimal lineups (Adam 2:11 PM 12-08, issue C-6; was every one)
export const EVERY_SHARE = 1; // the report-only lock version: in every near-optimal lineup (the rule before issue C-6), so the morning review still sees who was in all of them
// question C-11 (12-11): on youdacao's 15 cash nights a 4-point lead gave 22 locks (1.5 a night, none on 2 nights), 14 of them played by him (64%; the new score's top 4 overall: 57%); 3 points gave
// 27 locks, 52% played; 5 points 21 locks, 67% (the builder's report of 12-11)
export const LOCK_GAP = 4;
/** The note at the view's foot that says what a Lock is, by the lock rule in use: the share's (LOCK_WORDS) or the new score's (SCORE_LOCK_WORDS). */
export const LOCK_WORDS = `Lock: a starter with no minutes limit who is in 90% or more of tonight's near-optimal lineups; at most ${LOCK_MAX}, the highest projections first. A Questionable man is never a lock.`;
export const SCORE_LOCK_WORDS = `Lock: a starter with no minutes limit whose new score is the best at one of his positions (PG, SG, SF, PF or C) by ${LOCK_GAP} or more points over the next man there; at most ${LOCK_MAX}, the highest scores first. A Questionable man is never a lock.`;
/** The lock rule a cash score setting uses: "score" under "new" (question C-11), else "share". Pure. */
export const lockRuleOf = (mode) => (mode === "new" ? "score" : "share");
/** The lock's words for a setting. Pure. */
export const lockWords = (mode) => (lockRuleOf(mode) === "score" ? SCORE_LOCK_WORDS : LOCK_WORDS);

/** His injury word is Questionable or Doubtful: the Constellation tab's team strip names both. The ranks tell the two apart (isDoubtful, questionOf). */
export const isQD = (word) => /^(q|questionable|d|doubtful|gtd|game[- ]time)/i.test(String(word ?? "").trim());
/** His injury word is Doubtful: the one word that leaves a man out of the ranks and of the near-optimal lineups. */
const isDoubtful = (word) => isQD(word) && /^d/i.test(String(word).trim());

/**
 * A man's Questionable tag, or null: { word: "Questionable", src: "news" (his injury word as the badge shows it: Questionable, Q, GTD, game-time) or "NBA report" (p.nba_status) }. One tag when both
 * say it, the news's. A Doubtful news word is the worse one and wins, so he has no Questionable tag. Pure.
 */
export function questionOf(p, injWord) {
  if (isDoubtful(injWord)) return null;
  if (isQD(injWord)) return { word: "Questionable", src: "news" };
  return p?.nba_status === "Questionable" ? { word: "Questionable", src: "NBA report" } : null;
}

/**
 * The same tag with what the ranks say of it: { question, settled }. question: questionOf's answer with `odds` (q-odds.js qOdds: how often men tagged like this play; shown only, never in a score),
 * or null. settled: the source ("news" or "NBA report") of a tag a confirmed start has ended, so his card drops that source's Q too; null with none. note: the news card's words, the reason when
 * the report gives none; nowMs: the time the odds are read at (none asked for without it). Pure.
 */
export function questionNow(p, injWord, { settled = false, note = null, nowMs = null } = {}) {
  const tag = questionOf(p, injWord);
  if (!tag || settled) return { question: null, settled: tag?.src ?? null };
  if (!isNum(nowMs)) return { question: tag, settled: null };
  const odds = qOdds(
    { facts: p.q_facts ?? null, b2b: p.rest_b2b2nd ?? null, reason: p.nba_reason ?? (tag.src === "news" ? note : null) },
    nowMs,
  );
  return { question: { ...tag, odds }, settled: null };
}

/**
 * Why a man on the board is not ranked, or null when he is ranked: { skip } (Out: not a cash play and not a drop, the Player list's Out view holds him), { unknown } (whether he plays is not known:
 * counted, G62), { why, src, named } or { under }. injWord: his injury word as the Player list's badge shows it (Monster news). A Questionable man is judged like anyone else (questionOf). Pure.
 */
export function leftWhy(p, injWord) {
  if (outFor(p, { engine: true })) return { skip: true };
  if (p.play_unknown === true) return { unknown: true };
  if (isDoubtful(injWord)) return { why: "Doubtful", src: "news", named: true };
  const missing = [
    !isNum(p.projection) && "projection",
    !Number.isInteger(p.salary) && "salary",
    isNum(p.projection) && Number.isInteger(p.salary) && !isNum(p.value) && "value",
  ].filter(Boolean);
  if (missing.length) return { why: "a figure missing", src: `no ${missing.join(", no ")}`, named: true }; // R2: which field is missing, named
  if (!isNum(p.minutes) || p.minutes < MIN_MINUTES) return { under: true };
  return null;
}

/** The men the near-optimal lineups leave out on top of the optimizer's own Out and unknown: the Doubtful (leftWhy), sorted dk ids. Questionable men are in the search. Pure. */
export function leaveOut(players, { injOf = () => null } = {}) {
  return (players ?? [])
    .filter((p) => leftWhy(p, injOf(String(p.dk_id)))?.why === "Doubtful")
    .map((p) => String(p.dk_id))
    .sort();
}

/** How many of the n near-optimal lineups a man must be in to meet `share` (issue C-6: 9 of 10 at 90%; every one at EVERY_SHARE). Pure. */
export const lockNeed = (n, share = LOCK_SHARE) => (share >= 1 ? n : Math.ceil(share * n - 1e-9));

/** A man the lock rule can take: a starter tonight with no minutes limit. Pure. */
export const lockable = (p) => p?.role_tonight === "starter" && !p?.ours?.mr;
/** A ranked row a lock can be: a lockable man with no Questionable tag, who may yet sit. Pure. */
const lockableRow = (r) => !r.question && lockable(r.p);

/**
 * The locks (Adam 10:45 AM 12-08; 90% by issue C-6, 2:11 PM 12-08): rows ({ p, k, question }: k the near-optimal lineups he is in) that are lockable and not Questionable and in at least `share` of the n lineups (LOCK_SHARE
 * the live rule, EVERY_SHARE every one), at most LOCK_MAX, the highest projections first (ties: dk id). Returns { ids (the locks, best projection first), qualified (how many met the rule before
 * the cap) }. n 0: none. Pure.
 */
export function pickLocks(rows, n, share = LOCK_SHARE) {
  if (!(Number.isInteger(n) && n > 0)) return { ids: [], qualified: 0 };
  const need = lockNeed(n, share);
  const ok = rows
    .filter((r) => lockableRow(r) && r.k >= need)
    .sort((a, b) => b.p.projection - a.p.projection || String(a.p.dk_id).localeCompare(String(b.p.dk_id)));
  return { ids: ok.slice(0, LOCK_MAX).map((r) => String(r.p.dk_id)), qualified: ok.length };
}

const LEAD_POS = ["PG", "SG", "SF", "PF", "C"];
/**
 * The new score's locks (question C-11, 12-11): at each of PG, SG, SF, PF and C, the ranked man with the best new score among the men who can play there leads it when his score is LOCK_GAP or
 * more over the next man's (two or more scored men there; a tie leads nobody); a leader who is lockable is a lock, at most LOCK_MAX, the highest scores first (ties: dk id). rows: cashRanks' rows
 * with fresh ({ score }). A Questionable man counts as the next man, so a lead over him is real, and as a leader, so nobody under him is promoted; he is never a lock himself.
 * Returns { ids, qualified (lockable leaders before the cap), leaders: [{ id, pos, gap }] (every leader, lockable or not, at his widest lead) }. Pure.
 */
export function pickScoreLocks(rows) {
  const scored = rows
    .filter((r) => isNum(r.fresh?.score))
    .sort((a, b) => b.fresh.score - a.fresh.score || String(a.p.dk_id).localeCompare(String(b.p.dk_id)));
  const lead = new Map();
  for (const pos of LEAD_POS) {
    const at = scored.filter((r) => inPos(r.p, pos));
    if (at.length < 2) continue;
    const id = String(at[0].p.dk_id),
      gap = Math.round((at[0].fresh.score - at[1].fresh.score) * 100) / 100;
    if (gap >= LOCK_GAP && !(lead.get(id)?.gap >= gap)) lead.set(id, { id, pos, gap, r: at[0] });
  }
  const leaders = [...lead.values()].sort((a, b) => b.r.fresh.score - a.r.fresh.score || a.id.localeCompare(b.id)),
    ok = leaders.filter((l) => lockableRow(l.r));
  return {
    ids: ok.slice(0, LOCK_MAX).map((l) => l.id),
    qualified: ok.length,
    leaders: leaders.map(({ id, pos, gap }) => ({ id, pos, gap })),
  };
}

/** "in 37 of 48 near-optimal lineups": a card's corner line. Pure. */
export const shareWords = (k, n) => `in ${k} of ${n} near-optimal lineup${n === 1 ? "" : "s"}`;
/** The share as the card's big figure: "77%". Pure. */
export const sharePct = (score) => (isNum(score) ? `${Math.round(score * 100)}%` : "—");

/** The near-optimal answer as the ranks keep it (null when none has come yet). Pure. */
const nearSummary = (near) =>
  near
    ? {
        n: near.lineups ?? 0,
        best: near.best ?? null,
        floor: near.floor ?? null,
        pct: near.pct ?? null,
        games: near.games ?? null,
        bands: near.bands ?? null,
        cap: near.cap ?? null,
        capped: near.capped === true,
        proven: near.proven !== false,
        error: near.error ?? null,
        pool: near.pool ?? null,
        skipped: near.skipped ?? null,
      }
    : null;

/**
 * The ranks: { rows: [{ p, rank, k, score (k / n, the share), seats ([PG, SG, SF, PF, C]: the lineups he sits at each, near.seats; null with none), parts: { role, limit }, question and settled (questionNow: { word, src, odds }, null when he is not Questionable; settledOf(id): a confirmed start has ended his tag, board-marks.js startSettles), lock (the live rule), lockEvery (report only) }] best first, left: [{ id, name, team, why, src }] (Doubtful or a figure missing, named at the foot), under (how many men under
 * MIN_MINUTES), unknownPlay, underMen, unknownMen, outMen (each of those men named: [{ id, name, team, minutes? }], the under-15 men by our minutes, highest first; G62), near (nearSummary: the
 * lineups' count, the best total, the bar, the cap; null before the first answer), locks: { all (the live locks: pickScoreLocks under "new", with leaders; else pickLocks at LOCK_SHARE, 90%+),
 * every (report only: pickLocks at every lineup), rule ("score" or "share": lockRuleOf) }; a lock under the score rule has lockLead ({ pos, gap }: the position he leads and by how much),
 * mode (the cash score setting the answer named: "share", "new" or "compare"; cash-score.js), scoreRead (null under "share"; else cashScores' counts of which projection each ranked man's
 * new score read) }; under "new" and "compare" each row also has fresh ({ score, parts, from }: cash-score.js) and altRank (his rank in the order not used). A man under MIN_MINUTES whom the near-optimal
 * lineups use is ranked. Every board man is in exactly one of rows, left, underMen, unknownMen and outMen. players: the board's rows (with the what-if layer laid on when it is on); injOf(id) ->
 * word; near: the near-optimal answer for these players (lineup/near-optimal.js nearOptimal: { lineups, counts, best, floor, pct, cap, capped, proven, error }), or null. Pure.
 */
export function cashRanks(
  players,
  { injOf = () => null, noteOf = () => null, settledOf = () => false, nowMs = null, near = null } = {},
) {
  const left = [],
    pool = [],
    underMen = [],
    unknownMen = [],
    outMen = [],
    field = [],
    counts = near?.counts ?? {};
  for (const p of players ?? []) {
    const w = leftWhy(p, injOf(String(p.dk_id))),
      who = { id: String(p.dk_id), name: p.name, team: p.team };
    if (w?.skip) {
      outMen.push(who);
      continue;
    }
    if (w?.unknown) {
      unknownMen.push(who);
      continue;
    }
    if (w?.under && !(counts[String(p.dk_id)] > 0)) {
      underMen.push({ ...who, minutes: isNum(p.minutes) ? p.minutes : null });
      field.push(p);
      continue;
    }
    if (w && !w.under) {
      left.push({ ...who, why: w.why, src: w.src });
      continue;
    }
    pool.push(p);
    field.push(p);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  underMen.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1) || byName(a, b));
  unknownMen.sort(byName);
  outMen.sort(byName);
  const n = near && !near.error ? (near.lineups ?? 0) : 0;
  const tie = (a, b) => b.p.projection - a.p.projection || String(a.p.dk_id).localeCompare(String(b.p.dk_id)),
    byShare = (a, b) => (b.score ?? 0) - (a.score ?? 0) || tie(a, b);
  const rows = pool
    .map((p) => {
      const k = counts[String(p.dk_id)] ?? 0;
      return {
        p,
        k,
        score: near ? (n > 0 ? k / n : 0) : null,
        seats: near?.seats?.[String(p.dk_id)] ?? null,
        parts: { role: p.role_tonight === "starter" ? "starter" : "bench", limit: Boolean(p.ours?.mr) },
        ...questionNow(p, injOf(String(p.dk_id)), {
          settled: settledOf(String(p.dk_id)),
          note: noteOf(String(p.dk_id)),
          nowMs,
        }),
      };
    })
    .sort(byShare);
  // The new cash score (Adam 12-10, board/cash-score.js) by its setting: the server's answer says the mode (lineup/cash-share-route.js cashScoreNow; the public site runs the same route with no
  // override, so CASH_SCORE); an answer with none, or none yet, takes CASH_SCORE. "new" ranks by it; "compare" keeps the share's order; "share" ranks as before. Under "new" and "compare" each row
  // carries it (fresh) and its rank in the other order (altRank), for the cards.
  const mode = CASH_SCORE_MODES.includes(near?.cash_score) ? near.cash_score : CASH_SCORE;
  let scoreRead = null;
  if (mode !== "share") {
    const got = cashScores(
      field,
      rows.map((r) => r.p.dk_id),
      (id) => (near && !near.error && n > 0 ? (counts[id] ?? 0) / n : null),
    );
    for (const r of rows) r.fresh = got.scores.get(String(r.p.dk_id)) ?? { score: null, parts: null, from: null };
    const byNew = (a, b) => (b.fresh.score ?? -Infinity) - (a.fresh.score ?? -Infinity) || tie(a, b);
    const other = [...rows].sort(mode === "new" ? byShare : byNew),
      at = new Map(other.map((r, i) => [r, i + 1]));
    if (mode === "new") rows.sort(byNew);
    for (const r of rows) r.altRank = at.get(r);
    scoreRead = got.counts;
  }
  // the live locks: under "new" the new score's (question C-11, 12-11: a 4-point lead at a position), else the share's at LOCK_SHARE (issue C-6); the every-lineup version is kept for the report only
  const rule = lockRuleOf(mode),
    all = rule === "score" ? pickScoreLocks(rows) : pickLocks(rows, n, LOCK_SHARE),
    every = pickLocks(rows, n, EVERY_SHARE),
    isLock = new Set(all.ids),
    isEvery = new Set(every.ids);
  const leadOf = new Map((all.leaders ?? []).map((l) => [l.id, l]));
  rows.forEach((r, i) => {
    r.rank = i + 1;
    r.lock = isLock.has(String(r.p.dk_id));
    r.lockEvery = isEvery.has(String(r.p.dk_id));
    if (r.lock && leadOf.has(String(r.p.dk_id)))
      r.lockLead = { pos: leadOf.get(String(r.p.dk_id)).pos, gap: leadOf.get(String(r.p.dk_id)).gap }; // the card's one-line why
  });
  return {
    rows,
    left: left.sort((a, b) => a.why.localeCompare(b.why) || a.name.localeCompare(b.name)),
    under: underMen.length,
    unknownPlay: unknownMen.length,
    underMen,
    unknownMen,
    outMen,
    near: nearSummary(near),
    locks: { all, every, rule },
    mode,
    scoreRead,
  };
}

/** Each man's new score in hundredths, so sums of eight compare exactly, by id; empty when the cards are not ordered by that score. res: cashRanks' answer. Pure. */
const rankPoints = (res) =>
  new Map(
    (res?.mode === "new" ? res.rows : [])
      .filter((r) => isNum(r.fresh?.score))
      .map((r) => [String(r.p.dk_id), Math.round(r.fresh.score * 100)]),
  );
const sumOf = (list) => list.reduce((t, v) => t + v, 0);
const idLine = (ids) => ids.map(String).sort().join();

/**
 * The Cash ranks' best lineup (Adam 9:13 AM 12-18, question C-14): of the near-best lineups that hold every man of `locks`, the one whose eight men's new scores add up highest; ties by the higher
 * projected total, then by the men's ids. A lineup with a man the ranks do not score is passed over, never counted as if he had zero. When none is left to choose (no scores, or no near-best lineup
 * holds his locks), the top projected lineup holding his locks, near.lineup. near: nearOptimal's answer; res: cashRanks' on the same board and answer. Returns { ids, total, top_total (near.lineup's),
 * rank_score (null when one of the eight has no score) }, or null with no lineup. The page (cash-view.js) and the record at lock (slate/cash-prelock.js) both choose here. Pure.
 */
export function rankedLineup(near, res, locks = []) {
  const top = near?.lineup;
  if (!top?.ids) return null;
  const points = rankPoints(res),
    { ids = [], men = [], totals = [] } = near.near_sets ?? {},
    worth = ids.map((id) => points.get(String(id))),
    places = ids.map(String),
    held = locks.map((id) => places.indexOf(String(id)));
  let best = null;
  men.forEach((set, i) => {
    if (!held.every((at) => set.includes(at)) || set.some((at) => worth[at] === undefined)) return;
    const score = sumOf(set.map((at) => worth[at])),
      ahead = best === null ? 1 : score - best.score || totals[i] - best.total;
    if (ahead < 0) return;
    const line = { ids: set.map((at) => ids[at]), total: totals[i], score };
    if (ahead > 0 || idLine(line.ids) < idLine(best.ids)) best = line;
  });
  if (best) return { ids: best.ids, total: best.total, top_total: top.total, rank_score: best.score / 100 };
  const own = top.ids.map((id) => points.get(String(id)));
  return { ids: top.ids, total: top.total, top_total: top.total, rank_score: own.includes(undefined) ? null : sumOf(own) / 100 };
}

/** The DraftKings positions a chip takes (G: PG or SG, F: SF or PF, UTIL or ALL: everyone), by his own eligibility. Pure. */
export const inPos = (p, tab) =>
  !tab ||
  tab === "ALL" ||
  tab === "UTIL" ||
  (Array.isArray(p.positions) &&
    (p.positions.includes(tab) ||
      (tab === "G" && p.positions.some((x) => x === "PG" || x === "SG")) ||
      (tab === "F" && p.positions.some((x) => x === "SF" || x === "PF"))));
