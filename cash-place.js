// The cash ranks by position (Adam 3:33-3:41 PM 12-07; the lead's pick, position columns): PG, SG, SF, PF and C side by side, each man shown once. Pure ES module: the page draws the columns from it
// and the record at lock keeps them (server/slate/cash-prelock.js).
// Placing (Adam 11:25 AM 12-08: we must fill PG, SG, SF, PF and C, so each man goes where the night's near-optimal lineups use him): a man the lineups seat goes to the base position they seat him
// at most (row.seats, lineup/near-optimal.js baseShares: G, F and UTIL counted by which base slot the lineup needed), locks first, so the locks spread as the lineups spread them. A man the lineups
// never seat (share 0, or before the lineups are in) falls back to the old rule: locks, fewest positions first, each where the fewest locks are; every other man at his eligible position with the
// fewest plays placed so far (ties: his own DraftKings order). Numbering (Adam 11:25 AM 12-08): the locks count in their column, so a PF lock that is PF 1 is followed by PF 2; locks also carry
// L1, L2... by overall rank. A man with none of the five positions is kept in `unplaced` and counted, never dropped (G62). No tier dividers (Adam's answer to question Q90, 10:45 AM 12-08).

export const COLUMNS = Object.freeze(["PG", "SG", "SF", "PF", "C"]);

/** The base position the near-optimal lineups seat him at most among `cols` (ties: his own DraftKings order), or null when they never seat him there. seats: [PG, SG, SF, PF, C]. Pure. */
export function seatColumn(p, seats, cols = COLUMNS) {
  if (!Array.isArray(seats)) return null;
  const order = Array.isArray(p.positions) ? p.positions : [];
  const opts = cols
    .map((k) => ({ k, w: seats[COLUMNS.indexOf(k)] ?? 0 }))
    .filter((o) => o.w > 0)
    .sort((a, b) => b.w - a.w || (order.indexOf(a.k) + 1 || 99) - (order.indexOf(b.k) + 1 || 99));
  return opts[0]?.k ?? null;
}

/**
 * rows: cashRanks' rows (rank, score, lock, seats, lockLead: a new score lock's { pos, gap }, placed at pos). Returns { columns: { PG: [{ r, pos, lockNo (or null), posNo }] locks first }, unplaced: [rows], placeOf: Map dk_id -> its entry }.
 * stay(row) -> the column a man keeps whatever the lineups say, or null: the screen's, for a man Adam excluded there, whom no lineup seats any more (cash-view.js); the record at lock names none. Pure.
 */
export function placeByPosition(rows, { columns = COLUMNS, stay = () => null } = {}) {
  const cols = Object.fromEntries(columns.map((k) => [k, []])),
    unplaced = [];
  const elig = (p) => columns.filter((k) => Array.isArray(p.positions) && p.positions.includes(k));
  const pick = (r, count) =>
    seatColumn(r.p, r.seats, elig(r.p)) ??
    elig(r.p).sort((a, b) => count(a) - count(b) || r.p.positions.indexOf(a) - r.p.positions.indexOf(b))[0] ??
    null;
  const locks = rows.filter((r) => r.lock).sort((a, b) => elig(a.p).length - elig(b.p).length || a.rank - b.rank);
  // a new score lock (question C-11, cash-rank.js pickScoreLocks) sits at the position he leads (r.lockLead.pos), never where the lineups seat him most (code review 12-11); share locks keep the seats rule
  const lead = (r) => (r.lockLead && elig(r.p).includes(r.lockLead.pos) ? r.lockLead.pos : null);
  for (const r of locks) {
    const k = lead(r) ?? pick(r, (c) => cols[c].length);
    if (k) cols[k].push(r);
    else unplaced.push(r);
  } // only locks are placed yet, so a column's length is its locks
  const kept = new Map(rows.filter((x) => !x.lock).map((r) => [r, stay(r)])),
    others = (c) => cols[c].filter((x) => !x.lock && !kept.get(x)).length; // a kept man is not counted, so he moves nobody else
  for (const r of rows.filter((x) => !x.lock)) {
    const at = kept.get(r),
      k = columns.includes(at) ? at : pick(r, others);
    if (k) cols[k].push(r);
    else unplaced.push(r);
  }
  const lockNo = new Map(rows.filter((r) => r.lock).map((r, i) => [r.p.dk_id, i + 1])); // rows are best first, so L1 is the best lock overall
  const out = {},
    placeOf = new Map();
  for (const k of columns) {
    const ls = cols[k].filter((r) => r.lock).sort((a, b) => a.rank - b.rank),
      plays = cols[k].filter((r) => !r.lock).sort((a, b) => a.rank - b.rank);
    out[k] = [...ls, ...plays].map((r, i) => ({
      r,
      pos: k,
      lockNo: r.lock ? lockNo.get(r.p.dk_id) : null,
      posNo: i + 1,
    }));
    for (const e of out[k]) placeOf.set(e.r.p.dk_id, e);
  }
  return { columns: out, unplaced, placeOf };
}

/** A card's rank label: "L1" for a lock, else his column and number, "SF 2". Pure. */
export const placeLabel = (e) => (e.lockNo ? `L${e.lockNo}` : `${e.pos} ${e.posNo}`);
