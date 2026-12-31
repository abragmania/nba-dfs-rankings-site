// What each press on the Entries page does (the buttons' data-a). act (entries-main.js) sends one op after another and says the answer beside
// the button; choosing a name, paging and closing a message are the page's own and ask the server nothing.
import { act, draw, keep, load, setView } from "./entries-main.js?v=fd37940e37b0";
import { gppNumber } from "./assign-order.js?v=fd37940e37b0";
import { isCashSpot } from "./spot-name.js?v=fd37940e37b0";
import { nextPick } from "./lineups-tab.js?v=fd37940e37b0";
import {
  cashInGpp,
  countsOf,
  fileSign,
  filledLines,
  heldWhy,
  isUntouched,
  isEmpty,
  openedLines,
  plural,
  priceGroups,
  reoptOp,
  selection,
  spread,
  spreadAll,
} from "./entries-plan.js?v=fd37940e37b0";
import { onSite } from "./site-ro.js?v=fd37940e37b0";
import { ROLL_ACTS, freshRolls, rollAll } from "./entries-reopt-acts.js?v=fd37940e37b0";
import { ONE_ACTS } from "./entries-one-acts.js?v=fd37940e37b0";

function saveFile(text, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** His DraftKings file, first or newer. */
export function openText(E, text, fileName) {
  const first = !E.M;
  act(null, "top", { op: "openFile", text, fileName }, (j) => {
    if (!j.opened) return {};
    E.sent = null;
    E.change = null;
    if (E.view && E.view !== "places" && countsOf(j.model).noName) setView("places"); // names come first, wherever he was
    const lines = openedLines(j.opened, { first });
    return { lines, kind: "warn" };
  });
}

const contestOf = (E, key) => E.M.contests.find((c) => (c.id || c.name) === key);
const entriesIn = (contests) => contests.flatMap((c) => c.entries);

/**
 * Gives entries their names. pairs() is read when its turn comes, from what the page has by then; entries that have the name are left out. An
 * entry he puts in Cash himself is remembered as his choice (E.kept): where the file had it in Cash already there is nothing to send.
 */
function name(E, el, pairs) {
  let was = null;
  act(
    el,
    "names",
    () => {
      const has = new Map(entriesIn(E.M.contests).map((e) => [e.entryId, e.name])),
        all = pairs().filter(([id]) => has.has(id)),
        todo = all.filter(([id, n]) => has.get(id) !== n);
      was = new Set(E.kept);
      for (const [id, n] of all) {
        if (n != null && isCashSpot(n)) E.kept.add(id);
        else E.kept.delete(id);
      }
      keep();
      if (todo.length) return { op: "nameEntries", pairs: todo, mapFp: E.M.mapFp };
      if (was.size !== E.kept.size) E.undo = { pairs: [], drop: [], kept: was };
      return null;
    },
    (j) => {
      if (j.named) E.undo = { pairs: j.named.prior, drop: j.named.made, kept: was };
      else {
        E.kept = was; // refused, so the names stand as they were
        keep();
      }
    },
  );
}

/** Changes what the list is filtered by and shows it. What was selected is let go, so nothing unseen is ever re-optimized. */
function filterBy(E, filter, words = E.words) {
  E.filter = filter;
  E.words = words;
  E.find = "";
  E.sel.clear();
  E.anchor = null;
  delete E.notes.list;
  setView("list");
}

const without = (E, id) => E.filter.filter((f) => f.id !== id);
const manAs = (E, id, how) => ({ id, how, name: E.M.men[id]?.name });

/** A With chip's switch. It changes no lineup on show, so the selection stays. */
function takeOrKeep(E, id, take) {
  E.filter = E.filter.map((f) => (f.id === id ? { ...f, take } : f));
  delete E.notes.list;
  draw(true);
}

/** Sends the selected lineups to be re-optimized, opens the view that shows them and starts the first roll. replace: the draft waiting now is let go. */
function reoptimize(E, el, replace) {
  act(
    el,
    "list",
    () => {
      const op = reoptOp(E.M, E, E.sel);
      return op.names.length ? { ...op, replace } : null;
    },
    (j) => {
      if (j.refused || !j.model.draft) return {};
      E.sel.clear();
      E.done = null;
      freshRolls(E);
      setView("rolls");
      rollAll(E, null);
      return { at: "started", kind: "warn" };
    },
  );
}

function openChange(E, el, which) {
  if (E.change?.name === which) {
    E.change = null;
    return draw(true);
  }
  E.change = { name: which, lineups: null, men: {} };
  E.looking = which;
  draw(true);
  act(el, "lineups", { op: "savedFor", name: which }, (j) => {
    if (E.change?.name !== which) return;
    E.change = j.savedFor ? { name: which, lineups: j.savedFor.lineups, men: j.savedFor.men } : null;
  });
}

function fill(E, el, replace) {
  const names = (E.M?.names ?? []).filter((n) => gppNumber(n.name) !== null);
  if (!replace && E.savedGpp && names.length && !names.some((n) => isEmpty(n.lineup))) {
    E.notes.lineups = {
      kind: "warn",
      lines: ["Every GPP name has a lineup already. Put your saved lineups in their place?"],
      buttons: [{ a: "refill", words: "Replace them, in order" }],
    };
    return draw(true);
  }
  act(el, "lineups", { op: "fillInOrder", replace }, (j) => {
    if (j.refused || !j.filled) return {};
    E.change = null;
    const { refused, skipped } = j.filled;
    return { lines: filledLines(j.filled, E.labelOf), kind: refused.length || skipped.length ? "warn" : "ok" };
  });
}

export function download(E, el) {
  act(
    el,
    "top",
    () => ({ op: "download", kind: "changed", fp: E.M.fp }),
    (j) => {
      const f = j.file;
      if (!f) return {};
      saveFile(f.text, f.fileName);
      E.sent = fileSign(j.model);
      const lines = [
        f.warning,
        f.leftOut.length
          ? `${plural(f.leftOut.length, "entry has", "entries have")} no lineup and ${f.leftOut.length === 1 ? "is" : "are"} not in the file.`
          : null,
        f.saveError && !onSite() ? `The app could not keep its own copy: ${f.saveError}` : null,
      ].filter(Boolean);
      return { lines, kind: "warn" };
    },
  );
}

const ACTS = {
  view: (E, el) => setView(el.dataset.v),
  man: (E, el) => filterBy(E, [...without(E, el.dataset.v), manAs(E, el.dataset.v, "with")]),
  without: (E, el) => filterBy(E, [...without(E, el.dataset.v), manAs(E, el.dataset.v, "without")]),
  only: (E, el) => filterBy(E, [manAs(E, el.dataset.v, "with")], null), // the Out line: that one man alone
  unman: (E, el) => filterBy(E, without(E, el.dataset.v)),
  keepman: (E, el) => takeOrKeep(E, el.dataset.v, false),
  takeman: (E, el) => takeOrKeep(E, el.dataset.v, true),
  tag: (E, el) => filterBy(E, E.filter, { kind: "tag", text: el.dataset.v }),
  word: (E, el) => filterBy(E, E.filter, { kind: "find", text: el.dataset.v }),
  unword: (E) => filterBy(E, E.filter, null),
  pick(E, el) {
    const n = E.M.names.find((x) => x.name === el.dataset.v),
      why = heldWhy(n),
      at = `card:${n.name}`;
    if (why && !E.notes[at]) E.notes[at] = { kind: "warn", lines: [why] };
    else delete E.notes[at];
    if (!why) {
      const free = selection(E.M, E, E.sel).free.map((x) => x.name),
        next = nextPick(E.sel, n.name, free, { shift: E.shift, anchor: E.anchor });
      E.sel = new Set(next.sel);
      E.anchor = next.anchor;
    }
    delete E.notes.list;
    draw(true);
  },
  all(E) {
    const { free, picked } = selection(E.M, E, E.sel);
    E.sel = new Set(picked.length === free.length ? [] : free.map((n) => n.name));
    delete E.notes.list;
    draw(true);
  },
  reopt(E, el) {
    const d = E.M.draft;
    if (!d || isUntouched(E.M, E.reo)) return reoptimize(E, el, d != null);
    const n = selection(E.M, E, E.sel).picked.length;
    E.notes.list = {
      kind: "warn",
      lines: [
        `${plural(d.names.length, "lineup is", "lineups are")} being re-optimized already and not confirmed. Starting over drops the new versions; your entries stay as they are.`,
      ],
      buttons: [
        { a: "view", v: "rolls", words: "Go on with those" },
        { a: "restart", words: n === 1 ? "Start over with this one" : `Start over with these ${n}` },
      ],
    };
    draw(true);
  },
  restart: (E, el) => reoptimize(E, el, true),
  choose(E, el) {
    E.chosen = el.dataset.v;
    E.looking = null;
    draw(true);
  },
  look(E, el) {
    E.looking = E.onPhone?.() && E.looking === el.dataset.v ? null : el.dataset.v; // on the phone the lineup opens under its name, and a second tap closes it
    draw(true);
  },
  page(E, el) {
    E.pickFrom = Math.max(0, Number(el.dataset.v));
    draw(true);
  },
  close(E, el) {
    const key = el.dataset.v;
    if (key.startsWith("said:")) delete E.notes[key.slice(5)];
    else if (key === "failed") E.failed = null;
    else E.closed.add(key);
    if (key.startsWith("server:")) act(null, "top", { op: "dismissNotes", notes: E.M.notes });
    draw(true);
  },
  entry(E, el) {
    const id = el.dataset.v,
      want = E.chosen,
      now = cashInGpp(E.M, E.kept).has(id) ? null : entriesIn(E.M.contests).find((e) => e.entryId === id)?.name;
    name(E, el, () => [[id, now === want ? null : want]]); // a click on a box that has the name already takes it off
  },
  contest(E, el) {
    const want = E.chosen;
    name(E, el, () => contestOf(E, el.dataset.v).entries.map((e) => [e.entryId, want]));
  },
  group(E, el) {
    const want = el.dataset.v === "cash" ? "Cash" : E.chosen;
    name(E, el, () =>
      entriesIn(priceGroups(E.M.contests).find((g) => g.key === el.dataset.v).contests).map((e) => [e.entryId, want]),
    );
  },
  everyone(E, el) {
    name(E, el, () => spreadAll(E.M.contests));
  },
  spread(E, el) {
    name(E, el, () => spread(contestOf(E, el.dataset.v), Number(el.dataset.n)));
  },
  undo(E, el) {
    const back = E.undo;
    if (!back) return;
    const { kept, ...names } = back,
      put = () => {
        E.kept = kept;
        keep();
      };
    if (names.pairs.length)
      return act(
        el,
        "names",
        () => ({ op: "nameEntries", ...names, mapFp: E.M.mapFp }),
        (j) => {
          if (!j.refused) put();
        },
      );
    put();
    E.undo = null;
    draw(true);
  },
  change: (E, el) => openChange(E, el, el.dataset.v),
  put(E, el) {
    const which = E.change.name;
    act(el, "lineups", { op: "putLineup", name: which, lineupId: el.dataset.v }, (j) => {
      if (j.put && E.change?.name === which) {
        E.change = null;
        E.hover = null;
      }
    });
  },
  fill: (E, el) => fill(E, el, false),
  refill: (E, el) => fill(E, el, true),
  yes(E, el) {
    const again = Object.values(E.notes).find((n) => n?.again)?.again;
    if (again) act(el, again.at, again.body, again.done);
  },
  download,
  took(E, el) {
    act(el, "top", { op: "wentThrough" }, (j) => {
      if (!j.went) return {};
      E.sent = null;
      E.through = true;
      keep();
      const { entries, skipped } = j.went;
      return {
        kind: skipped.length ? "warn" : "ok",
        brief: !skipped.length,
        lines: [
          `DraftKings has ${plural(entries, "entry", "entries")} from that file.`,
          ...[...new Set(skipped.map((s) => s.reason))].map(
            (why) =>
              `${plural(skipped.filter((s) => s.reason === why).length, "entry was", "entries were")} left as before: ${why}`,
          ),
        ],
      };
    });
  },
  keepBack: (E, el) => act(el, "lineups", { op: "keepTakenBack", spot: el.dataset.v }),
  dkBack: (E, el) => act(el, "lineups", { op: "undoSpot", spot: el.dataset.v }),
  useSaved(E, el) {
    const w = E.M.waitingPlaces.find((x) => x.name === el.dataset.v);
    act(el, "lineups", { op: "syncConfirm", spot: w.name, confirmOut: true, confirmMen: w.confirmMen });
  },
  again: (E) => {
    E.failed = null;
    E.has = null;
    draw(true);
    load();
  },
};

export function onAct(el, E) {
  for (const [at, n] of Object.entries(E.notes)) if (n?.brief) delete E.notes[at]; // it said its word; the next press takes it away
  (ACTS[el.dataset.a] ?? ROLL_ACTS[el.dataset.a] ?? ONE_ACTS[el.dataset.a])?.(E, el); // looked up at the press: the two files need each other
}
