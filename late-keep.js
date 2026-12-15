// Late Optimize keeps Adam's own marks across a reload (walkthrough 12-14, fix 2): the men in its slots, his Lock pins, his hand Started
// marks and his started-game marks, per slate, in this browser (a per-viewer convenience, as his typed settings are). Pure helpers plus
// two small storage steps; a stored record that cannot be used is counted and said (G62), never silently dropped.
import { SLOTS } from "./slots.js";

export const lateKey = (slate) => `nbaboard.late.${slate}`;

/** The part of the mode's state that is his own marks: slots, Lock pins, hand Started marks, started-game marks. Pure. */
export const packLate = (ls) => ({
  slots: ls.slots,
  userPins: ls.userPins,
  handStarted: ls.handStarted ?? [],
  marks: ls.marks ?? {},
});

/**
 * A stored record read back. byId: the slate's men now. Returns { keep } (the marks to restore, or null when nothing was stored), { dropped }
 * (how many stored men are no longer on the slate and were not seated) and { bad } (why the record could not be read, or null). Pure.
 */
export function readLate(text, byId) {
  if (text == null) return { keep: null, dropped: 0, bad: null };
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { keep: null, dropped: 0, bad: `could not be read (${e.message})` };
  }
  const slots = raw?.slots;
  if (!Array.isArray(slots) || slots.length !== SLOTS.length || slots.some((id) => id != null && typeof id !== "string"))
    return { keep: null, dropped: 0, bad: "is not a lineup of 8 slots" };
  let dropped = 0;
  const seat = slots.map((id) => {
    if (id == null) return null;
    if (byId.has(id)) return id;
    dropped++;
    return null;
  });
  const userPins = (Array.isArray(raw.userPins) ? raw.userPins : []).filter(
    (i) => Number.isInteger(i) && i >= 0 && i < SLOTS.length && seat[i] != null,
  );
  const handStarted = (Array.isArray(raw.handStarted) ? raw.handStarted : []).filter((id) => seat.includes(id));
  const marks = Object.fromEntries(
    Object.entries(raw.marks && typeof raw.marks === "object" ? raw.marks : {}).filter(([, v]) => typeof v === "boolean"),
  );
  const any = seat.some((id) => id != null) || Object.keys(marks).length > 0;
  return { keep: any ? { slots: seat, userPins, handStarted, marks } : null, dropped, bad: null };
}

/** Reads this slate's stored marks. Returns readLate's answer; an unusable record is a message in `bad` (named by the caller). */
export function loadLate(X, name) {
  let text = null;
  X.tryStore?.(() => {
    text = localStorage.getItem(lateKey(name));
  });
  return readLate(text, X.ctx().byId);
}

/** Writes the marks when they changed since the last write. Only the slate the state belongs to (ls.slate) is written, so a slate change
 *  in flight never overwrites the other slate's marks. */
export function storeLate(X) {
  const ls = X.P.ls;
  if (!ls || ls.slate == null || ls.slate !== X.ctx().name) return;
  const text = JSON.stringify(packLate(ls));
  if (X.lateStored === `${ls.slate}|${text}`) return;
  X.lateStored = `${ls.slate}|${text}`;
  X.tryStore?.(() => localStorage.setItem(lateKey(ls.slate), text));
}

/** The words for what a restore could not use, or null. */
export function keepNote(bad, dropped) {
  if (bad) return `Your saved Late Optimize marks ${bad}, so you start with open slots.`;
  if (dropped) return `${dropped} ${dropped === 1 ? "man" : "men"} of your saved Late Optimize slots ${dropped === 1 ? "is" : "are"} no longer on this slate and ${dropped === 1 ? "was" : "were"} not seated.`;
  return null;
}
