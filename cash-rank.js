// The cash ranks (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM, question Q78; rebuilt on optimizer share, his answer to question Q90, 10:45 AM 12-08): the night's cash plays ranked against each
// other and the locks, the men a cash lineup can't do without. It ranks players, never projects the cash line, and adjusts no projection. Pure ES module, no clock, no disk: the page runs it on the
// board as it stands at every draw (so news, starters, projection moves, his own overrides and the what-if layer rerank it), and the server runs it once at lock for the morning review
// (server/slate/cash-prelock.js).
//
// QUESTIONABLE MEN (Adam 1:12 PM 12-16, question C-13): ranked like anyone else, in the near-optimal lineups and scored the same, each row carrying the fact so his card shows a Q; never a lock,
// because a lock is a man a lineup can't do without and he may not play. They were left out from 12-07 until a 45% owned man was missing from the list on 12-15 only for his tag. Doubtful men stay
// left out and named at the foot. His odds of playing never take a Questionable man out (Adam 6:14 PM 12-22): they show on his tag only.
// THE SCORE (question C-15, Adam's yes 12:44 PM 12-18): predictable minutes drive Cash, and nothing is weighted by hand. The app's own Cash optimizer, on the men's floors (board/floor.js: a man's
// projection at the minutes he falls to one night in four) with his typed numbers and marks in and the Doubtful men out, finds every distinct lineup within the night's band of the best one's floor,
// at most a cap of them (server/lineup/near-optimal.js; the server runs it in the optimizer's worker: lineup/cash-share-route.js). A man's score is the share of those lineups he is in; ties go to the
// most floor for his salary, then the higher floor. Salary, the cap, the slots and position scarcity are the optimizer's. The points for value, for starting and against a cheaper man (12-10 to 12-18)
// are gone, and the ranks use floors whatever the Cash optimizer is set to build on.
// THE LOCK: a man in 90% or more of those lineups (LOCK_SHARE), at most LOCK_MAX, the highest share first. The record at lock also keeps, for the report only, the men in EVERY one of them (EVERY_SHARE).
import { isNum, outFor } from "./figures.js?v=82188ec268ff";
import { floorPer1k } from "./floor.js?v=82188ec268ff";
import { unpackSets } from "./near-sets.js?v=82188ec268ff";
import { qOdds } from "./q-odds.js?v=82188ec268ff";

export const MIN_MINUTES = 15; // a man projected under this is not a cash play unless the near-optimal lineups use him; the rest are named at the foot (G62)
export const LOCK_MAX = 4; // Adam 10:45 AM 12-08: at most 4 locks
export const LOCK_SHARE = 0.9; // in 90% or more of the near-optimal lineups
export const EVERY_SHARE = 1; // the report-only version: in every one, so the morning review still sees who was in all of them
/** What a Lock is, for the foot, the tag's hover and the record at lock. */
export const LOCK_WORDS = `Lock: a man in 90% or more of tonight's near-optimal lineups; at most ${LOCK_MAX}, the highest share first. A Questionable man is never a lock.`;
/** What orders the cards, for the foot and the record at lock. */
export const SCORE_WORDS =
  "Score: the share of tonight's near-optimal Cash lineups he is in. The lineups are built on floors, not projections. Ties go to the most floor for his salary, then the higher floor. " +
  "Floor: his projection at the minutes he falls to on his worst 1 night in 4, from his own last 40 nights in tonight's role and men of his role and minutes, blowouts and early exits left out.";

/** His injury word is Questionable or Doubtful: the Constellation tab's team strip names both. The ranks tell the two apart (isDoubtful, questionOf). */
export const isQD = (word) => /^(q|questionable|d|doubtful|gtd|game[- ]time)/i.test(String(word ?? "").trim());
/** His injury word is Doubtful: the one word that leaves a man out of the ranks and of the near-optimal lineups. */
const isDoubtful = (word) => isQD(word) && /^d/i.test(String(word).trim());

