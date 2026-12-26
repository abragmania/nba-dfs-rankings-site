// What Adam is trying on the Cash ranks screen (Adam 1:59 PM 12-16): a list of { kind, id }, kinds "lock", "excl", "in" and "out", in the order he pressed them. It is temporary and this screen's alone:
// the page holds it in memory (cash-view.js), nothing here is sent to a save, and no other tab reads it. A man is Out or he is not; Lock and Exclude shut each other out; In on a Questionable man says
// he is playing. Pure ES module, no clock, no disk.
import { isNum, outFor } from "./figures.js?v=8ee5c77b97bd";

export const has = (list, kind, id) => list.some((c) => c.kind === kind && c.id === id);
export const idsOf = (list, kind) => list.filter((c) => c.kind === kind).map((c) => c.id);
const without = (list, id, kinds) => list.filter((c) => c.id !== id || !kinds.includes(c.kind));

/** What each kind cannot stand beside: turning it on takes these off him. */
const CLEARS = {
  lock: ["lock", "excl"],
  excl: ["excl", "lock"],
  in: ["in", "out"],
  out: ["lock", "excl", "in", "out"],
};

/**
 * The list after a press of one of his four buttons: a second press takes a change off. In on a man sitting here brings him back; on a Questionable man (questionable) it also says he is playing; on a
 * healthy man it changes nothing, since In is how he already stands (the same list comes back). Pure.
 */
export function press(list, kind, id, { questionable = false } = {}) {
  if (has(list, kind, id)) return list.filter((c) => c.kind !== kind || c.id !== id);
  if (kind === "in" && !questionable) return has(list, "out", id) ? without(list, id, ["out"]) : list;
  return [...without(list, id, CLEARS[kind]), { kind, id }];
}

/** Whether a change reaches the search (an In changes only what the screen says of a man). Pure. */
export const changesSearch = (list) => list.some((c) => c.kind !== "in");

const KIND_WORD = { lock: "locked", excl: "excluded", in: "in", out: "out" };
/** The changes as the panel's tags: [{ kind, id, words }], "Camara out". nameOf(id) -> his short name. Pure. */
export const tagsOf = (list, nameOf) => list.map((c) => ({ ...c, words: `${nameOf(c.id)} ${KIND_WORD[c.kind]}` }));

/**
 * The list against the board as it stands now: { list, dropped: [a plain sentence for each man it lost] }. A man off the slate, or really Out now, leaves it; a lock on a man now Doubtful goes, since
 * the lineups leave him out; an In goes with the tag it answered. The same list comes back when nothing left. rowOf(id) -> his real board row or null; doubtful(id), questionable(id) -> his tag now;
 * nameOf(id). Pure.
 */
export function settle(list, { rowOf, doubtful, questionable, nameOf }) {
  const dropped = new Map();
  const keep = list.filter((c) => {
    const p = rowOf(c.id),
      why = !p
        ? "is no longer on this slate"
        : outFor(p, { engine: true })
          ? "is Out for real now"
          : c.kind === "lock" && doubtful(c.id)
            ? "is Doubtful now, so no lineup uses him"
            : c.kind === "lock" && !isNum(p.projection)
              ? "has no projection now, so no lineup can use him"
              : c.kind === "in" && !questionable(c.id)
                ? "is no longer Questionable"
                : null;
    if (why) dropped.set(c.id, `${nameOf(c.id)} ${why}.`);
    return !why;
  });
  return dropped.size ? { list: keep, dropped: [...dropped.values()] } : { list, dropped: [] };
}

/** The saved picks not on the screen yet: { locked, excluded } (ids). A man already sitting, locked or excluded here is left as Adam has him. Pure. */
export function savedNotHere(list, saved) {
  const free = (ids) => (ids ?? []).filter((id) => !list.some((c) => c.id === id && c.kind !== "in"));
  return { locked: free(saved?.locked), excluded: free(saved?.excluded) };
}
/** The list with his saved picks brought in as temporary changes. Pure. */
export function bringSaved(list, saved) {
  const { locked, excluded } = savedNotHere(list, saved);
  return [...list, ...locked.map((id) => ({ kind: "lock", id })), ...excluded.map((id) => ({ kind: "excl", id }))];
}

/** The live lineup against the untouched one: { fresh: Set of the ids that came in, gone: [ids that left], diff (the total's change) }. Nothing to compare with: no change at all. Pure. */
export function lineupChange(now, base) {
  if (!now?.ids || !base?.ids) return { fresh: new Set(), gone: [], diff: null };
  const was = new Set(base.ids),
    is = new Set(now.ids);
  return {
    fresh: new Set(now.ids.filter((id) => !was.has(id))),
    gone: base.ids.filter((id) => !is.has(id)),
    diff: isNum(now.total) && isNum(base.total) ? Math.round((now.total - base.total) * 10) / 10 : null,
  };
}
