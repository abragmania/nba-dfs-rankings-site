// The cash ranks by position (Adam 3:33-3:41 PM 12-07; the lead's pick, position columns): PG, SG, SF, PF and C side by side, each man shown once. Pure ES module: the page draws the columns from it
// and the record at lock keeps them (server/slate/cash-prelock.js).
// Placing: the locks first, the man with the fewest eligible positions first (then by overall rank), each at his eligible position holding the fewest locks so far, so the locks spread as a lineup
// would use them (Adam: a PF lock and a PF/SF lock, the PF/SF man goes to SF); then every other man, best overall first, at his eligible position where he ranks best, the one with the fewest good
// plays placed so far (ties: his own DraftKings order). Numbering: locks L1, L2... by overall rank; the good plays 1, 2, 3 down each column after its locks. A man with none of the five positions is
// kept in `unplaced` and counted, never dropped (G62). Each column's tier breaks (cash-rank.js tierBreaks) run down the column as shown, on its own mean step over its top 10.
import { tierBreaks, meanStep, COLUMN_GAP_TOP } from "./cash-rank.js";

export const COLUMNS = Object.freeze(["PG", "SG", "SF", "PF", "C"]);
/** How many cards a column shows before its Show all. A working value, not ruled on by Adam. */
export const COLUMN_TOP = 5;

/**
 * rows: cashRanks' rows (rank, score, lock). Returns { columns: { PG: [{ r, pos, lockNo (or null), posNo (or null) }] locks first }, breaks: { PG: [{ at (index in the column), drop }] },
 * unplaced: [rows], placeOf: Map dk_id -> its entry }. Pure.
 */
export function placeByPosition(rows, { columns = COLUMNS } = {}) {
  const cols = Object.fromEntries(columns.map((k) => [k, []])), unplaced = [];
  const elig = (p) => columns.filter((k) => Array.isArray(p.positions) && p.positions.includes(k));
  const pick = (r, count) => elig(r.p).sort((a, b) => count(a) - count(b) || r.p.positions.indexOf(a) - r.p.positions.indexOf(b))[0] ?? null;
  const locks = rows.filter((r) => r.lock).sort((a, b) => elig(a.p).length - elig(b.p).length || a.rank - b.rank);
  for (const r of locks) { const k = pick(r, (c) => cols[c].length); if (k) cols[k].push(r); else unplaced.push(r); } // only locks are placed yet, so a column's length is its locks
  for (const r of rows.filter((x) => !x.lock)) { const k = pick(r, (c) => cols[c].filter((x) => !x.lock).length); if (k) cols[k].push(r); else unplaced.push(r); }
  const lockNo = new Map(rows.filter((r) => r.lock).map((r, i) => [r.p.dk_id, i + 1])); // rows are best first, so L1 is the best lock overall
  const out = {}, breaks = {}, placeOf = new Map();
  for (const k of columns) {
    const ls = cols[k].filter((r) => r.lock).sort((a, b) => a.rank - b.rank), plays = cols[k].filter((r) => !r.lock).sort((a, b) => a.rank - b.rank);
    out[k] = [...ls.map((r) => ({ r, pos: k, lockNo: lockNo.get(r.p.dk_id), posNo: null })), ...plays.map((r, i) => ({ r, pos: k, lockNo: null, posNo: i + 1 }))];
    const scores = [...ls, ...plays].map((r) => r.score);
    breaks[k] = tierBreaks(scores, meanStep(scores, COLUMN_GAP_TOP)); // the column's own drops, on its own mean step over its top 10 (the lead's fix 12-07)
    for (const e of out[k]) placeOf.set(e.r.p.dk_id, e);
  }
  return { columns: out, breaks, unplaced, placeOf };
}

/** A card's rank label: "L1" for a lock, else his column and number, "SF 2". Pure. */
export const placeLabel = (e) => (e.lockNo ? `L${e.lockNo}` : `${e.pos} ${e.posNo}`);