/**
 * A man's Questionable tag, or null: { word: "Questionable", src: "news" (his injury word as the badge shows it: Questionable, Q, GTD, game-time) or "NBA report" (p.nba_status) }. One tag when both
 * say it, the news's. Odds sit nobody now (Adam 6:14 PM 12-22), but a team that tipped before that may still read a man a saved snapshot froze as sat on his odds (p.q_sat, minutes/board.js): he
 * is Out on the board, where no news word is shown for him, and still Questionable, by the news when the report does not say it. A Doubtful news word is the worse one and wins, so he has no Questionable tag. Pure.
 */
export function questionOf(p, injWord) {
  if (isDoubtful(injWord)) return null;
  if (isQD(injWord)) return { word: "Questionable", src: "news" };
  if (p?.nba_status === "Questionable") return { word: "Questionable", src: "NBA report" };
  return p?.q_sat ? { word: "Questionable", src: "news" } : null;
}

/**
 * The same tag with what the ranks say of it: { question, settled }. question: questionOf's answer with `odds` (q-odds.js qOdds: how often men tagged like this play; never in a score, and under half the time he is not on the ranks at all),
 * or null. settled: the source ("news" or "NBA report") of a tag a confirmed start has ended, so his card drops that source's Q too; null with none. note: the news card's words, the reason when
 * the report gives none; nowMs: the time the odds are read at (none asked for without it). Pure.
 */
export function questionNow(p, injWord, { settled = false, note = null, nowMs = null } = {}) {
  const tag = questionOf(p, injWord);
  if (!tag || settled) return { question: null, settled: tag?.src ?? null };
  if (!isNum(nowMs)) return { question: tag, settled: null };
  const odds = qOdds(
    {
      facts: p.q_facts ?? null,
      b2b: p.rest_b2b2nd ?? null,
      reason: p.nba_reason ?? (tag.src === "news" ? note : null),
    },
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

const byId = (a, b) => String(a.p.dk_id).localeCompare(String(b.p.dk_id)),
  most = (a, b, of) => (of(b.p) ?? -1) - (of(a.p) ?? -1);
/** The cards' order: the share, then the most floor for his salary, then the higher floor, then the id. Rows before the first answer have no share and stand by projection. Pure. */
export const byShare = (a, b) =>
  a.score === null || b.score === null
    ? b.p.projection - a.p.projection || byId(a, b)
    : b.k - a.k || most(a, b, floorPer1k) || most(a, b, (p) => p.floor) || byId(a, b);

/**
 * The locks (question C-15): rows ({ p, k, score, question }: k the near-optimal lineups he is in) in at least `share` of the n lineups (LOCK_SHARE the live rule, EVERY_SHARE every one), at most LOCK_MAX
 * in the cards' order. A Questionable man may yet sit, so he is never one. Returns { ids (best first), qualified (how many met the rule before the cap) }. n 0: none. Pure.
 */
export function pickLocks(rows, n, share = LOCK_SHARE) {
  if (!(Number.isInteger(n) && n > 0)) return { ids: [], qualified: 0 };
  const need = lockNeed(n, share),
    ok = rows.filter((r) => !r.question && r.k >= need).sort(byShare);
  return { ids: ok.slice(0, LOCK_MAX).map((r) => String(r.p.dk_id)), qualified: ok.length };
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
 * The ranks: { rows: [{ p, rank, k, score (k / n, the share), seats ([PG, SG, SF, PF, C]: the lineups he sits at each, near.seats; null with none), parts: { role, limit }, question and settled (questionNow: { word, src, odds }, null when he is not Questionable; settledOf(id): a confirmed start has ended his tag, board-marks.js startSettles), lock (the live rule), lockEvery (report only) }] best first (byShare), left: [{ id, name, team, why, src }] (Doubtful or a figure missing, named at the foot), under (how many men under
 * MIN_MINUTES), unknownPlay, underMen, unknownMen, outMen (each of those men named: [{ id, name, team, minutes? }], the under-15 men by our minutes, highest first; G62), near (nearSummary: the
 * lineups' count, the best total, the bar, the cap; null before the first answer), locks: { all (the live locks: pickLocks at LOCK_SHARE),
 * every (report only: pickLocks at every lineup) } }. A man under MIN_MINUTES whom the near-optimal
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
      continue;
    }
    if (w && !w.under) {
      left.push({ ...who, why: w.why, src: w.src });
      continue;
    }
    pool.push(p);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  underMen.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1) || byName(a, b));
  unknownMen.sort(byName);
  outMen.sort(byName);
  const n = near && !near.error ? (near.lineups ?? 0) : 0;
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
  const all = pickLocks(rows, n, LOCK_SHARE),
    every = pickLocks(rows, n, EVERY_SHARE),
    isLock = new Set(all.ids),
    isEvery = new Set(every.ids);
  rows.forEach((r, i) => {
    r.rank = i + 1;
    r.lock = isLock.has(String(r.p.dk_id));
    r.lockEvery = isEvery.has(String(r.p.dk_id));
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
    locks: { all, every },
  };
}

