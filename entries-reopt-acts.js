// What each press among the Entries page's new lineups does (the buttons' data-a in entries-reopt.js). A roll reads his Build settings as they
// are when its turn comes and only sends them: nothing here changes a setting, a lock or a limit of his board.
import { act, draw, keepReo, setView } from "./entries-main.js?v=fd37940e37b0";
import { applyReo, emptyReo, reoSign } from "./entries-reo-settings.js?v=fd37940e37b0";
import { download } from "./entries-acts.js?v=fd37940e37b0";
import { refillState } from "./settings-panel.js?v=fd37940e37b0";
import { FIVE, menSign, outOf, showingOf, toReplace, toRoll, varianceOf } from "./entries-reopt.js?v=fd37940e37b0";
import { plural } from "./entries-plan.js?v=fd37940e37b0";
import { shortName } from "./card-row.js?v=fd37940e37b0";

const draftName = (E, name) => E.M?.draft?.names.find((d) => d.name === name) ?? null;
const cardAt = (name) => `card:${name}`;
const manName = (E, id) => shortName(E.M.men[id]?.name ?? "this man");

/** What a roll follows of his board: his Build settings and limits as the Lineups page has them, with the variance of this screen. */
function rulesNow(E, variance) {
  const r = applyReo(refillState(E.tryStore, E.slate), E.reo); // the settings for this re-optimize lie over a copy of his
  if (variance) r.settings.GPP.variancePct = variance;
  else delete r.settings.GPP.variancePct;
  return { ...r, variance: variance > 0 };
}

const clearsMen = (E, names) => {
  for (const n of names) {
    E.touched.delete(n);
    E.refused.delete(n);
  }
  if (names.includes(E.last)) E.last = null;
};

/** Sends one roll: op is rollAll, rollOne or choices. The page shows it under way from the press on. */
function send(E, el, op, body = {}) {
  const variance = varianceOf(E.varianceText()),
    name = body.name ?? null,
    at = name === null ? "rolls" : cardAt(name);
  if (variance === null) {
    E.queue = null;
    E.notes.rolls = { kind: "warn", lines: ["Variance must be a number from 0 to 100."] };
    draw(true);
    return Promise.resolve();
  }
  delete E.notes.rolls;
  if (name !== null) delete E.notes[at];
  E.rolling = { name, of: name === null ? E.M.draft.names.filter((d) => !d.picked).length : 1 };
  draw(true);
  let said = null,
    signed = null;
  return act(
    el,
    at,
    async () => {
      said = await E.settle();
      signed = reoSign(E.reo);
      return { op, ...body, ...rulesNow(E, varianceOf(E.varianceText()) ?? variance) }; // read again: the wait can bring in newer settings of his
    },
    (j) => {
      if (!j.refused && name === null) {
        E.reoSigned = signed;
        keepReo();
      }
      if (!j.refused) clearsMen(E, name === null ? E.M.draft.names.map((d) => d.name) : [name]);
      return said ? { lines: [said], kind: "warn" } : {};
    },
  ).then(() => {
    E.rolling = null;
    draw(true);
  });
}

export const rollAll = (E, el) => send(E, el, "rollAll");

/** Rolls one name again; a picked one has its pick taken off first. */
function rollName(E, el, name, op = "rollOne", more = {}) {
  if (draftName(E, name)?.picked) act(null, cardAt(name), { op: "draftPick", name, on: false });
  return send(E, el, op, { name, ...more });
}

/** The next of the lineups being rolled again one after another. */
function next(E) {
  const q = E.queue;
  if (!q) return;
  const name = q.names.shift();
  if (name === undefined) {
    E.queue = null;
    draw(true);
    return;
  }
  rollName(E, null, name).then(() => {
    if (E.queue !== q || E.M?.run?.running) return;
    q.done++; // refused, so nothing will land: its card says why
    next(E);
  });
}

