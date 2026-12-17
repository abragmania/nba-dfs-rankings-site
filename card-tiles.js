// The player panel's source line, News box and last-10 bar chart (Adam's Layout A+C, 11-13); its figures table is card-figures.js (Adam 3:21 PM 12-09, direction A). DOM-free strings, tested in node.
// Every figure is the board's own for him; a missing one is the board's dash with its reason, never zero and never another man's (RULES R1, G62).
import { esc, hasHis, isoToEastern } from "./board-util.js";
import { cardWord } from "./news-status.js";

export const LAST_N = 10; // the summary and bars cover this many of the most recent games; the log below lists them all

/** Last-N summary: average DK points, average minutes, DK points per minute, over the games given. Null for no games. */
export function summarise(games) {
  if (!games.length) return null;
  const dk = games.reduce((s, g) => s + g.dk, 0),
    min = games.reduce((s, g) => s + g.min, 0);
  return { n: games.length, dk: dk / games.length, min: min / games.length, perMin: min > 0 ? dk / min : null };
}

/** The source line at the foot of the panel: whose figures the Tonight tiles are, as of when, and whether his own changes are in them. */
export function cardSourceHtml(p, figs, dash) {
  const yours =
    (hasHis(p) ? " Proj and Comb% include your changes." : "") + (p.his_in_note ? ` ${esc(p.his_in_note)}` : "");
  return `<div class="psrc">Source: ${figs?.source ? esc(figs.source) : dash("no source in this slate file")}, as of ${figs?.asOf ? esc(figs.asOf) : dash("no board time in this slate file")}.${yours}</div>`;
}

/** The News box: his newest status card in full (never cut short), with its word and time, under "Basketball Monster news". With no card: the reason when the lineup/news read
 *  was not usable (state: { ok } | { stale, ageMin } | { started }, an old read once every game has started | { failed, why } | null for not read yet), else "No news for him in this pull"; TwoGun's injury word, when he has one, is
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
      : state === null
        ? "lineup news has not been read yet"
        : "";
  if (state?.started) return wrap('<span class="mu">All games have started.</span>'); // the read is too old to use, so "no news for him" would claim more than is known
  const tg = ""; // TwoGun's injury status is never shown (Adam 11-19): the card's news is our own feeds'
  if (why) return wrap(`${dash(why)} <span class="mu">${esc(why)}</span>${tg}`);
  return wrap(
    tg ||
      `<span class="mu" title="no news card and no injury status for him in this pull">No news for him in this pull.</span>`,
  );
}

/** The last-N bar chart: DK points per game, oldest on the left, bars tall by points, bars at or above his average in green. */
export function barChartHtml(games) {
  const pts = games.map((g) => g.dk).reverse();
  if (!pts.length) return "";
  const hi = Math.max(...pts),
    avg = pts.reduce((s, v) => s + v, 0) / pts.length;
  return `<div class="chart" role="img" aria-label="DK points in his last ${pts.length} games, oldest first">${pts.map((v) => `<div class="bar" title="${v.toFixed(2)} DK pts"><span>${Number.isInteger(v) ? v : v.toFixed(1)}</span><i class="${v >= avg ? "hi" : ""}" style="height:${hi > 0 ? Math.max(2, (v / hi) * 100).toFixed(1) : 2}%"></i></div>`).join("")}</div>`;
}
