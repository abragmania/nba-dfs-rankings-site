// The NBA board page: loads a slate from the API and draws the header, games strip, player table, Out chips and optimizer panel.
// Every figure is read from the slate file or its route as given; a missing one is shown as an em dash with a title, never zero.
import "./look.js?v=e7dc6eeb05b0"; // first: opened with ?look=1 the page reads only, every request marked look-only, and this must be in place before any other module's code runs
import { teamColors } from "./teams.js?v=e7dc6eeb05b0";
import { footNotes, installWhy } from "./foot-notes.js?v=e7dc6eeb05b0";
import { shownPicks } from "./excluded.js?v=e7dc6eeb05b0";
import { esc, tipWhen, tipMs, slateRefMs, shortTime, keepFocus, datedStamp, setBadgeMarks } from "./board-util.js?v=e7dc6eeb05b0";
import { createPanel } from "./panel.js?v=e7dc6eeb05b0";
import { initCard, figureSource, figureAsOf } from "./card.js?v=e7dc6eeb05b0";
import { cardRoles, boardMinutes } from "./card-role.js?v=e7dc6eeb05b0";
import { createCardHeads } from "./head-src.js?v=e7dc6eeb05b0";
import { doubtMen } from "./scenario-view.js?v=e7dc6eeb05b0";
import { bumpPatch } from "./bump-control.js?v=e7dc6eeb05b0";
import { bumpOf } from "./instant-overrides.js?v=e7dc6eeb05b0";
import { createRowPatch } from "./row-patch.js?v=e7dc6eeb05b0";
import { DEFAULT_POOL_VIEW, POOL_VIEWS } from "./pool-view.js?v=e7dc6eeb05b0";
import { createPickClicks } from "./pick-clicks.js?v=e7dc6eeb05b0";
import { fitGameStrip } from "./games-fit.js?v=e7dc6eeb05b0";
import { createEditors } from "./cell-editor.js?v=e7dc6eeb05b0";
import { askConfirm, CONFIRM } from "./confirm.js?v=e7dc6eeb05b0";
import { loadWithRetry } from "./load-retry.js?v=e7dc6eeb05b0";
import { columnsControl } from "./columns.js?v=e7dc6eeb05b0";
import { firstDir } from "./player-table.js?v=e7dc6eeb05b0";
import { freshBoxes } from "./box-note.js?v=e7dc6eeb05b0";
import { CHECK_MS, createRefresher, pickSlate, picksOnBoard, pullOf } from "./slate-refresh.js?v=e7dc6eeb05b0";
import { createCheckClock } from "./check-clock.js?v=e7dc6eeb05b0";
import { clockNow } from "./board-views.js?v=e7dc6eeb05b0"; // the header's clock
import { noFilters, clearSearchOnClick, clearViewFilters } from "./filters.js?v=e7dc6eeb05b0";
import { mountBoardSwitch } from "./board-switch.js?v=e7dc6eeb05b0";
import { holdPlayerCol, holdToShown, shownHeads } from "./player-fit.js?v=e7dc6eeb05b0";
import { limitPatch } from "./row-limits.js?v=e7dc6eeb05b0";
import { toggleOpp } from "./opp-view.js?v=e7dc6eeb05b0"; // the opponent breakdown under a row (Adam 3:21 PM 12-09, direction A)
import { saveView, DEFAULT_SORT } from "./view-memory.js?v=e7dc6eeb05b0";
import { loadTheme, saveTheme, themeClasses } from "./theme.js?v=e7dc6eeb05b0";
import { createConsole } from "./console.js?v=e7dc6eeb05b0";
import { createScenarioTab } from "./scenario-tab.js?v=e7dc6eeb05b0";
import { createMinutesTab } from "./minutes-page.js?v=e7dc6eeb05b0";
import { createLogTab } from "./log-tab.js?v=e7dc6eeb05b0";
import { createNewsCol } from "./news-col.js?v=e7dc6eeb05b0";
import { createFiveAlert } from "./five-alert.js?v=e7dc6eeb05b0";
import { fetchWhenUp, WAIT_LINE } from "./wait-fetch.js?v=e7dc6eeb05b0";
import { noteActs, withAct } from "./act-stamp.js?v=e7dc6eeb05b0";
import { createLineupBar } from "./lineup-bar.js?v=e7dc6eeb05b0";
import { createBoardMarks } from "./board-marks.js?v=e7dc6eeb05b0";
import { confirmedByGame } from "./game-borders.js?v=e7dc6eeb05b0";
import { mountLateSwap, lateSwapNoChanged } from "./lsw-main.js?v=e7dc6eeb05b0";
import { mountEntries } from "./entries-main.js?v=e7dc6eeb05b0";
import { createOptStrip } from "./opt-strip.js?v=e7dc6eeb05b0";
import { createToast } from "./toast.js?v=e7dc6eeb05b0";
import { createSaves, carriedLine, troubleLine, PICK_MODES, marksLines } from "./board-saves.js?v=e7dc6eeb05b0";
import { workCarriedLine } from "./work-panel.js?v=e7dc6eeb05b0";
import { createFullScreen } from "./board-fullscreen.js?v=e7dc6eeb05b0";
import { createNoPicks, LATE } from "./no-picks.js?v=e7dc6eeb05b0";
import { onSite } from "./site-ro.js?v=e7dc6eeb05b0";
import { createWaitParts, sendHold, waitToBuild } from "./build-progress.js?v=e7dc6eeb05b0";
import { createPhone } from "./phone.js?v=e7dc6eeb05b0";
import { createGmView } from "./gm-view.js?v=e7dc6eeb05b0"; // GM Mode, the third tab beside Player list and Cash ranks (Adam 3:17 PM 12-16)
import { createInjView } from "./inj-view.js?v=e7dc6eeb05b0"; // Injuries, the fourth, beside GM Mode (Adam 2:16 PM 12-23)
import { createConstellation } from "./constellation.js?v=e7dc6eeb05b0"; // the Constellation tab (Adam 2:50 PM 12-11)
import { createCashView } from "./cash-view.js?v=e7dc6eeb05b0"; // the Cash ranks screen: what Adam tries there stays there, so nothing below reads it
import { createWhatifLayer } from "./whatif-page.js?v=e7dc6eeb05b0";
import {
  loadSlate,
  renderUpdLine,
  renderSources,
  drawTop,
  applyFresh,
  flushHeld,
  press,
  formHasFocus,
} from "./board-load.js?v=e7dc6eeb05b0";
import {
  renderBoxNote,
  renderTop,
  renderDropNote,
  renderGames,
  visible,
  renderHead,
  renderRows,
  renderRowsSoon,
} from "./board-render.js?v=e7dc6eeb05b0";
import { stickyHeights, setFilters, renderTeamChips, renderTabs, renderOuts, renderPick } from "./board-chips.js?v=e7dc6eeb05b0";
import { ovKeyOf, applyPlayers, stepRowMinutes } from "./board-players.js?v=e7dc6eeb05b0";
import { checkAll, pullNow } from "./board-sync.js?v=e7dc6eeb05b0";
import { setScenario, setMinutes, setConsole, setView } from "./board-nav.js?v=e7dc6eeb05b0";
export { pullNow };
export {
  stickyHeights,
  setFilters,
  renderTeamChips,
  renderFilterMarks,
  renderChips,
  renderOuts,
  renderPick,
  renderAll,
} from "./board-chips.js?v=e7dc6eeb05b0";
export { renderBoxNote, renderTop, renderDropNote, renderGames, renderRows } from "./board-render.js?v=e7dc6eeb05b0";

