// The board page's slate loading and redraw after a pull: the load, the roster settle, the fresh-box apply, the held-redraw flush and the update and sources lines, moved out of board.js.
import { paletteOf } from "./teams.js?v=c70078625166";
import { assignColours } from "./colours.js?v=c70078625166";
import { sourceRows } from "./sources-panel.js?v=c70078625166";
import { codeLineHtml, warnFootHtml } from "./board-check-foot.js?v=c70078625166";
import { footSections } from "./foot-sections.js?v=c70078625166";
import { footNotes } from "./foot-notes.js?v=c70078625166";
import { keepFocus } from "./board-util.js?v=c70078625166";
import { useCounts } from "./q-odds.js?v=c70078625166";
import { withoutOldFilter } from "./pool-view.js?v=c70078625166";
import { SORT_KEYS } from "./player-table.js?v=c70078625166";
import { boxNote, absenceNote } from "./box-note.js?v=c70078625166";
import {
  applyHeld,
  mergeFresh,
  outNamesOf,
  slateQuery,
  pullOf,
  rememberRows,
  rosterCleanup,
  statusLine,
} from "./slate-refresh.js?v=c70078625166";
import { pressSettle } from "./press-settle.js?v=c70078625166";
import { teamsOf } from "./filters.js?v=c70078625166";
import { loadView } from "./view-memory.js?v=c70078625166";
import { picksByMode, footOf } from "./board-saves.js?v=c70078625166";
import { combineSettled } from "./no-picks.js?v=c70078625166";
import { waitToBuild } from "./build-progress.js?v=c70078625166";
import {
  $,
  TABS,
  S,
  carriedRows,
  allSaved,
  nameOf,
  tryStore,
  toast,
  api,
  sayRestarting,
  when,
  saves,
  noPicks,
  card,
  panel,
  scenarioConsole,
  boardMarks,
  lineupBar,
  scenarioTab,
  minutesTab,
  logTab,
  newsCol,
  cv,
  boardRows,
  refresher,
  pullNow,
  renderBoxNote,
  renderTop,
  renderDropNote,
  renderGames,
  renderRows,
  fixTableWidth,
  setFilters,
  renderTeamChips,
  renderOuts,
  renderPick,
  renderAll,
  picks,
  editors,
} from "./board.js?v=c70078625166";

export let loadGen = 0,
  loadsOpen = 0; // the newest load wins: an older one that comes back late is dropped; no refresh check runs while one is in flight
export async function loadSlate(name, slates = null) {
  const gen = ++loadGen;
  loadsOpen++;
  try {
    await loadSlateNow(name, slates, gen);
  } finally {
    loadsOpen--;
  }
}
async function loadSlateNow(name, slates, gen) {
  await refresher.baseline(name);
  // The picks are read only once every picks save on its way has landed (review 11-21 F2): a read taken across one would show the lists from before his click.
  for (let q = saves.settled(); ; q = saves.settled()) {
    await q;
    if (q === saves.settled()) break;
  }
  const wait = { current: () => gen === loadGen, say: sayRestarting }; // a restarting app is waited for; a newer load or pick ends this wait; the line shows only on the page's first load
  const [slate, picks] = await Promise.all([
    api(`/api/slate/${encodeURIComponent(name)}`, { wait }),
    api(`/api/slate/${encodeURIComponent(name)}/picks`, { wait }),
  ]);
  if (gen !== loadGen) return; // superseded by a later pick
  const another = name !== S.name,
    left = S.name; // a reload of the slate on show keeps his typed numbers on their way (review 11-21 F1)
  if (another && left) {
    // his typed numbers go to the slate they were made on and its send ends there before the switch (round 2, item 2); at most the build's cap
    const late = await waitToBuild({
      settled: combineSettled(
        () => boardMarks.flush(),
        () => scenarioConsole.idle(),
      ),
    });
    if (gen !== loadGen) return;
    if (late)
      toast(
        `Your typed numbers on ${left} had not reached the board when the slate changed; they are saved, and go to the board when you open ${left} again.`,
        "err",
      );
  }
  if (slates) S.slates = slates; // the list is taken only once the slate it brings is in hand
  card.close();
  editors.drop();
  if (another) boardMarks.reset(); // his typed numbers still on their way belong to the slate he left (instant-pins.js)
  S.name = name;
  S.slate = slate;
  useCounts(slate.q_counts);
  S.picks = saves.picksFromRead(name, picksByMode(picks), another ? null : S.picks, picks);
  /* a mode with a save still on its way keeps the page's lists (round 2, item 9); picks: each taken mode's base (board-saves.js) */ S.picksFoot =
    footOf(picks);
  S.dropped = picks.dropped ?? [];
  S.rosterDropped = [];
  S.players = saves.overlay(boardRows(slate)); // his changes still on their way show over the server's rows (board-saves.js)
  S.byId = new Map(S.players.map((p) => [p.dk_id, p]));
  S.held = new Map();
  S.known = new Map();
  S.outNames = outNamesOf(slate);
  S.refreshGen++;
  S.topStale = false;
  S.consolePull = pullOf(slate).key;
  S.upd = { updatedMs: Date.now(), failed: S.upd.failed, added: [], removed: [] };
  const view = loadView(tryStore, name, {
    tabs: TABS,
    teams: teamsOf(S.players),
    games: slate.games.map((g) => g.game),
    sortKeys: SORT_KEYS,
  });
  setFilters(withoutOldFilter(view)); // the old Excluded chip's remembered filter is the Out view now (pool-view.js)
  S.sort = view.sort;
  S.outOpen = false; // the Out list is closed on every load (never restored)
  // One colour per team for this slate, chosen so no two teams' shades look alike (colours.js).
  const onSlate = [...S.players.map((p) => p.team), ...slate.games.flatMap((g) => [g.away, g.home])].filter(Boolean);
  S.colours = assignColours(onSlate, Object.fromEntries(onSlate.map((t) => [t, paletteOf(t)])));
  history.replaceState(null, "", slateQuery(name, S.slates, scenarioConsole.isOn(), location.pathname));
  panel.setSlate(name, view);
  scenarioConsole.setSlate(name);
  scenarioTab.setSlate(name);
  minutesTab.setSlate(name);
  logTab.setSlate(name);
  newsCol.setSlate(name);
  cv.setSlate(name);
  renderAll();
  renderUpdLine();
  fixTableWidth();
  lineupBar.refresh();
  noPicks.load(name);
  boardMarks.refresh().then(() => {
    if (S.name === name && !scenarioConsole.isOn()) fixTableWidth();
  }); // the S chips widen the Player column: measured again with them, so the In and Out views hold one width
}

