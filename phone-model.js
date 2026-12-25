// The phone view's pure helpers (Adam picked phone design C, 3:01 PM 11-30): text and figures for a lineup header, a slot, a player row and the card's tiles,
// the sort and position chips, and the Locked / Excluded chip lists. No DOM: tested in node (tests/phone_view.test.mjs). A missing figure is the board's
// dash with its reason, never zero (RULES R1, G62); every action the phone's markup carries is the desktop's own data attribute (board.js click handler).
import { esc, money, wholeText } from "./board-util.js?v=dfda510c47f6";
import { totals } from "./card-row.js?v=dfda510c47f6";
import { COLUMNS } from "./columns.js?v=dfda510c47f6";
import { dkTonight, noTonight, famOf } from "./player-table.js?v=dfda510c47f6";
import { oppSort, paceCellInner, effectsOf, noEffects, pctText } from "./opp-view.js?v=dfda510c47f6";

/** Under this width the board is the phone view (phone.js); at 600 and up nothing changes, except a touch screen under 500 px tall (a phone turned on its side, 844 x 390), which keeps the phone
 *  view and its bottom tabs (walk-through 12-01, item 3). An iPad either way up (820 x 1180, 1180 x 820) gets the desktop layout made to fit, not the phone view stretched (Adam 11:57 PM 12-24). */
export const PHONE_QUERY = "(max-width:599px), (pointer:coarse) and (max-height:500px)";
/** The header controls a tab bar press clicks, in order, to move from the screen on show (cur: build, players, lineups, console, log or more) to tab.
 *  The desktop lets the Console and the Log lie over the Lineups tab, so on the phone a move between two covering screens first presses the Player list's
 *  own button, which closes every one of them (Lineups, Console, Log, Scenario, Constellation, Entries, GM Mode, Injuries, Cash ranks), and then opens the
 *  new one: any tab to any tab shows only the new screen (walkthrough 12-24). "list", "lineups", "console" and "log" name the header's buttons. Pure. */
export function tabPresses(cur, tab) {
  const onList = cur === "build" || cur === "players";
  if (tab === "build" || tab === "players") return onList ? [] : ["list"];
  if (tab === cur) return [];
  if (tab === "lineups") return ["lineups"]; // the Lineups button is a view change: it closes every cover itself
  if (tab === "console" || tab === "log") return onList ? [tab] : ["list", tab];
  return [];
}
/** The same for a More sheet screen opened by a header button (scenario, constellation, entries): from a covering screen, back to the list first. Pure. */
export const morePresses = (cur) => (cur === "build" || cur === "players" ? [] : ["list"]);
/** The sort chips: the table column key each one sorts on (the desktop's own data-sort) and its label. */
export const SORT_CHIPS = Object.freeze([
  ["projection", "Proj"],
  ["value", "Val"],
  ["proj_own", "Comb%"],
  ["salary", "Salary"],
]);
/** The position chips: the desktop's tab values (board.js TABS). */
export const POS_CHIPS = Object.freeze(["ALL", "PG", "SG", "SF", "PF", "C", "G", "F"]);
/** How many Locked or Excluded chips show before "+N". */
export const CHIP_MAX = 4;

export const dashOf = (why) => `<span class="miss" title="${esc(why)}">—</span>`;
const num = (v) => typeof v === "number" && Number.isFinite(v);
/** A figure as the board writes it, or the dash with its reason. */
export const fig = (v, f, why) => (num(v) ? esc(f(v)) : dashOf(why));
export const projText = (p) => fig(p?.projection, (v) => v.toFixed(1), "no projection in this pull");
export const minText = (p) => fig(p?.minutes, wholeText, "no minutes in this pull");
export const ownText = (p) => fig(p?.proj_own, (v) => `${v.toFixed(1)}%`, "no projected ownership in this pull");
export const tgOwnText = (p) => fig(p?.tg_own, (v) => `${v.toFixed(1)}%`, "no TwoGun ownership for him"); // TwoGun's projected ownership beside AB% (Adam 2:10 PM 12-10)
export const soloOwnText = (p) => fig(p?.solo_own, (v) => `${v.toFixed(1)}%`, p?.solo_own_note ?? "no AB% for him"); // our model alone (Adam 1:10 PM 12-03), on a tablet's wider row and the card
export const valText = (p) => fig(p?.value, (v) => v.toFixed(2), "no value in this pull");
export const salText = (p) => fig(p?.salary, money, "no salary in this slate file");
export const posOf = (p) => (Array.isArray(p?.positions) ? p.positions.join("/") : "");

