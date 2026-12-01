// The phone view's DOM steps, apart from its controller (phone.js): the optimizer panel's own controls made thumb size, the Build and Players screens drawn from the
// board's own state, and the card's tiles. Each takes the board's handles (ctx) and draws only when its markup changed. No second copy of any action (phone.js header).
import { esc } from "./board-util.js";
import { hiddenFilters, SORT_CHIPS, gameLine, shortHead, salText } from "./phone-model.js";
import { pickRowsHtml, handNoteHtml, builtHtml } from "./phone-build.js";
import { chipsRowHtml, listHtml, countLine, tilesHtml } from "./phone-players.js";
import { poolCounts } from "./pool-view.js";
import { lateSwapOrder } from "./panel.js";

const $ = (id) => document.getElementById(id);

/** The panel's Lineups box gets − and + and its Build button reads "Build lineups"; the panel redraws these on every render, so this runs after each. */
export function tuneOpt() {
  const lab = $("opt")?.querySelector(".cntrow label");
  if (lab && !lab.querySelector(".ph-step")) {
    lab.insertAdjacentHTML("afterbegin", `<button type="button" class="ph-step" data-ph-step="-1" aria-label="One fewer lineup">−</button>`);
    lab.insertAdjacentHTML("beforeend", `<button type="button" class="ph-step" data-ph-step="1" aria-label="One more lineup">+</button>`);
  }
  const g = $("opt")?.querySelector(".golabel");
  // "Build lineups", or "Build" under 420 px where the row (with its 44 px targets) has no room for more; while a build runs the panel's own count text is there, untouched
  if (g && /^Build( lineups)?$/.test(g.textContent.trim())) g.textContent = window.matchMedia("(max-width:419px)").matches ? "Build" : "Build lineups";
}

/** − and + type the new count into the panel's own Lineups box, through its own input handler (saved and checked as typed). */
export function stepCount(dir) {
  const box = $("opt")?.querySelector('[data-f="count"]');
  if (!box || box.disabled) return;
  const n = Number.parseInt(box.value, 10);
  box.value = String(Math.max(1, (Number.isFinite(n) ? n : 0) + dir));
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The card on the phone opens full screen (phone.css): the header gains salary, the game's lines and the star, its Back says where he was opened from, the comparison table's heads are short,
 *  the Proj, Min, Val and Own % tiles go at the top of its body, and the console's explanation is worded under News (by CSS, from the caption this reads). from: "Lineup #1 · slot PG", or null from the player list. */
export function tuneCard(S, when, from) {
  const el = $("card"), p = el && !el.hidden ? S.byId.get(el.querySelector(".acts [data-lock]")?.dataset.lock) : null;
  if (!p) return;
  const ch = el.querySelector(".ch"), pb = el.querySelector(".pbody");
  if (ch && !ch.querySelector(".ph-cx")) {
    const g = gameLine((S.slate?.games ?? []).find((x) => x.game === p.game), when);
    ch.querySelector(".l2 .ptm")?.insertAdjacentHTML("afterend", `<b class="ph-csal ph-cx">${salText(p)}</b>`);
    if (g) ch.querySelector(".l2")?.insertAdjacentHTML("afterend", `<div class="ph-cgame">${esc(g)}</div>`);
    ch.insertAdjacentHTML("afterbegin", `<button type="button" class="ph-cstar${p.starred ? " on" : ""}" data-star="${esc(p.dk_id)}" aria-label="${p.starred ? "Unstar" : "Star"} ${esc(p.name)}">${p.starred ? "★" : "☆"}</button>`);
  }
  const close = el.querySelector("[data-card-close]");
  if (close) close.dataset.phBack = from ? `‹ ${from}` : "‹ Back";
  for (const th of el.querySelectorAll(".cs-tbl thead th")) th.textContent = shortHead(th.textContent);
  const two = el.querySelector(".two"), hint = el.querySelector(".crole .sec .hint");
  if (two && hint) two.dataset.phHint = hint.textContent;
  if (pb && !pb.querySelector(".phtiles")) pb.insertAdjacentHTML("afterbegin", tilesHtml(p));
}

/** The Build screen: his Locked and Excl. chips, a note for hand-picked men Build keeps, and the open mode's built lineups. drawn: what is on the page now; open: which chip lists are expanded. */
export function drawBuild({ S, panel, livePicks, colourOf, when }, drawn, open) {
  const picks = livePicks(), locked = new Set(picks.locked), byId = S.byId;
  const men = (ids) => lateSwapOrder(ids.map((id) => byId.get(id) ?? { dk_id: id, stale: true, name: S.known.get(id)?.name ?? null }));
  const lineups = panel.built().map((e) => ({ n: e.n, mode: e.mode, men: men(e.ids) }));
  const hand = [...(panel.inLineup() ?? [])].filter((id) => !locked.has(id)).length;
  const html = pickRowsHtml(picks, byId, open) + handNoteHtml(hand) + builtHtml(lineups, { colourOf, locked, when });
  if (html !== drawn.build) { $("phBuild").innerHTML = html; drawn.build = html; }
}

/** The Players screen: the chip row (its swipe keeps its place), the count line and the rows the table would show, in the table's own order and view. */
export function drawPlayers({ S, visible, shown, colourOf, when }, drawn) {
  const sp = shown(), rows = visible(), sortKey = S.sort.key, label = SORT_CHIPS.find(([k]) => k === sortKey)?.[1] ?? (sortKey === "name" ? "name" : "");
  const chips = chipsRowHtml({ sort: S.sort, tab: S.tab, view: S.poolView, counts: poolCounts(S.players, sp) });
  const strip = $("phChips");
  if (chips !== drawn.chips) { const x = strip.scrollLeft; strip.innerHTML = chips; strip.scrollLeft = x; drawn.chips = chips; }
  const hid = hiddenFilters(S), count = `${countLine(rows.length, label)}${hid.length ? ` · narrowed by ${hid.join(", ")} (set on a wider screen) <button type="button" data-ph-clearf>Clear</button>` : ""}`;
  if (count !== drawn.count) { $("phCount").innerHTML = count; drawn.count = count; }
  const list = listHtml(rows, { lock: new Set(sp.locked), ex: new Set(sp.excluded), colourOf, when });
  if (list !== drawn.list) { $("phList").innerHTML = list; drawn.list = list; }
  const box = $("phSearch");
  if (document.activeElement !== box && box.value !== S.q) box.value = S.q; // an act on a man empties the desktop's box (filters.js): this one follows
}
