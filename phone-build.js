// The phone view's Build screen markup (phone design C): the Locked and Excl. chips with an x, then the built lineups, each a header and eight two-line slots.
// Pure strings, tested in node. Every click is the desktop's own: a chip's x is data-unpick (board.js, picks.unpick), a slot opens the card with data-dk-id.
import { esc, ICON } from "./board-util.js?v=fb72ed2ac42a";
import { SLOTS } from "./slots.js?v=fb72ed2ac42a";
import { isOutNow, totals } from "./card-row.js?v=fb72ed2ac42a";
import { boostLineHtml } from "./logic-screen.js?v=fb72ed2ac42a";
import { offBoardMen, offBoardLabel } from "./lineups-tab.js?v=fb72ed2ac42a";
import { madeText } from "./out-flags.js?v=fb72ed2ac42a";
import { pickChips, lineupFigures, slotView, CHIP_MAX } from "./phone-model.js?v=fb72ed2ac42a";

const chipHtml = (c, kind) =>
  `<span class="ph-chip ${kind}"><b>${esc(c.name)}</b><button type="button" data-unpick="${esc(c.id)}" aria-label="Remove ${esc(c.name)} from ${kind === "lk" ? "Locked" : "Excluded"}" title="${kind === "lk" ? "Unlock" : "Un-exclude"} ${esc(c.name)}">${ICON.x}</button></span>`;

/** One chip row: its label, the chips, and "+N" (which opens the rest, data-ph-more). */
function rowHtml(label, key, ids, byId, open) {
  const r = pickChips(ids, byId, { open });
  const more =
    r.more > 0
      ? `<button type="button" class="ph-chip more" data-ph-more="${key}" title="Show the rest">+${r.more}</button>`
      : open && r.chips.length > CHIP_MAX
        ? `<button type="button" class="ph-chip more" data-ph-more="${key}" title="Show fewer">less</button>`
        : "";
  const gone = r.gone ? `<span class="ph-note">${r.gone} saved on this slate no longer</span>` : "";
  return `<div class="ph-prow"><span class="ph-plab">${label}</span><div class="ph-pchips">${r.chips.length ? r.chips.map((c) => chipHtml(c, key === "lk" ? "lk" : "ex")).join("") : `<span class="ph-none">none</span>`}${more}${gone}</div></div>`;
}

/** The Locked and Excl. rows for the open mode's picks ({ locked, excluded, unreadable }); open: { lk, ex } which lists are expanded. An unreadable save is said, never shown as none (G62). */
export function pickRowsHtml(picks, byId, open = {}) {
  if (picks?.unreadable)
    return `<div class="ph-picks"><div class="ph-warn">His locks and excludes could not be read: ${esc(picks.unreadable)}</div></div>`;
  return `<div class="ph-picks">${rowHtml("Locked", "lk", picks?.locked ?? [], byId, open.lk === true)}${rowHtml("Excl.", "ex", picks?.excluded ?? [], byId, open.ex === true)}</div>`;
}

/** The note when hand-picked men sit in the working lineup: Build keeps them in every lineup though this screen does not list them (G62). A Clear button is the panel's own (phone.js clicks it). */
export const handNoteHtml = (n, names = []) => {
  if (!(n > 0)) return "";
  // the men by name; the count only where a name cannot be read
  const who =
    names.length === n && names.every(Boolean)
      ? `${names.map(esc).join(", ")} ${n === 1 ? "is" : "are"}`
      : `${n} hand-picked ${n === 1 ? "man is" : "men are"}`;
  return `<div class="ph-hand">${who} kept in every lineup. <button type="button" data-ph-clearwork>Clear</button></div>`;
};

/** live: the board's rows now (a Map by dk_id) when the men carry their figures as built: whether a man is Out, or off the board, is read there; null reads the man himself. */
function slotHtml(slot, p0, colourOf, locked, when, from, live = null) {
  const p = p0 && !p0.stale && live && !live.has(p0.dk_id) ? { ...p0, stale: true } : p0;
  const v = slotView(slot, p, when);
  if (v.stale)
    return `<div class="ph-slot stale"><span class="ph-sp">${esc(slot)}</span><span class="ph-sn"><span class="ph-l1"><b class="ph-nm">${esc(v.name)}</b><span class="ph-tm">${esc(v.matchup)}</span></span></span></div>`;
  const c = colourOf(p.team),
    out = isOutNow(live?.get(p.dk_id) ?? p);
  return (
    `<button type="button" class="ph-slot${locked.has(p.dk_id) ? " lk" : ""}${out ? " out" : ""}" data-dk-id="${esc(p.dk_id)}" data-ph-from="${esc(from)}" style="--t1:${c.t1}"><span class="ph-sp">${esc(slot)}</span><span class="ph-sn">` +
    `<span class="ph-l1"><b class="ph-nm" data-fit="${esc(v.full || v.name)}">${esc(v.full || v.name)}</b>${out ? `<i class="ph-out">OUT</i>` : ""}<span class="ph-tm">${esc(v.matchup)}</span><span class="ph-sal">${v.sal}</span></span>` +
    // no ownership for him: no Comb% and no dash, its place kept so Val stays in its column
    `<span class="ph-l2"><span>Proj <b>${v.proj}</b></span>${typeof p.proj_own === "number" ? `<span>Comb% <b>${v.own}</b></span>` : "<span></span>"}<span>Val <b class="val">${v.val}</b></span></span></span></button>`
  );
}