export const $ = (id) => document.getElementById(id);
export const TABS = ["ALL", "PG", "SG", "SF", "PF", "C", "G", "F"];
/** The slate's assigned colours for a team, {t1, t2}; the fixed table's colours if the team is not on the slate. */
export const colourOf = (t) => (S.colours?.[t] ? { t1: S.colours[t].main, t2: S.colours[t].second } : teamColors(t));

export const S = {
  slates: [],
  name: null,
  slate: null,
  players: [],
  byId: new Map(),
  picks: { Cash: { locked: [], excluded: [] }, GPP: { locked: [], excluded: [] } },
  picksFoot: null,
  dropped: [],
  ...noFilters(),
  sort: { ...DEFAULT_SORT },
  outOpen: false,
  poolView: DEFAULT_POOL_VIEW /* In every time the page opens (pool-view.js) */,
  held: new Map(),
  known: new Map(),
  outNames: new Set(),
  refreshGen: 0,
  topStale: false,
  consolePull: null,
  rosterDropped: [],
  upd: { updatedMs: null, failed: null, waiting: false, added: [], removed: [] },
  codeLine: "", // the warning that the app is on older code and could not be moved (app-code.js)
  boxesAsked: null, // when the stored boxes were last asked about: { slate, ms } (the refresher's onBoxes)
  checked: null, // the last check for new numbers: { slate, atMs, newsReadMs, failed, waiting } (slate-refresh.js createRefresher)
};
/** The picks as the board acts on them (slate-refresh.js picksOnBoard): the optimizer's open mode's own (Adam 11-14, 11-19, 11-20: Cash and
 *  GPP keep separate locks and excludes), so the Player list, the card, the panel and every click show and change that mode's only. */
export const livePicks = () => picksOnBoard(S.picks[panel.mode()], S.byId);
/** The foot rows for what is still carried from before Cash and GPP were kept apart: picks and the working lineup (none once each mode has saved its own). */
export const carriedRows = () =>
  [
    [
      "Picks",
      [
        carriedLine(S.picksFoot?.carried),
        troubleLine(
          { ...S.picksFoot, clashes: [...(S.picksFoot?.clashes ?? []), ...noPicks.notes()] },
          "locks and excludes",
        ),
      ],
    ],
    ["Working lineup", [workCarriedLine(panel.workFoot()?.carried), troubleLine(panel.workFoot(), "working lineup")]],
    ["Thumbs and stars", marksLines(S.slate?.marks)],
  ]
    .map(([k, v]) => [k, v.filter(Boolean).join(" "), v[1] !== ""])
    .filter(([, v]) => v); // an unreadable or emptied mode in red (review 11-20)
/** Both modes' saved lists in one, for naming the men a new pull took off the slate (settleRoster). */
export const allSaved = () => ({
  locked: [...new Set(PICK_MODES.flatMap((m) => S.picks[m].locked))],
  excluded: [...new Set(PICK_MODES.flatMap((m) => S.picks[m].excluded))],
});
/** What the Player list shows: his saved picks plus the men not playing tonight, excluded as a derived state (excluded.js, Adam 11-19: nobody leaves the pool). Saves always send livePicks. */
export const shown = () => shownPicks(livePicks(), S.players);
/** A man's name, on the slate or remembered from an earlier pull this page held; his id when never seen. */
export const nameOf = (id) => S.byId.get(id)?.name ?? S.known.get(id)?.name ?? `DraftKings id ${id}`;

// Browser storage holds per-viewer conveniences only (theme, the optimizer's typed settings), the one use the storage
// rule allows; when it throws (private window, blocked site data) the page works without it and says so in the console.
export const tryStore = (fn) => {
  try {
    return fn();
  } catch (e) {
    console.warn("Browser storage unavailable:", e.message);
    return null;
  }
};
export const toast = createToast(); // the message beside the clicked control (toast.js)
export const api = async (url, opts) => {
  // on the public site the reads are its own browser stand-in: nothing there restarts, so nothing waits
  const r = await fetchWhenUp(fetch, url, withAct(opts), { off: onSite() }); // opts.wait: a read waits for a restarting app, and a save that finds nothing listening goes again for a few seconds (wait-fetch.js); withAct: a write says how long ago he last pressed something
  const body = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Object.assign(new Error(body.error?.message ?? `HTTP ${r.status}`), {
      code: body.error?.code,
      status: r.status,
    }); // status: a refusal (4xx) is told from an unknown outcome (board-saves.js)
  return body;
};
export const dash = (title) => `<span class="miss" title="${esc(title)}">—</span>`;
/** A slate stamp in Eastern time; the slate's own date (from its name) settles the year TwoGun's stamps leave out. */
export const when = (s) => tipWhen(S.name)(s);
let listFilters = null; // the Player list's own filters while the Cash ranks are up
export const cash = createCashView({
  S,
  api,
  toast,
  colourOf,
  inj: (id) => boardMarks.of(id)?.inj ?? null,
  chip: (id) => boardMarks.of(id)?.chip ?? null,
  settled: (id) => boardMarks.settled(id),
  news: () => boardMarks.newsState(),
  slate: () => S.name,
  pull: () => pullOf(S.slate).key,
  known: (id) => S.known.get(id) ?? null,
  saved: () => picksOnBoard(S.picks.Cash, S.byId),
  useLineup: (ids) => panel.useCash(ids),
  check: () => checkAll(),
  onOpen: () => {
    listFilters = { slate: S.name, f: Object.fromEntries(Object.keys(noFilters()).map((k) => [k, S[k]])) };
    clearViews(false);
  }, // the Cash ranks open on everyone: what narrows the Player list is the list's alone (Adam 3:47 PM 12-17)
  onClose: () => {
    Object.assign(S, listFilters?.slate === S.name ? listFilters.f : noFilters());
    redrawViews();
    fixTableWidth(); // the table was laid out beside another panel's width
  },
});
// The picks and override saves (board-saves.js); settled() lets a build wait for picks and override saves in flight, since the server reads the saved locks and the saved overrides.
export const saves = createSaves({
  S,
  api,
  toast,
  mode: () => panel.mode(),
  renderRows: () => renderRows(),
  renderPick: () => renderPick(),
  renderDropNote: () => renderDropNote(),
  renderCarried: () => renderSources(),
  applyPlayers: (p) => applyPlayers(p),
  over: (row) => boardMarks.over(row) /* his typed minutes on their way, on a copy (instant-pins.js) */,
  reread: async (n) => {
    const s = await api(`/api/slate/${encodeURIComponent(n)}`);
    if (n === S.name) applyPlayers(s.players);
  },
});
const { savePicks, saveOverride } = saves;
// The NO list (no-picks.js, Adam 11-19): per mode, apart from his picks; a build waits for its saves too, since the server reads the saved list.
export const noPicks = createNoPicks({
  api,
  toast,
  slate: () => S.name,
  mode: () => (panel.lateSwap() ? LATE : panel.mode()),
  onChange: () => {
    if (S.slate) {
      renderRows();
      if (JSON.stringify(carriedRows()) !== S.carriedShown) renderSources();
      panel.render(); // a build made before this change says so (build-stamps.js)
    }
    lateSwapNoChanged();
  },
  nameOf: (id) => nameOf(id),
}); /* the foot follows a NO change that could not be saved (no-picks.js notes) */
// A build waits for his typed minutes too (review 11-21 F3): the line hands off what is waiting at once (boardMarks.flush), then the console's send carries it (scenarioConsole.idle). Each part is named, so a wait that runs out says what has not landed (build-progress.js).
const waitParts = createWaitParts([
  ["your locks, excludes and board changes", saves.settled],
  ["the NO list", noPicks.settled],
  ["your typed minutes", () => boardMarks.flush()],
  ["the console's send to the board", () => scenarioConsole.idle()],
]);
const settled = waitParts.settled,
  sendHoldNow = () => sendHold(scenarioConsole.syncState());
