// What narrows the player table (optimizer standard B4, B5): position tab, search, game tile, Locked / Excluded / Starred, team
// chips and the salary boxes. A filter only decides which rows show: nothing here touches the working lineup or the picks, so a
// man filtered out who is seated stays seated and counted. Pure; tested in node.

import { checkOf } from "./player-table.js?v=9f50b7717578";
const plain = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Every filter off. */
export const noFilters = () => ({ tab: "ALL", q: "", game: null, pickFilter: null, teams: [], minSal: "", maxSal: "" });

/** Empties the search box: `state.q` resets, the input empties and `redraw` shows the full list. Nothing happens, and nothing redraws, when no search is typed. Returns whether it cleared. */
export function clearSearch(state, input, redraw) {
  if (state.q === "") return false;
  state.q = "";
  if (input) input.value = "";
  redraw();
  return true;
}

/** Where a click keeps the search: the list's rows (his Min box, its - / +, a lock, NO or pick: Adam 6:29 PM 12-01), the player panel a name opens, so the man he searched stays on show while he works on him (Adam 7:04 PM 12-17), and the phone's News strip, which only opens and closes. */
export const KEEPS_SEARCH = "#tbody, #card, #phNews";

/** After he has typed in the search box, his next click outside it and outside the man he is working on (KEEPS_SEARCH) empties the box and shows the full list; the click still does its own work (the clearing runs after the click's own handlers). Typing alone never clears.
 *  Where the click landed is read in the capture phase, before any handler runs: a handler that redraws the card or the rows detaches the clicked element, and a detached element no longer reports that it sat inside the card or the list. */
export function clearSearchOnClick(doc, state, input, redraw) {
  let keep = false;
  doc.addEventListener(
    "click",
    (e) => {
      keep = e.target === input || Boolean(input.contains?.(e.target)) || Boolean(e.target.closest?.(KEEPS_SEARCH));
    },
    true,
  );
  doc.addEventListener("click", () => {
    if (!keep) clearSearch(state, input, redraw);
  });
}

/** Adam 11-27 (2:08 PM, asked again): a finished build (Build or Make N, either mode, late swap too) takes every view filter off so the full list shows: position tab, game tile, Locked / Excluded / Starred / Min gap, team chips, salary boxes, the search, and the In / Out / All switch back to its default. His locks, stars, NOs, excludes, overrides and lineups are not filters and are never touched here. Returns whether anything was on. */
export function clearViewFilters(state, defaultPoolView) {
  const on = filtersOn(state) || state.poolView !== defaultPoolView;
  Object.assign(state, noFilters(), { poolView: defaultPoolView });
  return on;
}

/** True when any filter narrows the table. */
export const filtersOn = (f) =>
  f.tab !== "ALL" ||
  f.q !== "" ||
  f.game != null ||
  f.pickFilter != null ||
  f.teams.length > 0 ||
  f.minSal !== "" ||
  f.maxSal !== "";

/** The two salary boxes read: { min, max } (null when empty or not a number, so a bad box narrows nothing) and bad: each box's reason. */
export function salaryRange(minText, maxText) {
  const read = (text, word) => {
    const t = String(text ?? "").replace(/[$,\s]/g, "");
    if (t === "") return { v: null };
    return /^\d+$/.test(t) ? { v: Number(t) } : { v: null, bad: `${word} must be a whole number of dollars.` };
  };
  const lo = read(minText, "Min salary"),
    hi = read(maxText, "Max salary");
  const bad = {};
  if (lo.bad) bad.min = lo.bad;
  if (hi.bad) bad.max = hi.bad;
  if (lo.v != null && hi.v != null && lo.v > hi.v) bad.min = bad.max = "Min salary is more than Max salary.";
  return { min: lo.v, max: hi.v, bad };
}

const inTab = (p, tab) => {
  const ps = p.positions;
  if (tab === "ALL" || tab === "UTIL") return true; // UTIL: Late Optimize's tab, every man
  if (tab === "G") return ps.includes("PG") || ps.includes("SG");
  if (tab === "F") return ps.includes("SF") || ps.includes("PF");
  return ps.includes(tab);
};

/** The men the filters leave. `picks` holds the Locked and Excluded lists. A man with no salary is not known to be in a salary
 *  range, so a range leaves him out; he is never read as $0. */
export function filterPlayers(players, f, picks) {
  const q = plain(f.q.trim());
  const flagged = { starred: (p) => p.starred, gap: (p) => checkOf(p).length > 0 }[f.pickFilter]; // gap: the Check chip's men (Adam 12-05), the key kept
  const picked = f.pickFilter
    ? new Set(flagged ? players.filter(flagged).map((p) => p.dk_id) : picks[f.pickFilter])
    : null;
  const teams = f.teams.length ? new Set(f.teams) : null;
  const { min, max } = salaryRange(f.minSal, f.maxSal);
  const inRange = (p) =>
    (min == null && max == null) ||
    (typeof p.salary === "number" && (min == null || p.salary >= min) && (max == null || p.salary <= max));
  return players.filter(
    (p) =>
      inTab(p, f.tab) &&
      (!picked || picked.has(p.dk_id)) &&
      (!f.game || p.game === f.game) &&
      (!teams || teams.has(p.team)) &&
      inRange(p) &&
      (!q || plain(p.name).includes(q)),
  );
}

/** The slate's teams, for the chips. */
export const teamsOf = (players) => [...new Set(players.map((p) => p.team).filter(Boolean))].sort();
