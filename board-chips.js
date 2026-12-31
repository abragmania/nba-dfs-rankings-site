// The board page's filter, team chip, position tab and Out chip drawing and the full redraw, moved out of board.js.
import { esc, logo, keepFocus, remScale } from "./board-util.js?v=3bb7914d49c2";
import { gapChipHtml } from "./player-table.js?v=3bb7914d49c2";
import { filtersOn, salaryRange, teamsOf } from "./filters.js?v=3bb7914d49c2";
import { chipsHtml } from "./board-views.js?v=3bb7914d49c2";
import { noChipHtml, LATE } from "./no-picks.js?v=3bb7914d49c2";
import { renderBoxNote, renderTop, renderDropNote, renderGames, renderHead, renderRows } from "./board-render.js?v=3bb7914d49c2";
import { $, TABS, S, shown, nameOf, noPicks, card, panel } from "./board.js?v=3bb7914d49c2";

/** The table header sits under the filter bar, whose height follows its wrapped chips. The page's scroll padding is the tallest
 *  sticky stack over the table, the bar and header, so a table control taking the keyboard never lands under them (A15). The lineup
 *  band stacks over the optimizer's own column: --luh is its height, which the controls below it use as scroll-margin-top (board.css). */
export function stickyHeights() {
  const root = document.documentElement.style,
    h = (el) => el?.getBoundingClientRect().height ?? 0,
    s = remScale();
  // Every measure is read before any is set: a variable set on the root restyles the whole page, so a read after a write paid that again each time.
  const fbarh = $("fbar").offsetHeight;
  // What the page holds under the list. Where the list scrolls in its own box (narrow screens) the box is stuck under the bar only while its column lasts, so a box taller than the room less this was
  // pushed up at the page's foot and its column heads went under the bar (review 12-25, 8).
  const pool = document.querySelector(".pool");
  const tailh = pool
    ? Math.max(
        0,
        Math.ceil(document.documentElement.scrollHeight - pool.getBoundingClientRect().bottom - window.scrollY),
      )
    : null;
  const first = document.querySelector("#thead tr:last-child th:first-child");
  const plleft = first?.classList.contains("ctl") ? Math.ceil(first.getBoundingClientRect().width) : 0;
  const cnth = Math.floor(h(document.querySelector("#opt .cntrow.bld"))); // the Lineups and Build line, stuck at the top: the band sticks under it
  const luh = Math.ceil(h(document.querySelector("#opt .lu"))) + 4 * s;
  const padding = Math.ceil(h($("fbar")) + h($("thead"))) + 4 * s;
  root.setProperty("--fbarh", `${fbarh}px`);
  if (tailh !== null) root.setProperty("--tailh", `${tailh}px`);
  root.setProperty("--plleft", `${plleft}px`);
  root.setProperty("--cnth", `${cnth}px`);
  root.setProperty("--luh", `${luh}px`);
  root.scrollPaddingTop = `${padding}px`;
}
/** Sets every filter and the boxes that show them; the caller redraws. */
export function setFilters(f) {
  Object.assign(S, f);
  $("search").value = f.q;
  $("minSal").value = f.minSal;
  $("maxSal").value = f.maxSal;
}
/** The Player list's team chips (B4): any number on at once; none on means every team. The Cash ranks always show every team, so cash.css hides them there (Adam 12:26 PM 12-21). */
export function renderTeamChips() {
  keepFocus($("teamChips"), () => {
    $("teamChips").innerHTML = teamsOf(S.players)
      .map(
        (t) =>
          `<button class="chip tchip${S.teams.includes(t) ? " on" : ""}" data-fteam="${esc(t)}">${logo(t, "xs")}${esc(t)}</button>`,
      )
      .join("");
  });
}
/** The salary boxes' marks and Clear filters (B5), which is off with nothing to clear. */
export function renderFilterMarks() {
  const { bad } = salaryRange(S.minSal, S.maxSal);
  for (const [id, why] of [
    ["minSal", bad.min],
    ["maxSal", bad.max],
  ]) {
    $(id).classList.toggle("bad", Boolean(why));
    $(id).title = why ?? "";
  }
  $("clearF").disabled = !filtersOn(S);
}
export function renderTabs() {
  $("tabs").innerHTML = (panel.lateSwap() ? [...TABS, "UTIL"] : TABS)
    .map((t) => `<button data-tab="${t}" class="${t === S.tab ? "on" : ""}">${t}</button>`)
    .join("");
}
// The Locked chip, the In / Out / All switch, the Starred chip and Reset all overrides (board-views.js chipsHtml); written only when they changed, so a click redraws no more than it must.
export function renderChips() {
  const html = chipsHtml({
    players: S.players,
    picks: shown(),
    byId: S.byId,
    pickFilter: S.pickFilter,
    slate: S.slate,
    view: S.poolView,
    mode: panel.mode(),
    late: panel.lateSwap(), // in Late Optimize the pill counts the men its run holds (board-views.js pillLocked)
  });
  if (S.chipsShown !== html || !$("chips").firstChild)
    keepFocus($("chips"), () => {
      $("chips").innerHTML = html;
      S.chipsShown = html;
    });
  // The gap chip rides the team-chip row: the toolbar's first row has no room for it at 1920 (renderTeamChips rebuilds that row, and renderRows follows it).
  // The NO chip sits beside the Min gap alert (Adam 11-19), loud and red, naming the open mode's NO men.
  const gap = gapChipHtml(S.players, S.pickFilter === "gap"),
    noc = noChipHtml({
      mode: panel.lateSwap() ? LATE : panel.mode(),
      ids: noPicks.ids(),
      nameOf,
      error: noPicks.error(),
    }),
    tc = $("teamChips");
  if (S.tcShown === gap + noc && tc.querySelector(".gapchip")) return;
  for (const old of tc.querySelectorAll(".gapchip, .nochip")) old.remove();
  tc.insertAdjacentHTML("afterbegin", gap + noc);
  S.tcShown = gap + noc;
}
/** The old Out list section: never filled (TwoGun's Out list is never read, Adam 11-19). */
export function renderOuts() {
  $("outs").innerHTML = "";
} // TwoGun's Out list is never read or shown (Adam 11-19): every man is in the Player list, an Out man in its Excluded section
export const renderPick = () => {
  panel.render();
  card.refresh();
};
export function renderAll() {
  renderTop();
  renderDropNote();
  renderBoxNote();
  renderGames();
  renderTabs();
  renderTeamChips();
  renderHead();
  renderRows();
  renderOuts();
  renderPick();
}
