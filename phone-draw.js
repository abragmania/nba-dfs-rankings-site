// The phone view's DOM steps, apart from its controller (phone.js): the optimizer panel's own controls made thumb size, the Build and Players screens drawn from the
// board's own state, and the card's tiles. Each takes the board's handles (ctx) and draws only when its markup changed. No second copy of any action (phone.js header).
import { esc } from "./board-util.js?v=00151198ecf5";
import { filterWords, SORT_CHIPS, gameLine } from "./phone-model.js?v=00151198ecf5";
import { pickRowsHtml, handNoteHtml } from "./phone-build.js?v=00151198ecf5";
import { fitList } from "./fit-names.js?v=00151198ecf5";
import { chipsRowHtml, filterLineHtml, listHtml, countLine } from "./phone-players.js?v=00151198ecf5";
import { valueScale, gapChipHtml } from "./player-table.js?v=00151198ecf5";
import { poolCounts } from "./pool-view.js?v=00151198ecf5";

const $ = (id) => document.getElementById(id);

/** The panel's Lineups box gets − and + and its Build button reads "Build lineups"; the panel redraws these on every render, so this runs after each. */
export function tuneOpt() {
  const lab = $("opt")?.querySelector(".cntrow label");
  if (lab && !lab.querySelector(".ph-step")) {
    lab.insertAdjacentHTML(
      "afterbegin",
      `<button type="button" class="ph-step" data-ph-step="-1" aria-label="One fewer lineup">−</button>`,
    );
    lab.insertAdjacentHTML(
      "beforeend",
      `<button type="button" class="ph-step" data-ph-step="1" aria-label="One more lineup">+</button>`,
    );
  }
  const g = $("opt")?.querySelector(".golabel");
  // a build under way says so at once (walkthrough 12-24: nothing visible happened for the second before the panel's first progress read)
  if (g && g.closest("button")?.disabled && /^Build( lineups)?$/.test(g.textContent.trim())) {
    g.textContent = "Building...";
    return;
  }
  // "Build lineups", or "Build" under 420 px where the row (with its 44 px targets) has no room for more; while a build runs the panel's own count text is there, untouched
  if (g && /^Build( lineups)?$/.test(g.textContent.trim()))
    g.textContent = window.matchMedia("(max-width:419px)").matches ? "Build" : "Build lineups";
  // Late Optimize's button beside its count (fault 8, 12-15): "Optimize" where "Late optimize" would be cut; the section above says Late Optimize
  else if (g && /^(Late optimize|Optimize)$/.test(g.textContent.trim()))
    g.textContent = window.matchMedia("(max-width:419px)").matches ? "Optimize" : "Late optimize";
}

