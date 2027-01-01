// The minus and plus buttons on every minutes figure Adam can adjust (Adam 8:19 PM 11-19): one copy, used by the player list's Min cell
// (player-table.js), the console's Min box (console-depth.js) and the player card's Min box (card-role.js). The figure is shown as the
// nearest whole minute (display only, the engine keeps its decimals); a press sends his typed-minutes edit with the shown whole number
// minus or plus one, never below 0 and never above the console's own ceiling. Pure strings and numbers, tested in node. Look: min-step.css.
import { PIN_MAX } from "./override-limits.js?v=3fe2aa63f6dc";
import { esc, wholeMin, wholeText } from "./board-util.js?v=3fe2aa63f6dc";
import { isPending } from "./instant-pins.js?v=3fe2aa63f6dc";

export { wholeMin, wholeText }; // one copy lives in board-util.js (Adam 5:49 PM 12-14)

/** The value one press sends: the shown whole number moved by dir (-1 or +1), kept from 0 up to the console's ceiling. null when there is no figure to step from. */
export function stepMinutes(shown, dir) {
  const w = wholeMin(shown);
  return w === null ? null : Math.min(PIN_MAX.m, Math.max(0, w + (dir < 0 ? -1 : 1)));
}

/** DK/min's step (Adam 4:42 PM 12-22): the shown figure rounded to 0.01, moved by 0.01, kept from 0 up to the console's ceiling. null with no figure. */
export function stepRate(shown, dir) {
  if (typeof shown !== "number" || !Number.isFinite(shown)) return null;
  const c = Math.round(shown * 100) + (dir < 0 ? -1 : 1);
  return Math.min(PIN_MAX.d, Math.max(0, c / 100));
}

/** DK/min's box between its two buttons; data-dstep is -1 or 1. */
export function rateStepHtml(inner, off = false) {
  const b = (down) =>
    `<button class="msb" type="button" data-dstep="${down ? -1 : 1}" title="${down ? "0.01 less" : "0.01 more"}" aria-label="${down ? "0.01 less DK points per minute" : "0.01 more DK points per minute"}"${off ? " disabled" : ""}>${down ? "&minus;" : "+"}</button>`;
  return `<span class="mstep">${b(true)}${inner}${b(false)}</span>`;
}

/** His change as whole minutes for the button's face: "+3", "−2"; "" where it is under a whole minute on the screen, so a decimal never stands there (Adam 3:11 PM 12-30). shown: adjShown's words. */
export const wholeChange = (shown) => (/^[+−][1-9]\d*$/.test(shown ?? "") ? shown : "");

/** One button. data-mstep is -1 or 1; data-id and data-team say whose minutes. by: how far he has moved the man that way ("+3", "−2"), shown in the sign's place (Adam 3:07 PM 12-30); "" leaves the sign. */
export function stepButtonHtml(dir, id, team = "", off = false, by = "") {
  const down = dir < 0,
    what = down ? "One minute less" : "One minute more",
    title = by ? `You moved him ${down ? "down" : "up"} ${by.slice(1)}. ${what}` : what;
  return `<button class="msb${by ? ` by ${down ? "dn" : "up"}` : ""}" type="button" data-mstep="${down ? -1 : 1}" data-id="${esc(id)}" data-team="${esc(team)}" title="${esc(title)}" aria-label="${esc(title)}"${off ? " disabled" : ""}>${by ? esc(by) : down ? "&minus;" : "+"}</button>`;
}

/** The figure (already drawn HTML) between its two buttons; "pend" while his number is shown before the server's answer (instant-pins.js; min-step.css dims it and his row's Proj and Value). */
export const stepHtml = (inner, id, team = "", off = false, by = "") =>
  `<span class="mstep${isPending(id) ? " pend" : ""}">${stepButtonHtml(-1, id, team, off, by.startsWith("−") ? by : "")}${inner}${stepButtonHtml(1, id, team, off, by.startsWith("+") ? by : "")}</span>`;
