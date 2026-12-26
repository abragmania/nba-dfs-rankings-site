// The phone view's Build screen markup (phone design C): the Locked and Excl. chips with an x, and the note for hand-picked men. Built lineups are on the Lineups tab only
// (Adam 3:55 PM 12-25); the panel's own "open Lineups" button stands under Build. Pure strings, tested in node; a chip's x is the desktop's own data-unpick (board.js, picks.unpick).
import { esc, ICON, logo } from "./board-util.js?v=71fdfb0c12c8";
import { pickChips, CHIP_MAX } from "./phone-model.js?v=71fdfb0c12c8";

const chipHtml = (c, kind) =>
  `<span class="ph-chip ${kind}">${logo(c.team, "sm")}<b>${esc(c.name)}</b><button type="button" data-unpick="${esc(c.id)}" aria-label="Remove ${esc(c.name)} from ${kind === "lk" ? "Locked" : "Excluded"}" title="${kind === "lk" ? "Unlock" : "Un-exclude"} ${esc(c.name)}">${ICON.x}</button></span>`;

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
  // the men by name; the count only where a name cannot be read. They are not Locks (the Locked row above says none): the sentence says why they are kept all the same
  const who =
    names.length === n && names.every(Boolean)
      ? `${names.map(esc).join(", ")} ${n === 1 ? "is" : "are"} in your working lineup`
      : `${n} hand-picked ${n === 1 ? "man is" : "men are"} in your working lineup`;
  return `<div class="ph-hand">${who}: Build keeps ${n === 1 ? "him" : "them"} in every lineup. <button type="button" data-ph-clearwork>Clear</button></div>`;
};