const sumOf = (list) => list.reduce((t, v) => t + v, 0);
const cents = (v) => Math.round(v * 100);
const idLine = (ids) => ids.map(String).sort().join();

/**
 * The Cash ranks' best lineup (Adam 9:13 AM 12-18, question C-14): of the near-best lineups that hold every man of `locks`, the one whose eight men's shares add up highest; ties by the higher floor,
 * then by the men's ids. A lineup with a man the ranks do not score is passed over, never counted as if he had zero. When none is left to choose (no near-best lineup holds his locks), the lineup of the
 * highest floor holding his locks, near.lineup. near: nearOptimal's answer on floors; res: cashRanks' on the same board and answer. Returns { ids, total (projected), floor, top_floor (near.lineup's),
 * rank_score (the eight shares added, null when one of the eight has none) }, or null with no lineup. The page (cash-view.js) and the record at lock (slate/cash-prelock.js) both choose here. Pure.
 */
export function rankedLineup(near, res, locks = []) {
  const top = near?.lineup;
  if (!top?.ids) return null;
  const n = res?.near?.n ?? 0,
    rowBy = new Map((n > 0 ? res.rows : []).map((r) => [String(r.p.dk_id), r])),
    shareOf = (counts) => Math.round((sumOf(counts) / n) * 1000) / 1000;
  const ids = (near.near_sets?.ids ?? []).map(String),
    floors = (near.near_sets?.worth ?? []).map(cents),
    counts = ids.map((id) => rowBy.get(id)?.k),
    held = locks.map((id) => ids.indexOf(String(id)));
  let best = null;
  for (const set of unpackSets(near.near_sets)) {
    if (!held.every((at) => set.includes(at)) || set.some((at) => counts[at] === undefined)) continue;
    const line = { set, score: sumOf(set.map((at) => counts[at])), floor: sumOf(set.map((at) => floors[at])) },
      ahead = best === null ? 1 : line.score - best.score || line.floor - best.floor;
    if (ahead > 0 || (ahead === 0 && idLine(set.map((at) => ids[at])) < idLine(best.set.map((at) => ids[at]))))
      best = line;
  }
  if (best) {
    const men = best.set.map((at) => rowBy.get(ids[at]));
    return {
      ids: men.map((r) => r.p.dk_id),
      total: sumOf(men.map((r) => cents(r.p.projection))) / 100,
      floor: best.floor / 100,
      top_floor: top.total,
      rank_score: shareOf(men.map((r) => r.k)),
    };
  }
  const own = top.ids.map((id) => rowBy.get(String(id))?.k);
  return {
    ids: top.ids,
    total: top.projection ?? null,
    floor: top.total,
    top_floor: top.total,
    rank_score: own.includes(undefined) ? null : shareOf(own),
  };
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
