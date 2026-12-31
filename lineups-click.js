// The Lineups tab's click and input handlers: tabClick and tabInput, moved out of lineups-panel.js.
import {
  viewModel,
  SORTS,
  KINDS,
  nextLtSort,
  nextManFilter,
  pickedOf,
  nextPick,
  CARD_CAP,
  CARD_STEP,
} from "./lineups-tab.js?v=42070e6728dc";
import { asked, renameMany, saveBatch, savedCall, savedClick, savedNameInput, TAG_MAX } from "./saved-panel.js?v=42070e6728dc";
import { cleanSpotName } from "./spot-name.js?v=42070e6728dc";
import { compareClick, freshCompare } from "./lineups-compare.js?v=42070e6728dc";
import { builtOnOf, withoutLineup, effMode, heldOf, latePinsOf, savedMen } from "./recent-builds.js?v=42070e6728dc";
import { oldCount, oldRefusal } from "./build-stamps.js?v=42070e6728dc";
import {
  buildOf,
  download,
  swapUse,
  noPicks,
  inModeOf,
  updateBuild,
  dropBuild,
  sendSpot,
  spotSet,
  saveSwapped,
  runOrder,
} from "./lineups-panel.js?v=42070e6728dc";

/** The tab's seat with a Late run's pins passed through (viewModel), so a file or a save reads the card as drawn (fault 1, 12-15). */
const seatWith = (own) => (men, pins) => own.lateSwapSeat(men, pins);

/** Saves one built card, in its build's mode, with its NO line and a Late run's held men; an old one is refused (landmine 1, 12-15). */
function saveCard(X, d, own) {
  const b = buildOf(X.P, d.b),
    ids = b?.lineups[+d.i]?.ids;
  if (b?.failed) return X.toast(oldRefusal(b, "Not saved."), "err");
  if (!ids) return;
  savedClick(
    X,
    { op: "save" },
    {
      ...own,
      saveIds: () => ids,
      saveMode: () => effMode(b),
      saveNo: () => b.no ?? null,
      savePins: () => latePinsOf(b, ids), // a Late run's held men keep their slots in the store's seating (money review 12-15, item 2)
      saveLate: () => heldOf(b.late, ids), // and who they are is kept with the saved lineup (second walkthrough 12-15)
      saveBuiltOn: () => builtOnOf(b),
    },
  );
}

/** Save all: every built lineup shown but the old ones, which are counted in the message (landmine 1, 12-15). */
function saveAll(X, own) {
  saveBuilt(X, viewModel(X.P, X.ctx(), seatWith(own)).shown, own);
}