/** The late swap screens' wait (lsw-main.js): every save lands first; check (a re-optimize) also waits for the console's send as a build does, and throws the refusal or his No.
 *  Resolves to the line to say when the app's settings could not be checked (panel-create.js freshSettings), else null. */
async function allSettled({ check = false } = {}) {
  const r = await waitToBuild({ settled, open: waitParts.open, hold: check ? sendHoldNow : undefined });
  if (!check) return null;
  const { stop, unchecked } = await panel.freshSettings(); // a re-optimize reads this browser's copy of the settings next, so the app's are taken in first (landmine 5, 12-15)
  if (stop) throw new Error(`Nothing was re-optimized: ${stop}.`);
  if (!r) return unchecked;
  if (r.refuse) throw new Error(r.refuse.replace("Nothing was built", "Nothing was re-optimized"));
  if (
    !(await askConfirm(r.words.replace("Build without it?", "Re-optimize without it?"), {
      ok: "Re-optimize without it",
      cancelFirst: true,
    }))
  )
    throw new Error("Nothing was re-optimized: your change has not reached the board yet.");
  return unchecked;
}
// The player panel (card.js), docked on the right; it closes itself on Esc. A man's figures follow the board's copy of him (a man from the
// Out list has none and stays as he was opened).
export const card = initCard({
  root: document.body,
  dash,
  colourOf,
  picks: () => shown(),
  figs: () => ({ source: figureSource(S.slate), asOf: datedStamp(figureAsOf(S.slate), S.name) }),
  current: (p) => S.byId.get(p.dk_id) ?? p,
  marks: (id) => boardMarks.of(id),
  newsState: () => boardMarks.newsState(),
  onDock: () => {
    // On a desktop the card floats over the list and moves nothing in it (player-card.css, G96), so there is nothing to measure again: it took a third of a second of every opening and closing.
    if (!globalThis.matchMedia?.("(max-width:899px), (pointer:coarse)").matches) return;
    fixTableWidth();
    stickyHeights();
  },
  roles: cardRoles({
    api: () => scenarioConsole,
    slate: () => S.name,
    toast,
    minutes: boardMinutes(
      () => boardMarks,
      () => S.players,
    ), // the Min box writes what the Player list's stepper writes (Adam 12:56 PM 12-23)
  }),
  limits: () => panel.limits(),
  rows: () => S.players,
  around: (draw) => editors.around(draw),
  head: createCardHeads({ slate: () => S.name, api, redraw: () => card.refresh() }),
});
new MutationObserver(() => {
  if (document.body.classList.contains("lsw-on")) card.close();
}).observe(document.body, { attributes: true, attributeFilter: ["class"] }); // Late swap lists entries, not names: the panel is for the Player list and the Console, so it closes when that screen opens
createOptStrip({ el: $("optstrip"), opt: $("opt"), onWorking: () => card.close() }); // the compact optimizer row over the table while the player panel is open (opt-strip.js)
// The optimizer panel (panel.js).
// Late swap mode lives in the panel; onLateSwap redraws the header switch and the table's slot pickers when it changes.
// onWork redraws the rows when the lineup on show changes (their in-lineup mark); onMode swaps in that mode's columns.
export const panel = createPanel({
  el: $("opt"),
  lineupsEl: $("lineups"),
  onView: (v) => setView(v),
  onTabs: () => renderTop(),
  isLineupsView: () => S.view === "lineups",
  api,
  marksApi: api, // Late Optimize's marks kept on the server (late-keep.js; walkthrough 12-14, item 1)
  optApi: globalThis.nbadfsSitePull ? null : api, // the settings and Min % / Max % kept by the app (opt-store.js; landmine 5, 12-15); a visitor's stay in his browser
  toast,
  tryStore,
  dash,
  ctx: () => ({
    name: S.name,
    marks: (id) => boardMarks.of(id),
    byId: S.byId,
    outList: [],
    outNames: S.outNames,
    knownName: (id) => S.known.get(id)?.name ?? null,
    knownRow: (id) => S.known.get(id) ?? null,
    pull: pullOf(S.slate),
    refreshGen: S.refreshGen,
    players: S.players,
    picks: livePicks(),
    settled,
    unsettled: waitParts.open,
    sendHold: sendHoldNow,
    ovKey: ovKeyOf(),
    colourOf,
    no: noPicks.ids(panel.mode()) /* the open build mode's list, never the late swap list */,
    noMode: panel.mode(),
    picksOf: (m) => picksOnBoard(S.picks[m], S.byId),
    noOf: (m) => noPicks.ids(m) /* one mode's own: a build and an other-mode card read these (review 11-20) */,
    noKnown: (m) => noPicks.read(m) /* no "your NO list changed" before the list is read (build-stamps.js) */,
  }),
  onLateSwap: () => {
    if (!panel.lateSwap() && S.tab === "UTIL") S.tab = "ALL";
    renderTabs();
    drawTop();
    applyFullScreen();
    renderHead();
    renderRows();
  } /* Late Optimize adds a UTIL tab (renderTabs) */,
  onWork: () => {
    renderRows();
    if (JSON.stringify(carriedRows()) !== S.carriedShown) renderSources();
  },
  onMode: (m) => {
    columns.setMode(m);
    if (S.slate) {
      saves.restack();
      renderRows();
      renderPick();
      renderSources();
      panel.render();
      card.refresh();
    }
  } /* the mode's own locks and excludes show (livePicks), and its own thumbs and stars (board-saves.js overlay; Adam 1:24 PM 11-20): the rows, the chips' Starred count and the Lineups tab's star strip */,
  onClearLocks: () => savePicks({ locked: [], excluded: livePicks().excluded }),
  onMemory: () => rememberView(),
  onBuilt: () => {
    if (S.slate) {
      clearViews(true);
      rememberView();
    }
  } /* a finished build clears the view filters (Adam 11-27) */,
  catchUp: (stale) => refresher.catchUp(stale), // the refresher is made below; this runs long after
});
// The table's own columns, ticked and ordered by Adam per mode (columns.js); the list's and the table's redraws keep each other.
const columns = columnsControl({
  btn: $("colsBtn"),
  pop: $("colPop"),
  mode: panel.mode,
  tryStore,
  onChange: () => {
    if (S.slate) {
      renderHead();
      fixTableWidth();
    }
  },
});
export const shownCols = () => columns.keys({ lateSwap: Boolean(panel.lateSwap()) });
// The scenario console (console.js), the page's other view; each change there hands back the players' effective figures, as an override save does.
let workSoon = false;
/** The longest the board's read of the console's work waits for a send to end (onWork below). */
const WORK_WAIT_MS = 5000;
/** The pause after a send ends before that read, long enough for the page to paint a frame. */
const WORK_PAINT_MS = 50;
export const scenarioConsole = createConsole({
  el: $("console"),
  api,
  toast,
  colourOf: (t) => colourOf(t).t1,
  onPlayers: (players) => applyPlayers(players, renderRowsSoon), // the send settling right after draws the list: one draw for both
  news: {
    slateData: () => (S.slate ? { ...S.slate, players: S.players } : null),
    tips: () => {
      const ref = slateRefMs(S.name) ?? Date.now();
      return { tip: (t) => shortTime(t, ref), tipAt: (t) => tipMs(t, ref) };
    },
  }, // the lineup news strip and Status column (same inputs as the News tab)
  onWork: () => {
    // One read of the console's work for a burst of changes, made once the send they started has ended (or WORK_WAIT_MS at most): that read takes about a second of the page's time, and made
    // at once it held up the save's and the send's answers behind it (Adam 12-23: saves took seconds). His number shows on his row meanwhile (instant-pins.js).
    if (workSoon) return;
    workSoon = true;
    setTimeout(async () => {
      let timer = null;
      try {
        await Promise.race([
          scenarioConsole.idle(),
          new Promise((done) => {
            timer = setTimeout(done, WORK_WAIT_MS);
          }),
        ]);
      } catch (e) {
        console.warn("the console's send line, before the board read its work:", e.message); // the send's own trouble is said by the send; the read goes ahead
      } finally {
        clearTimeout(timer);
      }
      await new Promise((next) => setTimeout(next, WORK_PAINT_MS)); // the page paints his settled row first: the read below holds the page while it runs
      workSoon = false;
      boardMarks.refresh({ news: false });
      lineupBar.newsOnly();
    }, 0);
  },
  onSync: () => boardMarks.synced(),
});
// The console's word on each row (board-marks.js): the S chip, and his typed Min and DK/m TON with their undo chips; those cells write through the console.
export const boardMarks = createBoardMarks({
  api,
  slate: () => S.name,
  console: scenarioConsole,
  toast,
  reload: () => loadSlate(S.name),
  pullAt: () => pullOf(S.slate).label,
  players: () => S.players,
  restack: () => saves.restack(),
  onChange: () => {
    if (!S.slate) return;
    fiveAlert.marks();
    newsCol.marks(); // a five confirmed turns its S green in the News too
    card.badge();
    if (JSON.stringify(scenarioConsole.positionLines(S.name)) !== S.positionsShown)
      renderSources(); /* a drag, the news or a pull settled a starter's position, or unsettled one (Adam 1:45 PM 12-15) */
    if (formHasFocus()) {
      S.rowsLater = true;
      return;
    }
    if (chipSignature() !== chipsMeasured) fixTableWidth();
    else renderRows();
    if (JSON.stringify(carriedRows()) !== S.carriedShown) renderSources();
    if (panel.swapOpen() || S.view === "lineups")
      panel.render(); /* an open swap panel's marks and Use follow a guess starting or ending (round 2, item 3) */
  },
  noteEl: $("updline").insertAdjacentElement(
    "beforebegin",
    Object.assign(document.createElement("div"), { hidden: true }),
  ),
});
setBadgeMarks(boardMarks.of); // every status tag reads the board's news ruling, whatever screen draws it
// The lineup bar above the list (lineup-bar.js): an Out or a confirmed start from the Monster, RotoWire and RotoGrinders pages applies itself through the console, with an undo X; a projected start is words only.
export const lineupBar = createLineupBar({
  api,
  slate: () => S.name,
  players: () => S.players,
  slateData: () => S.slate,
  tips: () => {
    const ref = slateRefMs(S.name) ?? Date.now();
    return { tip: (t) => shortTime(t, ref), tipAt: (t) => tipMs(t, ref) };
  },
  console: scenarioConsole,
  toast,
  tryStore,
  tick: true,
  onLabel: (l) => {
    S.news = l;
    renderTop();
  },
  onModel: (m) => {
    const f = confirmedByGame(m);
    if (JSON.stringify(f) !== JSON.stringify(S.fives)) {
      S.fives = f;
      if (S.slate) renderGames();
    }
  },
  applyInPage: Boolean(globalThis.nbadfsSitePull),
});
const applyFullScreen = createFullScreen({
  panel,
  tryStore,
  stickyHeights: () => stickyHeights(),
  fixTableWidth: () => fixTableWidth(),
}); // Full screen button (board-fullscreen.js)
export const scenarioTab = createScenarioTab({
  el: $("scenario"),
  api,
  toast,
  doubts: () =>
    doubtMen(S.players, {
      injOf: (id) => boardMarks.of(id)?.inj ?? null,
      settled: (id) => boardMarks.settled(id),
      nowMs: Date.now(),
    }),
});
export const minutesTab = createMinutesTab({ el: $("minutes"), api }); // the Minutes screen (minutes-page.js)
const alertHead = createCardHeads({ slate: () => S.name, api, redraw: () => fiveAlert.marks() });
// the card when a confirmed five is not the one we had (five-alert.js)
const fiveAlert = createFiveAlert({
  el: $("fiveAlert"),
  colourOf,
  sure: (id) => boardMarks.sureMs(id),
  head: (m) => alertHead({ dk_id: m.dk_id }),
  held: (id) => panel.held(id),
  tipOf: (team) => {
    const g = S.slate?.games?.find((x) => x.away === team || x.home === team);
    return g?.tip ? when(g.tip) : null;
  },
});
export const newsCol = createNewsCol({
  onRows: (name, rows) => fiveAlert.rows(name, rows),
  api,
  colourOf,
  chipOf: (id) => boardMarks.of(id)?.chip ?? null,
}); // the News column beside the filter rows (news-col.js)
export const logTab = createLogTab({
  el: $("log"),
  api,
  teams: () => [...new Set(S.players.map((p) => p.team).filter(Boolean))],
  onToggle: (open) => {
    if (open) {
      card.close();
      cv.close();
      if (scenarioConsole.isOn()) setConsole(false);
      if (scenarioTab.isOn()) setScenario(false);
      setMinutes(false);
    } else fixTableWidth();
    renderTop();
  },
}); // the Log tab (log-tab.js, Adam 6:05 PM 11-21)
// The Constellation tab's own If he sits (Adam 3:18 PM 12-11): that tab alone reads it.
const cvLayer = createWhatifLayer({
  api,
  slate: () => S.name,
  pull: () => (S.slate ? pullOf(S.slate).key : ""),
  players: () => S.players,
  onChange: () => cv.draw(),
});
export const cv = createConstellation({
  el: $("constellation"),
  api,
  toast,
  tryStore,
  slate: () => S.name,
  games: () => S.slate?.games ?? [],
  pull: () => (S.slate ? pullOf(S.slate).key : ""),
  layer: cvLayer,
  mark: (id) => boardMarks.of(id),
  settled: (id) => boardMarks.settled(id),
  colourOf,
  when,
  buildOn: () => panel.cashBuildOn(),
  reloadSaved: () => panel.reloadSaved(),
  onToggle: (open) => {
    if (open) {
      card.close();
      logTab.close();
      if (scenarioConsole.isOn()) setConsole(false);
      if (scenarioTab.isOn()) setScenario(false);
      setMinutes(false);
    } else fixTableWidth();
    renderTop();
  },
}); // the Constellation tab (constellation.js, Adam 2:50 PM 12-11): a cash lineup built by hand; it leaves the other tabs as the Log tab does
export const gm = createGmView({
  S,
  api,
  colourOf: teamColors, // a team's own colours: one team fills the screen, so none is moved off its colour to keep it apart from another, as the list's are (Adam 9:04 AM 12-18)
  when,
  inj: (id) => boardMarks.of(id)?.inj ?? null,
  settled: (id) => boardMarks.settled(id),
  work: () => scenarioConsole.teamsNow(),
  recheck: () => checkAll(),
  newsRead: () => boardMarks.newsState() !== null,
  tryStore,
  onClose: () => fixTableWidth(), // the table was laid out with the optimizer's column gone
});
export const injv = createInjView({
  S,
  api,
  colourOf: teamColors, // each team's own colours, as GM Mode's
  when,
  inj: (id) => boardMarks.of(id)?.inj ?? null,
  settled: (id) => boardMarks.settled(id),
  work: () => scenarioConsole.teamsNow(),
  newsRead: () => boardMarks.newsState() !== null,
  tryStore,
  onClose: () => fixTableWidth(),
});

