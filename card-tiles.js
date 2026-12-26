// The player panel's source line and News box (Adam's Layout A+C, 11-13); its figures table is card-figures.js (Adam 3:21 PM 12-09, direction A). DOM-free strings, tested in node.
// Every figure is the board's own for him; a missing one is the board's dash with its reason, never zero and never another man's (RULES R1, G62).
import { esc, hasHis, isoToEastern } from "./board-util.js?v=23b115721437";
import { cardWord } from "./news-status.js?v=23b115721437";

/** The source line at the foot of the panel: whose figures the Tonight tiles are, as of when, and whether his own changes are in them. */
export function cardSourceHtml(p, figs, dash) {
  const yours =
    (hasHis(p) ? " Proj and Comb% include your changes." : "") + (p.his_in_note ? ` ${esc(p.his_in_note)}` : "");
  const asOf = figs?.asOf ? `, as of ${esc(figs.asOf)}` : ""; // a source with no time of its own says none
  return `<div class="psrc">Source: ${figs?.source ? esc(figs.source) : dash("no source in this slate file")}${asOf}.${yours}</div>`;
}

/** The News box: his newest status card in full (never cut short), with its word and time, under "Basketball Monster news". With no card: the reason when the lineup/news read
 *  was not usable (state: { ok } | { stale, ageMin } | { started }, an old read once every game has started | { failed, why } | null for not read yet), else nothing: the box shows only for a man with news (Adam 12-21), and its empty place is kept for a card that comes while the panel is open; TwoGun's injury word, when he has one, is
 *  shown only on its own and labelled "TwoGun injury report", never under the Monster label.
 *  news: { label, body, at } from board-marks. */
export function newsHtml(p, news, dash, state = null) {
  const head = `<h3>News</h3>`;
  const wrap = (inner) => `<div data-cnews>${head}<div class="news">${inner}</div></div>`;
  if (news) {
    const word = cardWord(news) ?? news.label ?? null;
    const time = news.at ? (isoToEastern(news.at) ?? news.at) : null; // raw here, escaped once where it is written
    const body = news.body
      ? `<div class="nbody">${esc(news.body)}</div>`
      : `<div class="nbody mu">The news card carries no text.</div>`;
    return wrap(
      `${word ? `<span class="pill">${esc(word)}</span>` : ""}<small>${time ? `${esc(time)} - ` : ""}Basketball Monster news</small>${body}`,
    );
  }
  const why = state?.failed
    ? `lineup news could not be read: ${state.why}`
    : state?.stale
      ? `lineup news is ${Number.isFinite(state.ageMin) ? `${state.ageMin} min old` : "old (age not known)"}, so it is not used`
      : "";
  return why ? wrap(`${dash(why)} <span class="mu">${esc(why)}</span>`) : "<div data-cnews hidden></div>"; // TwoGun's injury status is never shown (Adam 11-19): the card's news is our own feeds'
}