// ---------- the numbers refreshing by themselves (slate-refresh.js) ----------
// A new pull updates figures in place on the slate on show; never a page reload. S.players and S.slate change, and nothing else: filters, the sort, picks, the panel's
// settings and lineups, and the console's work are other state, so they stand. The row with an open box waits until he leaves it.
export function renderUpdLine() {
  const el = $("updline");
  renderSources();
  if (S.upd.updatedMs == null || !S.slate) {
    el.hidden = true;
    return;
  }
  const full = numbersLine();
  // Main view: only a real problem, one short line; the whole line lives under "Sources and pull times" (and in the hover).
  const short = S.upd.failed
    ? "Could not check for new numbers; may be stale"
    : S.upd.waiting
      ? "New numbers waiting; they go on when you finish"
      : "";
  el.hidden = !short;
  el.classList.toggle("stale", Boolean(S.upd.failed));
  el.textContent = short;
  el.title = full;
}
const numbersLine = () =>
  S.upd.updatedMs == null || !S.slate
    ? ""
    : statusLine({
        ...S.upd,
        pull: pullOf(S.slate).label,
        consoleOpen: scenarioConsole.isOn() && S.consolePull !== pullOf(S.slate).key,
      });
/** The page's foot (Adam 12-01): only what he must act on stays here (the self-check's failures, men who could not join the pool, an unreadable picks file); every other line is a section of the pull dropdown (foot-sections.js). */
export function renderSources() {
  const s = S.slate,
    bc = $("bcheck"),
    carried = s ? carriedRows() : []; // his locks, excludes and working lineup from before Cash and GPP were kept apart, counted (G62)
  S.carriedShown = JSON.stringify(carried);
  const kept = s ? scenarioConsole.typedKept?.(S.name) : null; // his typed minutes the app could not turn into adjustments (the review of 12-23, finding 4)
  const warn =
    codeLineHtml(S.codeLine) +
    (s ? warnFootHtml(s.board_check, s.his_in_pool, carried) : "") +
    (kept
      ? `<div class="bwarn">${String(kept).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch])}</div>`
      : "");
  bc.innerHTML = warn;
  bc.hidden = !warn; // the explaining note lines are never on the page (Adam 11-19); they are in the dropdown's Board checks and Notes
  if (!s) {
    pullNow.setFoot([], []);
    return;
  }
  const lines = sourceRows({ lock: when(s.lock) ?? null, slate: s, numbers: numbersLine() }).filter((r) =>
    ["Lock", "Projection", "Numbers"].includes(r[0]),
  ); // the stamps are the status read's rows (one source of truth)
  const positions = scenarioConsole.positionLines(S.name);
  S.positionsShown = JSON.stringify(positions);
  pullNow.setFoot(
    footSections({
      positions,
      bc: s.board_check,
      hisPool: s.his_in_pool,
      outPool: s.out_pool,
      box: boxNote(s.box_freshness),
      missed: absenceNote(s.absence_state),
      hasBox: s.box_freshness != null,
      carried,
      tabs: footNotes.all(),
      site: Boolean(globalThis.nbadfsSitePull),
      own: s.own_model,
      players: S.players,
      slate: s,
    }),
    lines,
  ); // own: the AB-Own% column's foot line
}
/** What names men, against the rows now (slate-refresh.js rosterCleanup): a man off the slate leaves the picks and the working lineup, named; a filter on a team or game gone ends. */
function settleRoster() {
  const out = rosterCleanup({
    byId: S.byId,
    picks: allSaved(),
    ...panel.rosterInput(),
    filters: { teams: S.teams, game: S.game },
    nameOf,
    teamsOn: teamsOf(S.players),
    gamesOn: S.slate.games.map((g) => g.game),
  });
  // S.picks stays as saved: the server's file still holds a man off the slate, and if he comes back both agree he is locked. livePicks reads them.
  S.rosterDropped = out.dropped;
  S.teams = out.filters.teams;
  S.game = out.filters.game;
  renderDropNote();
  return out;
}
/** Draws the header without closing what is open in it: a slate dropdown with the keyboard waits until he leaves it. */
export function drawTop() {
  if (document.activeElement?.id === "slateSel") {
    S.topStale = true;
    return;
  }
  keepFocus($("top"), renderTop);
}
export function applyFresh(slate) {
  const { scrollX: x, scrollY: y } = window;
  panel.beforeRoster();
  const { players, held, added, removed } = mergeFresh(saves.bare(S.players), boardRows(slate), editors.openId()); // the server's rows under his pending guesses (board-saves.js), laid over again below
  S.known = rememberRows(S.known, S.players);
  S.slate = slate;
  useCounts(slate.q_counts);
  S.players = saves.overlay(players);
  S.held = held;
  S.refreshGen++;
  S.byId = new Map(S.players.map((p) => [p.dk_id, p]));
  S.outNames = outNamesOf(slate);
  const changed = added.length || removed.length;
  S.upd = {
    ...S.upd,
    updatedMs: Date.now(),
    added: changed ? added : S.upd.added,
    removed: changed ? removed : S.upd.removed,
  };
  const onSlate = [...S.players.map((p) => p.team), ...slate.games.flatMap((g) => [g.away, g.home])].filter(Boolean);
  if (onSlate.some((t) => !S.colours?.[t]))
    S.colours = assignColours(onSlate, Object.fromEntries(onSlate.map((t) => [t, paletteOf(t)])));
  const out = settleRoster();
  drawTop();
  renderBoxNote();
  renderGames();
  renderTeamChips();
  renderRows();
  renderOuts();
  renderPick();
  panel.afterRoster(out); // the working lineup without who left; saved cards read again, always on the latest figures (Adam, 11-04)
  // The table holds a measured width; a man added or removed may change it. The console hides the table, and measures on the way back.
  if (changed && !scenarioConsole.isOn()) fixTableWidth();
  if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
  boardMarks.refresh(); // a new pull: TwoGun's flags may have moved; the lineup bar follows the console's new inputs below, so it never reads the old model
  scenarioConsole
    .onPull(S.name)
    .then((ok) => {
      if (ok && S.slate) {
        S.consolePull = pullOf(S.slate).key;
        renderUpdLine();
      }
    })
    .catch((e) => toast(`The console could not check the new pull: ${e.message}`, "err"))
    .then(() => lineupBar.refresh()); // the console has the new pull, so its line stops asking to reopen it; his marks are sent over the new pull with no click (console.js onPull)
  scenarioTab.refresh();
  minutesTab.refresh();
  logTab.refresh();
  newsCol.refresh();
  cv.refresh();
}
/** He has left the box: the row that waited takes its new figures, and whatever named a man it dropped follows. */
export function flushHeld() {
  if (!S.held.size || editors.openId()) return;
  const { scrollX: x, scrollY: y } = window;
  S.known = rememberRows(S.known, S.players);
  S.players = saves.overlay(applyHeld(saves.bare(S.players), S.held));
  S.held = new Map();
  S.byId = new Map(S.players.map((p) => [p.dk_id, p]));
  const out = settleRoster();
  renderTeamChips();
  renderRows();
  renderPick();
  panel.afterRoster(out);
  if (!scenarioConsole.isOn()) fixTableWidth();
  if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
}
export const press = pressSettle();
/** The forms a redraw would disturb: the team-limit and ownership-rule boxes, and a slot picker. A number box in a row is handled apart, row by row. */
export const formHasFocus = () =>
  Boolean(
    document.activeElement?.matches?.(
      "#opt [data-tl], #opt [data-lr], select[data-lspin], .psel, .rpin, #console input.fin",
    ),
  );