// ---------- theme ----------
export let theme = loadTheme(tryStore);
function applyTheme() {
  for (const [cls, on] of Object.entries(themeClasses(theme))) document.body.classList.toggle(cls, on);
}
function setTheme(change) {
  theme = { ...theme, ...change };
  applyTheme();
  saveTheme(tryStore, theme);
  renderTop();
}

// ---------- what the page remembers (standard A9) ----------
let measuring = false; // fixTableWidth clears the filters for a moment: that is never a choice to remember
export function rememberView() {
  if (!S.name || measuring) return;
  saveView(tryStore, S.name, {
    tab: S.tab,
    q: S.q,
    game: S.game,
    pickFilter: S.pickFilter,
    teams: S.teams,
    minSal: S.minSal,
    maxSal: S.maxSal,
    sort: S.sort,
    ...panel.memory(),
  });
}

mountLateSwap({ noPicks: { ...noPicks, settled: allSettled } }); // the Late swap tab and screen (lsw-main.js); it shows and saves the same late swap NO list, and its re-optimize waits for every save and his typed minutes (review 11-21 F3)
mountEntries({
  api,
  tryStore,
  colourOf,
  rowOf: (id) => S.players.find((p) => p.dk_id === id),
  board: () => [S.players, S.colours],
  onOpen: () => card.close(),
  settled: () => allSettled({ check: true }), // a roll follows his settings, so they are taken in first, as a re-optimize on the old page does
}); // the Entries page (entries-main.js)
mountBoardSwitch({ top: $("top"), body: document.body, sw: $("pvsw") }); // the header's Player list, Cash ranks and GM Mode (board-switch.js)

