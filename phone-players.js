// The phone view's Players screen and card tiles markup (phone design C): a search box, wrapping groups of sort, position and In / Out chips, and rows of three
// lines (name, position and salary; team bar, matchup and tip; Proj, Min, Own, Val) with the star and the lock at the right, and Opp and Pace under them. Pure strings, tested in node.
// Every control is the desktop's own data attribute: data-sort, data-tab, data-pview, data-star, data-lock, data-dk-id (board.js click handler).
import { esc, ICON, hisMin, restDot, statusBadge, logo } from "./board-util.js?v=8b309df5d23e";
import { undoChipHtml, starterChipHtml, adjTagHtml } from "./board-marks.js?v=8b309df5d23e";
import { noTagHtml } from "./no-picks.js?v=8b309df5d23e";
import { valueLook } from "./player-table.js?v=8b309df5d23e";
import { POOL_VIEWS } from "./pool-view.js?v=8b309df5d23e";
import { doubtfulNow } from "./figures.js?v=8b309df5d23e";
import { lockButton } from "./late-optimize-view.js?v=8b309df5d23e";
import { stepHtml, wholeText } from "./min-step.js?v=8b309df5d23e";
import {
  SORT_CHIPS,
  POS_CHIPS,
  sortChip,
  matchupText,
  posOf,
  salText,
  projText,
  minText,
  ownText,
  soloOwnText,
  tgOwnText,
  valText,
  cardTiles,
  dashOf,
} from "./phone-model.js?v=8b309df5d23e";
import { phoneOppHtml, oppOpen } from "./opp-view.js?v=8b309df5d23e";

const WORD = { in: "In", out: "Out", all: "All" };

/** The chips in two groups that wrap on the screen, so no chip and no active filter is ever off its edge (walk-through 12-01, item 1): Sort and the four sort chips; then the position
 *  chips and In / Out / All with counts. */
export function chipsRowHtml({ sort, tab, view, counts, late = false }) {
  const sorts = SORT_CHIPS.map(([k, label]) => {
    const c = sortChip(sort, k);
    return `<button type="button" class="ph-c${c.on ? " on" : ""}" data-sort="${k}">${label}${c.arrow ? ` ${c.arrow}` : ""}</button>`;
  }).join("");
  const pos = (late ? [...POS_CHIPS, "UTIL"] : POS_CHIPS)
    .map(
      (t) =>
        `<button type="button" class="ph-c${t === tab ? " on" : ""}" data-tab="${t}">${t === "ALL" ? "All" : t}</button>`,
    )
    .join("");
  const views = POOL_VIEWS.map(
    (v) =>
      `<button type="button" class="ph-c${view === v ? " on" : ""}" data-pview="${v}" aria-pressed="${view === v}">${WORD[v]}${v === "all" ? "" : ` ${counts[v]}`}</button>`,
  ).join("");
  return `<div class="ph-crow ph-sorts"><span class="ph-lab">Sort</span>${sorts}</div><div class="ph-crow ph-pos">${pos}</div><div class="ph-crow ph-views">${views}</div>`;
}

/** The line naming every filter on but the default All / In ("Filters: C, Out" and a Clear, the board's own Clear filters, phone.js); "" with none. words: phone-model.js filterWords. */
export const filterLineHtml = (words) =>
  words.length
    ? `<span class="ph-fl">Filters: ${esc(words.join(", "))}</span> <button type="button" data-ph-clearf>Clear</button>`
    : "";

/** The marks the desktop row has beside his name, at the end of the phone row's second line: his S / B mark, back-to-back moon and status label. mark: board-marks.js of(id), or nothing. */
const marksHtml = (p, mark) => `${starterChipHtml(mark?.chip)}${restDot(p)}${statusBadge(p, mark?.inj, mark?.settled)}`;

/** The two minutes models Min is the average of, each alone to one decimal and labelled (the desktop's Min 1 and Min 2 columns); "" with neither, a dash with its reason for the one missing.
 *  cls: which of the row's two places this copy stands in (phone.css shows one by width). Pure. */
function modelsHtml(p, cls) {
  const models = [
    ["M1", p.ours?.main_minutes, "Min 1: our main minutes model alone", "no figure from the main minutes model"],
    [
      "M2",
      p.new_min,
      p.new_min_note ?? "Min 2: the second minutes model alone",
      p.new_min_note ?? "no figure from the second minutes model",
    ],
  ];
  if (!models.some(([, v]) => typeof v === "number")) return "";
  return `<small class="ph-mm ${cls}">${models
    .map(([label, v, title, none]) =>
      typeof v === "number"
        ? `<span title="${esc(title)}">${label} <i>${v.toFixed(1)}</i></span>`
        : `<span title="${esc(none)}">${label} <i>—</i></span>`,
    )
    .join("")}</small>`;
}

/** The end of the Opp line: the two minutes models, then the desktop's own minutes minus and plus (a button cannot sit inside the row's own button, so they are not beside the figure), and before
 *  the plus and minus, when his minutes are his (his adjustment, or an older typed number), the desktop's revert chip. mark: board-marks.js of(id), or nothing. */
const minutesEndHtml = (p, mark) =>
  modelsHtml(p, "ph-mmx") +
  (mark?.a || mark?.m
    ? undoChipHtml(p.dk_id, mark.a ? "a" : "m", mark.a ?? mark.m).replace('class="cundo"', 'class="cundo ph-un"')
    : "") +
  stepHtml(
    `<span class="ph-mlab">${p.minutes == null ? "" : `<b>${esc(wholeText(p.minutes))}</b> `}min</span>`, // his minutes between the minus and plus that move them (Adam 9:14 PM 12-24: no minutes where they should be)
    p.dk_id,
    p.team,
    p.minutes == null,
  );

