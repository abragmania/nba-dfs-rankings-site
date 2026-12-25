// Late Optimize's seating of a lineup brought in (the switch, a card's Late swap, a saved lineup's Load), moved out of lateswap-panel.js at
// this seam when it passed 600 lines (G19, 12-15). Pure: the clock and the board context are passed in. lateswap-panel.js re-exports them.
import { slateRefMs, startedSplit } from "./lateswap.js?v=c7b8009a90b2";
import { gameMarks, startedOfGames, seatMarked } from "./late-optimize.js?v=c7b8009a90b2";
import { names } from "./lateswap-notes.js?v=c7b8009a90b2";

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

/** The men of a lineup brought in that its seating left out (their game had not started), each at the slot the lineup gives him; null elsewhere and
 *  for a lineup with none left out. `brought`: the lineup's slots as brought in; `seated`: the slots the seating gave. Pure. */
export function waitingOf(brought, seated) {
  const out = brought.map((id) => (id != null && !seated.includes(id) ? id : null));
  return out.some((id) => id != null) ? out : null;
}

/**
 * The men of a lineup brought in who were left out because their game had not started, seated once it has (his Started mark on the game, or its tip;
 * walkthrough 12-24: marking a game Started after Late swap on a lineup left that game's men out, while marking it first seated them). Each goes to the slot the
 * lineup gave him, only while that slot is empty and he is not in the slots already; one whose slot another man holds is not seated and is named (G62).
 * waiting: waitingOf's slots, or null; started: the started set (lsView's). Returns { slots, waiting (the men still waiting, or null), seated, blocked: [{ id, i, by }] }. Pure.
 */
export function seatBrought(slots, waiting, started) {
  const out = [...slots],
    left = waiting ? [...waiting] : [],
    seated = [],
    blocked = [];
  left.forEach((id, i) => {
    if (id == null) return;
    if (out.includes(id)) {
      left[i] = null; // he is in the slots by his own hand: his place is his
      return;
    }
    if (!started.has(id)) return;
    left[i] = null;
    if (out[i] == null) {
      out[i] = id;
      seated.push(id);
    } else blocked.push({ id, i, by: out[i] });
  });
  return { slots: out, waiting: left.some((id) => id != null) ? left : null, seated, blocked };
}

/**
 * The waiting men a lineup he has taken out of the page (the DK file, a saved Late lineup) still holds: each stays only while every lineup taken holds him in the
 * slot he waits for. Late Optimize may have put another man there, and DraftKings then holds that man, so seating the waiting one at his tip would build around a
 * man the entry no longer has (money review 12-24, item 1). lineups: each an array of 8 dk_ids in slot order, as written. Returns { waiting (or null), dropped }. Pure.
 */
export function keepHeld(waiting, lineups) {
  if (!waiting || !lineups.length) return { waiting: waiting ?? null, dropped: [] };
  const dropped = [];
  const left = waiting.map((id, i) => {
    if (id == null) return null;
    if (lineups.every((l) => l[i] === id)) return id;
    dropped.push(id);
    return null;
  });
  return { waiting: left.some((id) => id != null) ? left : null, dropped };
}

/** The words for the waiting men keepHeld let go, or null with none (G62). where: "the DK file" or "the lineup you saved". Pure. */
export function letGoLine(dropped, byId, where) {
  if (!dropped.length) return null;
  const one = dropped.length === 1;
  return `${names(dropped, byId)} ${one ? "is" : "are"} no longer waiting for ${one ? "his" : "their"} game: ${where} does not hold ${one ? "him" : "them"} in ${one ? "his" : "their"} slot, so ${one ? "he does" : "they do"} not come into the slots when the game starts.`;
}

/** The words for the men seatBrought seated and the ones it could not, or null with neither (G62). slotName(i): the slot's DraftKings name. Pure. */
export function broughtLine(res, byId, slotName) {
  const parts = [];
  if (res.seated.length)
    parts.push(
      `${names(res.seated, byId)} ${res.seated.length === 1 ? "is" : "are"} in ${res.seated.length === 1 ? "his slot" : "their slots"} from the lineup you brought in: the game has started.`,
    );
  for (const b of res.blocked)
    parts.push(
      `${names([b.id], byId)}'s game has started, but his ${slotName(b.i)} slot holds ${names([b.by], byId)}, so he is not in the slots.`,
    );
  return parts.length ? parts.join(" ") : null;
}

/** The words for the men of a lineup brought in who are not seated, or null with none (G62). Pure. */
function notSeatedLine(dropped, byId) {
  if (!dropped.length) return null;
  const one = dropped.length === 1;
  return `${dropped.length} ${one ? "man" : "men"} of the lineup you brought in ${one ? "is" : "are"} not in the slots (${names(dropped, byId)}): the game has not started. Lock the ones you want to keep; the rest come into their slots when their game is marked Started or tips.`;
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