// ---------- loading ----------
/** The slate's rows as the board holds them: each with his opponent's words. */
export function boardRows(slate) {
  const home = new Map(slate.games.map((g) => [g.game, g.home]));
  return slate.players.map((p) => ({
    ...p,
    oppText: p.opponent ? (home.get(p.game) === p.team ? "vs " : "@ ") + p.opponent : null,
  }));
}
export const refresher = createRefresher({
  api,
  name: () => S.name,
  busy: () => panel.running() || formHasFocus() || press.pressing(),
  typing: () => formHasFocus() || press.pressing(), // a catch-up runs while a build is on, but never over a form he holds; an open row box is kept by mergeFresh
  saves: saves.saveCount,
  apply: applyFresh,
  onMarks: (slate) =>
    loadSlate(slate).then(() => {
      scenarioConsole.onPull(slate); // the console, the Scenario tab and the Log hold their own reads of the slate: they follow as after a new pull
      scenarioTab.refresh();
      minutesTab.refresh();
      logTab.refresh();
      newsCol.refresh();
    }),
  marksHeld: () => scenarioConsole.isOn() || Boolean(editors.openId()), // the console covers the table the load measures, and an open box is never closed under him. Late Optimize does not hold them: a mark made on its old slots would be saved over the ones that came
  status: ({ failed, waiting = false }) => {
    S.upd = { ...S.upd, failed, waiting };
    renderUpdLine();
  },
  checked: (c) => {
    S.checked = { ...(S.checked?.slate === c.slate ? S.checked : {}), failed: false, waiting: false, ...c };
    cash.showTime();
  },
  onBoxes: async (slate) => {
    // the box score line and its pull dropdown entry, in step with the stored boxes between pulls (box-note.js freshBoxes); nothing on the site. Once a minute is enough for boxes, however often the
    // page looks for new numbers: it is the dearest of a look's three reads
    if (S.boxesAsked?.slate === slate && Date.now() - S.boxesAsked.ms < CHECK_MS - 5_000) return;
    S.boxesAsked = { slate, ms: Date.now() };
    const f = await freshBoxes(S.slate, () => api("/api/boxes/freshness"));
    if (!f || slate !== S.name || !S.slate) return;
    S.slate = { ...S.slate, box_freshness: f };
    renderBoxNote();
    drawTop();
  },
});
document.addEventListener("focusout", () =>
  setTimeout(() => {
    if (S.rowsLater && S.slate && !formHasFocus()) {
      S.rowsLater = false;
      renderRows();
    }
  }, 0),
); // the redraw that waited for him to leave the form
footNotes.onChange(() => renderSources());
installWhy(); // a tab's background lines change the dropdown's Notes (foot-notes.js); one handler for every tap-to-reveal "i"