/** One built lineup: { n, mode, men, notKept, locked? } (men seated, SLOTS order, each with his figures as built; notKept: how many show the board's current figures instead;
 *  locked: the board locks that mark its men, when its own differ from the screen's; cash: a Cash lineup, its floor beside its projection, lit when builtOn is "floor"). live: the board's rows now, for the off-the-board line and the OUT tags (as the Lineups tab's card reads them), or null. */
export function lineupHtml(l, { colourOf, locked: shared = new Set(), when = () => null, live = null }) {
  const locked = l.locked ?? shared;
  const now = live
    ? l.men.map((p) => (p && !p.stale ? (live.get(p.dk_id) ?? { dk_id: p.dk_id, stale: true, name: p.name }) : p))
    : l.men;
  const f = lineupFigures(l.men),
    bad = offBoardMen(now),
    made = madeText({ kind: "build", builtAt: l.builtAt });
  return (
    `<div class="ph-lu"><div class="ph-luh${l.cash ? " wfl" : ""}"><b class="ph-lun">#${esc(l.n)} ${esc(l.mode)}</b>${made ? `<span class="ph-made">${l.old ? `<b class="ph-oldtag">old</b> ` : ""}${esc(made)}${l.now ? ` · now ${esc(l.now)}` : ""}</span>` : ""}<span>${f.salary}</span><span>${f.projection}</span>${l.cash ? `<span class="fl${l.builtOn === "floor" ? " on" : ""}">Floor <b>${f.floor}</b></span>` : ""}<span class="ph-luo">${f.own}</span></div>` +
    boostLineHtml(l.boost, totals(l.men.map((p) => (p?.stale ? null : p))).projection) +
    (bad.length ? `<div class="ph-bad">${bad.map((b) => esc(offBoardLabel(b))).join(" · ")}</div>` : "") +
    (l.notKept
      ? `<div class="ph-cur">${l.notKept >= l.men.length ? "Figures are the board's current ones (built figures not kept)" : `${l.notKept} ${l.notKept === 1 ? "man shows" : "men show"} the board's current figures (built figures not kept)`}</div>`
      : "") + // G62: never a silent mix (phone-draw.js notKeptOf)
    l.men
      .map((p, i) => slotHtml(SLOTS[i], p, colourOf, locked, when, `Lineup #${l.n} · slot ${SLOTS[i]}`, live))
      .join("") +
    `</div>`
  );
}

/** The "Built lineups" block: a heading with the count, then every lineup, each build (Cash, GPP, Late: every mode's, walkthrough 12-14 item 4) under a line naming it and
 *  its count when there is more than one build; a line saying none when there are none. A lineup with no `bid` is one build with the rest. */
export function builtHtml(lineups, ctx) {
  const head = `<div class="ph-bh"><b>Built lineups</b><span>${lineups.length ? `${lineups.length} · tap a slot` : ""}</span></div>`;
  if (!lineups.length) return `${head}<div class="ph-empty">No lineups built yet. Set the count and press Build.</div>`;
  const builds = new Set(lineups.map((l) => l.bid)).size;
  return (
    head +
    lineups
      .map((l, i) => {
        const top = i === 0 || lineups[i - 1].bid !== l.bid,
          first = builds > 1 && top;
        const n = l.total ?? lineups.filter((x) => x.bid === l.bid).length;
        const line = !top
          ? ""
          : l.old
            ? `<div class="ph-bstate err" role="status">${esc(l.old)}</div>`
            : l.changed
              ? `<div class="ph-bstate" role="status">${esc(l.changed)}</div>`
              : ""; // the build's one line (build-stamps.js)
        return `${first ? `<div class="ph-bsub"><b>${esc(l.mode)}</b><span>${n} lineup${n === 1 ? "" : "s"}</span></div>` : ""}${line}${lineupHtml(l, ctx)}`;
      })
      .join("")
  );
}
