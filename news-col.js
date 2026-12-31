// The News column right of the Player list's filter rows (Adam picked mock-up A, 12-24): the slate's change log as short lines, newest first (news-lines.js),
// read with the Log tab's GET at a slate load and after each new pull. It also moves Full screen and Columns to the second row, which the column's layout
// needs. The phone view has its own strip of the same lines, made here and placed by phone.js. The app and the public site alike. Read only.
import { esc, logo } from "./board-util.js?v=fd37940e37b0";
import { starterChipHtml } from "./board-marks.js?v=fd37940e37b0";
import { newsLines, shortName } from "./news-lines.js?v=fd37940e37b0";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const tone = (to) => (to === "Out" ? "nw-out" : to === "In" ? "nw-in" : "nw-oth");

// One line per item, bare (Adam 1:12 PM 12-24): who is OUT, who is IN, then who gains or loses by it, in minutes. Never "In→OUT", and a start or a benching is the
// player list's own mark (orange until the five is confirmed, green after), never a word (Adam 2:46 PM 12-30).
const MARK = { starts: "start", "to bench": "bench" };
const moveBy = (n) => (n ? ` ${n > 0 ? "+" : "−"}${Math.abs(n)}` : "");
/** His S or B mark: the one his row carries now while it says the same role, else the news's own, orange unless the league's five said it. */
function markHtml(m, l, chipOf) {
  const role = MARK[m.role];
  if (!role) return m.role ? ` <b class="nw-oth">${esc(m.role)}</b>` : "";
  const now = chipOf(m.dk_id);
  return starterChipHtml(
    now?.role === role
      ? now
      : {
          role,
          state: l.confirmed ? "confirmed" : "expected",
          unusual: true,
          title: role === "start" ? "Moved into the five by this news" : "Moved to the bench by this news",
        },
  );
}
// Each man is its own span, so a line too wide for the column loses whole ones, never part of a name (trimLines); a group's tail (OUT, IN) goes with its last man.
const group = (names, tail = "") =>
  names.length
    ? `<span class="nw-g">${names.map((h, i) => `<span class="nw-i">${i ? ", " : ""}${h}</span>`).join("")}${tail}</span>`
    : "";
const who = (m) => `<span class="nw-who">${esc(shortName(m.name))}</span>`;

export function lineHtml(l, chipOf = () => null) {
  const to = [...new Set(l.men.filter((m) => m.to).map((m) => m.to))].sort((a, b) => (b === "Out") - (a === "Out"));
  const status = to.map((t) =>
    group(
      l.men
        .filter((m) => m.to === t)
        .map((m) => who(m) + markHtml(m, l, chipOf) + (t === "Out" || !m.min ? "" : `${moveBy(m.min)} min`)),
      ` <b class="${tone(t)}">${esc(String(t).toUpperCase())}</b>`,
    ),
  );
  const moved = [
    ...l.men
      .filter((m) => !m.to)
      .map((m) => ({ role: m.role === "starts", min: m.min, html: who(m) + markHtml(m, l, chipOf) + moveBy(m.min) })),
    ...l.fallout.map((f) => ({ role: false, min: f.min, html: esc(f.name) + moveBy(f.min) })),
  ].sort((a, b) => b.role - a.role || Math.abs(b.min) - Math.abs(a.min)); // new starters first, then the biggest move, so a cut line loses the least; "min" is said once, after the last
  const head = status.join(", "),
    fx = moved.length
      ? `<span class="nw-fx">${head ? ' <span class="nw-mu">→</span> ' : ""}${group(
          moved.map((m) => m.html),
          moved.some((m) => m.min) ? " min" : "",
        )}</span>`
      : "";
  // the team's logo leads the line, as it does every man's row on this page (Adam 11:57 PM 12-24, "I see very few logos"); the phone's strip hides it (phone view unchanged)
  const body = `${logo(l.team, "xs nw-lg")}<b style="color:${esc(l.colour)}">${esc(l.team)}</b> ${head}${fx || head ? fx : "five set"}`;
  return `<div class="nw-row"><span class="nw-t">${TIME.format(new Date(l.at)).replace(/\s?[AP]M$/, "")}</span><div class="nw-b"><span class="nw-line">${body}<span class="nw-more" hidden></span></span></div></div>`;
}

/** A line wider than its column hides whole minutes moves (last first), then whole men, and ends "+N more" with N the number hidden; never a second line
 *  (Adam 1:12 PM 12-24) and never a name cut short (Adam 2:48 PM 12-24, idea 6). The hover carries the whole line, and a tap opens it (nw-full). */
function trimLines(list) {
  for (const b of list.querySelectorAll(".nw-b")) {
    const line = b.querySelector(".nw-line"),
      more = line.querySelector(".nw-more"),
      fx = line.querySelector(".nw-fx"),
      groups = [...line.querySelectorAll(".nw-g")],
      items = [...line.querySelectorAll(".nw-i")];
    for (const el of [...items, ...groups, fx]) if (el) el.hidden = false;
    more.hidden = true;
    more.textContent = "";
    b.title = line.textContent;
    b.classList.remove("nw-cut");
    if (!list.clientWidth || b.classList.contains("nw-full")) continue; // not on screen: measured when it is (the size observer)
    const over = () => line.getBoundingClientRect().width > b.getBoundingClientRect().width + 0.5,
      empty = (el) => [...el.querySelectorAll(".nw-i")].every((i) => i.hidden);
    let hidden = 0;
    // the minutes come after the Outs in the line, so from the end back is the order they go
    for (let i = items.length - 1; i >= 0 && over(); i--) {
      items[i].hidden = true;
      for (const el of [...groups, fx]) if (el) el.hidden = empty(el);
      more.textContent = ` +${++hidden} more`;
      more.hidden = false;
      b.classList.add("nw-cut");
    }
  }
}