export const rowPatch = createRowPatch($("tbody"));
// The table is only as wide as its content, so its width would follow the visible rows and the optimizer beside it would
// slide on every filter. After the unfiltered render, measure the table and hold that width for the slate.
export function fixTableWidth() {
  if (!S.slate || gm.on() || injv.on()) return; // GM Mode and Injuries hide the table and have it measured on the way back
  const keep = Object.fromEntries(Object.keys(noFilters()).map((k) => [k, S[k]]));
  const table = $("tbody").closest("table");
  table.style.width = "";
  table.style.tableLayout = "";
  table.querySelector("colgroup")?.remove(); // finding 10: measured loose, then the widths are held
  measuring = true;
  const view = S.poolView;
  Object.assign(S, noFilters(), { poolView: "all" }); // measured with every man, the Out men too, so no view moves the optimizer
  renderRows();
  S.poolView = view;
  table.style.width = table.offsetWidth + "px";
  const cg = document.createElement("colgroup");
  for (const th of shownHeads()) {
    const c = document.createElement("col");
    c.style.width = `${th.getBoundingClientRect().width}px`;
    cg.append(c);
  } // the measured widths held: filtering to one row moves no column (finding 10)
  table.prepend(cg);
  table.style.tableLayout = "fixed";
  holdPlayerCol(table); // the Player column then follows the men on show (player-fit.js)
  // held at the default In view's names, not the Out men's too, so the table keeps room for every figure column (Adam 5:20 PM 12-23); the Out and All views widen it (player-fit.js)
  Object.assign(S, noFilters(), { poolView: DEFAULT_POOL_VIEW });
  renderRows();
  holdToShown();
  S.poolView = view;
  Object.assign(S, keep);
  measuring = false;
  chipsMeasured = chipSignature();
  renderRows();
}
// An S / B chip arriving after the measure can push a long name past the held Player column; the signature of the chips at the measure tells onChange whether to measure again.
let chipsMeasured = "";
function chipSignature() {
  return JSON.stringify(
    (S.players ?? []).map((p) => {
      const c = boardMarks.of(p.dk_id)?.chip;
      return [p.dk_id, c ? [c.role, c.state, c.unusual] : null]; // the title is left out: it changes without changing the chip's width
    }),
  );
}

// Lock, Exclude and un-pick clicks, with the In / Out / All toast (pick-clicks.js).
export const picks = createPickClicks({
  S,
  api,
  toast,
  livePicks,
  shown,
  savePicks,
  panel,
  loadSlate: (n) => loadSlate(n),
});
createPhone({ S, panel, visible, shown, livePicks, colourOf, when, marks: boardMarks.of, noIds: () => noPicks.ids() }); // under 600 px wide the board is the phone view (phone.js, Adam 3:01 PM 11-30); at 600 and up it does nothing

const editRoot = { querySelector: (sel) => $("tbody").querySelector(sel) ?? $("card")?.querySelector(sel) ?? null }; // the typed boxes (cell-editor.js, standard A3): the list's, then the card's (its Min % and Max %, Adam 3:21 PM 12-09)
export const editors = createEditors({
  root: editRoot,
  rowOf: (id) => S.byId.get(id),
  toast,
  onClosed: () => press(() => setTimeout(flushHeld, 0)),
  limits: {
    current: (kind, id) => panel.limits()[id]?.[kind] ?? null,
    outcome: (kind, id, text) => panel.limitOutcome(kind, id, text),
  },
  save: (kind, id, v, settle) =>
    kind === "min" || kind === "max"
      ? (limitPatch(editRoot, kind, id, v), panel.setLimit(kind, id, v, settle))
      : kind === "cmin" || kind === "crate"
        ? boardMarks.setPin(id, kind === "cmin" ? "m" : "d", v)
        : saveOverride({ [kind]: { [id]: v } }, kind === "proj" ? "the projection" : "the ownership"),
});
// The thumbs pairs: one listener on the table body serves them all. A press works its steps out from the row as shown and shows them at once (instant-overrides.js bumpOf), so quick presses stack.
$("tbody").addEventListener("click", (e) => {
  const btn = e.target.closest?.(".bump-ctl .bump-btn");
  const b = btn && !btn.disabled ? bumpOf(btn.dataset.action, S.byId.get(btn.dataset.id)) : null;
  if (b) {
    saveOverride(bumpPatch(b.id, b.steps), "the projection bump");
  }
}); // a bump keeps the search: he presses it more than once (Adam 6:29 PM 12-01)
$("tbody").addEventListener("change", (e) => rowPatch.forget(e.target.closest?.("tr[data-row]")?.dataset.row)); // a slot picker changed by hand is drawn fresh next time

// A click on a player row (Adam, 5:34 PM ET 2026-10-29): the man goes into the working lineup, or out when he is in it.
// Never on a control: the star, lock and exclude cells, the name (it opens his card), the reset, the thumbs cell, an
// editable figure, or an open editor. Not on a greyed row (A18), and not on the press that closed an editor (it only closes
// it). In Late Optimize a row click is the row's lock: a Lock at any spot, or a Started man at the position tab's slot (panel.js rowClick).
// While a player box of the optimizer's Rules is taking men (panel-clicks.js pickSpot), a press on any row, greyed or not, and on the name too, puts him in that box instead.
const ROW_CONTROLS = "td.ctl, td.bmp, td.lim, button, input, select, a, [data-edit], .ovt, .bump-ctl";
$("tbody").addEventListener("click", (e) => {
  const pickTr = panel.picking() ? e.target.closest("tr[data-row]") : null;
  if (pickTr && (e.target.closest("[data-dk-id]") || !e.target.closest(ROW_CONTROLS))) {
    if (editors.closedByPress()) return;
    e.stopPropagation(); // the name would open his card
    return panel.pickMan(pickTr.dataset.row);
  }
  if ((e.target.closest(ROW_CONTROLS) && !e.target.closest("[data-lslock]:not(:disabled)")) || editors.closedByPress())
    return;
  const tr = e.target.closest("tr[data-row]");
  if (tr && !tr.classList.contains("blk") && getSelection?.().isCollapsed !== false) {
    const id = tr.dataset.row;
    panel.rowClick(id, S.tab); // the search stays: he is still working on the man he searched (Adam 7:04 PM 12-17)
  } // a drag to select text is not a pick
});

