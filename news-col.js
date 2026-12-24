// The News column right of the Player list's filter rows (Adam picked mock-up A, 12-24): the slate's change log as short lines, newest first (news-lines.js),
// read with the Log tab's GET at a slate load and after each new pull. It also moves Full screen and Columns to the second row, which the column's layout
// needs. The phone view has its own strip of the same lines, made here and placed by phone.js. The app and the public site alike. Read only.
import { esc } from "./board-util.js";
import { newsLines, shortName } from "./news-lines.js";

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
  const fx = l.fallout.length
    ? ` <span class="nw-mu">→</span> <span class="nw-fx">${l.fallout
        .slice(0, 2)
        .map((f) => `${esc(f.name)} ${f.min > 0 ? "+" : "−"}${Math.abs(f.min)} min`)
        .join(", ")}</span>`
    : "";
  const body = `<b style="color:${esc(l.colour)}">(${esc(l.team)})</b> ${[...five, ...rest].join(", ")}${fx}`;
  const plain = body.replace(/<[^>]+>/g, "");
  return `<div class="nw-row"><span class="nw-t">${TIME.format(new Date(l.at))}</span><div class="nw-b" title="${esc(plain)}">${body}</div></div>`;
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
  col.innerHTML = `<div class="nw-h">News</div><div class="nw-list" tabindex="0" aria-label="News"></div>`;
  $("fbar").append(col);
  const lists = [col, phoneStrip()].map((el) => el.querySelector(".nw-list"));
  const show = (html) => {
    for (const list of lists) list.innerHTML = html;
  };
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
