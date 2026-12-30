// The News column right of the Player list's filter rows (Adam picked mock-up A, 12-24): the slate's change log as short lines, newest first (news-lines.js),
// read with the Log tab's GET at a slate load and after each new pull. It also moves Full screen and Columns to the second row, which the column's layout
// needs. The phone view has its own strip of the same lines, made here and placed by phone.js. The app and the public site alike. Read only.
import { esc, logo } from "./board-util.js?v=593ecc9f548e";
import { newsLines, shortName } from "./news-lines.js?v=593ecc9f548e";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const tone = (to) => (to === "Out" ? "nw-out" : to === "In" ? "nw-in" : "nw-oth");

// One line per item, bare: last names, status before→after, "starts" / "bench", then the minutes moves with their unit (Adam 1:12 PM 12-24: one line, quick, with units)
const ROLE_SHORT = { "to bench": "bench" };
function manHtml(m) {
  const status = m.to
    ? ` <span class="nw-mu">${esc(m.from)}→</span><b class="${tone(m.to)}">${esc(String(m.to).toUpperCase())}</b>`
    : "";
  const role = m.role ? ` <b class="nw-oth">${esc(ROLE_SHORT[m.role] ?? m.role)}</b>` : "";
  return `<span class="nw-who">${esc(shortName(m.name))}</span>${status}${role}`;
}

function lineHtml(l) {
  const ins = l.men.filter((m) => l.confirmed && !m.to),
    rest = l.men.filter((m) => !ins.includes(m));
  // each man and each minutes move is its own span, so a line too wide for the column loses whole ones, never part of a name (trimLines)
  const item = (html, sep, cls = "") => `<span class="nw-i${cls}">${sep}${html}</span>`;
  const starters = ins.length
    ? `${ins.map((m, i) => item(esc(shortName(m.name)), i ? ", " : ": ", " nw-s")).join("")}<span class="nw-st"> start</span>`
    : "";
  const five = l.confirmed ? `<span class="nw-who">five set</span>${starters}` : "";
  const men = five + rest.map((m, i) => item(manHtml(m), five || i ? ", " : "")).join("");
  const moves = l.fallout
    .slice(0, 2)
    .map(
      (f, i) =>
        `<span class="nw-m">${i ? ", " : ""}${esc(f.name)} ${f.min > 0 ? "+" : "−"}${Math.abs(f.min)} min</span>`,
    )
    .join("");
  const fx = moves ? `<span class="nw-fx"> <span class="nw-mu">→</span> ${moves}</span>` : "";
  // the team's logo leads the line, as it does every man's row on this page (Adam 11:57 PM 12-24, "I see very few logos"); the phone's strip hides it (phone view unchanged)
  const body = `${logo(l.team, "xs nw-lg")}<b style="color:${esc(l.colour)}">${esc(l.team)}</b> ${men}${fx}`;
  return `<div class="nw-row"><span class="nw-t">${TIME.format(new Date(l.at)).replace(/\s?[AP]M$/, "")}</span><div class="nw-b"><span class="nw-line">${body}<span class="nw-more" hidden></span></span></div></div>`;
}

/** A line wider than its column hides whole minutes moves (last first), then whole men, and ends "+N more" with N the number hidden; never a second line
 *  (Adam 1:12 PM 12-24) and never a name cut short (Adam 2:48 PM 12-24, idea 6). The hover carries the whole line, and a tap opens it (nw-full). */
function trimLines(list) {
  for (const b of list.querySelectorAll(".nw-b")) {
    const line = b.querySelector(".nw-line"),
      more = line.querySelector(".nw-more"),
      fx = line.querySelector(".nw-fx"),
      start = line.querySelector(".nw-st"),
      items = [...line.querySelectorAll(".nw-i, .nw-m")];
    for (const el of [...items, fx, start]) if (el) el.hidden = false;
    more.hidden = true;
    more.textContent = "";
    b.title = line.textContent;
    b.classList.remove("nw-cut");
    if (!list.clientWidth || b.classList.contains("nw-full")) continue; // not on screen: measured when it is (the size observer)
    const over = () => line.getBoundingClientRect().width > b.getBoundingClientRect().width + 0.5,
      shown = (sel) => [...line.querySelectorAll(sel)].some((el) => !el.hidden);
    let hidden = 0;
    // moves come after the men in the line, so from the end back is the order they go
    for (let i = items.length - 1; i >= 0 && over(); i--) {
      items[i].hidden = true;
      if (fx) fx.hidden = !shown(".nw-m");
      if (start) start.hidden = !shown(".nw-s"); // "start" goes with the last starter's name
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

/** deps: { api (the board's fetch helper), colourOf }. Returns { setSlate(slate), refresh() }. */
export function createNewsCol({ api, colourOf }) {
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
  const show = (html) => {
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
    gen = 0;
  const say = (words) => show(`<div class="nw-mu">${esc(words)}</div>`);
  async function load() {
    const name = slate,
      mine = ++gen;
    if (!name) return;
    try {
      const d = await api(`/api/slate/${encodeURIComponent(name)}/change-log`);
      if (mine !== gen) return;
      const lines = newsLines(d.rows, colourOf);
      if (!lines.length) return say("No news yet");
      const older = d.older ? `<div class="nw-mu">Older changes are on the Log tab</div>` : "";
      show(lines.map(lineHtml).join("") + older);
    } catch (e) {
      if (mine === gen) say(`News could not load: ${e.message}`);
    }
  }
  return {
    setSlate(name) {
      if (name === slate) return;
      slate = name;
      say("Loading...");
      for (const list of lists) list.scrollTop = 0;
      load();
    },
    refresh: load,
  };
}
