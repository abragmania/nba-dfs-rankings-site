// One lineup of the Entries page as a card: its name, a row a man from PG to UTIL, and its totals. Every screen of the page draws its lineups here.
//
// cardHtml(card, ui): ui is the page's state (entries-main.js), of which only rowOf(id) and colourOf(team) are used. card:
//   title    the name in the header ("GPP #3")
//   kind     "cash" or "gpp": the header's and the border's colour, and which figures the men show
//   lineup   the eight DraftKings ids in slot order, null for an empty slot; null or all empty draws "No lineup yet"
//   men      { id: man } as the payload's `men`
//   proj, salary   the totals at the foot
//   fixed    ids that stay in their slots besides the men whose games have started (the payload's names[].fixed); optional
//   came     a Set of the ids that came in, drawn green; optional
//   again    a Map of the ids this lineup cannot be used with ("out" or "stuck", entries-reopt.js whyAgain), drawn amber; optional
//   dim      a Set of the ids drawn faint, the men he left out; optional
//   ctl      (id, man, slot) -> the padlock cell's HTML, "" for an empty cell; a man who stays has the lock there instead; without ctl the rows have no such column
//   lead, right, sub, foot, after   HTML: before the title, at the header's right, under the header, at the foot's right, under the foot; optional
//   cls, attrs   added to the card's own element; optional
import { esc, isOutMan } from "./lsw-common.js?v=593ecc9f548e";
import { ICON } from "./board-util.js?v=593ecc9f548e";
import { cardRowHtml, shortName } from "./card-row.js?v=593ecc9f548e";
import { SALARY_CAP, SLOTS } from "./slots.js?v=593ecc9f548e";
import { isCashSpot } from "./spot-name.js?v=593ecc9f548e";
import { cash, isEmpty } from "./entries-plan.js?v=593ecc9f548e";

export const kindOf = (name) => (isCashSpot(name) ? "cash" : "gpp");
export const num = (n) => (Number.isFinite(n) ? n.toFixed(1) : "—");
const LONG = 17; // a longer name ("S. Gilgeous-Alexander") is drawn a little smaller, so it stands whole beside the lock or the OUT mark
const dash = (why) => `<span title="${esc(why)}">—</span>`;
const LOCK = `<span class="en-lk" title="His game has started, so he stays">${ICON.lock}</span>`;

function rowHtml(card, ui, slot, id) {
  const m = id == null ? undefined : (card.men[id] ?? { dk_id: id, name: id, missing: true });
  if (!m) return cardRowHtml({ slot, p: undefined, dash, lead: "logo", ctl: card.ctl ? "" : null });
  const fig = card.kind === "cash" && m.cash ? m.cash : m,
    again = card.again?.get(id),
    stays = again !== "stuck" && (m.started || card.fixed?.includes(id)), // one who started before he came in does not stay
    ctl = !card.ctl ? null : again === "stuck" ? "" : stays ? LOCK : card.ctl(id, m, slot);
  const p = m.missing
    ? { dk_id: id, name: m.name, stale: true }
    : { ...ui.rowOf(id), ...m, projection: fig.proj, proj_own: fig.own };
  return cardRowHtml({
    slot,
    p,
    dash,
    colourOf: ui.colourOf,
    lead: "logo",
    out: isOutMan(m) || (stays && m.out === true), // one who stays is Out all the same, and marked as every other
    ctl,
    stamp: stays && !card.ctl ? LOCK : "",
    cls: [
      stays ? "started" : "",
      again ? "again" : card.came?.has(id) ? "came" : "",
      card.dim?.has(id) ? "off" : "",
      shortName(m.name).length > LONG ? "long" : "",
    ]
      .filter(Boolean)
      .join(" "),
  });
}

export function cardHtml(card, ui) {
  const { title, kind, lineup, proj, salary, lead = "", right = "", sub = "", foot = "", after = "" } = card,
    empty = isEmpty(lineup);
  const rows = empty
    ? `<p class="en-lead">No lineup yet</p>`
    : SLOTS.map((slot, i) => rowHtml(card, ui, slot, lineup[i])).join("");
  const totals = empty
    ? ""
    : `<footer><span>Proj <b>${num(proj)}</b> Left <b>${Number.isFinite(salary) ? cash(SALARY_CAP - salary) : "—"}</b></span>${foot}</footer>`;
  return `<div class="en-card ${kind}${card.ctl ? " pads" : ""}${card.cls ? ` ${card.cls}` : ""}" data-part="${esc(title)}"${card.attrs ? ` ${card.attrs}` : ""}><header>${lead}<b>${esc(title)}</b><span>${right}</span></header>${sub}${rows}${totals}${after}</div>`;
}