/** A roll has ended and what it made is on the page. Five to choose from leave their card as it was until he picks one. */
export function landed(E) {
  const f = E.five,
    d = f && draftName(E, f.name);
  if (f && !f.landed) {
    const back = showingOf(d ?? {}, f);
    act(null, cardAt(f.name), () => {
      const now = draftName(E, f.name);
      return now && now.showing !== back ? { op: "draftShow", name: f.name, version: back } : null;
    });
    if (f.picked) act(null, cardAt(f.name), { op: "draftPick", name: f.name, on: true });
    act(null, cardAt(f.name), () => null).then(() => {
      f.landed = true;
      draw(true);
      if (E.five === f && E.onPhone?.())
        document.querySelector("#entries .en-five")?.scrollIntoView({ block: "start", behavior: "smooth" }); // they lie under their card, off a phone's screen
    });
  }
  if (E.queue) {
    E.queue.done++;
    next(E);
  }
}

/** Five more for one name; first: the press that opens them. */
export function findFive(E, el, name, first) {
  const d = draftName(E, name);
  if (first) E.five = { name, since: d.versions.length };
  const f = Object.assign(E.five, { was: d.showing, picked: d.picked, landed: false });
  rollName(E, el, name, "choices", { count: FIVE }).then(() => {
    if (E.five !== f || E.M?.run?.running || f.landed) return;
    if (first && draftName(E, name)?.versions.length === f.since)
      E.five = null; // refused: the card says why
    else landed(E);
    draw(true);
  });
}

/** Shows a version and, for a choice, picks it. */
function show(E, el, name, version, pick) {
  act(el, cardAt(name), () => (draftName(E, name)?.showing === version ? null : { op: "draftShow", name, version }));
  if (pick)
    act(null, cardAt(name), () =>
      draftName(E, name)?.showing === version ? { op: "draftPick", name, on: true } : null,
    );
}

/** Starts the same lineups over, with the men to be left out, and rolls them. */
function startOver(E, el, takeOut) {
  const names = E.M.draft.names.map((d) => d.name),
    since = outOf(E.M).filter((id) => !E.M.draft.takeOut.includes(id));
  const locks = (E.reo?.men ?? [])
    .filter((m) => m.on && m.as === "lock" && !takeOut.includes(m.id) && !since.includes(m.id))
    .map((m) => m.id);
  act(
    el,
    "rolls",
    () => ({ op: "draftStart", names, takeOut, locks, excludes: since, replace: true }),
    (j) => {
      if (j.refused) return {};
      freshRolls(E);
      rollAll(E, null);
      return { kind: "warn" };
    },
  );
}

/** Nothing of an earlier set of new lineups is left on the page. */
export function freshRolls(E) {
  Object.assign(E, {
    rolling: null,
    queue: null,
    five: null,
    touched: new Map(),
    refused: new Map(),
    last: null,
    confirming: false,
    reoOpen: false,
    reoFind: "",
  });
  for (const at of Object.keys(E.notes))
    if (at === "rolls" || at === "started" || at.startsWith("card:")) delete E.notes[at];
}

// ---------- the settings for this re-optimize (entries-reo-settings.js) ----------
/** Reads every man of the slate for the panel, when what it has is for another pull or a game has started since. */
export function readReoPool(E) {
  const name = E.M?.draft?.names[0]?.name ?? E.M?.names[0]?.name;
  if (name === undefined) return;
  const sign = JSON.stringify([E.M.pull, E.M.boardStamp, E.M.games.filter((g) => g.started).length]);
  if (E.reoPool?.sign === sign) return;
  const pool = (E.reoPool = { sign, men: E.reoPool?.men ?? null });
  act(null, "reopool", { op: "pool", name }, (j) => {
    if (j.pool) pool.men = j.pool.men;
  }).then(() => {
    if (!pool.men) pool.failed = true;
    draw(true);
  });
}

/**
 * Keeps and shows a change to the settings. Among the new lineups a man goes to every one of them at once: men is [[id, "lock" | "exclude" | null]].
 * From the list they go with Re-optimize.
 */
function reoChanged(E, men = []) {
  keepReo();
  draw(true);
  if (E.view === "list" || !E.M?.draft) return;
  const lines = []; // each answer replaces the one before, so what was refused is carried on
  for (const [man, as] of men) {
    const before = [...lines];
    act(null, "rolls", { op: "draftMan", name: null, man, as }, (j) => {
      lines.push(...[j.refused, ...(j.said ?? [])].filter(Boolean));
      E.last = null;
      return { lines: before, kind: "warn" };
    });
  }
}

function reoAdd(E, id, as) {
  const m = E.reoPool.men.find((x) => x.dk_id === id),
    row = { id, name: m.name, team: m.team, as, on: true };
  E.reo.men = [...E.reo.men.filter((x) => x.id !== id), row];
  E.reoFind = "";
  reoChanged(E, [[id, as]]);
}

