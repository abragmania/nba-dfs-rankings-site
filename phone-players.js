// The phone view's Players screen and card tiles markup (phone design C): a search box, one swipeable row of sort, position and In / Out chips, and rows of three
// lines (name, position and salary; team bar, matchup and tip; Proj, Min, Own, Val) with the star and the lock at the right. Pure strings, tested in node.
// Every control is the desktop's own data attribute: data-sort, data-tab, data-pview, data-star, data-lock, data-dk-id (board.js click handler).
import { esc, ICON } from "./board-util.js";
import { POOL_VIEWS } from "./pool-view.js";
import { SORT_CHIPS, POS_CHIPS, sortChip, matchupText, posOf, salText, projText, minText, ownText, valText, cardTiles } from "./phone-model.js";

const WORD = { in: "In", out: "Out", all: "All" };

/** The chip row: Sort, the four sort chips, a divider, the position chips, a divider, In / Out / All with counts. */
export function chipsRowHtml({ sort, tab, view, counts }) {
  const sorts = SORT_CHIPS.map(([k, label]) => { const c = sortChip(sort, k); return `<button type="button" class="ph-c${c.on ? " on" : ""}" data-sort="${k}">${label}${c.arrow ? ` ${c.arrow}` : ""}</button>`; }).join("");
  const pos = POS_CHIPS.map((t) => `<button type="button" class="ph-c${t === tab ? " on" : ""}" data-tab="${t}">${t === "ALL" ? "All" : t}</button>`).join("");
  const views = POOL_VIEWS.map((v) => `<button type="button" class="ph-c${view === v ? " on" : ""}" data-pview="${v}" aria-pressed="${view === v}">${WORD[v]}${v === "all" ? "" : ` ${counts[v]}`}</button>`).join("");
  return `<span class="ph-lab">Sort</span>${sorts}<span class="ph-div"></span>${pos}<span class="ph-div"></span>${views}`;
}

/** One player row. x: { lock, ex (Sets of dk_ids), colourOf(team), when(tip) }. */
export function playerRowHtml(p, x) {
  const id = esc(p.dk_id), c = x.colourOf(p.team), lk = x.lock.has(p.dk_id), ex = x.ex.has(p.dk_id);
  const tip = p.tip ? esc(x.when(p.tip) ?? p.tip) : `<span class="miss" title="no tip time in this slate file">—</span>`;
  const mu = `<span class="miss" title="no team in this slate file">—</span>`;
  return `<div class="ph-pr${lk ? " lk" : ""}${ex ? " ex" : ""}" style="--t1:${c.t1}">`
    + `<button type="button" class="ph-main" data-dk-id="${id}"><span class="ph-l1"><b class="ph-nm">${esc(p.name)}</b><span class="ph-pos">${esc(posOf(p))}</span><span class="ph-sal">${salText(p)}</span></span>`
    + `<span class="ph-l2"><span class="ph-tm">${p.team ? esc(matchupText(p)) : mu}</span><span class="ph-tip">tip ${tip}</span></span>`
    + `<span class="ph-l3"><span>Proj <b>${projText(p)}</b></span><span>Min <b>${minText(p)}</b></span><span>Own <b>${ownText(p)}</b></span><span>Val <b class="val">${valText(p)}</b></span></span></button>`
    + `<button type="button" class="ph-star${p.starred ? " on" : ""}" data-star="${id}" aria-label="${p.starred ? "Unstar" : "Star"} ${esc(p.name)}">${p.starred ? "★" : "☆"}</button>`
    + `<button type="button" class="ph-lock${lk ? " on" : ""}" data-lock="${id}" aria-label="${lk ? "Unlock" : "Lock"} ${esc(p.name)}">${ICON.lock}</button></div>`;
}

/** The list: every row, or the line saying no player matches (never blank). */
export function listHtml(rows, x) {
  return rows.length ? rows.map((p) => playerRowHtml(p, x)).join("") : `<div class="ph-empty">No players match.</div>`;
}

/** The count line over the list. */
export const countLine = (n, sortLabel) => `${n} player${n === 1 ? "" : "s"}${sortLabel ? ` · sorted by ${sortLabel}` : ""}`;

/** The card's four phone tiles (Proj, Min, Val, Own %), put at the top of the card's body on the phone. */
export const tilesHtml = (p) => `<div class="phtiles">${cardTiles(p).map(([l, f], i) => `<div class="phtile t${i}"><small>${l}</small><b>${f}</b></div>`).join("")}</div>`;
