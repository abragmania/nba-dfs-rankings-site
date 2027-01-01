// What the presses of the one-lineup screen do (the buttons' data-a in entries-one.js): opening a lineup by itself, going back, the list of
// players. The server keeps one set of new lineups at a time, so a lineup opened from the list is one of its own, let go again untouched.
import { act, draw, keepReo, setView } from "./entries-main.js?v=e7dc6eeb05b0";
import { heldWhy, isUntouched, plural, reoptOp } from "./entries-plan.js?v=e7dc6eeb05b0";
import { reoSign } from "./entries-reo-settings.js?v=e7dc6eeb05b0";
import { kindOf } from "./entries-cards.js?v=e7dc6eeb05b0";
import { menSign } from "./entries-reopt.js?v=e7dc6eeb05b0";
import { findFive, freshRolls } from "./entries-reopt-acts.js?v=e7dc6eeb05b0";

/** What the list of players was read for; another pull, a new board or a game that starts makes it old. */
const signOf = (E) =>
  JSON.stringify([kindOf(E.one.name), E.M.pull, E.M.boardStamp, E.M.games.filter((g) => g.started).length]);

/** Reads every man of the slate, when the ones on the page are old. */
export function freshPool(E) {
  const one = E.one;
  if (!one || !E.M?.draft || one.sign === signOf(E)) return;
  one.sign = signOf(E);
  act(null, "pool", { op: "pool", name: one.name }, (j) => {
    if (j.pool) one.men = j.pool.men;
  });
}

/** Five he has seen stay among the choices; a roll still under way keeps its own until it lands. */
const closeFive = (E) => {
  if (E.five?.landed) E.five = null;
};

function show(E, name, from) {
  closeFive(E);
  delete E.notes.rolls;
  delete E.notes.list;
  E.one = { ...E.one, name, from, pos: E.one?.pos ?? null, find: "" };
  setView("one");
  freshPool(E);
}

/** Opens a lineup from the list in a set of its own; the set waiting now is let go. */
function start(E, el, name) {
  act(
    el,
    "list",
    () => {
      // the filter is not this press's: only the men set for this re-optimize go with it
      const { locks, excludes } = reoptOp(E.M, { reo: E.reo }, new Set());
      return { op: "draftStart", names: [name], locks, excludes, replace: E.M.draft != null };
    },
    (j) => {
      if (j.refused || !j.model.draft) return {};
      E.sel.clear();
      E.done = null;
      freshRolls(E);
      E.reoSigned = reoSign(E.reo);
      keepReo();
      show(E, name, "list");
      return { at: `card:${name}`, kind: "warn" };
    },
  );
}

/** Goes back to where he came from, or to another view, at the card of the lineup he had open. */
function leave(E, to = E.one.from) {
  const { name } = E.one;
  closeFive(E);
  setView(to);
  const card = [...document.querySelectorAll('#entries [data-a="open"]')].find((b) => b.dataset.v === name);
  card?.closest(".en-card").scrollIntoView({ block: "center" });
}

export const ONE_ACTS = {
  open(E, el) {
    const name = el.dataset.v,
      why = heldWhy(E.M.names.find((n) => n.name === name) ?? { block: null });
    if (E.view === "rolls") return show(E, name, "rolls");
    if (why) {
      E.notes[`card:${name}`] = { kind: "warn", lines: [why] };
      return draw(true);
    }
    const d = E.M.draft;
    if (d?.names.some((x) => x.name === name)) return show(E, name, "list");
    if (!d || isUntouched(E.M, E.reo)) return start(E, el, name);
    E.notes.list = {
      kind: "warn",
      lines: [
        `${plural(d.names.length, "lineup is", "lineups are")} being re-optimized already and not confirmed. Starting over with ${name} drops the new versions; your entries stay as they are.`,
      ],
      buttons: [
        { a: "view", v: "rolls", words: "Go on with those" },
        { a: "openOver", v: name, words: `Start over with ${name}` },
      ],
    };
    draw(true);
  },
  openOver: (E, el) => start(E, el, el.dataset.v),
  oneOf: (E, el) => show(E, el.dataset.v, E.one.from),
  oneBack(E, el) {
    if (E.one.from !== "list" || !isUntouched(E.M, E.reo) || E.rolling || E.M.run?.running) return leave(E);
    act(el, "list", { op: "draftDiscard" }, (j) => {
      if (j.refused) return {};
      freshRolls(E);
      leave(E);
      return {};
    });
  },
  useOne: (E) => leave(E, "rolls"), // where Confirm is: the lineup he picked is not in his entries before that
  rollOneFive: (E, el) => findFive(E, el, el.dataset.v, E.five?.name !== el.dataset.v),
  clearMen(E, el) {
    const name = el.dataset.v,
      d = E.M.draft.names.find((x) => x.name === name);
    if (!E.touched.has(name)) E.touched.set(name, menSign(d));
    E.last = name;
    for (const [i, man] of [...d.locks, ...d.excludes].entries())
      act(i ? null : el, `card:${name}`, { op: "draftMan", name, man, as: null }); // a button already at work takes no second press
  },
  poolPos(E, el) {
    E.one.pos = el.dataset.v || null;
    draw(true);
  },
};
