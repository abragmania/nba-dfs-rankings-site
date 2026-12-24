// The Player column's width follows the men on show. fixTableWidth (board.js) holds every column's width from the full list so the optimizer beside the table
// never slides; that left a filtered list (one position, one searched man) with a Player column as wide as the longest name on the slate. Here the Player
// column is fitted to the widest name block among the rows on show, and the room it gives up goes to the last column, so the table's width, and every
// other column, stay exactly as held. Since Adam's 5:20 PM 12-23 word (room for New min), the held Player width is the default In view's, not the full
// list's (holdToShown), so a long Out man's name no longer widens the table; the Out and All views widen the Player column and the table by what their names
// need (playerColPlan), so no name is ever clipped, and the In view goes back to the held widths.

let held = null; // { table, i: Player column, last: last column, player: its held width (px), end: the last column's held width (px), width: the table's held width (px) }

/** Called by fixTableWidth right after it builds the table's colgroup from the full list: remembers the widths it held. */
export function holdPlayerCol(table) {
  held = null;
  const cols = [...(table.querySelector("colgroup")?.children ?? [])],
    heads = [...document.querySelectorAll("#thead tr:last-child th")],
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
    const kids = [...who.children];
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

/** Call after every rows render: fits the Player column to the rows on show, or puts the held widths back when the full list is on show (or when nothing can be measured). */
export function fitPlayerCol() {
  if (!held || !held.table.isConnected) return;
  const cols = held.table.querySelector("colgroup")?.children;
  if (!cols || cols.length !== held.last + 1) return;
  const td = held.table.querySelector("#tbody td.pl");
  if (td && getComputedStyle(td).maxWidth !== "none") return; // the narrow layouts give the column its own fixed width (board-cells.css)
  apply(cols, measureWidths()); // measured at the full list's width, so a name never reads as wrapped
  apply(cols, playerColPlan(held, neededWidth(held.table, held.i)));
}
