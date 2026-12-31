// The Player column's width follows the men on show. fixTableWidth (board.js) holds every column's width from the full list so the optimizer beside the table
// never slides; that left a filtered list (one position, one searched man) with a Player column as wide as the longest name on the slate. Here the Player
// column is fitted to the widest name block among the rows on show, and the room it gives up goes to the last column, so the table's width, and every
// other column, stay exactly as held. Since Adam's 5:20 PM 12-23 word (room for New min), the held Player width is the default In view's, not the full
// list's (holdToShown), so a long Out man's name no longer widens the table; the Out and All views widen the Player column and the table by what their names
// need (playerColPlan), so no name is ever clipped, and the In view goes back to the held widths.

import { IPAD_QUERY } from "./columns.js?v=8b309df5d23e";
import { fitList } from "./fit-names.js?v=8b309df5d23e";

/** A mouse window with the Optimizer beside the list, which may be too narrow for every column (optimizer-panel.css). */
const BESIDE_QUERY = "(pointer:fine) and (min-width:1180px) and (max-width:1830px)";

let held = null; // { table, i: Player column, last: last column, player: its held width (px), end: the last column's held width (px), width: the table's held width (px) }

/** The list's column heads on show: one a layout hides (the upright iPad's Floor pair, ui-sweep.css) takes no width, or every column after it takes its neighbour's. */
export const shownHeads = () =>
  [...document.querySelectorAll("#thead tr:last-child th")].filter((th) => th.getClientRects?.().length !== 0);

/** Called by fixTableWidth right after it builds the table's colgroup from the full list: remembers the widths it held. */
export function holdPlayerCol(table) {
  held = null;
  const cols = [...(table.querySelector("colgroup")?.children ?? [])],
    heads = shownHeads(),
    i = heads.findIndex((th) => th.classList.contains("pl"));
  if (i < 0 || i === cols.length - 1 || cols.length !== heads.length) return;
  held = {
    table,
    i,
    last: cols.length - 1,
    player: parseFloat(cols[i].style.width),
    end: parseFloat(cols[cols.length - 1].style.width),
    width: parseFloat(table.style.width),
  };
  held.full = held.player; // the full list's width: every name is measured at it, so none reads as wrapped
}

/** Lays the Player column at the full list's width for a measure (the table wider by as much), so a long name is measured whole. */
const measureWidths = () => ({ player: held.full, end: held.end, width: held.width + held.full - held.player });

/**
 * The widths for the rows on show: { player, end, width } (px) from the held ones h and what the rows need (null when nothing could be measured). Narrower rows give their
 * room to the last column and the table keeps its width; wider rows (a long Out man's name) widen the Player column and the table by the difference; within 2 px the held
 * widths stand. Pure.
 */
export function playerColPlan(h, need) {
  if (need === null || Math.abs(need - h.player) <= 2) return { player: h.player, end: h.end, width: h.width };
  if (need < h.player) return { player: need, end: h.end + h.player - need, width: h.width };
  return { player: need, end: h.end, width: h.width + need - h.player };
}

function apply(cols, w) {
  cols[held.i].style.width = `${w.player}px`;
  cols[held.last].style.width = `${w.end}px`;
  if (Number.isFinite(w.width)) held.table.style.width = `${w.width}px`;
}

/** Called by fixTableWidth with the default view on show and no filter: the Player column is held at what those rows need and the table narrows by what it gives up. */
export function holdToShown() {
  if (!held || !held.table.isConnected) return;
  const cols = held.table.querySelector("colgroup")?.children;
  if (!cols || cols.length !== held.last + 1) return;
  apply(cols, measureWidths());
  const need = neededWidth(held.table, held.i);
  if (need === null || need >= held.player - 2 || !Number.isFinite(held.width)) return;
  held.width -= held.player - need;
  held.player = need;
  apply(cols, held);
}

const sideSpace = (el) => {
  const s = getComputedStyle(el);
  return parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
};

/** The width the Player cells need for the rows on show: the widest name block (logo, name line with its chips, reset button) plus the cell's padding, and never less than the header word needs. */
function neededWidth(table, i) {
  const whos = [...table.querySelectorAll("#tbody td.pl .who")];
  if (!whos.length) return null;
  let need = 0;
  for (const who of whos) {
    // the children's own widths and the gaps between them: the reset button sits at the cell's right edge by an auto margin, so the last child's edge says nothing about what the block needs
    const kids = [...who.children].filter((k) => k.getClientRects?.().length !== 0); // a hidden one (a thin record's idle reset) takes neither width nor a gap
    if (!kids.length) continue;
    const gap = parseFloat(getComputedStyle(who).columnGap) || 0,
      own = kids.reduce((sum, k) => sum + k.getBoundingClientRect().width, 0);
    need = Math.max(need, own + gap * (kids.length - 1));
  }
  const td = whos[0].closest("td"),
    th = document.querySelectorAll("#thead tr:last-child th")[i],
    range = document.createRange();
  range.selectNodeContents(th);
  const head = range.getBoundingClientRect().width + sideSpace(th);
  return Math.max(Math.ceil(need + sideSpace(td)), Math.ceil(head));
}

/** The least the Optimizer keeps beside the list on an iPad when the list's box is cut to a column edge (snapListBox), in rem: its working lineup and built cards still read. */
const PANEL_MIN_REM = 21,
  PANEL_MIN_UPRIGHT_REM = 20.5; // upright it gives half a rem, so Min and Comb% both stand in the list (Adam 11:36 PM 12-26)
