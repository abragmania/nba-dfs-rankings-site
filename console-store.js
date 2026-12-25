// The Console's input keeping, the news and filter reading, and the browser store and dismissed-news readers, moved out of console.js.
import { typedText } from "./console-model.js?v=31456b886883";
import { lineupViewOf } from "./console-card.js?v=31456b886883";
import { teamNews, newsView } from "./console-news.js?v=31456b886883";
import { statusLine } from "./lineup-bar.js?v=31456b886883";

/** The input with the keyboard, found again after a redraw by its team, man and kind. */
export function keepInput(c, draw) {
  const a = document.activeElement,
    at =
      a && c.el.contains(a) && a.matches("input.fin")
        ? { ...a.dataset, s: a.selectionStart, e: a.selectionEnd, typed: typedText(a) }
        : null;
  draw();
  if (!at) return;
  const el = c.el.querySelector(
    `input.fin[data-team="${CSS.escape(at.team)}"][data-id="${CSS.escape(at.id)}"][data-k="${at.k}"]`,
  );
  if (!el) return;
  el.focus({ preventScroll: true });
  if (at.typed === null) {
    el.select();
    return;
  }
  el.value = at.typed; // a redraw (a pull, a send's state) never changes what he is in the middle of typing; the box keeps its new default, so a commit still sees a change
  el.setSelectionRange(at.s ?? at.typed.length, at.e ?? at.typed.length);
}

/** The lineup read behind the news strip (the News tab's own route, so the site serves it too): kept with the server's clock then, so its age moves on. Trouble is kept as words, never thrown into a redraw. */
export async function readNews(c) {
  if (!c.news) return;
  const name = c.slate;
  try {
    const out = await c.api(`/api/slate/${encodeURIComponent(name)}/news-lineups`);
    if (name !== c.slate) return;
    const line = out.state === "missing" ? "" : statusLine(out); // the read's own trouble (a page not read, men not matched): said at the foot of the All teams page (G62, G64)
    c.newsRead = {
      state: "ok",
      latest: out.state === "ok" ? out.latest : null,
      nowMs: Number.isFinite(out.now_ms) ? out.now_ms : Date.now(),
      localAt: Date.now(),
      notes: line ? [line] : [],
    };
  } catch (e) {
    if (name === c.slate) c.newsRead = { state: "fail", why: e.message };
  }
}

export const FILTER_KEY = "nbaboard.console.newsfilter"; // the All teams page's team filter, kept in this browser (Adam 3:25 PM 11-17)
export const dismissKey = (slate) => `nbaboard.lineupdismiss.${slate}`; // the lineup news's own record of conflicts he hid (id -> signature)
export function readStore(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch (e) {
    console.warn(`Console: ${key} could not be read (${e.message})`);
    return fallback;
  }
}
export function writeStore(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.warn(`Console: ${key} could not be saved (${e.message})`);
  }
}
export function readDismissed(slate) {
  try {
    return JSON.parse(readStore(dismissKey(slate), "{}")) ?? {};
  } catch (e) {
    console.warn(`Console: the hidden conflicts are unreadable (${e.message})`);
    return {};
  }
}

/** What the news strip, the Status column and the All teams page draw from now: { state, why, N (the team's), V (the slate's, console-news.js newsView) }, or undefined when the page wired no news. */
export function newsOpt(c) {
  if (!c.news) return undefined;
  const n = c.newsRead;
  if (!n) return { state: "loading" };
  if (n.state !== "ok") return n;
  try {
    const slate = c.news.slateData();
    if (!slate) return { state: "fail", why: "no slate on show" };
    const read = {
      slate,
      latest: n.latest,
      nowMs: n.nowMs + (Date.now() - n.localAt),
      tips: c.news.tips(),
      view: c.model ? lineupViewOf(c) : null,
      dismissed: readDismissed(c.slate),
      notes: n.notes,
    };
    const V = newsView(read);
    return { state: "ok", V, N: teamNews(read, c.G.cur, V) };
  } catch (e) {
    return { state: "fail", why: e.message };
  }
}
