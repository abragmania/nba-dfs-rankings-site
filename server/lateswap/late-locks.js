// A saved Late lineup's Started and Lock men on the Entries screen (third walkthrough 12-15). The engine freezes only men whose game has tipped
// or whom DraftKings' file marks LOCKED, so a Re-optimize moved the men he had marked Started by hand or Lock. When a lineup with a `late`
// record (slate/store.js) lands on a spot, those men start out locked there through the screen's own per-man lock (saved.keptMen, the
// padlock), and he can unlock any of them. saved.lateLocks remembers which locks came this way, { spot: [dk_id] }, so they go with the
// lineup that brought them; his own padlocks are left as they are. Pure: no fs, no clock.
import { lineupOf, sameLineup, unusableIn } from "./maps.js?v=8ee5c77b97bd";
import { nameOf } from "./entry-state.js?v=8ee5c77b97bd";

/** The `late` record of the saved lineup a spots.json row names, or null: none saved, none kept, or the row's men sit in other slots. */
export function recordFor(lineups, row) {
  const l = (lineups ?? []).find((x) => String(x.id) === String(row?.lineup_id));
  return l?.late && sameLineup(l.slots, row.slots) ? l.late : null;
}

const put = (map, spot, ids) => {
  const { [spot]: _was, ...rest } = map ?? {};
  return ids.length ? { ...rest, [spot]: ids } : rest;
};

/**
 * A lineup has landed on `spot` (saved.state already holds it). The locks an earlier Late lineup brought there go; with a record, its Started
 * and Lock men are locked, and of his own padlocks there the ones on men of this lineup stay. A started man needs no lock (he is frozen); one
 * who has left the slate or was taken out of the spot earlier cannot be locked, as with the padlock, and is named in the note.
 * Returns { saved, notes }.
 */
export function landLateLocks(saved, spot, late, ctx) {
  const brought = saved.lateLocks?.[spot] ?? [],
    his = (saved.keptMen?.[spot] ?? []).filter((id) => !brought.includes(id));
  if (!late)
    return {
      saved: brought.length
        ? { ...saved, keptMen: put(saved.keptMen, spot, his), lateLocks: put(saved.lateLocks, spot, []) }
        : saved,
      notes: [],
    };
  const lineup = lineupOf(saved.state, spot),
    mine = his.filter((id) => lineup.includes(id)),
    men = [...late.started, ...late.lock].filter(
      (id) => lineup.includes(id) && !ctx.started.has(id) && !ctx.untimed.has(id),
    ),
    cannot = men.filter((id) => !ctx.byId.has(id) || unusableIn(saved.state, spot).includes(id)),
    locks = men.filter((id) => !cannot.includes(id) && !mine.includes(id));
  const notes = cannot.length
    ? [
        `${spot}: ${cannot.map((id) => nameOf(id, ctx, saved.state.entries)).join(", ")} could not be locked from the saved Late lineup (off the slate, or taken out of ${spot} earlier).`,
      ]
    : [];
  return {
    saved: {
      ...saved,
      keptMen: put(saved.keptMen, spot, [...mine, ...locks]),
      lateLocks: put(saved.lateLocks, spot, locks),
    },
    notes,
  };
}

/** Spots put back to their upload (Reset, Undo): every lock a Late lineup brought there goes, also on a man the uploaded lineup holds too, for
 *  the Late lineup is gone from them; his own padlocks stay (money review 12-15, item 2). */
export const dropLateLocks = (saved, spots) =>
  spots.reduce((s, spot) => landLateLocks(s, spot, null, null).saved, saved);

/** After any action: a lock a Late lineup brought goes once its man is no longer in the spot's lineup (a swap, a reset, another lineup), so a
 *  re-fill never puts him back; one he unlocked is forgotten. */
export function settleLateLocks(saved) {
  let out = saved;
  for (const [spot, ids] of Object.entries(saved.lateLocks ?? {})) {
    const lineup = lineupOf(saved.state, spot),
      kept = out.keptMen?.[spot] ?? [],
      stay = ids.filter((id) => kept.includes(id) && lineup.includes(id));
    if (stay.length === ids.length) continue;
    const gone = ids.filter((id) => !lineup.includes(id));
    out = {
      ...out,
      keptMen: put(
        out.keptMen,
        spot,
        kept.filter((id) => !gone.includes(id)),
      ),
      lateLocks: put(out.lateLocks, spot, stay),
    };
  }
  return out;
}
