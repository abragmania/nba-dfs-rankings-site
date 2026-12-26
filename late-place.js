// Where Late Optimize seats the men Adam marks (Adam 12:26 PM 12-19): a Started man holds exactly the spot Adam put him in; a Lock man is in
// every lineup at whatever spot works, so the slot he is drawn in is only a seat, and he gives it up when a Started man or another Lock needs
// it. A change is refused only when no seating of everybody exists, naming the men in the way. Pure ES module: no clock, page or network.
import { SLOTS } from "./slots.js?v=4534db941014";

const plays = (p) => p?.roster_positions ?? [];

/** Slot idx emptied, whoever sat there (a started man too: the working lineup is his to change). Pure. */
export function takeOut(ls, idx) {
  return { slots: ls.slots.map((id, i) => (i === idx ? null : id)), userPins: ls.userPins.filter((i) => i !== idx) };
}

/**
 * Seats man `id` in `slots` (changed in place, only on success): an open slot he can play first, in roster order, else one held by a Lock man
 * who can himself be moved on. x: { started: Set of dk_id that never move, can(id, i) }; seen collects the slots tried. Returns whether he is seated.
 */
function seat(slots, id, x, seen) {
  const open = SLOTS.findIndex((_, i) => slots[i] == null && x.can(id, i));
  if (open >= 0) {
    slots[open] = id;
    return true;
  }
  for (let i = 0; i < SLOTS.length; i++) {
    if (seen.has(i) || x.started.has(slots[i]) || !x.can(id, i)) continue;
    seen.add(i);
    if (!seat(slots, slots[i], x, seen)) continue;
    slots[i] = id;
    return true;
  }
  return false;
}

/** The men in the way when `id` could not be seated: everyone in a slot that he, or a Lock man who was asked to move for him, can play. */
function inTheWay(slots, id, x, seen) {
  const asked = [id, ...[...seen].map((i) => slots[i])];
  return SLOTS.flatMap((slot, i) =>
    slots[i] != null && asked.some((a) => x.can(a, i))
      ? [`${x.rowOf(slots[i])?.name ?? slots[i]} (${slot}, ${x.started.has(slots[i]) ? "Started" : "Lock"})`]
      : [],
  ).join(", ");
}

/** The Lock marks after a re-seat: a man who had one keeps it at his new slot, and a Lock man who moved or came in gets one, so a seat the page
 *  chose for him is told from a spot Adam chose (lsView's `check`). unmarked: a Started man Adam has just put in his spot, who carries none. */
function marksFor(ls, slots, started, unmarked = null) {
  const had = new Set(ls.userPins.map((i) => ls.slots[i]));
  return slots.flatMap((id, i) =>
    id != null && id !== unmarked && (had.has(id) || (!started.has(id) && ls.slots[i] !== id)) ? [i] : [],
  );
}

/**
 * The player list's lock in Late Optimize. ls: { slots, userPins }; idx: the position tab's slot (tabSlot), null on ALL; started: Set of the
 * dk_ids that count as Started (their game has tipped or is marked started, or his S mark); rowOf: dk_id -> his row.
 * A man not started becomes a Lock at any seat that fits; pressed again he comes out. A Started man goes to the tab's slot, moving there when he
 * sits elsewhere and replacing a Started man who holds it; from ALL, to the first slot free for him; pressed again from the same tab, or from
 * ALL, he comes out. Returns { ls, at } (at: his slot, null when taken out) or { msg } saying why nothing changed. Pure.
 */
export function lockAt(ls, player, idx, { started, rowOf = () => null }) {
  const id = player.dk_id,
    was = ls.slots.indexOf(id),
    isStarted = started.has(id);
  if (was >= 0 && (!isStarted || idx == null || idx === was)) return { ls: takeOut(ls, was), at: null };
  if (isStarted && idx != null && !plays(player).includes(SLOTS[idx]))
    return { msg: `${player.name} cannot play ${SLOTS[idx]} (he plays ${plays(player).join(", ")}).` };
  const row = (who) => (who === id ? player : rowOf(who)),
    x = { started, rowOf: row, can: (who, i) => plays(row(who)).includes(SLOTS[i]) };
  return isStarted ? startedAt(ls, player, idx, was, x) : lockAnywhere(ls, player, x);
}

/** A man whose game has not started, seated as a Lock. */
function lockAnywhere(ls, player, x) {
  const slots = [...ls.slots],
    seen = new Set();
  if (!seat(slots, player.dk_id, x, seen))
    return {
      msg: `${player.name} (${plays(player).join(", ")}) was not locked: no spot can be opened for him. In the way: ${inTheWay(slots, player.dk_id, x, seen)}. Take one out first.`,
    };
  return { ls: { slots, userPins: marksFor(ls, slots, x.started) }, at: slots.indexOf(player.dk_id) };
}

/** A Started man put at slot idx, or at the first slot that can be his when idx is null. A Lock man sitting there moves on. */
function startedAt(ls, player, idx, was, x) {
  const id = player.dk_id;
  const mine = SLOTS.flatMap((_, i) => (x.can(id, i) ? [i] : []));
  const targets =
    idx != null
      ? [idx]
      : [
          ...mine.filter((i) => ls.slots[i] == null),
          ...mine.filter((i) => ls.slots[i] != null && !x.started.has(ls.slots[i])),
        ];
  let stuck = null;
  for (const to of targets) {
    const slots = ls.slots.map((man, i) => (i === was ? null : man)),
      sitting = slots[to],
      seen = new Set();
    slots[to] = id;
    if (sitting == null || x.started.has(sitting) || seat(slots, sitting, x, seen))
      return { ls: { slots, userPins: marksFor(ls, slots, x.started, id) }, at: to };
    stuck ??= `${x.rowOf(sitting)?.name ?? sitting}, a Lock drawn at ${SLOTS[to]}, has no other spot. In the way: ${inTheWay(slots, sitting, x, seen)}. Take one out first.`;
  }
  if (stuck) return { msg: `${player.name} was not put ${idx == null ? "in a spot" : `at ${SLOTS[idx]}`}: ${stuck}` };
  return {
    msg: `No spot is free for ${player.name} (${plays(player).join(", ")}): Started men hold them all. Press his lock from a position tab to replace one, or take one out.`,
  };
}

/**
 * The slots drawn as a built lineup has them (the one selected): each Lock man sits where that lineup seats him. Nothing changes when the
 * lineup lacks a seated man or has a Started man elsewhere: it was built from other marks. ids: the lineup's 8 men. Returns { slots, userPins }. Pure.
 */
export function seatLike(ls, ids, started) {
  const held = new Set(ls.slots.filter((id) => id != null));
  const same =
    [...held].every((id) => ids.includes(id)) &&
    ls.slots.every((id, i) => id == null || !started.has(id) || ids[i] === id);
  if (!same) return { slots: ls.slots, userPins: ls.userPins };
  const slots = ids.map((id) => (held.has(id) ? id : null));
  return { slots, userPins: marksFor(ls, slots, started) };
}