// ---------- events ----------
document.addEventListener("click", (e) => {
  const t = e.target.closest(
    "[data-oppx],[data-sort],[data-tab],[data-game],[data-card-console],[data-card-gm],[data-card-rule],[data-dk-id],[data-out-i],[data-out-name],[data-lock],[data-excl],[data-unpick],[data-chip],[data-view],[data-theme],[data-star],[data-reset],[data-edit],[data-unmark],[data-mstep],[data-fteam],[data-shade],[data-no],[data-nox],[data-noclear],[data-noretry],[data-pview],#ovReset,#clearF,#lsBtn,#csBtn,#snBtn,#lgBtn,#mwBtn,#cvBtn,#outTog",
  );
  if (!t) return;
  const d = t.dataset;
  // GM Mode leaves as any other tab, the Console, the Scenario, the Log or the Constellation opens: its body class would otherwise hide the Player list it gives way to
  if (gm.on() && (d.view || d.cardConsole || ["csBtn", "snBtn", "lgBtn", "cvBtn", "mwBtn"].includes(t.id)))
    gm.close(Boolean(d.view));
  if (injv.on() && (d.view || d.cardConsole || ["csBtn", "snBtn", "lgBtn", "cvBtn", "mwBtn"].includes(t.id)))
    injv.close(Boolean(d.view)); // the same for Injuries
  if (d.view) {
    card.close();
    logTab.close();
    cv.close();
    if (scenarioConsole.isOn()) setConsole(false);
    if (scenarioTab.isOn()) setScenario(false);
    setMinutes(false);
    setView(d.view);
  } // a tab leaves the console, so the bar shows where you are
  else if (t.id === "lsBtn") {
    const back = panel.lateSwap() && !t.classList.contains("on") && !document.body.classList.contains("phone"); // the mode is on under another tab: the press goes back to it, never ends it
    gm.close(); // Late Optimize lives in the optimizer panel, which that tab has no room for
    injv.close();
    logTab.close();
    cv.close();
    if (scenarioTab.isOn()) setScenario(false);
    setMinutes(false);
    cash.close(); // Late Optimize lives in the optimizer panel, whose place the live lineup takes
    setView("list");
    if (back) fixTableWidth();
    else panel.toggleLateSwap().then(fixTableWidth);
  } else if (t.id === "csBtn") {
    if (scenarioTab.isOn()) setScenario(false);
    setConsole(!scenarioConsole.isOn());
  } else if (t.id === "snBtn") {
    card.close();
    setScenario(!scenarioTab.isOn());
  } else if (t.id === "mwBtn") {
    card.close();
    setMinutes(!minutesTab.isOn());
  } else if (t.id === "lgBtn") logTab.toggle();
  else if (t.id === "cvBtn")
    cv.toggle(); // the Log tab (log-tab.js) and the Constellation tab leave the console and the Scenario tab themselves
  else if (d.pview) {
    if (POOL_VIEWS.includes(d.pview) && S.poolView !== d.pview) {
      S.poolView = d.pview;
      renderRows();
    }
  } // In / Out / All (pool-view.js)
  else if (t.id === "outTog") {
    S.outOpen = !S.outOpen;
    renderOuts();
    $("outTog")?.focus({ preventScroll: true });
  } else if (d.shade) setTheme({ light: d.shade === "light" });
  else if (t.id === "clearF") clearViews(false);
  else if (d.fteam) {
    S.teams = S.teams.includes(d.fteam) ? S.teams.filter((x) => x !== d.fteam) : [...S.teams, d.fteam];
    renderTeamChips();
    renderRows();
  } else if (d.sort) {
    S.sort = { key: d.sort, dir: S.sort.key === d.sort ? -S.sort.dir : firstDir(d.sort) };
    renderHead();
    renderRows();
  } else if (d.tab) {
    S.tab = d.tab;
    renderTabs();
    renderRows();
  } else if (d.game) {
    S.game = S.game === d.game ? null : d.game;
    renderGames();
    renderRows();
  } else if (d.cardGm) {
    // the card's GM Mode button (Adam 12-21): the card closes, every other tab gives way as the Player list's own button makes them, and GM Mode opens on his team by its own door (gm-view.js open)
    card.close();
    logTab.close();
    cv.close();
    if (scenarioConsole.isOn()) setConsole(false);
    if (scenarioTab.isOn()) setScenario(false);
    setMinutes(false);
    setView("list");
    gm.open(d.cardGm);
  } else if (d.cardRule) {
    // the card's "+ Rule" (Adam's if-then order, 12-24): the card closes and the optimizer's Build settings open on a rule with him in it (panel-clicks.js ruleFor)
    card.close();
    gm.close();
    injv.close();
    logTab.close();
    cv.close();
    if (scenarioConsole.isOn()) setConsole(false);
    if (scenarioTab.isOn()) setScenario(false);
    setMinutes(false);
    cash.close(); // the live Cash lineup takes the optimizer panel's place
    setView("list");
    panel.ruleFor(d.cardRule);
  } else if (d.cardConsole) {
    const manId = $("card")?.querySelector(".acts [data-lock],.acts [data-excl]")?.dataset.lock ?? null;
    card.close();
    if (scenarioTab.isOn()) setScenario(false);
    setMinutes(false);
    const shown = scenarioConsole.isOn() ? null : setConsole(true);
    // at once when the Console already holds the team, so it never opens on another page first; else when it has loaded
    if (!scenarioConsole.goTeam(d.cardConsole, manId))
      Promise.resolve(shown).then(
        () =>
          scenarioConsole.goTeam(d.cardConsole, manId) || toast(`The Console holds no page for ${d.cardConsole} yet.`),
      );
  } // the card's Console button (L10, Adam 10:17 AM 12-04): the team bar's jump, console.js goTeam
  else if (d.dkId) {
    const man = S.byId.get(d.dkId);
    if (man) card.open(man);
    else toast("He is not in the slate on this page.");
  } else if (d.outName) {
    const on = S.players.find((p) => p.name === d.outName && p.team === d.outTeam);
    if (on) card.open(on);
    else toast("He is not on this slate.");
  } else if (d.no)
    noPicks.toggle(d.no); // on or off for the open list; a locked NO man is still used, with no note (Adam 6:16 and 6:19 PM 11-19)
  else if (d.nox) noPicks.drop(d.nox);
  else if (t.hasAttribute("data-noclear")) noPicks.clear();
  else if (t.hasAttribute("data-noretry")) noPicks.load();
  else if (d.lock) picks.toggle(d.lock, "locked");
  else if (d.excl) picks.toggle(d.excl, "excluded");
  else if (d.unpick) picks.unpick(d.unpick);
  else if (d.chip) {
    S.pickFilter = S.pickFilter === d.chip ? null : d.chip;
    renderRows();
  } else if (d.theme) setTheme({ dark: d.theme, light: false });
  else if (d.star)
    saveOverride({ stars: { [d.star]: !S.byId.get(d.star)?.starred } }, "the star"); // from the star as shown (instant-overrides.js): a second click turns it back
  else if (d.reset) saveOverride({ reset: d.reset }, "the reset");
  else if (d.mstep) {
    if (t.closest("#tbody, #cashv, #phList")) stepRowMinutes(d.id, Number(d.mstep));
  } // the - and + in a player list Min cell (the phone list's row too) and on a Cash ranks card(min-step.js; Adam 3:01 PM 12-23): one write; the console's and the card's own handlers take theirs
  else if (d.unmark) boardMarks.drop(d.id, d.unmark);
  else if (d.oppx) {
    toggleOpp(d.oppx);
    renderRows();
  } // Opp's toggle: the breakdown under his row, opened or shut (the phone's list follows the redraw)
  else if (d.edit) editors.openNumber(t);
  else if (t.id === "ovReset") {
    const mode = panel.mode();
    askConfirm(CONFIRM.resetAll, { ok: "Reset" }).then((yes) => {
      if (yes) saveOverride({ resetAll: true }, "the reset", mode);
    });
  } // the mode at the click: its thumbs are the ones cleared, whatever is on show once he answers
});
// A name that opens a card is a tab stop (role button); Enter or Space on it is the same click.
document.addEventListener("keydown", (e) => {
  if (
    (e.key !== "Enter" && e.key !== " ") ||
    e.target.tagName === "BUTTON" ||
    !e.target.matches?.("[role=button][data-dk-id],[role=button][data-out-name]")
  )
    return;
  e.preventDefault();
  e.target.click();
});
setInterval(() => {
  const el = $("topClock");
  if (el) el.textContent = clockNow();
}, 1000);
document.addEventListener("focusout", (e) => {
  if (e.target.id !== "slateSel" || !S.topStale) return;
  S.topStale = false;
  setTimeout(() => keepFocus($("top"), renderTop), 0); // never while the event that ended the focus is still out
});
document.addEventListener("change", (e) => {
  if (e.target.id === "slateSel")
    loadSlate(e.target.value)
      .then(() => pullNow.poll(true)) // the status line is about the slate on show
      .catch(fail);
  // A slot picker (table row or panel slot) in late swap mode: pin that man to the chosen slot.
  else if (e.target.dataset?.lspin) {
    const { lspin } = e.target.dataset,
      to = e.target.value === "" ? null : +e.target.value;
    e.target.blur();
    panel.pin(lspin, to);
  } // "—" unpins; the choice made, the picker lets go, so it cannot hold off new numbers
});
clearSearchOnClick(document, S, $("search"), renderRows); // and so does his next click outside it (Adam 11-27)
/** After a build (Adam 11-27, asked again): every view filter off, the full list shown (filters.js clearViewFilters); the Clear filters button keeps the In / Out / All view. */
function clearViews(pool) {
  if (pool) clearViewFilters(S, DEFAULT_POOL_VIEW);
  else Object.assign(S, noFilters());
  redrawViews();
}
/** The filter bar and the rows as the filters stand. */
function redrawViews() {
  setFilters(S);
  renderGames();
  renderTabs();
  renderTeamChips();
  renderRows();
}
$("search").addEventListener("input", (e) => {
  S.q = e.target.value;
  renderRows();
});
for (const [id, k] of [
  ["minSal", "minSal"],
  ["maxSal", "maxSal"],
])
  $(id).addEventListener("input", (e) => {
    S[k] = e.target.value;
    renderRows();
  });