/** − and + type the new count into the panel's own Lineups box, through its own input handler (saved and checked as typed). */
export function stepCount(dir) {
  const box = $("opt")?.querySelector('[data-f="count"]');
  if (!box || box.disabled) return;
  const n = Number.parseInt(box.value, 10);
  box.value = String(Math.max(1, (Number.isFinite(n) ? n : 0) + dir));
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The card on the phone opens full screen (phone.css): the header gains the game's lines and the star, its Back says where he was opened from,
 *  the Player list's figure tiles go at the top of its body, and the console's explanation is worded under News (by CSS, from the caption this reads). from: "Lineup #1 · slot PG", or null from the player list. */
export function tuneCard(S, when, from) {
  const el = $("card"),
    p = el && !el.hidden ? S.byId.get(el.querySelector(".acts [data-lock]")?.dataset.lock) : null;
  if (!p) return;
  const ch = el.querySelector(".ch"),
    pb = el.querySelector(".pbody");
  if (ch && !ch.querySelector(".ph-cx")) {
    // the header's salary and value are the card's own now (card.js, Adam 3:21 PM 12-09)
    const g = gameLine(
      (S.slate?.games ?? []).find((x) => x.game === p.game),
      when,
    );
    if (g) ch.querySelector(".l2")?.insertAdjacentHTML("afterend", `<div class="ph-cgame">${esc(g)}</div>`);
    ch.insertAdjacentHTML(
      "afterbegin",
      `<button type="button" class="ph-cstar ph-cx${p.starred ? " on" : ""}" data-star="${esc(p.dk_id)}" aria-label="${p.starred ? "Unstar" : "Star"} ${esc(p.name)}">${p.starred ? "★" : "☆"}</button>`,
    );
  }
  const close = el.querySelector("[data-card-close]");
  if (close) close.dataset.phBack = from ? `‹ ${from}` : "‹ Back";
  // The card's own sections and control strip carry every figure now (Adam 4:02 PM 12-10): the phone's separate tile grid repeated them and is gone.
}

const watched = new WeakSet();
/** A screen's names, one form for every row, never cut (fit-names.js). A screen drawn while hidden measures nothing, so it is fitted again when its box takes a width. */
function fitScreen(list) {
  for (const b of list.querySelectorAll(".ph-main .ph-nm:not([data-fit])")) b.dataset.fit = b.textContent;
  fitList(list);
  if (watched.has(list) || typeof ResizeObserver === "undefined") return;
  watched.add(list);
  let width = list.clientWidth;
  new ResizeObserver(() => {
    if (list.clientWidth !== width) {
      width = list.clientWidth;
      fitList(list);
    }
  }).observe(list);
}

/** The Build screen under the panel: his Locked and Excl. chips and a note for hand-picked men Build keeps. drawn: what is on the page now; open: which chip lists are expanded. */
export function drawBuild({ S, panel, livePicks }, drawn, open) {
  const picks = livePicks(),
    locked = new Set(picks.locked),
    byId = S.byId;
  const hand = [...(panel.inLineup() ?? [])].filter((id) => !locked.has(id));
  const html =
    pickRowsHtml(picks, byId, open) +
    handNoteHtml(
      hand.length,
      hand.map((id) => byId.get(id)?.name),
    );
  if (html !== drawn.build) {
    $("phBuild").innerHTML = html;
    drawn.build = html;
  }
}

/** How many men the list holds with the search set aside (every other filter kept): the board's own visible(), run once with no search and the search put back. */
function visibleWithout(S, visible) {
  const q = S.q;
  try {
    S.q = "";
    return visible().length;
  } finally {
    S.q = q;
  }
}

/** The Players screen: the chip groups, the count line with every filter on named (and a Clear), and the rows the table would show, in the table's own order and view. */
export function drawPlayers({ S, panel, visible, shown, colourOf, when, marks, noIds }, drawn) {
  const sp = shown(),
    rows = visible(),
    sortKey = S.sort.key,
    label = SORT_CHIPS.find(([k]) => k === sortKey)?.[1] ?? (sortKey === "name" ? "name" : "");
  const L = panel?.lateSwap?.() ?? null; // Late Optimize on: its UTIL chip and its lock on each row (Adam 9:34 PM 12-08)
  const counts = poolCounts(S.players, sp),
    chips =
      chipsRowHtml({ sort: S.sort, tab: S.tab, view: S.poolView, counts, late: Boolean(L) }) +
      // the list's Check chip (Adam 5:36 PM 12-23), the desktop's own: a tap is board.js's data-chip
      `<div class="ph-crow ph-flags">${gapChipHtml(S.players, S.pickFilter === "gap")}</div>`;
  if (chips !== drawn.chips) {
    $("phChips").innerHTML = chips;
    drawn.chips = chips;
  }
  const of = S.q ? visibleWithout(S, visible) : null; // while searching, the list's count without the search stays beside the matches (walk-through 12-01, item 7)
  const fl = filterLineHtml(filterWords(S)),
    count = `<span>${esc(countLine(rows.length, label, { q: S.q, of }))}</span>${fl ? `<span class="ph-fline">${fl}</span>` : ""}`;
  if (count !== drawn.count) {
    $("phCount").innerHTML = count;
    drawn.count = count;
  }
  const list = listHtml(rows, {
    vscale: valueScale(S.players),
    lock: new Set(sp.locked),
    ex: new Set(sp.excluded),
    no: new Set(noIds()),
    colourOf,
    when,
    marks,
    L,
    tab: S.tab,
  });
  if (list !== drawn.list) {
    $("phList").innerHTML = list;
    drawn.list = list;
    fitScreen($("phList"));
  }
  const box = $("phSearch");
  if (document.activeElement !== box && box.value !== S.q) box.value = S.q; // an act on a man empties the desktop's box (filters.js): this one follows
}
