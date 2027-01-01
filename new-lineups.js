// The NEW mark on the Lineups button at the top (Adam 3:57 PM 12-29): it says NEW, never a number, while a Build pressed in this browser has made lineups he has not opened, and opening
// the Lineups page clears it. Only those builds' ids are kept, in the browser's storage, so NEW survives a reload and everything older, loaded, saved or built elsewhere counts as seen.
// Copied from NFLDFSRankings public/js/new-lineups.js (1997c494), cut to what this page uses.
export const NEW_KEY = "nbadfs.newLineups.v1";
const KEEP = 50; // newest first; older unopened builds have long been replaced

let storageOf = () => globalThis.localStorage ?? null;
let memory = []; // stands in while the storage is blocked

function read() {
  try {
    const list = JSON.parse(storageOf().getItem(NEW_KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return memory; // storage blocked or unreadable: this page still knows its own builds
  }
}

function write(list) {
  memory = list;
  try {
    storageOf().setItem(NEW_KEY, JSON.stringify(list));
  } catch {
    // the mark still works on this page; it only does not survive a reload
  }
}

/** A Build just made lineups. */
export function markBuilt(id) {
  if (id) write([id, ...read().filter((x) => x !== id)].slice(0, KEEP));
}

/** The Lineups page is open with these builds on it. */
export function markSeen(builds) {
  const seen = new Set((builds ?? []).map((b) => b.id)),
    list = read();
  if (list.some((id) => seen.has(id))) write(list.filter((id) => !seen.has(id)));
}

/** True while one of the page's builds holds lineups he has not opened. */
export function hasNew(builds) {
  const list = new Set(read());
  return (builds ?? []).some((b) => list.has(b.id) && b.lineups?.length > 0);
}

/** Test hook: the storage read and written, and nothing remembered. */
export function setNewStorage(getStorage) {
  storageOf = getStorage;
  memory = [];
}
