// The Load of a saved lineup kept as his newest act (third money review 12-15, item 3). Load puts a saved lineup in the working lineup; switching
// Late Optimize on afterwards must bring that lineup in, over Late marks he made before it. The Load itself is recorded, per slate: the mode, the
// lineup's id, its slots as loaded (a swap on the card included), the men's names, its Started and Lock men and the time. It is kept in this
// browser so a reload or a slate change between the Load and the switch does not lose it, and it is cleared once Late Optimize has seated
// anything on the slate: from then on his marks are the newer act. Small storage steps and pure helpers; tested in node.
import { SLOTS } from "./slots.js?v=fb72ed2ac42a";
import { heldOf, savedMen } from "./recent-builds.js?v=fb72ed2ac42a";
import { names as namesOf } from "./lateswap-notes.js?v=fb72ed2ac42a";

const loadKey = (slate) => `nbaboard.late.load.${slate}`;
const isList = (v, ok) => Array.isArray(v) && v.length === SLOTS.length && v.every(ok);

/** A stored record made safe, or null when it is not one. Pure. */
export function cleanLoad(r) {
  if (!r || typeof r !== "object") return null;
  if (r.mode !== "Cash" && r.mode !== "GPP") return null;
  if (
    !isList(r.slots, (id) => typeof id === "string" && id) ||
    !isList(r.names, (n) => n === null || typeof n === "string")
  )
    return null;
  if (typeof r.id !== "string" || !Number.isFinite(r.at)) return null;
  const late = r.late ?? null;
  if (late && ![late.started, late.lock].every((l) => Array.isArray(l) && l.every((id) => r.slots.includes(id))))
    return null;
  return { mode: r.mode, id: r.id, slots: r.slots, names: r.names, late, swapped: r.swapped === true, at: r.at };
}

/** Records the Load of saved lineup l into the working lineup. */
export function noteLoad(X, l, byId, at = Date.now()) {
  const slate = X.ctx().name;
  const rec = cleanLoad({
    mode: l.mode,
    id: String(l.id),
    slots: l.slots,
    names: savedMen(l, byId).map((p) => p.name ?? null),
    late: heldOf(l.late, l.slots),
    swapped: l.swapped === true,
    at,
  });
  (X.loads ??= new Map()).set(slate, rec);
  X.tryStore?.(() => localStorage.setItem(loadKey(slate), JSON.stringify(rec)));
}

/** The slate's Load not yet brought into Late Optimize, or null. */
export function readLoad(X, slate) {
  let rec = X.loads?.get(slate) ?? null; // this page's own; the stored one after a reload, or from another window
  if (rec) return rec;
  X.tryStore?.(() => {
    const raw = JSON.parse(localStorage.getItem(loadKey(slate)) ?? "null");
    rec = cleanLoad(raw);
    if (raw && !rec) console.warn(`The last Load kept for ${slate} could not be read, so it is not used`);
  });
  return rec;
}

/** Late Optimize has seated something on the slate: his marks are the newer act until he loads a lineup again. */
export function clearLoad(X, slate) {
  (X.loads ??= new Map()).set(slate, null);
  X.tryStore?.(() => {
    if ((localStorage.getItem(loadKey(slate)) ?? "null") !== "null") localStorage.setItem(loadKey(slate), "null");
  });
}

/**
 * True while the working lineup is still the one loaded: nobody in it is from elsewhere, and each man of the lineup is in it, or is not there for
 * a reason Load itself has (off the slate, locked on the board and held as a lock, or excluded and left out). work: 8 ids or null. Pure.
 */
export function stillLoaded(slots, work, c) {
  const away = (id) => !c.byId.has(id) || c.picks.locked.includes(id) || c.picks.excluded.includes(id);
  return work.every((id) => id == null || slots.includes(id)) && slots.every((id) => work.includes(id) || away(id));
}

/** The words for men of a loaded lineup who are excluded on the board (Load left them out of the working lineup; Late Optimize brings the whole
 *  lineup in), or null. Pure. */
export function excludedLine(slots, c) {
  const ex = slots.filter((id) => c.picks.excluded.includes(id));
  return ex.length ? `In the lineup you loaded but excluded on the board: ${namesOf(ex, c.byId)}.` : null;
}
