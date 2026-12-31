// The board page's scenario, Console and view switches: the scenario toggle, the Minutes toggle, the Console open and close and the view set, moved out of board.js.
import { pullOf } from "./slate-refresh.js?v=5b33ff6366c6";
import { renderUpdLine } from "./board-load.js?v=5b33ff6366c6";
import { renderTop } from "./board-render.js?v=5b33ff6366c6";
import { $, S, scenarioConsole, scenarioTab, minutesTab, logTab, cv, panel, fixTableWidth } from "./board.js?v=5b33ff6366c6";

/** Shows the Minutes screen or the board, as setScenario does the Scenario tab; closing a closed screen does nothing. */
export function setMinutes(open) {
  if (open === minutesTab.isOn()) return;
  if (open) {
    logTab.close();
    cv.close();
    if (scenarioConsole.isOn()) setConsole(false);
    if (scenarioTab.isOn()) setScenario(false);
  }
  document.body.classList.toggle("minutes-on", open);
  const q = new URLSearchParams(location.search);
  if (open) q.set("view", "minutes");
  else if (q.get("view") === "minutes") q.delete("view");
  history.replaceState(null, "", `?${q}`);
  if (open) minutesTab.show(S.name);
  else {
    minutesTab.hide();
    fixTableWidth();
  }
  renderTop();
}

export function setScenario(open) {
  if (open) {
    logTab.close();
    cv.close();
    setMinutes(false);
    if (scenarioConsole.isOn()) setConsole(false);
  }
  document.body.classList.toggle("scenario-on", open);
  const q = new URLSearchParams(location.search);
  if (open) q.set("view", "scenario");
  else if (q.get("view") === "scenario") q.delete("view");
  history.replaceState(null, "", `?${q}`);
  if (open) scenarioTab.show(S.name);
  else {
    scenarioTab.hide();
    fixTableWidth();
  }
  renderTop();
}
/** Shows the console or the board. The board's table holds a measured width, so it is measured again on the way back. */
export function setConsole(open) {
  if (open) {
    logTab.close();
    cv.close();
    setMinutes(false);
  }
  document.body.classList.toggle("console-on", open);
  const q = new URLSearchParams(location.search);
  if (open) q.set("view", "console");
  else q.delete("view");
  history.replaceState(null, "", `?${q}`);
  let shown;
  if (open) {
    S.consolePull = pullOf(S.slate).key;
    shown = scenarioConsole.show(S.name);
  } else {
    scenarioConsole.hide();
    fixTableWidth();
  }
  renderTop();
  renderUpdLine();
  return shown; // the card's Console button waits on it; show() never rejects
}

/** The page's two tabs: the player list (with the working lineup and Build) and the Lineups tab (the built and saved lineups). */
export function setView(v) {
  const next = v === "lineups" ? v : "list"; // the News tab is gone (Adam 11-17): its news is the Console's All teams page
  if (next === (S.view ?? "list")) return; // clicking the tab already on show does nothing
  S.scroll = { ...S.scroll, [S.view ?? "list"]: window.scrollY }; // each tab keeps its own place
  S.view = next;
  document.body.classList.toggle("lineups-on", next === "lineups");
  $("lineups").hidden = next !== "lineups";
  renderTop();
  if (next === "lineups") panel.render(); // the starter dots may have landed while the tab was hidden
  if (next === "list") fixTableWidth();
  window.scrollTo(0, S.scroll?.[next] ?? 0);
}