/** The lineups on show and the ones picked among them (Adam 12-23), worked out now, so an action never reaches a card no longer drawn. */
function pickedNow(X, own) {
  const m = viewModel(X.P, X.ctx(), seatWith(own));
  return { m, picked: pickedOf(m.shown, X.P.lt.sel) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const few = (list, n = 4) => `${list.slice(0, n).join(", ")}${list.length > n ? ` and ${list.length - n} more` : ""}`;

/** Takes built lineups off Recently generated, many at once, after one confirm naming how many; a build left with none goes. Saved lineups stay. */
async function discardMany(X, entries, own) {
  const { P } = X;
  const built = entries.filter((e) => e.kind === "build");
  if (!built.length) return;
  if (
    !(await X.confirm(`Discard ${plural(built.length, "lineup")} from Recently generated? Saved lineups stay.`, {
      ok: `Discard ${built.length}`,
    }))
  )
    return;
  const byBuild = new Map();
  for (const e of built) {
    if (!byBuild.has(e.bid)) byBuild.set(e.bid, new Set());
    byBuild.get(e.bid).add(e.i);
  }
  P.swap = null;
  P.cmp = noPicks(P.cmp);
  for (const [bid, gone] of byBuild) {
    const b = buildOf(P, bid);
    if (!b) continue;
    const lineups = b.lineups.filter((_, k) => !gone.has(k));
    if (lineups.length) updateBuild(X, { ...b, lineups }, own);
    else dropBuild(X, b.id, own);
  }
  P.lt = { ...P.lt, sel: [], anchor: null }; // the lineups after a discarded one shift, so the ticks (by place) go
  own.render(X);
  X.onWork();
}

/** Deletes saved lineups, many at once, after one confirm naming how many and the spots they hold (those are left empty, as for one). */
async function deleteMany(X, entries, own) {
  const { P } = X;
  const ids = entries.filter((e) => e.kind === "saved").map((e) => String(e.id));
  if (!ids.length) return;
  const held = Object.entries(P.spots ?? {})
    .filter(([, s]) => ids.includes(String(s?.lineup_id)))
    .map(([n]) => n);
  const text =
    `Delete ${plural(ids.length, "saved lineup")}? This cannot be undone.` +
    (held.length
      ? ` They hold ${few(held)}; ${held.length === 1 ? "that spot" : "those spots"} will be left empty.`
      : "");
  if (!(await X.confirm(text, { ok: `Delete ${ids.length}` }))) return;
  await savedCall(X, { removeMany: ids }, "delete the lineups", own, (out) => {
    if (ids.includes(String(P.loaded?.id))) P.loaded = null;
    for (const id of ids) P.savedPick?.delete(id);
    P.lt = { ...P.lt, sel: (P.lt.sel ?? []).filter((k) => !ids.includes(k.slice(2))) };
    X.toast(
      `${out.removed ?? ids.length} deleted${out.missing?.length ? `; ${out.missing.length} had already gone` : ""}`,
    );
    return true;
  });
  await own.readSpots?.(X);
}

/** Puts one label on the picked saved lineups, or takes it off ("" text). */
function tagMany(X, entries, text, own) {
  const ids = entries.filter((e) => e.kind === "saved").map((e) => String(e.id));
  if (!ids.length) return;
  savedCall(X, { tag: { ids, text } }, text ? "label the lineups" : "take the labels off", own, (out) => {
    const gone = out.missing?.length ? `; ${out.missing.length} had already gone` : "";
    X.toast(
      text
        ? `${plural(ids.length - (out.missing?.length ?? 0), "lineup")} labelled ${text}${gone}`
        : `Label taken off ${plural(out.tagged ?? 0, "lineup")}${gone}`,
    );
    return true;
  });
}

/** Moves the picked saved lineups to the top of the list and shows the list in its own order, so the move is seen. */
function topMany(X, entries, own) {
  const ids = entries.filter((e) => e.kind === "saved").map((e) => String(e.id));
  if (!ids.length) return;
  savedCall(X, { top: ids }, "move the lineups", own, (out) => {
    X.P.lt = { ...X.P.lt, sort: "new", rev: false };
    X.toast(
      `${plural(out.moved ?? ids.length, "lineup")} moved to the top${out.missing?.length ? `; ${out.missing.length} had already gone` : ""}`,
    );
    return true;
  });
}

/** Saves the built lineups among `entries` but the old ones, which are counted in the message (landmine 1, 12-15). */
function saveBuilt(X, entries, own) {
  const built = entries.filter((e) => e.kind === "build"),
    old = built.filter((e) => e.b?.failed);
  const items = built
    .filter((e) => !e.b?.failed)
    .map((e) => {
      const pinned = latePinsOf(e.b, e.ids), // a Late run's held men keep their slots (money review 12-15, item 2)
        late = heldOf(e.b?.late, e.ids);
      return {
        slots: e.ids,
        mode: e.mode,
        ...(e.b?.no?.length ? { no: e.b.no } : {}),
        ...(pinned ? { pinned } : {}),
        ...(late ? { late } : {}),
        ...(builtOnOf(e.b) ? { built_on: builtOnOf(e.b) } : {}),
      };
    });
  if (items.length) saveBatch(X, items, own, old.length ? `; ${oldCount(old)} NOT saved` : "");
  else if (old.length) X.toast(oldRefusal(old[0].b, "Not saved."), "err");
}

/** True when the click was one of the tab's. */
export function tabClick(X, d, own) {
  const { P } = X;
  const redraw = () => own.render(X);
  switch (d.op) {
    // Working on many lineups at once (Adam 12-23): the ticks, Select all and None, and the bar's actions on the picked ones.
    case "ltsel": {
      const keys = viewModel(P, X.ctx(), seatWith(own)).shown.map((e) => e.key);
      Object.assign(P.lt, nextPick(P.lt.sel, d.k, keys, { shift: X.shiftClick === true, anchor: P.lt.anchor ?? null }));
      redraw();
      return true;
    }
    case "ltselall":
      P.lt = { ...P.lt, sel: viewModel(P, X.ctx(), seatWith(own)).shown.map((e) => e.key), anchor: null };
      redraw();
      return true;
    case "ltselnone":
      P.lt = { ...P.lt, sel: [], anchor: null };
      redraw();
      return true;
    case "lttag":
      P.lt = { ...P.lt, tag: P.lt.tag === d.t && d.t !== "All" ? "All" : d.t }; // the card's chip again, or its button again, shows them all
      redraw();
      return true;
    case "selsave":
      asked(X, own, () => saveBuilt(X, pickedNow(X, own).picked, own));
      return true;
    case "seldl": {
      const { m, picked } = pickedNow(X, own);
      if (!picked.length) return true;
      if (m.view === "build") asked(X, own, () => download(X, pickedNow(X, own).picked, own));
      else download(X, picked, own);
      return true;
    }
    case "seldiscard":
      discardMany(X, pickedNow(X, own).picked, own).catch((e) => X.toast(`Could not discard: ${e.message}`, "err"));
      return true;
    case "seldel":
      deleteMany(X, pickedNow(X, own).picked, own).catch((e) => X.toast(`Could not delete: ${e.message}`, "err"));
      return true;
    case "delall": {
      // the whole section on show (its kind and filters), one confirm with the count
      const { m } = pickedNow(X, own);
      const run = m.view === "build" ? discardMany(X, m.shown, own) : deleteMany(X, m.shown, own);
      run.catch((e) => X.toast(`That did not work: ${e.message}`, "err"));
      return true;
    }
    case "selname": {
      const picked = pickedNow(X, own).picked.filter((e) => e.kind === "saved"),
        mode = picked.length && picked.every((e) => e.mode === "Cash") ? "Cash" : "GPP";
      const ids = picked.map((e) => String(e.id));
      if (ids.length && renameMany(X, ids, P.lt.tagText, mode)) redraw();
      return true;
    }
    case "seltag": {
      const text = String(P.lt.tagText ?? "").trim();
      if (!text) {
        X.toast("Type a label first.");
        return true;
      }
      if (text.length > TAG_MAX) {
        X.toast(`A label is at most ${TAG_MAX} characters.`);
        return true;
      }
      tagMany(X, pickedNow(X, own).picked, text, own);
      return true;
    }
    case "seluntag":
      tagMany(X, pickedNow(X, own).picked, "", own);
      return true;
    case "seltop":
      topMany(X, pickedNow(X, own).picked, own);
      return true;
    case "assignorder":
      runOrder(X, own);
      return true;
    case "ltmore":
      P.lt.drawn += CARD_STEP;
      redraw();
      return true; // Show more: the next cards of each list are drawn (cardsToDraw, lineups-tab.js)
    case "orderreplace":
      P.lt.replace = !P.lt.replace;
      redraw();
      return true;
    case "orderforce":
      runOrder(X, own, { confirmedAll: true });
      return true;
    case "orderskip":
      runOrder(X, own, { skip: new Set((P.orderWarn?.bad ?? []).map((b) => b.id)) });
      return true;
    case "ordercancel":
      P.orderWarn = null;
      redraw();
      return true;
    case "lsoff":
      own.lateSwapOff(X);
      return true; // the way out of late swap mode, where the message says the tab is hidden
    case "orderokay":
      P.spotUndo = null;
      redraw();
      return true;
    case "orderundo": {
      const u = P.spotUndo;
      if (!u) return true;
      P.spotUndo = null;
      sendSpot(X, X.ctx().name, { restore: { spots: u.before, expect: u.after } }, own, {
        onOk: () =>
          X.toast(
            "Undone on the Lineups tab: its spots are back as they were. The Entries screen asks before it takes anything back.",
          ),
      });
      redraw();
      return true;
    }
    case "spotmenu":
      if (!P.spotsReady) return true;
      P.spotMenu = P.spotMenu === d.id ? null : d.id;
      P.spotWarn = null;
      P.spotText = null;
      redraw();
      return true;
    case "spotset":
      spotSet(X, d.id, d.spot, own);
      return true;
    case "spotforce":
      spotSet(X, d.id, d.spot, own, { confirmed: true });
      return true;
    case "spotcancel":
      P.spotWarn = null;
      redraw();
      return true;
    case "spotadd": {
      const name = cleanSpotName((X.lel ?? X.el).querySelector?.(`[data-spotname="${CSS.escape(d.id)}"]`)?.value);
      if (name) spotSet(X, d.id, name, own, { force: true });
      else X.toast("Type a spot name of 1 to 40 characters.");
      return true;
    }
    case "spotdrop": {
      // an empty spot's name goes
      if (!P.spotsReady || P.spots?.[d.spot]?.lineup_id !== null) return true;
      P.spots = Object.fromEntries(Object.entries(P.spots).filter(([n]) => n !== d.spot));
      redraw();
      sendSpot(X, X.ctx().name, { remove: d.spot }, own);
      return true;
    }
    case "spotmove": {
      // after a swapped save: the spots go to the new lineup, because Adam said so
      const mv = P.spotMove;
      P.spotMove = null;
      if (mv) mv.spots.forEach((s) => spotSet(X, mv.toId, s, own, { force: true }));
      redraw();
      return true;
    }
    case "spotmovex":
      P.spotMove = null;
      redraw();
      return true;
    case "ltspot":
      P.lt.spot = d.s;
      redraw();
      return true;
    case "ltview":
      P.lt = { ...P.lt, view: d.v, men: [], without: [], drawn: CARD_CAP, sel: [], anchor: null, hold: null };
      P.swap = null;
      redraw();
      return true;
    case "ltkind":
      if (!KINDS.includes(d.k)) return true;
      // The men filters belong to the lineups of one kind, as to one tab, and an open swap to a card that may no longer be drawn.
      P.lt = { ...P.lt, kind: d.k, men: [], without: [], drawn: CARD_CAP, sel: [], anchor: null, hold: null };
      P.swap = null;
      redraw();
      return true;
    case "opentab":
      P.lt = { ...P.lt, view: "build", men: [], without: [] };
      redraw();
      X.onView("lineups");
      return true; // the panel's "N lineups built: open Lineups"
    case "bremove": {
      const b = buildOf(P, d.b);
      if (!b) return true;
      X.confirm(
        `Remove this build of ${b.lineups.length} lineup${b.lineups.length === 1 ? "" : "s"} from Recently generated? Saved lineups stay.`,
        { ok: "Remove" },
      ).then((yes) => {
        if (yes) {
          P.swap = null;
          P.cmp = noPicks(P.cmp);
          dropBuild(X, b.id, own);
          own.render(X);
          X.onWork();
        }
      });
      return true;
    }
    case "discard": {
      // takes the lineup off its build; a build with none left goes. The lineups after it shift, so Compare's ticks (by place) go.
      const b = buildOf(P, d.b),
        nb = b && withoutLineup(b, +d.i);
      if (!b) return true;
      P.swap = null;
      P.cmp = noPicks(P.cmp);
      P.lt = { ...P.lt, sel: (P.lt.sel ?? []).filter((k) => !k.startsWith(`b:${b.id}:`)), anchor: null }; // that build's ticks are by place, and its places shift
      if (nb) updateBuild(X, nb, own);
      else dropBuild(X, b.id, own);
      redraw();
      X.onWork();
      return true;
    }
    // Save keeps the lineup in the mode of the build it came from, not the mode the panel is on now.
    case "savecard":
      asked(X, own, () => saveCard(X, d, own));
      return true;
    case "lscard": {
      // late swap from this lineup's men as the board has them now, in the lineup's own mode
      const b = buildOf(P, d.b),
        ids = b?.lineups[+d.i]?.ids,
        c = X.ctx();
      if (ids) {
        inModeOf(X, effMode(b));
        const men = ids.map((id) => c.byId.get(id) ?? { dk_id: id, stale: true }),
          pins = latePinsOf(b, ids);
        // a Late run's pins keep their slots (fault 1, 12-15), and its Started and Lock men come back as his marks (money review 12-15, item 1)
        own.lateSwapFrom(
          X,
          own.lateSwapSeat(men, pins).men,
          pins ? { started: b.late.started ?? [], lock: b.late.lock ?? [] } : null,
        );
      }
      return true;
    }
    case "bdl": {
      // one build alone: its lineups shown, so another build's Out man cannot block this file
      asked(X, own, () => {
        const mine = viewModel(P, X.ctx(), seatWith(own)).shown.filter((e) => e.kind === "build" && e.bid === d.b);
        if (mine.length) download(X, mine, own);
      });
      return true;
    }
    case "ltshow":
      P.lt.show = d.v === "compare" ? "compare" : "cards";
      P.swap = null;
      redraw();
      return true;
    case "cmp":
      P.cmp = compareClick(d, P.cmp ?? freshCompare());
      redraw();
      return true; // the Compare view's own controls (lineups-compare.js)
    case "menoff":
      P.lt.men = (P.lt.men ?? []).filter((x) => x !== d.man);
      P.lt.without = (P.lt.without ?? []).filter((x) => x !== d.man);
      redraw();
      return true;
    case "ltgray":
      P.lt.gray = P.lt.gray !== true;
      redraw();
      return true; // quick on/off, off on reload (Adam, 11-11)
    case "menclear":
      P.lt.men = [];
      P.lt.without = [];
      redraw();
      return true;
    case "ltsort":
      if (SORTS.some(([k]) => k === d.s))
        Object.assign(P.lt, nextLtSort(viewModel(P, X.ctx(), seatWith(own)).by, d.s), { hold: null }); // from the sort on show, his or the default, so a press on it reverses it; a sort press lets go of a swap's held order
      redraw();
      return true;
    // Each Filter click adds a man (only lineups holding all of them show); clicking a filtered man again takes him out.
    case "expfilter":
      Object.assign(P.lt, nextManFilter(P.lt, "men", d.man));
      redraw();
      return true;
    // Without (Adam 4:52 PM 11-19): each click adds a man no shown lineup may hold; with Filter, a lineup holds all the Filter men and none of these.
    case "expwithout":
      Object.assign(P.lt, nextManFilter(P.lt, "without", d.man));
      redraw();
      return true;
    case "swap":
      P.swap = P.swap?.key === d.k && P.swap.id === d.id ? null : { key: d.k, id: d.id };
      // the list holds the order on show while he swaps (walkthrough 12-24: after Use the lineup jumped below another), until a sort, view or kind press
      if (P.swap && !P.lt.hold) P.lt.hold = viewModel(P, X.ctx(), seatWith(own)).shown.map((e) => e.key);
      redraw();
      return true;
    case "swapuse":
      swapUse(X, d.k, d.in, own);
      return true;
    case "ltcsv": {
      const write = () => download(X, viewModel(P, X.ctx(), seatWith(own)).shown, own);
      if (viewModel(P, X.ctx(), seatWith(own)).view === "build") asked(X, own, write);
      else write(); // a saved lineup is never an old build's
      return true;
    }
    case "ltdl": {
      const m = viewModel(P, X.ctx(), seatWith(own));
      const e = m.all.find((x) => x.key === d.k);
      if (e) download(X, [e], own);
      return true;
    }
    case "savesw":
      saveSwapped(X, d.id, own);
      return true;
    case "saveall":
      asked(X, own, () => saveAll(X, own));
      return true;
    case "lssaved": {
      const l = P.saved.find((x) => String(x.id) === d.id),
        c = X.ctx();
      if (!l) return true;
      inModeOf(X, l.mode);
      // The men in the slots they were saved in, with the Started and Lock men saved with a Late lineup, as from its built card (second walkthrough 12-15).
      own.lateSwapFrom(X, savedMen(l, c.byId), heldOf(l.late, l.slots));
      return true;
    }
  }
  return false;
}

/** The filter box's typing; true when `el` is it. */
export function tabInput(X, el, own) {
  if (savedNameInput(X, el)) return true; // a saved lineup's name box
  if (el.dataset?.spotname != null) {
    X.P.spotText = { id: String(el.dataset.spotname), text: el.value };
    return true;
  } // a typed spot name survives a redraw (a refresh, a message)
  if (el.dataset?.lt === "tagtext") {
    X.P.lt.tagText = el.value; // kept through a redraw; nothing is drawn while he types
    return true;
  }
  if (el.dataset?.lt !== "q") return false;
  X.P.lt.q = el.value;
  own.render(X);
  return true;
}
