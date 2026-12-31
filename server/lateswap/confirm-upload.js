// "It went through": the last exported file becomes what DraftKings holds (Entries page). Pure: no DOM, no fs, no clock.
// The app cannot see DraftKings, so an entry's uploaded lineup moves only when Adam says the file was taken, or a fresh DraftKings file
// says it (reuploadEntries, which drops the waiting file). Until then its entries still differ from the baseline and go in the next file.
import { readEntries } from "./entries-csv.js?v=21d7195c6cfe";
import { sameLineup, settleAtUpload, unsureRowsOf } from "./maps.js?v=21d7195c6cfe";

/**
 * Keeps the file just made as the one waiting for "It went through": noteExport(state, made, nowMs), made being exportChanged's or
 * exportAll's result. { state, notInThisFile, error }. It replaces a file still waiting; notInThisFile lists the Entry IDs that were in
 * that one and are not in this one, because if the older file did go through, only a fresh DraftKings file can say so for them. Every row
 * of it that this one does not repeat is kept in state.unsureRows ({ entryId: [[8 dk_ids]], oldest first }), also for an entry in both, since
 * either file may be the one DraftKings took. "It went through" for a file with the entry clears its rows, and so does a fresh file: draft.js
 * heldNames.
 */
export function noteExport(state, made, nowMs) {
  if (!made?.ok || !made.text)
    return { state, notInThisFile: [], error: "No file was made, so there is nothing to wait for." };
  if (!Number.isFinite(nowMs))
    return { state, notInThisFile: [], error: "The time now must be a number of milliseconds." };
  const written = new Set([...made.changed, ...made.unchanged]);
  const was = waitingRows(state),
    pendingUpload = { text: made.text, madeAt: new Date(nowMs).toISOString() },
    now = rowsById(waitingRows({ pendingUpload })),
    old = rowsById(was),
    unsure = {};
  for (const id of new Set([...Object.keys(state.unsureRows ?? {}), ...old.keys()])) {
    const rows = [...unsureRowsOf(state, id), ...(old.has(id) ? [old.get(id)] : [])].filter(
      (row, i, all) =>
        !(now.has(id) && sameLineup(row, now.get(id))) && !all.slice(0, i).some((other) => sameLineup(other, row)),
    );
    if (rows.length) unsure[id] = rows;
  }
  return {
    state: withUnsure({ ...state, pendingUpload }, unsure, new Set()),
    notInThisFile: was.filter((e) => !written.has(e.entryId)).map((e) => e.entryId),
    error: null,
  };
}

/** The state with these unsure rows, less those of the entries in `settled`; the field is left off when none is left. */
function withUnsure(state, unsure, settled) {
  const left = Object.entries(unsure ?? {}).filter(([id]) => !settled.has(id)),
    { unsureRows: _was, ...next } = state;
  return left.length ? { ...next, unsureRows: Object.fromEntries(left) } : next;
}

/** The entries as the file waiting for "It went through" has them; none when no file waits. */
export function waitingRows(state) {
  const read = state.pendingUpload ? readEntries(state.pendingUpload.text) : null;
  return read?.ok ? read.entries : [];
}

const rowsById = (entries) => new Map(entries.map((e) => [e.entryId, e.uploaded]));

/** The Entry IDs in the file waiting for "It went through"; none when no file waits. */
export const waitingEntries = (state) => waitingRows(state).map((e) => e.entryId);

/**
 * "It went through": every entry in the waiting file now holds, at DraftKings, the row that file gave it. { state, confirmed: [entryId],
 * skipped: [{ entryId, reason }], atUploadUnknown: [{ spot, reason }], error }. No lineup of a name changes, so an entry changed again
 * since that file is still a change, now measured against the row that went through.
 */
export function confirmUpload(state) {
  const none = { state, confirmed: [], skipped: [], atUploadUnknown: [] };
  if (!state.pendingUpload)
    return { ...none, error: "No downloaded file is waiting. Drop in a fresh DraftKings file to say what it holds." };
  const read = readEntries(state.pendingUpload.text);
  if (!read.ok) return { ...none, error: `The last file could not be read back: ${read.error}` };
  const sent = new Map(read.entries.map((e) => [e.entryId, e])),
    known = new Set(state.entries.map((e) => e.entryId));
  const bad = read.entries.find((e) => e.readFlags.length || e.uploaded.some((id) => id == null));
  if (bad)
    return { ...none, error: `Entry ${bad.entryId} in the last file has no full lineup, so nothing was confirmed.` };
  const entries = state.entries.map((e) => {
    const row = sent.get(e.entryId);
    if (!row) return e;
    const { uploaded, cells, rowText, lockedInFile, readFlags } = row;
    return { ...e, uploaded, cells, rowText, lockedInFile, readFlags };
  });
  const next = withUnsure({ ...state, entries }, state.unsureRows, new Set(sent.keys()));
  delete next.pendingUpload;
  const confirmed = [...sent.keys()].filter((id) => known.has(id));
  const names = [...new Set(confirmed.map((id) => state.entrySpots[id]))].filter(
    (s) => s != null && Object.hasOwn(state.spots, s),
  );
  const { spots, atUploadUnknown } = settleAtUpload(next, names);
  return {
    state: { ...next, spots },
    confirmed,
    skipped: [...sent.keys()]
      .filter((id) => !known.has(id))
      .map((entryId) => ({ entryId, reason: `Entry ${entryId} is no longer in the DraftKings file.` })),
    atUploadUnknown,
    error: null,
  };
}