/** One player row. x: { lock, ex, no (Sets of dk_ids; no: the open NO list's men, tagged as in the desktop's row), colourOf(team), when(tip), L (Late Optimize's view, or null), tab }. In Late Optimize the lock is its own (late-optimize-view.js
 *  lockButton): a Lock at any spot, or a Started man at the position chip's slot, as on the desktop. */
export function playerRowHtml(p, x) {
  const id = esc(p.dk_id),
    c = x.colourOf(p.team),
    lk = x.lock.has(p.dk_id),
    ex = x.ex.has(p.dk_id);
  const lockCell = x.L
    ? lockButton(p, x.L, x.tab ?? "ALL")
    : ex
      ? `<button type="button" class="ph-lock ph-unex on" data-excl="${id}" aria-label="Un-exclude ${esc(p.name)}" title="Excluded: tap to put him back In">${ICON.x}</button>` // the desktop row's own lit Exclude (player-table.js): a tap puts him back In, an Out man through his In (excluded.js excludeClick)
      : `<button type="button" class="ph-lock${lk ? " on" : ""}" data-lock="${id}" aria-label="${lk ? "Unlock" : "Lock"} ${esc(p.name)}">${ICON.lock}</button>`;
  const tip = p.tip
    ? esc(x.when(p.tip) ?? p.tip)
    : `<span class="miss" title="no tip time in this slate file">—</span>`;
  const mu = `<span class="miss" title="no team in this slate file">—</span>`;
  return (
    `<div class="ph-pr${lk ? " lk" : ""}${ex ? " ex" : ""}${doubtfulNow(p) ? " dbt" : ""}" style="--t1:${c.t1}">` +
    `<button type="button" class="ph-main" data-dk-id="${id}"><span class="ph-l1"><b class="ph-nm">${esc(p.name)}</b><span class="ph-pos">${noTagHtml(Boolean(x.no?.has(p.dk_id)), Boolean(x.L))} ${esc(posOf(p))}</span><span class="ph-sal">${salText(p)}</span></span>` +
    `<span class="ph-l2">${p.team ? logo(p.team, "sm") : ""}<span class="ph-tm">${p.team ? esc(matchupText(p)) : mu}</span><span class="ph-tip">tip ${tip}</span><span class="ph-mk">${marksHtml(p, x.marks?.(p.dk_id))}</span></span>` +
    `<span class="ph-l3"><span>Proj <b>${projText(p)}</b></span><span>Min <b${hisMin(p) ? ' class="ph-ed" title="Minutes set in the console"' : ""}>${minText(p)}</b>${adjTagHtml(x.marks?.(p.dk_id)?.a)} ${modelsHtml(p, "ph-mml")}</span><span>Comb% <b>${ownText(p)}</b></span><span class="ph-tg ph-so">AB% <b>${soloOwnText(p)}</b></span><span class="ph-tg">TG% <b>${tgOwnText(p)}</b></span><span>Val <b class="val${valueLook(x.vscale, p).cls}"${valueLook(x.vscale, p).style}${valueLook(x.vscale, p).tip ? ` title="${esc(valueLook(x.vscale, p).tip)}"` : ""}>${valText(p)}</b></span></span></button>` + // TG% back beside AB% (Adam 2:10 PM 12-10)
    `<button type="button" class="ph-star${p.starred ? " on" : ""}" data-star="${id}" aria-label="${p.starred ? "Unstar" : "Star"} ${esc(p.name)}">${p.starred ? "★" : "☆"}</button>` +
    `${lockCell}${phoneOppHtml(p, (x.oppOpen ?? oppOpen)(p.dk_id), dashOf, minutesEndHtml(p, x.marks?.(p.dk_id)))}</div>`
  ); // Opp and Pace under him; a tap on Opp opens the breakdown as a two-column grid (opp-view.js)
}

/** The column heads over an iPad's list (phone.css shows them from 600 px; a phone labels each figure). */
const LIST_HEAD = `<div class="ph-head" aria-hidden="true">${["Player", "Pos", "Salary", "Proj", "Min", "Comb%", "AB%", "TG%", "Val"].map((h) => `<span>${h}</span>`).join("")}</div>`;

/** The list: every row, or the line saying no player matches (never blank). */
export function listHtml(rows, x) {
  return rows.length
    ? LIST_HEAD + rows.map((p) => playerRowHtml(p, x)).join("")
    : `<div class="ph-empty">No players match.</div>`;
}

/** The count line over the list; while a search is typed (q) it keeps the list's whole count beside the matches (of): "1 of 170 players match "embi"". */
export const countLine = (n, sortLabel, { q = "", of = null } = {}) =>
  `${q && of != null ? `${n} of ${of} player${of === 1 ? "" : "s"} match “${q}”` : `${n} player${n === 1 ? "" : "s"}`}${sortLabel ? ` · sorted by ${sortLabel}` : ""}`;

/** The card's figure tiles, every figure the desktop Player list row shows, in its column order (phone-model.js cardTiles), put at the top of the card's body on the phone and iPad. */
export const tilesHtml = (p) =>
  `<div class="phtiles">${cardTiles(p)
    .map(([l, f, k, fam]) => `<div class="phtile k-${k} f-${fam}"><small>${esc(l)}</small><b>${f}</b></div>`)
    .join("")}</div>`;
