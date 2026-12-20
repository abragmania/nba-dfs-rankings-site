// The Player column's width follows the men on show. fixTableWidth (board.js) holds every column's width from the full list so the optimizer beside the table
// never slides; that left a filtered list (one position, one searched man) with a Player column as wide as the longest name on the slate. Here the Player
// column is fitted to the widest name block among the rows on show, and the room it gives up goes to the last column, so the table's width, and every
// other column, stay exactly as held.

let held = null; // { table, i: Player column, last: last column, player: its held width (px), end: the last column's held width (px) }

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
  };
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
  cols[held.i].style.width = `${held.player}px`; // measured at the held width, so a name never reads as wrapped
  cols[held.last].style.width = `${held.end}px`;
  const need = neededWidth(held.table, held.i);
  if (need === null || need >= held.player - 2) return;
  cols[held.i].style.width = `${need}px`;
  cols[held.last].style.width = `${held.end + held.player - need}px`;
}
