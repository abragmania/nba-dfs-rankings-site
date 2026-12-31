// The upload files for DraftKings (entries late swap). Pure: no DOM, no fs, no clock. An entry's row holds its spot's lineup. A row
// reaches a file only with all 8 slots filled, because a row with no lineup makes the DraftKings upload fail. An entry with no spot, or on
// a spot holding no lineup, is left out of every file and returned as data. entryStatus (entry-state.js) decides each row, the same call the screen draws from: one
// held is left out, amber, with its reasons, and the rest still go. A row matching the entry's file row is its uploaded text.
import { entryHoldings, lineupOf, spotNames } from "./maps.js?v=8192947a615c";
import { contextFor, entryStatus, outAlert } from "./entry-state.js?v=8192947a615c";
import { entryRow } from "./entries-csv.js?v=8192947a615c";

function buildFile(state, args, includeUnchanged) {
  const { slate, nowMs, spots = null, hold = [] } = args ?? {};
  const empty = { text: null, written: 0, changed: [], unchanged: [], heldBack: [], leftOut: [], alerts: [] };
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return { ok: false, error, ...empty };
  if (spots !== null && !Array.isArray(spots))
    return { ok: false, error: "Chosen spots must be a list of spot names.", ...empty };
  const unknown = (spots ?? []).filter((s) => !spotNames(state).includes(s));
  if (unknown.length) return { ok: false, error: `No such spot: ${unknown.join(", ")}.`, ...empty };
  const rows = [],
    changed = [],
    unchanged = [],
    heldBack = [],
    leftOut = [];
  const holdings = entryHoldings(state.entrySpots, state.spots),
    inScope = new Set();
  const issued = new Map(state.fileMen.map((p) => [p.dk_id, p.name_id]));
  const cellOf = (id) => (state.file.namedCells ? (issued.get(id) ?? id) : id); // as DraftKings issued it, or the bare id, never the board's spelling
  for (const entry of state.entries) {
    const { spot, lineup } = holdings[entry.entryId];
    if (spot == null) {
      leftOut.push({
        entryId: entry.entryId,
        contestName: entry.contestName,
        contestId: entry.contestId,
        entryFee: entry.entryFee,
        reservation: entry.uploaded.every((id) => id == null),
      });
      continue;
    }
    if (spots && !spots.includes(spot)) continue;
    inScope.add(spot);
    if (lineup.every((id) => id == null)) {
      // the spot holds no lineup: there is nothing to edit, so the entry is left out like one with no spot, never run through the change
      // checks (they would read every slot as an edit and repeat "must stay" for each started man). entryStatus holds any row with an
      // empty slot, so no such row was ever written: this moves it between the lists only.
      leftOut.push({
        entryId: entry.entryId,
        contestName: entry.contestName,
        contestId: entry.contestId,
        entryFee: entry.entryFee,
        reservation: entry.uploaded.every((id) => id == null),
        spot,
        reason: `No lineup in ${spot}: left out, never edited or exported.`,
      });
      continue;
    }
    if (hold.includes(spot)) {
      heldBack.push({
        entryId: entry.entryId,
        contestName: entry.contestName,
        spot,
        amber: true,
        reasons: [
          "The Lineups tab took this spot's lineup back; answer that on the Entries screen before this entry goes in a file.",
        ],
      });
      continue;
    }
    const { status, changedSlots, reasons } = entryStatus(
      entry,
      lineup,
      ctx,
      Object.hasOwn(state.spots, spot) ? state.spots[spot].confirmedOut : [],
    );
    if (!includeUnchanged && !changedSlots.length && lineup.every((id) => id != null)) continue; // nobody changed it, so it is no part of a changed-only file, passing or not
    if (status === "held")
      heldBack.push({ entryId: entry.entryId, contestName: entry.contestName, spot, amber: true, reasons });
    else if (status === "changed") {
      rows.push(entryRow(entry, lineup, cellOf));
      changed.push(entry.entryId);
    } else if (includeUnchanged) {
      rows.push(entry.rowText);
      unchanged.push(entry.entryId);
    }
  }
  const alerts = [...inScope]
    .map((spot) => ({ spot, alert: outAlert(lineupOf(state, spot), ctx) }))
    .filter((a) => a.alert);
  const { headerText, eol } = state.file;
  return {
    ok: true,
    error: null,
    text: rows.length ? [headerText, ...rows].join(eol) + eol : null,
    written: rows.length,
    changed,
    unchanged,
    heldBack,
    leftOut,
    alerts,
  };
}

/** Entries whose spot's lineup differs from that entry's row in the file. args { slate, nowMs, spots?, hold? }: spots narrows it to those
 *  spots, so ["Cash"] is just Cash; hold names spots whose entries are held back whatever they hold (a lineup the Lineups tab took back). { ok, error, text, written, changed, unchanged: [], heldBack: [{ entryId, contestName, spot, amber,
 *  reasons }], leftOut: [{ entryId, contestName, contestId, entryFee, reservation, spot?, reason? }], alerts: [{ spot, alert }] }. text is
 *  null when no row can go. leftOut is every entry with no spot, in any export, and every entry in scope whose spot holds no lineup (spot
 *  and reason set); written never counts it. alerts names the spots in this export holding a
 *  man who is gone from the board and has not started (outAlert); they do not stop a row. */
export function exportChanged(state, args) {
  return buildFile(state, args, false);
}

const UPLOAD_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const countOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The upload file's name, "UPLOAD Dec 29 7-23pm - 3 lineups, 6 entries.csv": Eastern time, and what `made` (an export's result, from this
 *  same state) wrote. A lineup is a spot name with a row in the file. Null when nothing was written. */
export function uploadFileName(state, made, nowMs) {
  const written = [...(made?.changed ?? []), ...(made?.unchanged ?? [])];
  if (!made?.text || !written.length) return null;
  const at = Object.fromEntries(UPLOAD_TIME.formatToParts(new Date(nowMs)).map((p) => [p.type, p.value]));
  const lineups = new Set(written.map((id) => state.entrySpots[id])).size;
  const when = `${at.month} ${at.day} ${at.hour}-${at.minute}${at.dayPeriod.toLowerCase()}`;
  return `UPLOAD ${when} - ${countOf(lineups, "lineup", "lineups")}, ${countOf(written.length, "entry", "entries")}.csv`;
}

/** Every assigned entry, with only the changed ones edited; same args and result, unchanged naming the rows written as uploaded. An
 *  entry that fails its check, changed or not, is left out of the file and listed in heldBack, not written as uploaded. */
export function exportAll(state, args) {
  return buildFile(state, args, true);
}
