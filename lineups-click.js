// The Lineups tab's click and input handlers: tabClick and tabInput, moved out of lineups-panel.js.
import { viewModel, SORTS, KINDS, nextLtSort, nextManFilter } from "./lineups-tab.js";
import { asked, saveBatch, savedClick, savedNameInput } from "./saved-panel.js";
import { cleanSpotName } from "./spot-name.js";
import { compareClick, freshCompare } from "./lineups-compare.js";
import { builtOnOf, withoutLineup, effMode, heldOf, latePinsOf, savedMen } from "./recent-builds.js";
import { oldCount, oldRefusal } from "./build-stamps.js";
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
} from "./lineups-panel.js";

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
  const built = viewModel(X.P, X.ctx(), seatWith(own)).shown.filter((e) => e.kind === "build"),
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
    case "assignorder":
      runOrder(X, own);
      return true;
    case "ltall":
      P.lt.all = true;
      redraw();
      return true; // "Show all N": every card of the list is drawn (CARD_CAP, lineups-tab.js)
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
    case "ltout":
      P.lt = { ...P.lt, outOnly: P.lt.outOnly !== true };
      P.swap = null;
      redraw();
      return true; // the lineups holding a man who is now Out, alone, and back (out-flags.js)
    case "ltview":
      P.lt = { ...P.lt, view: d.v, men: [], without: [], all: false };
      P.swap = null;
      redraw();
      return true;
    case "ltkind":
      if (!KINDS.includes(d.k)) return true;
      // The men filters belong to the lineups of one kind, as to one tab, and an open swap to a card that may no longer be drawn.
      P.lt = { ...P.lt, kind: d.k, men: [], without: [], all: false };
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
        own.lateSwapFrom(X, own.lateSwapSeat(men, pins).men, pins ? { started: b.late.started ?? [], lock: b.late.lock ?? [] } : null);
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
      if (SORTS.some(([k]) => k === d.s)) Object.assign(P.lt, nextLtSort(viewModel(P, X.ctx(), seatWith(own)).by, d.s)); // from the sort on show, his or the default, so a press on it reverses it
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
      own.lateSwapFrom(
        X,
        savedMen(l, c.byId),
        heldOf(l.late, l.slots),
      );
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
  if (el.dataset?.lt !== "q") return false;
  X.P.lt.q = el.value;
  own.render(X);
  return true;
}