if (typeof ResizeObserver === "function") new ResizeObserver(stickyHeights).observe($("fbar"));
if (typeof ResizeObserver === "function") new ResizeObserver(() => fitGameStrip($("games"))).observe($("games")); // the strip narrows when the player panel docks (R11), with no window resize to go on
if (typeof MutationObserver === "function") new MutationObserver(stickyHeights).observe($("opt"), { childList: true }); // the panel redraws its band: --luh follows it
// The optimizer column is as tall as the window below where it starts: its top moves with the page's scroll until it sticks, and with whatever opens above it, and CSS cannot know either.
function fitOptColumn() {
  const o = $("opt");
  if (!o) return;
  const top = `${Math.max(0, Math.round(o.getBoundingClientRect().top))}px`;
  if (o.style.getPropertyValue("--opt-top") !== top) o.style.setProperty("--opt-top", top);
}
window.addEventListener("scroll", fitOptColumn, { passive: true });
window.addEventListener("resize", fitOptColumn);
if (typeof ResizeObserver === "function") new ResizeObserver(fitOptColumn).observe(document.body); // a card or a news line opening above moves it with no scroll
fitOptColumn();
// A wheel over the optimizer never moves the player list: when nothing under the pointer inside the column can scroll that way, the wheel is taken and goes nowhere.
$("opt").addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey || !e.deltaY || getComputedStyle($("opt")).position !== "sticky") return;
    for (let n = e.target; n && n !== $("opt").parentNode; n = n.parentNode) {
      if (n.nodeType !== 1) continue;
      const room = e.deltaY > 0 ? n.scrollHeight - n.clientHeight - n.scrollTop > 1 : n.scrollTop > 0;
      if (room && /auto|scroll/.test(getComputedStyle(n).overflowY)) return;
    }
    e.preventDefault();
  },
  { passive: false },
);
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    fixTableWidth();
  }, 150);
}); // the game tiles refit through their own observer above
document.fonts?.ready.then(fixTableWidth);

const fail = (e) => {
  document.querySelector(".work").innerHTML = `<div class="fatal">Could not load the board: ${esc(e.message)}</div>`;
};
applyTheme();
noteActs(document);
// The first load of the page while the app restarts: one quiet line above the page's frame (never inside .work, whose elements the load fills in); loadWithRetry's Retry button is the error after the wait runs out
export function sayRestarting() {
  if (S.slate || document.getElementById("restartLine")) return;
  document
    .querySelector(".work")
    .insertAdjacentHTML(
      "beforebegin",
      `<div id="restartLine" class="fatal" style="color:var(--mu);padding:0.75rem 0.5rem">${esc(WAIT_LINE)}</div>`,
    );
}
const clearRestarting = () => document.getElementById("restartLine")?.remove();
loadWithRetry(
  async () => {
    // one automatic second try, then a Retry button (load-retry.js, walk-through 12-04 item 8)
    const asked = new URLSearchParams(location.search); // read before the slate load rewrites the address, which drops ?view=
    if (asked.get("view") === "gm")
      gm.open(asked.get("team")); // before the slate, so the Player list is never laid out under it
    else if (asked.get("view") === "injuries") injv.open();
    try {
      S.slates = (await api("/api/slates", { wait: { current: () => !S.slate, say: sayRestarting } })).slates;
      if (!S.slates.length) throw new Error("No slates in the archive yet.");
      await loadSlate(pickSlate(S.slates, asked.get("slate")));
    } finally {
      clearRestarting(); // the line goes whichever way the wait ended (the Retry button says the failure)
    }
    const query = asked,
      openConsole = query.get("view") === "console";
    if (openConsole) setConsole(true);
    else if (query.get("view") === "scenario") setScenario(true);
    else if (query.get("view") === "minutes") setMinutes(true);
    else if (query.get("view") === "log") logTab.toggle(true);
    else if (query.get("view") === "constellation") cv.toggle(true);
    createCheckClock({ check: checkAll, doc: document, win: window });
  },
  { box: document.querySelector(".work"), firstLoad: () => !S.slate },
);
