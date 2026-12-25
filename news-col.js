// The News column right of the Player list's filter rows (Adam picked mock-up A, 12-24): the slate's change log as short lines, newest first (news-lines.js),
// read with the Log tab's GET at a slate load and after each new pull. It also moves Full screen and Columns to the second row, which the column's layout
// needs. The phone view has its own strip of the same lines, made here and placed by phone.js. The app and the public site alike. Read only.
import { esc, logo } from "./board-util.js?v=41b61d2b30c6";
import { newsLines, shortName } from "./news-lines.js?v=41b61d2b30c6";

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
    rest = l.men.filter((m) => !ins.includes(m)).map(manHtml);
  const five = l.confirmed
    ? [
        `<span class="nw-who">five set</span>${ins.length ? `: ${ins.map((m) => esc(shortName(m.name))).join(", ")} start` : ""}`,
      ]
    : [];
  // each minutes move is its own span, so a line too wide for the column loses a whole move, never part of a name (trimLines)
  const moves = l.fallout
    .slice(0, 2)
    .map(
      (f, i) =>
        `<span class="nw-m">${i ? ", " : ""}${esc(f.name)} ${f.min > 0 ? "+" : "−"}${Math.abs(f.min)} min</span>`,
    )
    .join("");
  const fx = moves ? `<span class="nw-fx"> <span class="nw-mu">→</span> ${moves}</span>` : "";
  // the team's logo leads the line, as it does every man's row on this page (Adam 11:57 PM 12-24, "I see very few logos"); the phone's strip hides it (phone view unchanged)
  const body = `${logo(l.team, "xs nw-lg")}<b style="color:${esc(l.colour)}">${esc(l.team)}</b> ${[...five, ...rest].join(", ")}${fx}`;
  const plain = body.replace(/<[^>]+>/g, "");
  return `<div class="nw-row"><span class="nw-t">${TIME.format(new Date(l.at)).replace(/\s?[AP]M$/, "")}</span><div class="nw-b" title="${esc(plain)}">${body}</div></div>`;
}

/** A line wider than its column drops its second minutes move, then its first (the hover keeps both); still too wide, it ends in an ellipsis, never a second line (Adam 1:12 PM 12-24). A move is never cut mid-name (Adam 2:48 PM 12-24, idea 6). */
function trimLines(list) {
  if (!list.clientWidth) return; // not on screen: measured when it is (the size observer)
  for (const b of list.querySelectorAll(".nw-b")) {
    const moves = [...b.querySelectorAll(".nw-m")],
      fx = b.querySelector(".nw-fx"),
      over = () => b.scrollWidth > b.clientWidth;
    for (const el of [...moves, ...(fx ? [fx] : [])]) el.hidden = false;
    b.classList.remove("nw-wrap");
    for (let i = moves.length - 1; i >= 0 && over(); i--) {
      moves[i].hidden = true;
      if (!i) fx.hidden = true;
    }
    if (over()) b.classList.add("nw-wrap");
  }
}

/** The phone's strip: the latest lines under one heading, a tap opens the whole list and the next closes it (phone.css). */
function phoneStrip() {
  const strip = document.createElement("div");
  strip.id = "phNews";
  strip.innerHTML = `<button type="button" class="nw-h" aria-expanded="false">News</button><div class="nw-list" aria-label="News"></div>`;
  strip.addEventListener("click", () => {
    const open = strip.classList.toggle("open");
    strip.firstElementChild.setAttribute("aria-expanded", String(open));
    if (!open) strip.lastElementChild.scrollTop = 0;
  });
  document.body.append(strip); // out of sight until phone.js puts it on its Players screen
  return strip;
}

/** deps: { api (the board's fetch helper), colourOf }. Returns { setSlate(slate), refresh() }. */
export function createNewsCol({ api, colourOf }) {
  const $ = (id) => document.getElementById(id);
  $("fbar").querySelector(".fil").append($("fsBtn"), $("colsBtn").closest(".colsw"));
  const col = document.createElement("div");
  col.id = "newsCol";
  col.innerHTML = `<button type="button" class="nw-h" aria-expanded="false">News</button><div class="nw-list" tabindex="0" aria-label="News"></div>`;
  $("fbar").append(col);
  // where the column has no room beside the filters (an iPad upright), it is one line that a tap opens and the next closes (ui-sweep.css); on a desktop the class changes nothing
  col.addEventListener("click", (e) => {
    if (e.target.closest?.("a,[data-dk-id]")) return;
    const open = col.classList.toggle("open");
    col.firstElementChild.setAttribute("aria-expanded", String(open));
    if (!open) col.lastElementChild.scrollTop = 0;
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
