// The card under the top row, on every tab, when a team's five is CONFIRMED and is not the one the app had (Adam 2:55 PM 12-30, after Philadelphia started
// Barlow over Caldwell-Pope on 12-29). It stays until he presses Got it. Made from the change log's rows, which news-col.js reads. The app and the public site alike.
import { esc, logo } from "./board-util.js?v=e7dc6eeb05b0";
import { starterChipHtml } from "./board-marks.js?v=e7dc6eeb05b0";
import { faceHtml } from "./cash-cards.js?v=e7dc6eeb05b0";

const HIS = new Set(["you", "console", "engine"]); // his own moves and the engine's re-plans confirm nothing
const SLACK_MS = 2 * 60000; // a page's own time and the log's stamp of the same read can stand a little apart
export const FRESH_MS = 6 * 3600000; // an old slate opened later warns of nothing
const isNum = Number.isFinite;

/**
 * The fives confirmed differently from what the board had, newest first, one a team: [{ key, at, team, ins, outs }], a man { dk_id, name, out, min: [before, after] | null, proj: [before, after] | null }.
 * A change of the five counts when a man who came in was already a confirmed starter at that moment: sure(dk_id) → when the sources confirmed him, in ms, or null (confirmed-since.js).
 * A projected change is only News, and a later confirmation of the five we had says nothing. Pure.
 */
export function fiveAlerts(rows, { sure, now }) {
  const groups = new Map(),
    projs = new Map(); // "team at dk_id" -> his projection before and after, logged at the same moment
  for (const r of rows ?? []) {
    if (r.kind === "projection" && isNum(r.from) && isNum(r.to))
      projs.set(`${r.team} ${r.at} ${r.dk_id}`, [r.from, r.to]);
    if (HIS.has(r.by) || (r.kind !== "role" && r.kind !== "out_in")) continue;
    const key = `${r.team} ${r.at}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const found = [];
  for (const [key, g] of groups) {
    const at = g[0].at,
      ms = Date.parse(at);
    if (!(now - ms < FRESH_MS)) continue;
    const man = (r, out = false) => ({
      dk_id: r.dk_id,
      name: r.name,
      out,
      min: isNum(r.min_from) && isNum(r.min_to) ? [r.min_from, r.min_to] : null,
      proj: projs.get(`${key} ${r.dk_id}`) ?? null,
    });
    const ins = g.filter((r) => r.kind === "role" && r.to === "starter").map((r) => man(r));
    if (!ins.some((m) => sure(m.dk_id) !== null && sure(m.dk_id) <= ms + SLACK_MS)) continue;
    const gone = g.filter((r) => r.kind === "out_in" && r.to === "Out" && r.min_from > 0).map((r) => man(r, true)),
      ids = new Set(gone.map((m) => m.dk_id));
    const benched = g.filter((r) => r.kind === "role" && r.from === "starter" && !ids.has(r.dk_id)).map((r) => man(r));
    found.push({ key, at, ms, team: g[0].team, ins, outs: [...benched, ...gone] });
  }
  const seen = new Set();
  return found.sort((a, b) => b.ms - a.ms).filter((a) => !seen.has(a.team) && seen.add(a.team));
}

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
/** x: { colour, tip: "10:00 PM ET" | null, head(man, team) → his photo's address | null, held(dk_id) → { n, of } of his saved lineups, or null with none saved }. Pure. */
export function alertHtml(a, x) {
  const mark = (m, role) =>
    m.out
      ? "" // his group's label says OUT
      : starterChipHtml({
          role,
          state: "confirmed",
          unusual: true,
          title: role === "start" ? "Confirmed starter" : "Confirmed to the bench",
        });
  const span = (pair, f, unit) =>
    pair
      ? `<span class="fa-fig"><i>${f(pair[0])}</i> → <b class="${pair[1] >= pair[0] ? "nw-in" : "nw-out"}">${f(pair[1])}</b> ${unit}</span>`
      : "";
  const man = (m, role) => {
    const held = x.held?.(m.dk_id),
      face = faceHtml({ team: a.team }, x.head?.(m, a.team) ?? null);
    const lines = held
      ? `<span class="fa-held${held.n && role !== "start" ? " hot" : ""}">in ${held.n} of ${held.of} lineups</span>`
      : "";
    return `<div class="fa-m ${role === "start" ? "in" : "out"}">${face}<div><button type="button" class="fa-nm" data-dk-id="${esc(m.dk_id)}">${esc(m.name)}</button> ${mark(m, role)}<div class="fa-figs">${span(m.min, (v) => Math.round(v), "min")}${span(m.proj, (v) => v.toFixed(1), "proj")}${lines}</div></div></div>`;
  };
  const group = (cls, label, men, role) =>
    men.length
      ? `<div class="fa-g ${cls}"><span class="fa-l">${label}</span>${men.map((m) => man(m, role)).join("")}</div>`
      : "";
  const benched = a.outs.filter((m) => !m.out),
    gone = a.outs.filter((m) => m.out);
  const when = `Confirmed ${TIME.format(new Date(a.at))}${x.tip ? ` · tips ${esc(x.tip)}` : ""}`;
  return `<div class="fa-row" style="--tc:${esc(x.colour)}">${logo(a.team, "xl")}<div class="fa-h"><b>${esc(a.team)} changed its lineup</b><small>${when}</small></div><div class="fa-men">${group("in", "Starting:", a.ins, "start")}${group("out", "Bench:", benched, "bench")}${group("out", "Out:", gone, "bench")}</div><button type="button" class="fa-ok" data-ok="${esc(a.key)}">Got it</button></div>`;
}

/** el: the empty strip under the header. sure: as fiveAlerts'. colourOf(team) → { t1 }. tipOf, head and held: alertHtml's. Returns { rows(slate, rows), marks() }. */
export function createFiveAlert({ el, sure, colourOf, tipOf, head, held, store = globalThis.localStorage }) {
  const KEY = "nbaboard.fiveSeen";
  let slate = null,
    rows = [];
  const seen = () => {
    try {
      const s = JSON.parse(store?.getItem(KEY) ?? "null");
      return s?.slate === slate ? s.keys : [];
    } catch {
      return [];
    }
  };
  function draw() {
    const done = new Set(seen()),
      open = fiveAlerts(rows, { sure, now: Date.now() }).filter((a) => !done.has(a.key));
    const html = open
      .map((a) => alertHtml(a, { colour: colourOf(a.team).t1, tip: tipOf?.(a.team) ?? null, head, held }))
      .join("");
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = !open.length;
  }
  // a photo that does not load is taken out: his logo under it shows (cash-view.js's rule)
  el.addEventListener("error", (e) => e.target.matches?.("img.cc-hs") && e.target.remove(), true);
  el.addEventListener("click", (e) => {
    const key = e.target.closest?.("[data-ok]")?.dataset.ok;
    if (!key) return;
    store?.setItem(KEY, JSON.stringify({ slate, keys: [...new Set([...seen(), key])] }));
    draw();
  });
  return {
    rows(name, list) {
      slate = name;
      rows = list ?? [];
      draw();
    },
    marks: draw,
  };
}
