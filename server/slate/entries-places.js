// After a Confirm or a swap on the Entries page, the Lineups page follows (entries-route.js calls this once the entries' own change is saved):
// each changed name's lineup is among his saved lineups and holds that name's place, and the lineup it replaces stays saved with no place.
import { spotModeOf } from "../lateswap/board-excludes.js?v=feaba7574f7b";
import { contextFor, nameOf, spotPins } from "../lateswap/entry-state.js?v=feaba7574f7b";
import { lineupOf, sameLineup, spotEntries } from "../lateswap/maps.js?v=feaba7574f7b";
import { MAX_SPOTS, hasRoomFor } from "../../spot-name.js?v=feaba7574f7b";
import { setKey } from "../../slots.js?v=feaba7574f7b";
import { writeSpots } from "./spots.js?v=feaba7574f7b";
import { MAX_BATCH, MAX_SAVED, addLineups, readLineups } from "./store.js?v=feaba7574f7b";

/** The saved lineup to use as it is: these men in these slots, of the name's mode first; or null. */
const savedAs = (lineups, mode, lineup) => {
  const same = lineups.filter((l) => Array.isArray(l.slots) && sameLineup(l.slots, lineup));
  return same.find((l) => l.mode === mode) ?? same[0] ?? null;
};

/**
 * Saves what the names hold and gives each its place: placeLineups(slateName, names, { saved, rows, slate, nowMs, slateData }) -> { rows (the
 * places now), saved (every place just written marked as looked at, so it never waits as a change from the Lineups page), notes: [sentence],
 * foot: [sentence, nothing for him to do] }.
 * rows: spots.json's places. A lineup already saved is used, never saved twice; a new one is saved as a late swap's, its started men and his
 * padlocks with it, in the slots the entries have. Throws when a file cannot be read or written; the entries' change stands either way.
 */
export function placeLineups(slateName, names, { saved, rows, slate, nowMs, slateData }) {
  const { state } = saved,
    { ctx, error } = contextFor(state, slate, nowMs);
  if (error) throw new Error(error);
  const notes = [];
  const have = readLineups(slateName, slateData).lineups;
  const want = names.map((name) => ({ name, mode: spotModeOf(state, name), lineup: lineupOf(state, name) }));
  const fresh = want.filter((w) => !savedAs(have, w.mode, w.lineup));
  // A place about to be replaced holds its lineup no more, so a saved copy of the same men there may take the new slots.
  const holders = new Map();
  for (const [name, row] of Object.entries(rows))
    if (row.lineup_id !== null && !names.includes(name))
      holders.set(String(row.lineup_id), [...(holders.get(String(row.lineup_id)) ?? []), name]);
  let lineups = have;
  for (let i = 0; i < fresh.length; i += MAX_BATCH) {
    const items = fresh.slice(i, i + MAX_BATCH).map(({ name, mode, lineup }) => {
      const started = Object.keys(spotPins(state, name, ctx)).filter((id) => lineup.includes(id)),
        lock = (saved.keptMen?.[name] ?? []).filter((id) => lineup.includes(id) && !started.includes(id));
      return {
        mode,
        slots: lineup,
        asIs: true,
        nameOf: (id) => nameOf(id, ctx, spotEntries(state, name)),
        late: { started, lock },
      };
    });
    const r = addLineups(slateName, items, slateData, { spots: holders });
    if (r.over) {
      notes.push(
        `The Lineups page is full (${MAX_SAVED} saved lineups), so some new lineups were not saved there. Your entries have them.`,
      );
      break;
    }
    lineups = r.lineups;
  }

  const next = { ...rows },
    spotSync = { ...saved.spotSync },
    pendingSync = { ...saved.pendingSync },
    noRoom = [],
    at = new Date().toISOString();
  for (const { name, mode, lineup } of want) {
    const l =
      savedAs(lineups, mode, lineup) ??
      lineups.find((x) => x.mode === mode && Array.isArray(x.slots) && setKey(x.slots) === setKey(lineup)); // a copy another place holds in other slots
    if (!l) continue; // not saved: said above
    if (!hasRoomFor(Object.keys(next), name)) {
      noRoom.push(name);
      continue;
    }
    next[name] = { lineup_id: String(l.id), slots: [...lineup], assigned_at: at };
    spotSync[name] = at;
    delete pendingSync[name];
  }
  const foot = noRoom.length
    ? [
        `The Lineups page names ${MAX_SPOTS} GPP lineups at most. ${noRoom.length} more ${noRoom.length === 1 ? "is" : "are"} saved there without a name${noRoom.length < 8 ? `: ${noRoom.join(", ")}` : ""}.`,
      ]
    : [];
  writeSpots(slateName, next);
  return { rows: next, saved: { ...saved, spotSync, pendingSync }, notes, foot };
}