let snapHooked = false,
  fontHooked = false;

/**
 * On an iPad (columns.js IPAD_QUERY) with the Optimizer beside the list, the list's box ends on a column's edge, never through a figure (the iPad review of 12-25: it ended
 * halfway through Val). The column widths are measured in the browser (fixTableWidth), so CSS cannot know where an edge falls: this sets the box's width, --listw on .work,
 * to the last column edge that leaves the Optimizer PANEL_MIN_REM, and the Optimizer takes the rest (ui-sweep.css). Elsewhere --listw is removed and the CSS grid stands.
 */
export function snapListBox() {
  if (typeof document === "undefined") return;
  const work = document.querySelector(".work"),
    box = document.querySelector(".tbl"),
    table = box?.querySelector("table");
  if (!work || !table) return;
  if (!snapHooked && globalThis.matchMedia) {
    snapHooked = true;
    globalThis.matchMedia(IPAD_QUERY).addEventListener?.("change", () => requestAnimationFrame(snapListBox)); // turning the iPad: the room beside the list changes
  }
  const posrow = document.querySelector(".posrow");
  const ipad = globalThis.matchMedia?.(IPAD_QUERY).matches,
    beside = !ipad && globalThis.matchMedia?.(BESIDE_QUERY).matches && !document.body.classList.contains("fs-list");
  if (beside) work.style.removeProperty("--listw"); // measured at the CSS grid's own width
  if (!(ipad || (beside && table.offsetWidth > box.clientWidth + 1)) || !box.offsetParent) {
    work.style.removeProperty("--listw");
    // On a wide window the table can run a few pixels past its column (nothing clips it there): the row of teams, positions and the table's buttons ends where the table does.
    const over =
      box.offsetParent && globalThis.matchMedia?.("(min-width:1831px)").matches
        ? Math.max(0, table.getBoundingClientRect().right - box.getBoundingClientRect().right)
        : 0;
    if (posrow) posrow.style.marginRight = over ? `${-over}px` : "";
    return;
  }
  if (posrow) posrow.style.marginRight = "";
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
    gap = parseFloat(getComputedStyle(work).columnGap) || 0,
    panel = globalThis.matchMedia("(max-width:1023px)").matches ? PANEL_MIN_UPRIGHT_REM : PANEL_MIN_REM,
    room = beside ? box.offsetWidth : work.clientWidth - gap - panel * rem;
  const t = table.getBoundingClientRect(),
    b = box.getBoundingClientRect(),
    lead = t.left + box.scrollLeft - b.left, // the box's left border and the table's place in it, at no sideways scroll
    tail = box.offsetWidth - box.clientLeft - box.clientWidth; // the right border (and a scroll bar, if one is drawn)
  const heads = shownHeads(),
    at = (th) => lead + th.getBoundingClientRect().right - t.left + tail;
  // Where the CSS holds the first ownership column at the box's right edge (ui-sweep.css, a sideways iPad; the review of 12-25: no ownership in view), the box ends so it stands right after a
  // whole column. It is sticky, so its own rectangle may already sit at the edge: where it would stand is the column before it plus its width.
  const ownAt = heads.findIndex((th) => th.classList.contains("own")),
    pinW =
      ownAt > 0 && getComputedStyle(heads[ownAt]).right !== "auto" ? heads[ownAt].getBoundingClientRect().width : 0, // every head is sticky to the top; only the held one has a right
    pinned = pinW > 0 && at(heads[ownAt - 1]) + pinW > room;
  let edge = 0;
  for (const th of heads) {
    const right = at(th);
    if (right + (pinned ? pinW : 0) > room) break;
    edge = right;
  }
  if (edge > 0 && pinned) edge += pinW;
  if (edge > 0) work.style.setProperty("--listw", `${Math.ceil(edge)}px`);
  else work.style.removeProperty("--listw");
  fitRowNames();
}

/** On an iPad the Player column is held narrow: where more than a few names do not fit, every one is drawn as "K. Caldwell-Pope"; a long one or two are shortened alone (fit-names.js fitMen). Each
 *  name button keeps his whole name in data-fit, read from the button the first time it is seen. */
function fitRowNames() {
  const body = document.getElementById("tbody");
  if (!body) return;
  for (const b of body.querySelectorAll(".who .name:not([data-fit])")) b.dataset.fit = b.textContent;
  fitList(body);
  if (!fontHooked && document.fonts && document.fonts.status !== "loaded") {
    fontHooked = true;
    document.fonts.ready.then(() => fitList(body)); // measured before the page's fonts arrived
  }
}

/** Call after every rows render: fits the Player column to the rows on show, or puts the held widths back when the full list is on show (or when nothing can be measured). */
export function fitPlayerCol() {
  snapListBox();
  if (!held || !held.table.isConnected) return;
  const cols = held.table.querySelector("colgroup")?.children;
  if (!cols || cols.length !== held.last + 1) return;
  const td = held.table.querySelector("#tbody td.pl");
  if (td && getComputedStyle(td).maxWidth !== "none") return; // the narrow layouts give the column its own fixed width (board-cells.css)
  apply(cols, measureWidths()); // measured at the full list's width, so a name never reads as wrapped
  apply(cols, playerColPlan(held, neededWidth(held.table, held.i)));
}