/** A tap on a cut line opens it whole, the next closes it; false for a tap anywhere else, which opens or closes the column. */
function tapLine(e, box) {
  const b = e.target.closest?.(".nw-b.nw-cut, .nw-b.nw-full");
  if (!b) return false;
  if (b.classList.toggle("nw-full")) {
    box.classList.add("open");
    box.firstElementChild.setAttribute("aria-expanded", "true");
  }
  trimLines(box.lastElementChild);
  return true;
}

/** Closing the column (or the strip) puts its opened lines back to one line. */
function closed(box) {
  for (const b of box.querySelectorAll(".nw-full")) b.classList.remove("nw-full");
  box.lastElementChild.scrollTop = 0;
  trimLines(box.lastElementChild);
}

/** The phone's strip: the latest lines under one heading, a tap opens the whole list and the next closes it (phone.css). */
function phoneStrip() {
  const strip = document.createElement("div");
  strip.id = "phNews";
  strip.innerHTML = `<button type="button" class="nw-h" aria-expanded="false">News</button><div class="nw-list" aria-label="News"></div>`;
  // folded to the newest line by default; an open strip stays open at the next visit (rules repo 12-25, the phone's first man higher up)
  const KEY = "nbaboard.phNewsOpen";
  const store = globalThis.localStorage;
  if (store?.getItem(KEY) === "1") {
    strip.classList.add("open");
    strip.firstElementChild.setAttribute("aria-expanded", "true");
  }
  strip.addEventListener("click", (e) => {
    if (tapLine(e, strip)) return;
    const open = strip.classList.toggle("open");
    strip.firstElementChild.setAttribute("aria-expanded", String(open));
    store?.setItem(KEY, open ? "1" : "0");
    if (!open) closed(strip);
  });
  document.body.append(strip); // out of sight until phone.js puts it on its Players screen
  return strip;
}

/** deps: { api (the board's fetch helper), colourOf, chipOf(dk_id) → his start or bench mark now, or null, onRows(slate, rows) (each read's rows, for five-alert.js) }. Returns { setSlate(slate), refresh(), marks() }. */
export function createNewsCol({ api, colourOf, chipOf = () => null, onRows = () => {} }) {
  const $ = (id) => document.getElementById(id);
  // Full screen and Columns are the table's controls: they end the row just above it, at its right edge (Adam 2:30 PM 12-25)
  $("fbar").querySelector(".posrow").append($("fsBtn"), $("colsBtn").closest(".colsw"));
  // By mouse the positions lead the salary row: after the teams, Check's count and the NO box slid them about at every click (Adam 2:58 PM 12-27). By touch they stay with the teams.
  if (globalThis.matchMedia?.("(hover:hover) and (pointer:fine)").matches)
    $("fbar").querySelector(".fil").prepend($("tabs"));
  const col = document.createElement("div");
  col.id = "newsCol";
  col.innerHTML = `<button type="button" class="nw-h" aria-expanded="false">News</button><div class="nw-list" tabindex="0" aria-label="News"></div>`;
  $("fbar").append(col);
  // where the column has no room beside the filters (an iPad upright), it is one line that a tap opens and the next closes (ui-sweep.css); on a desktop the class changes nothing
  col.addEventListener("click", (e) => {
    if (e.target.closest?.("a,[data-dk-id]") || tapLine(e, col)) return;
    const open = col.classList.toggle("open");
    col.firstElementChild.setAttribute("aria-expanded", String(open));
    if (!open) closed(col);
  });
  const lists = [col, phoneStrip()].map((el) => el.querySelector(".nw-list"));
  let drawn = null;
  const show = (html) => {
    if (html === drawn) return; // the same lines: one he opened stays open
    drawn = html;
    for (const list of lists) {
      list.innerHTML = html;
      trimLines(list);
    }
  };
  // the column's width follows the window, the tab on show and the fonts: each change measures the lines again
  if (typeof ResizeObserver === "function") {
    const sized = new ResizeObserver((entries) => entries.forEach((e) => trimLines(e.target)));
    for (const list of lists) sized.observe(list);
  }
  document.fonts?.addEventListener?.("loadingdone", () => lists.forEach(trimLines));
  let slate = null,
    gen = 0,
    draw = null; // the lines on show, drawn again when a mark changes
  const say = (words) => {
    draw = null;
    show(`<div class="nw-mu">${esc(words)}</div>`);
  };
  async function load() {
    const name = slate,
      mine = ++gen;
    if (!name) return;
    try {
      const d = await api(`/api/slate/${encodeURIComponent(name)}/change-log`);
      if (mine !== gen) return;
      onRows(name, d.rows);
      const lines = newsLines(d.rows, colourOf);
      if (!lines.length) return say("No news yet");
      const older = d.older ? `<div class="nw-mu">Older changes are on the Log tab</div>` : "";
      draw = () => show(lines.map((l) => lineHtml(l, chipOf)).join("") + older);
      draw();
    } catch (e) {
      if (mine === gen) say(`News could not load: ${e.message}`);
    }
  }
  return {
    setSlate(name) {
      if (name === slate) return;
      slate = name;
      onRows(name, []);
      say("Loading...");
      for (const list of lists) list.scrollTop = 0;
      load();
    },
    refresh: load,
    marks: () => draw?.(),
  };
}