/** "DET vs DEN" / "DET @ DEN": his team and the board's opponent words; "DET —" when the file has no opponent (never blank, G62). */
export const matchupText = (p) => (p?.team ? `${p.team} ${p.oppText || "—"}` : "");
/** His name for a narrow row: first initial and the rest ("Cade Cunningham" -> "C. Cunningham"); one word as it is. */
export function shortName(name) {
  const w = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return w.length < 2 ? (w[0] ?? "") : `${w[0][0]}. ${w.slice(1).join(" ")}`;
}
/** The last-name form for a chip ("Cade Cunningham" -> "Cunningham", "Michael Porter Jr." -> "Porter Jr."). */
export function chipName(name) {
  const w = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return w.length < 2 ? (w[0] ?? "") : w.slice(1).join(" ");
}

/** A lineup's header figures from its seated men (a stale stub or a missing man makes a total null, card-row.js totals): salary, projection, floor (a Cash lineup's alone is drawn), own = sum of proj_own. */
export function lineupFigures(men) {
  const t = totals(men.map((p) => (p?.stale ? null : p)));
  return {
    salary: t.salary == null ? dashOf("a man's salary is missing") : esc(money(t.salary)),
    projection: t.projection == null ? dashOf("a man's projection is missing") : `${esc(t.projection.toFixed(1))} pts`,
    floor: t.floor == null ? dashOf("a man's floor was not kept with this lineup") : esc(t.floor.toFixed(1)),
    own: t.own == null ? dashOf("a man's ownership is missing") : `Comb% ${esc(Math.round(t.own))}% total`, // the three ownership columns' names (Adam 12-05, item 1)
  };
}

/** One slot's words, from the man in it (a stub with stale: true is off the board). slot: PG..UTIL. */
export function slotView(slot, p, when = () => null) {
  if (!p || p.stale)
    return { slot, stale: true, name: p?.name ? shortName(p.name) : `id ${p?.dk_id ?? "?"}`, matchup: "off the board" };
  return {
    slot,
    stale: false,
    id: p.dk_id,
    name: shortName(p.name),
    full: String(p.name ?? ""),
    /* full: the Build slot shows the whole name (walk-through 12-04 item 4: "D. Mitchell" was Davion or Donovan) */ matchup:
      matchupText(p),
    tip: p.tip ? when(p.tip) : null,
    sal: salText(p),
    proj: projText(p),
    own: ownText(p),
    val: valText(p),
  };
}

/** The sort chip's state against the page's sort { key, dir }: lit, with an arrow (▼ = high to low, ▲ = low to high). */
export function sortChip(sort, key) {
  const on = sort?.key === key;
  return { on, arrow: on ? (sort.dir < 0 ? "▼" : "▲") : "" };
}

/** The Locked or Excluded men as chips: the first `max` (or all when open) with their names, and how many more. ids: his saved picks; a man not on the slate is left out and counted in `gone`. */
export function pickChips(ids, byId, { open = false, max = CHIP_MAX } = {}) {
  const on = ids.filter((id) => byId.has(id));
  const list = open ? on : on.slice(0, max);
  return {
    chips: list.map((id) => ({ id, name: chipName(byId.get(id).name) })),
    more: on.length - list.length,
    gone: ids.length - on.length,
  };
}