const reoRow = (E, el) =>
  el.dataset.n === "man"
    ? E.reo.men.find((m) => m.id === el.dataset.v)
    : E.reo.limits.find((r) => r.at === el.dataset.v);

/** A box of the panel he typed in, or the team or game he picked. */
export function reoTyped(E, el) {
  if (el.dataset.reolim) {
    E.reo.limits.find((r) => r.at === el.dataset.reolim)[el.dataset.side] = el.value;
  } else {
    const [kind, at] = el.value.split(":");
    if (!at || E.reo.limits.some((r) => r.at === at)) return;
    E.reo.limits.push({ at, kind, min: "", max: "", on: true });
  }
  reoChanged(E);
}

const REO_ACTS = {
  reo(E) {
    E.reoOpen = !E.reoOpen;
    E.reoFind = "";
    draw(true);
    if (E.reoOpen) readReoPool(E);
  },
  reoLock: (E, el) => reoAdd(E, el.dataset.v, "lock"),
  reoOut: (E, el) => reoAdd(E, el.dataset.v, "exclude"),
  reoSwitch(E, el) {
    const row = reoRow(E, el);
    row.on = !row.on;
    reoChanged(E, el.dataset.n === "man" ? [[row.id, row.on ? row.as : null]] : []);
  },
  reoRemove(E, el) {
    const row = reoRow(E, el),
      man = el.dataset.n === "man";
    if (man) E.reo.men = E.reo.men.filter((m) => m !== row);
    else E.reo.limits = E.reo.limits.filter((r) => r !== row);
    reoChanged(E, man && row.on ? [[row.id, null]] : []);
  },
  reoRule(E, el) {
    const key = el.dataset.v;
    E.reo.off = E.reo.off.includes(key) ? E.reo.off.filter((k) => k !== key) : [...E.reo.off, key];
    reoChanged(E);
  },
  reoAll(E) {
    const on = ![...E.reo.men, ...E.reo.limits].some((r) => r.on),
      men = E.reo.men.filter((m) => m.on !== on).map((m) => [m.id, on ? m.as : null]);
    for (const row of [...E.reo.men, ...E.reo.limits]) row.on = on;
    reoChanged(E, men);
  },
  reoClear(E) {
    const men = E.reo.men.filter((m) => m.on).map((m) => [m.id, null]);
    E.reo = emptyReo();
    reoChanged(E, men);
  },
};

/** Locks a man in one lineup or leaves him out of it, or takes that off again where it is on already. as: "lock" or "exclude". */
export function setMan(E, el, as) {
  const name = el.dataset.v,
    man = el.dataset.n;
  act(
    el,
    cardAt(name),
    () => {
      const d = draftName(E, name);
      if (!d) return null;
      if (!E.touched.has(name)) E.touched.set(name, menSign(d));
      return { op: "draftMan", name, man, as: d[as === "lock" ? "locks" : "excludes"].includes(man) ? null : as };
    },
    (j) => {
      if (!j.refused) E.last = name;
    },
  );
}

function confirm(E, el) {
  E.confirming = false;
  draw(true);
  let was = null,
    men = null, // as they are now: once no lineup holds a man the server names him no more
    taken = null,
    out = []; // the men taken out of every one of them
  act(
    el,
    "rolls",
    () => {
      ({ men } = E.M);
      was = new Map(E.M.names.map((n) => [n.name, n.lineup]));
      taken = new Map((E.M.draft?.names ?? []).map((d) => [d.name, [...E.M.draft.takeOut, ...d.excludes]]));
      out = E.M.draft?.takeOut ?? [];
      return { op: "confirm", rev: E.M.draft?.rev };
    },
    (j) => {
      const c = j.confirmed;
      if (j.refused || !c) return {};
      const names = c.changed.map((x) => x.name),
        left = c.refused;
      freshRolls(E);
      for (const r of left) E.refused.set(r.name, r.why);
      // a man he took out is in none of them now: the list is no longer filtered to lineups with him
      if (!left.length) E.filter = E.filter.filter((f) => f.how !== "with" || !out.includes(f.id));
      const lines = [
        ...left.map((r) => `${r.name} was not replaced and stays as it was. ${r.why}`),
        ...(c.unchanged.length
          ? [
              `${c.unchanged.join(", ")} ${c.unchanged.length === 1 ? "keeps the lineup it has" : "keep the lineups they have"}.`,
            ]
          : []),
        ...c.notes,
      ];
      if (!names.length) return { lines, kind: "warn" };
      E.done = { was, men, taken, names, foot: c.foot ?? [] };
      setView("changed");
      download(E, null);
      return {
        at: "changed",
        lines,
        kind: left.length ? "warn" : "ok",
        buttons: left.length
          ? [{ a: "view", v: "rolls", words: left.length === 1 ? "Look at it" : "Look at them" }]
          : [],
      };
    },
  );
}

