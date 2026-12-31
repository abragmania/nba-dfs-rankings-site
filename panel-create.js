// The optimizer panel's factory: createPanel, which holds the panel's state and returns its api, moved out of panel.js.
import { lsView, lsPin, lsOut, lsLock } from "./lateswap-panel.js?v=fd37940e37b0";
import { buildOnNow, loadRaw, perModeOverrides } from "./settings-panel.js?v=fd37940e37b0";
import { readSaved, savedNameKey, savedNameBlur } from "./saved-panel.js?v=fd37940e37b0";
import {
  shownIds,
  rowClick,
  dropMan,
  freshWork,
  blockedRows,
  workAfterRoster,
  otherModeAfterRoster,
  perModeWork,
  useCash,
} from "./work-panel.js?v=fd37940e37b0";
import { rememberSlots } from "./lateswap.js?v=fd37940e37b0";
import { limitOutcome, withLimit, perModeLimits, limitsSaved, saveLimits } from "./row-limits.js?v=fd37940e37b0";
import { tabClick, tabInput } from "./lineups-panel.js?v=fd37940e37b0";
import { freshLt, entriesOf } from "./lineups-tab.js?v=fd37940e37b0";
import { hasNew } from "./new-lineups.js?v=fd37940e37b0";
import { DEFAULT_EXPOSURE_SORT } from "./view-memory.js?v=fd37940e37b0";
import { freshOpt, optChanged, optSync } from "./opt-store.js?v=fd37940e37b0";
import { askConfirm } from "./confirm.js?v=fd37940e37b0";
import { pressSettle } from "./press-settle.js?v=fd37940e37b0";
import { MODES, render, own, LX_KEY, onClick, onInput, setSlate, toggleLateSwap } from "./panel.js?v=fd37940e37b0";
import { endPick, pickMan, pickSpot, ruleFor } from "./panel-clicks.js?v=fd37940e37b0";

/**
 * The panel's wiring. deps: el, api, toast, tryStore, dash, ctx() → { name, byId, players, picks, settled() }, and
 * onLateSwap() (redraws the header and table after the mode or its working lineup changes).
 * settled() returns one promise for the picks and overrides save queues (the server reads locks and overrides from disk); unsettled() names
 * the queues not landed and sendHold() says where the console's send stands (build-progress.js), both optional.
 * lateSwap() is null outside late swap mode, else what the board table needs (lsView); pin(id, idx) is a slot picker's choice.
 * onWork() redraws the table's rows after the lineup on show changes (their in-lineup mark); inLineup() is the set of
 * dk_ids on show (null in late swap mode); rowClick(id) is a click on a player row; dropMan(id) follows an exclude.
 * onMode(mode) follows a Cash/GPP switch (the table's remembered columns); mode() is the mode now.
 * blocked() is the men who cannot go into the working lineup now, dk_id -> why, or null when that is not known (A18).
 * confirm(text, { ok }) answers true or false (confirm.js unless a test gives its own). onClearLocks() takes every lock off
 * (Clear lineup; the locks are the board's). limits() is each man's Min % and Max %, limitOutcome and setLimit their boxes' answers.
 * memory() is what the panel adds to the page's remembered view, and onMemory() says it has changed (view-memory.js).
 */