/** Filters the phone view has no control for but which still narrow the list (set on a wider screen and remembered): their words, [] with none (G62: a narrowed list says so). f: the board's filter state. */
export function hiddenFilters(f) {
  const w = [];
  if (f?.pickFilter)
    w.push(
      { locked: "Locked only", starred: "Starred only", gap: "Check only", excluded: "Excluded only" }[f.pickFilter] ??
        String(f.pickFilter),
    );
  if (f?.teams?.length) w.push(`team ${f.teams.join(", ")}`);
  if (f?.game) w.push("one game");
  if ((f?.minSal !== "" && f?.minSal != null) || (f?.maxSal !== "" && f?.maxSal != null)) w.push("a salary range");
  return w;
}

/** Every filter narrowing the Players list but the search (its box shows it) and the default All / In: the position, Out or All, then the wider screen's filters; [] with none. f: the board's state. */
export function filterWords(f) {
  return [
    ...(f?.tab && f.tab !== "ALL" ? [f.tab] : []),
    ...(f?.poolView === "out" ? ["Out"] : f?.poolView === "all" ? ["In and Out"] : []),
    ...hiddenFilters(f),
  ];
}

/** How many of a built lineup's men have no row the build answered with (an entry with no build at all, or a man missing from its rows), so the Build screen shows them with the
 *  board's current figures and says so on the lineup, never silently (G62). e: a lineups-tab.js entriesOf build entry { ids, b }. Pure. */
export function notKeptOf(e) {
  const kept = new Set((e?.b?.lineups ?? []).flatMap((l) => (l.men ?? []).map((m) => String(m?.dk_id))));
  return (e?.ids ?? []).filter((id) => !kept.has(String(id))).length;
}

/** The card header's game line from the slate's game for his team: "7:00 PM ET · O/U 218.5 · DET -2.5". A missing figure is a dash, never blank (G62); null with no game. */
export function gameLine(g, when = (t) => t) {
  if (!g) return null;
  const tip = g.tip ? (when(g.tip) ?? g.tip) : null,
    fav = g.favourite,
    sp = typeof g.spread === "number" ? Math.abs(g.spread) : null;
  return `${tip ?? "—"} · O/U ${typeof g.total === "number" ? g.total.toFixed(1) : "—"} · ${fav && sp != null ? `${fav} -${sp.toFixed(1)}` : "spread —"}`;
}

/** How each desktop figure column's number is written on the card (Adam 5:39 PM 12-05: the phone and iPad card shows every figure the Player list row shows). The tiles' order and names are
 *  COLUMNS' own (columns.js), so the card cannot drift from the table; a column with no entry here (the row controls, Pos, Salary, the limits) is not a tile. A missing figure is the dash with its reason (G62). */
const TILE_FIG = {
  projection: projText,
  value: valText,
  minutes: (p) => fig(p?.minutes, wholeText, "no minutes in this pull"),
  dk_tonight: (p) => fig(dkTonight(p), (v) => v.toFixed(2), noTonight(p ?? {})),
  opp: (p) => {
    const t = oppSort(p ?? {});
    return t === null ? dashOf(effectsOf(p) ? "no opponent factor in his rate tonight" : noEffects(p)) : pctText(t);
  }, // the net; the row's Opp opens each factor
  pace: (p) => paceCellInner(p ?? {}, dashOf),
  proj_own: ownText,
  solo_own: soloOwnText,
  tg_own: tgOwnText,
  dk_per_min: (p) =>
    fig(p?.dk_per_min, (v) => v.toFixed(2), p?.dk_per_min_note ?? "no DK points per minute from the server") +
    (p?.dk_per_min_tag && num(p?.dk_per_min) ? `<sup>${esc(p.dk_per_min_tag)}</sup>` : ""),
};
/** The card's phone tiles, from the board's row for him, in the desktop columns' order: [label, figure html, key, family] (family "p" Projections / Tonight, "s" Season). */
export const cardTiles = (p) =>
  COLUMNS.filter((c) => c.key in TILE_FIG).map((c) => [c.label, TILE_FIG[c.key](p), c.key, famOf(c.key)]);