const discard = (E, el) =>
  act(el, "rolls", { op: "draftDiscard" }, (j) => {
    if (j.refused) return {};
    freshRolls(E);
    setView("list");
    return { at: "list" };
  });

export const ROLL_ACTS = {
  rollAll,
  rollThese(E) {
    const names = toRoll(E.M, E);
    E.queue = { names, done: 0, of: names.length };
    next(E);
  },
  roll: (E, el) => rollName(E, el, el.dataset.v),
  stop(E, el) {
    E.queue = null;
    act(el, "rolls", { op: "stopRolls" });
  },
  five(E, el) {
    const name = el.dataset.v,
      open = E.five?.name === name;
    E.five = null;
    if (open) draw(true);
    else findFive(E, el, name, true);
  },
  fiveMore: (E, el) => findFive(E, el, el.dataset.v, false),
  choice: (E, el) => {
    const d = draftName(E, el.dataset.v),
      at = Number(el.dataset.n);
    if (d.picked && d.showing === at) act(el, cardAt(d.name), { op: "draftPick", name: d.name, on: false });
    else show(E, el, d.name, at, true);
  },
  pickThis(E, el) {
    const name = el.dataset.v;
    act(el, cardAt(name), () => ({ op: "draftPick", name, on: !draftName(E, name)?.picked }));
  },
  version: (E, el) => show(E, el, el.dataset.v, el.dataset.n === "now" ? null : Number(el.dataset.n), false),
  padlock: (E, el) => setMan(E, el, "lock"),
  leaveOut: (E, el) => setMan(E, el, "exclude"),
  takeOut(E, el) {
    const man = el.dataset.v;
    E.find = "";
    E.finding = false;
    act(el, "rolls", { op: "draftMan", name: null, man, as: "exclude" }, () => {
      E.last = null;
      return { kind: "warn" };
    });
    draw(true);
  },
  putBack(E, el) {
    const man = el.dataset.v;
    if (!E.M.draft.takeOut.includes(man)) {
      const row = E.reo.men.find((m) => m.id === man && m.as === "exclude");
      if (row) row.on = false; // let in again, so the settings no longer leave him out
      keepReo();
      return act(el, "rolls", { op: "draftMan", name: null, man, as: null });
    }
    E.notes.rolls = {
      kind: "warn",
      lines: [
        `To let ${manName(E, man)} in again, all ${plural(E.M.draft.names.length, "lineup")} start over. Your picks, padlocks and the new versions are let go; your entries stay as they are.`,
      ],
      buttons: [
        { a: "startOver", v: man, words: "Start over with him", go: true },
        { a: "close", v: "said:rolls", words: "Leave him out" },
      ],
    };
    draw(true);
  },
  startOver: (E, el) =>
    startOver(
      E,
      el,
      E.M.draft.takeOut.filter((id) => id !== el.dataset.v),
    ),
  ...REO_ACTS,
  discard(E, el) {
    if (!E.M.draft.names.some((d) => d.versions.length)) return discard(E, el);
    E.notes.rolls = {
      kind: "warn",
      lines: ["Discard the new lineups? Your entries stay as they are."],
      buttons: [
        { a: "discardYes", words: "Yes, discard them", go: true },
        { a: "close", v: "said:rolls", words: "Keep them" },
      ],
    };
    draw(true);
  },
  discardYes: discard,
  ask(E) {
    if (!toReplace(E.M, E).length) return;
    delete E.notes.rolls;
    E.confirming = true;
    draw(true);
  },
  unask(E) {
    E.confirming = false;
    draw(true);
  },
  confirmYes: confirm,
};
