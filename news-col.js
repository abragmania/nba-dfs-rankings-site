// The News column right of the Player list's filter rows (Adam picked mock-up A, 12-24): the slate's change log as short lines, newest first (news-lines.js),
// read with the Log tab's GET at a slate load and after each new pull. It also moves Full screen and Columns to the second row, which the column's layout
// needs. The public site keeps its own layout for now, so there nothing here runs. Read only.
import { esc } from "./board-util.js";
import { newsLines } from "./news-lines.js";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const tone = (to) => (to === "Out" ? "nw-out" : to === "In" ? "nw-in" : "nw-oth");

function manHtml(m, confirmed) {
  const status = m.to ? ` <span class="nw-mu">${esc(m.from)} →</span> <b class="${tone(m.to)}">${esc(m.to)}</b>` : "";
  const role = m.role ? ` <b class="nw-oth">${esc(m.role)}</b>` : "";
  return confirmed && !m.to
    ? esc(m.name)
    : `<span class="nw-man"><span class="nw-who">${esc(m.name)}</span>${status}${role}</span>`;
}

function lineHtml(l) {
  const ins = l.men.filter((m) => l.confirmed && !m.to),
    rest = l.men.filter((m) => !ins.includes(m)).map((m) => manHtml(m, l.confirmed));
  const five = l.confirmed
    ? [
        `<span class="nw-who">five confirmed</span>${ins.length ? ` starts ${ins.map((m) => manHtml(m, true)).join(", ")}` : ""}`,
      ]
    : [];
  const fx = l.fallout.length
    ? ` <span class="nw-fx">${l.fallout.map((f) => `${esc(f.name)} ${f.min > 0 ? "+" : "−"}${Math.abs(f.min)}`).join(" · ")}</span>`
    : "";
  return `<div class="nw-row"><span class="nw-t">${TIME.format(new Date(l.at))}</span><div><b style="color:${esc(l.colour)}">(${esc(l.team)})</b> ${[...five, ...rest].join(" · ")}${fx}</div></div>`;
}

/** deps: { api (the board's fetch helper), colourOf }. Returns { setSlate(slate), refresh() }. */
export function createNewsCol({ api, colourOf }) {
  if (document.documentElement.classList.contains("is-site")) return { setSlate() {}, refresh: async () => {} };
  const $ = (id) => document.getElementById(id);
  $("fbar").querySelector(".fil").append($("fsBtn"), $("colsBtn").closest(".colsw"));
  const col = document.createElement("div");
  col.id = "newsCol";
  col.innerHTML = `<div class="nw-h">News</div><div class="nw-list" tabindex="0" aria-label="News"></div>`;
  $("fbar").append(col);
  const list = col.querySelector(".nw-list");
  let slate = null,
    gen = 0;
  const say = (words) => {
    list.innerHTML = `<div class="nw-mu">${esc(words)}</div>`;
  };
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
      list.innerHTML = lines.map(lineHtml).join("") + older;
    } catch (e) {
      if (mine === gen) say(`News could not load: ${e.message}`);
    }
  }
  return {
    setSlate(name) {
      if (name === slate) return;
      slate = name;
      say("Loading...");
      list.scrollTop = 0;
      load();
    },
    refresh: load,
  };
}
