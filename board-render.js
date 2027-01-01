// The board page's drawing of the header, games strip, Player list head and rows, moved out of board.js.
import { keepFocus, slateRefMs } from "./board-util.js?v=7c2b0eddae84";
import { inPoolView } from "./pool-view.js?v=7c2b0eddae84";
import { fitGameStrip } from "./games-fit.js?v=7c2b0eddae84";
import { fitPlayerCol } from "./player-fit.js?v=7c2b0eddae84";
import { sortNote } from "./columns.js?v=7c2b0eddae84";
import { valueScale, floorValue, headHtml, rowEntries, begunMen, comparePlayers, minSourceOf } from "./player-table.js?v=7c2b0eddae84";
import { filterPlayers } from "./filters.js?v=7c2b0eddae84";
import { oppOpen } from "./opp-view.js?v=7c2b0eddae84";
import { topHtml, gamesHtml, headTitle as viewHeadTitle, pillLocked } from "./board-views.js?v=7c2b0eddae84";
import { renderSources } from "./board-load.js?v=7c2b0eddae84";
import {
  $,
  colourOf,
  S,
  livePicks,
  shown,
  dash,
  when,
  cash,
  noPicks,
  panel,
  shownCols,
  scenarioConsole,
  boardMarks,
  scenarioTab,
  minutesTab,
  logTab,
  cv,
  gm,
  injv,
  theme,
  rememberView,
  pullNow,
  rowPatch,
  stickyHeights,
  renderFilterMarks,
  renderChips,
  editors,
} from "./board.js?v=7c2b0eddae84";

// ---------- header ----------
export const renderBoxNote = () => renderSources(); // the box score line lives under Sources and pull times nothing at the top; a box-score change only redraws that list (the site, with no box freshness, shows none)
export function renderTop() {
  const s = S.slate;
  if (!s) return;
  $("top").innerHTML = topHtml({
    s,
    slates: S.slates,
    name: S.name,
    view: S.view,
    news: S.news,
    consoleOn: scenarioConsole.isOn(),
    scenarioOn: scenarioTab.isOn(),
    minutesOn: minutesTab.isOn(),
    logOn: logTab.isOn(),
    cvOn: cv.isOn(),
    panel,
    pullNow,
    theme,
    when,
  });
}
export function renderDropNote() {
  const el = $("dropnote");
  const d = [...S.dropped, ...S.rosterDropped];
  el.hidden = !d.length;
  el.innerHTML = d.length ? `${d.length} saved pick${d.length === 1 ? "" : "s"} no longer on this slate, removed` : "";
  el.title = d.join(", ");
}

// ---------- games strip ----------
// Numbers light up by tier (see highlight.js): game totals in house amber, team totals in the team's own colour.
export function renderGames() {
  $("games").innerHTML = gamesHtml({
    slateGames: S.slate.games,
    players: S.players,
    game: S.game,
    fives: S.fives,
    colourOf,
    when,
    dash,
  });
  fitGameStrip($("games")); // games-fit.js
}

// ---------- table ----------
export function visible() {
  const sp = shown(),
    pill = { ...sp, locked: pillLocked(sp.locked, panel.lateSwap()) }, // the Locked filter shows the men the pill counts (in Late Optimize, the men its run holds)
    rows = inPoolView(filterPlayers(S.players, S, pill), S.poolView, sp); // the In / Out / All view, then the filters inside it (pool-view.js)
  return rows.sort((a, b) => comparePlayers(a, b, S.sort, minSourceOf(S.slate)));
}
export function renderHead() {
  $("thead").innerHTML = headHtml(shownCols(), S.sort, headTitle, S.slate?.own_model?.comb_basis === "ab");
}
/** A season-figure column's tooltip (board-views.js). */
const headTitle = (c) => viewHeadTitle(S.slate, S.players, c);
export function renderRows() {
  const rows = visible();
  const sp = shown(),
    lock = new Set(sp.locked),
    ex = new Set(sp.excluded);
  const keys = shownCols();
  // Late swap mode: each row's slot picker takes the lock button's place; a started man outside the working lineup cannot
  // be added, so his row is dimmed. Outside it a click on the row puts the man in the working lineup or takes him out
  // (the row click below); the men in the lineup on show wear the in-lineup mark.
  const L = panel.lateSwap();
  const inl = L ? null : panel.inLineup();
  const blocks = panel.blocked(); // who cannot go in now (A18); null, so nobody greyed, while that is not known
  const no = new Set(noPicks.ids()); // the open list's NO men (the build mode's, or the late swap list in late swap): pink row and tag (no-picks.js)
  renderChips();
  cash.draw(); // the Cash ranks follow every redraw of the rows: news, starters, projections and his overrides rerank them at once (Adam 12-07)
  renderFilterMarks();
  rememberView();
  gm.draw(); // GM Mode follows the rows as they do the board: news, lineups, pulls and his own marks
  injv.draw(); // and so does Injuries
  $("cnt").textContent = `${rows.length} player${rows.length === 1 ? "" : "s"}${sortNote(keys, S.sort)}`;
  // A keyboard user keeps his place, and an open box what he typed: the rows redraw on every pick, save and answer from the server, only the rows whose markup changed (row-patch.js).
  const x = {
    vscale: valueScale(S.players) /* once per render, the whole slate, not the filter */,
    fscale: valueScale(
      S.players,
      floorValue,
    ) /* Floor val on its own scale, so it keeps moving with every change of numbers */,
    dash,
    when,
    colourOf,
    lock,
    ex,
    L,
    tab: S.tab /* Late Optimize puts a Started man at the tab's slot */,
    inl,
    blocks,
    oppOpen,
    marks: boardMarks.of,
    no,
    begun: begunMen(
      S.players,
      Date.now(),
      slateRefMs(S.name) ?? Date.now(),
    ) /* started men are dimmed while others are still to play */,
    picksUnknown: livePicks().unreadable ?? null,
  }; // oppOpen: his opponent breakdown open under his row; a started team's Min and DK/m TON stay typeable (Adam 7:08 PM 12-17)
  editors.around(() =>
    keepFocus($("tbody"), () =>
      rowPatch.draw(
        rows.flatMap((p) => rowEntries(p, keys, x)),
        `<tr><td colspan="${keys.length}" class="nores">No players match.</td></tr>`,
      ),
    ),
  );
  stickyHeights(); // after the rows: measured before them, the browser laid the page out once for this and again for the rows
  fitPlayerCol(); // the Player column to the widest name on show (player-fit.js)
  clearTimeout(soon); // whatever asked for a draw soon has it now; cleared last, so a draw that threw is still tried again
  soon = null;
}
let soon = null;
/** The rows drawn once the work under way has ended, unless a full draw comes first: the console's answer is followed in the same moment by its send settling, which draws the list itself (instant-pins.js check).
 *  The timer draws whatever slate is on show when it fires, so a switch in between leaves nothing old. */
export function renderRowsSoon() {
  soon ??= setTimeout(() => {
    soon = null;
    if (S.slate) renderRows();
  }, 0);
}
