// Late Optimize's seating of a lineup brought in (the switch, a card's Late swap, a saved lineup's Load), moved out of lateswap-panel.js at
// this seam when it passed 600 lines (G19, 12-15). Pure: the clock and the board context are passed in. lateswap-panel.js re-exports them.
import { slateRefMs, startedSplit } from "./lateswap.js";
import { gameMarks, startedOfGames, seatMarked } from "./late-optimize.js";
import { names } from "./lateswap-notes.js";

/** The panel's words when Late swap on a card replaces marks he had for a different lineup (walkthrough 12-15, fault 4): "Replacing your
 *  marks for Flagg, Aldama, LeVert with this lineup." null when he had none, or every marked man is in the new lineup. Pure. */
export function replacingLine(oldSlots, newSlots, byId) {
  const was = oldSlots.filter((id) => id != null);
  if (!was.length || was.every((id) => newSlots.includes(id))) return null;
  return `Replacing your marks for ${names(was, byId)} with this lineup.`;
}

/** The slots a lineup brought in starts from: only the men whose game has tipped (Started, set by the clock) or whose game he marked
 *  started (marks: his game marks, walkthrough 12-15 fault 4); the rest are counted and named in the message, never silently dropped
 *  (G62). A man with no tip time is never seated by the clock. A "not started" mark of his touches only the pool, never unseats a man
 *  whose game has truly tipped (money review 12-15, item 3: a stale mark from before the tip). Pure given c ({ name, byId, players }), nowMs and marks. */
export function seatStarted(slots, c, nowMs, marks = {}) {
  const refMs = slateRefMs(c.name);
  const { started, untimed } = startedSplit(c.players, { nowMs, refMs });
  const noTip = new Set(untimed.map((p) => p.dk_id));
  const his = gameMarks(c.players, { marks, nowMs, refMs }).games.filter((g) => g.byHim);
  const marked = startedOfGames(
    c.players,
    his.filter((g) => g.started).map((g) => g.game),
  );
  const tipped = [...started].filter((id) => !noTip.has(id));
  const out = seatMarked(slots, new Set([...tipped, ...marked]));
  return { slots: out.slots, msg: notSeatedLine(out.dropped, c.byId) };
}

/** The words for the men of a lineup brought in who are not seated, or null with none (G62). Pure. */
function notSeatedLine(dropped, byId) {
  if (!dropped.length) return null;
  const one = dropped.length === 1;
  return `${dropped.length} ${one ? "man" : "men"} of the lineup you brought in ${one ? "is" : "are"} not in the slots (${names(dropped, byId)}): the game has not started. Lock the ones you want to keep.`;
}

/**
 * The slots, Lock pins and hand Started marks Late swap on a lineup starts from (money review 12-15, item 1). seatStarted's men, plus, for
 * a Late run's lineup (late: its { started, lock }), every man the run held, in the slot the lineup gives him: its Lock men as his Lock pins,
 * and its Started men whose game neither the clock nor his marks start now as his hand Started marks. A man who has left the slate keeps his
 * slot whatever the lineup is: nobody can say his game has not started, so the panel draws him as gone and Build refuses, naming him
 * (second money review 12-15, item 2). Returns { slots, userPins, handStarted, msg }. Pure given c, nowMs and marks.
 */
export function seatChosen(slots, c, nowMs, marks = {}, late = null) {
  const seat = seatStarted(slots, c, nowMs, marks);
  const held = new Set([...(late?.started ?? []), ...(late?.lock ?? [])]),
    lock = new Set(late?.lock ?? []);
  const out = slots.map((id, i) =>
    id != null && (!c.byId.has(id) || held.has(id) || seat.slots[i] === id) ? id : null,
  );
  return {
    slots: out,
    userPins: out.flatMap((id, i) => (id != null && lock.has(id) ? [i] : [])),
    handStarted: (late?.started ?? []).filter((id) => out.includes(id) && !seat.slots.includes(id)),
    msg: notSeatedLine(
      slots.filter((id) => id != null && !out.includes(id)),
      c.byId,
    ),
  };
}