export function createPanel({
  el,
  lineupsEl = null,
  onView = () => {},
  onTabs = () => {},
  isLineupsView = () => false,
  api,
  toast,
  tryStore,
  dash,
  ctx,
  onLateSwap = () => {},
  onWork = () => {},
  onMode = () => {},
  onClearLocks = () => {},
  onMemory = () => {},
  onBuilt = () => {},
  catchUp = null, // catchUp(stale): the page reads the slate again and draws it before a finished build is first shown (slate-refresh.js createRefresher().catchUp); none leaves the build as it is
  confirm = askConfirm,
  marksApi = null, // the server's Late Optimize marks (late-keep.js; walkthrough 12-14, item 1): board.js gives the page's api; none keeps them in this browser only
  optApi = null, // the server's copy of the settings and the Min % and Max % (opt-store.js; landmine 5, 12-15); none (the public site) keeps them in this browser only
}) {
  const P = {
    mode: "GPP",
    raw: Object.fromEntries(MODES.map((m) => [m, loadRaw(tryStore, m)])),
    results: {},
    swap: null,
    lt: freshLt(),
    spots: {},
    spotsReady: false,
    spotsError: null,
    spotsReading: null,
    spotQueue: null,
    spotPending: 0,
    spotGen: 0,
    spotMenu: null,
    spotWarn: null,
    spotMove: null,
    builds: [],
    buildsReady: false,
    buildsError: null,
    buildsReading: null,
    buildQueue: null,
    buildGen: 0,
    setOpen: false, // Build settings start tucked in, on top, one click from open (Adam 2:26 PM 12-31)
    loaded: null,
    saved: [],
    savedPick: new Set(),
    savedError: null,
    savedReady: false,
    savedReading: null,
    running: false,
    showSkipped: false,
    tlHeld: {},
    tlMsg: null,
    lrOpen: false,
    lrMsg: null,
    logicByMode: { Cash: [], GPP: [] }, // his logic rules per mode (logic-screen.js), read with the slate (setSlate)
    logicBad: {},
    lgEd: null,
    lgSh: null, // the rule whose share of the lineups he is typing (panel-clicks.js openShare)
    lgMsg: null,
    pick: null, // the player box of the Rules now taking men from the Player list (panel-clicks.js)
    ls: null,
    expSort: { ...DEFAULT_EXPOSURE_SORT },
    expPos: "All",
    exOpen: false,
    lx: tryStore(() => localStorage.getItem(LX_KEY)) === "exposure" ? "exposure" : "lineups",
    svNames: {},
    svEdit: null,
    ...freshWork(),
  };
  perModeOverrides(P); // P.overrides: the team and game limits of the mode in force; Cash and GPP each keep their own
  perModeLimits(P); // P.limits: the Min % and Max % of the mode in force (row-limits.js)
  perModeWork(P); // P.work and P.loaded: the working lineup of the mode in force; Cash and GPP each keep their own (work-panel.js)
  const X = {
    P,
    el,
    lel: lineupsEl,
    onView,
    onTabs,
    isLineupsView,
    onMode,
    api,
    toast,
    tryStore,
    dash,
    ctx,
    onLateSwap,
    onWork,
    onClearLocks,
    onMemory,
    onBuilt,
    catchUp,
    confirm,
    marksApi,
    opt: optSync({ api: optApi, tryStore, toast, nameOf: (id) => ctx().byId.get(id)?.name ?? `DraftKings id ${id}` }),
    settle: pressSettle(),
  };
  X.redraw = () => render(X);
  if (optApi && typeof document !== "undefined")
    document.addEventListener?.("visibilitychange", () => {
      if (!document.hidden) freshOpt(X); // back on this screen: what another computer or the phone changed meanwhile
    });
  el.addEventListener("click", (e) => {
    const was = P.mode;
    onClick(X, e);
    if (P.mode !== was) {
      onMode(P.mode);
      onMemory();
    }
  });
  el.addEventListener("input", (e) => onInput(X, e));
  if (lineupsEl) {
    // the Lineups tab: the same click handler, its own filter box
    lineupsEl.addEventListener("click", (e) => {
      const g = e.target.closest?.("[data-lt-gomode]");
      if (g?.dataset?.ltGomode) {
        el.querySelector(`.oh [data-op="mode"][data-m="${CSS.escape(g.dataset.ltGomode)}"]`)?.click();
        return;
      }
      X.shiftClick = e.shiftKey === true; // a Shift-click on a card's tick picks every card between it and the last one clicked (lineups-click.js ltsel)
      onClick(X, e);
    }); // finding 7: the top line's switch to the other mode
    lineupsEl.addEventListener("input", (e) => tabInput(X, e.target, own));
    lineupsEl.addEventListener("keydown", (e) => {
      savedNameKey(X, e, own);
      if (e.key === "Enter" && e.target.dataset?.spotname)
        tabClick(X, { op: "spotadd", id: e.target.dataset.spotname }, own);
      if (e.key === "Enter" && e.target.dataset?.lt === "tagtext") tabClick(X, { op: "seltag" }, own); // the label box's Enter puts the label on the picked lineups
    });
    lineupsEl.addEventListener("focusout", (e) => savedNameBlur(X, e, own));
  }
  el.addEventListener("keydown", (e) => savedNameKey(X, e, own));
  if (typeof document !== "undefined")
    document.addEventListener?.("keydown", (e) => {
      if (e.key === "Escape") endPick(X); // wherever the keyboard is: he may have pressed a row last
    });
  el.addEventListener("focusout", (e) => savedNameBlur(X, e, own));
  return {
    render: () => render(X),
    setSlate: (name, view = null) => {
      const was = P.mode;
      setSlate(X, name, view);
      if (P.mode !== was) onMode(P.mode);
    },
    /** How many of his saved lineups hold a man: { n, of }, or null with none saved (five-alert.js). */
    held: (id) =>
      P.saved?.length
        ? { n: P.saved.filter((l) => l.slots?.some((x) => String(x) === String(id))).length, of: P.saved.length }
        : null,
    memory: () => ({ mode: P.mode, expSort: P.expSort, expPos: P.expPos }),
    mode: () => P.mode,
    cashBuildOn: () => buildOnNow({ mode: "Cash", raw: P.raw }), // the Cash optimizer's Build on, whatever mode is on show: the Constellation tab's finishes work on it too
    builtCount: () => entriesOf(P, true).build.length,
    newLineups: () => hasNew(P.builds), // the Lineups button at the top says NEW (new-lineups.js); it never carries a count (Adam 12-29)
    built: () => entriesOf(P, true).build, // every mode's latest build (Cash, GPP, Late), one entry per lineup ({ n, mode, ids, b }); the phone view tells a new build from it (phone.js showBuilt)
    inLineup: () => (ctx().name ? shownIds(P, ctx()) : null),
    blocked: () => blockedRows(X),
    rowClick: (id, tab = "ALL") => {
      if (!P.ls) return rowClick(X, id, own);
      lsLock(X, id, tab);
      render(X);
      onLateSwap();
    }, // Late Optimize: a Lock at any spot, or a Started man at the position tab's slot (lateswap-panel.js lsLock)
    picking: () => pickSpot(X) !== null, // a player box of the Rules is taking men: board.js sends a row press to pickMan instead of rowClick
    pickMan: (id) => pickMan(X, id),
    dropMan: (id) => dropMan(X, id, own),
    useCash: (ids) => useCash(X, ids, own), // the Cash ranks' live lineup into the Cash working lineup
    toggleLateSwap: () => toggleLateSwap(X),
    lateSwap: () => (P.ls && ctx().name ? lsView(P, ctx()) : null),
    running: () => P.running, // the header's Late swap switch is off while a build runs
    swapOpen: () => Boolean(P.swap), // a swap panel is open on the Lineups tab (board.js redraws it when a guess starts or ends)
    workFoot: () => P.workFoot ?? null, // the working lineup's foot facts (carried from before the split, unreadable, replaced; store.js readWorking), for the page foot
    // Before a new pull replaces the rows: each late swap slot man's last row, so a man it drops is still known by name.
    beforeRoster: () => {
      if (P.ls) P.ls.last = rememberSlots(P.ls.slots, ctx().byId, lsView(P, ctx()).started, P.ls.last);
    },
    rosterInput: () => ({ work: P.work, workReady: P.workReady, ls: P.ls }),
    // After one: the working lineup without the men who left (slate-refresh.js rosterCleanup), and the saved list read again on every refresh, so its legal verdicts are the new slate's.
    afterRoster: (out) => {
      workAfterRoster(X, out.work, out.workLeft, own);
      otherModeAfterRoster(X, own); // the other mode's working lineup loses the same men
      readSaved(X, ctx().name, own);
    },
    limits: () => P.limits,
    ruleFor: (id) => ruleFor(X, id), // "+ Rule" on a player's card (panel-clicks.js)
    /** The app's settings taken in (opt-store.js), for a screen that reads this browser's copy next. Resolves to { stop: why they cannot be used, or
     *  null, unchecked: the line to say when the app could not be asked and this screen's are used, or null }. */
    freshSettings: async () => {
      const { unchecked } = await freshOpt(X);
      const m = (P.optBad ?? [])[0];
      return {
        stop: m ? `your saved ${m} settings could not be read. Change any ${m} setting to save the ones shown` : null,
        unchecked,
      };
    },
    reloadSaved: () => readSaved(X, ctx().name, own), // the Constellation tab saved a lineup: the Lineups tab reads the saved list again
    limitOutcome: (kind, id, text) => {
      const c = ctx(),
        p = c.byId.get(id),
        row = P.limits[id] ?? {};
      return limitOutcome(kind, text, {
        name: p?.name ?? id,
        cur: row[kind] ?? null,
        other: row[kind === "min" ? "max" : "min"] ?? null,
        held: c.picks.locked.includes(id) || P.work.includes(id),
        excluded: c.picks.excluded.includes(id),
      });
    },
    // settle(fn) runs the redraw: a box closed by a press waits for the press to end, as a redraw now would swallow its click.
    setLimit: (kind, id, value, settle = (fn) => fn()) => {
      P.limits = withLimit(P.limits, id, kind, value); // the mode in force's own set
      if (saveLimits(tryStore, ctx().name, P.limits, P.mode)) limitsSaved(P, P.mode); // a set saved whole replaces one that could not be read
      optChanged(X, P.mode, { limits: { [id]: { [kind]: value ?? null } } }); // and the app's copy, this side alone (opt-store.js; landmine 5, 12-15)
      settle(() => {
        render(X);
        onWork();
      });
    },
    // idx null unpins the man (the picker's "—").
    pin: async (id, idx) => {
      if (!P.ls || P.running) return; // the pickers are off during a build; a pin then would be lost
      if (idx == null) {
        const at = P.ls.slots.indexOf(id);
        if (at >= 0) lsOut(X, at);
      } else {
        try {
          await lsPin(X, id, idx);
        } catch (e) {
          toast(`Could not pin: the server's time could not be read (${e.message})`, "err");
        }
      }
      render(X);
      onLateSwap();
    },
  };
}
