// The Log tab (Adam 6:05 PM 11-21): every projection-related change on the slate, one line a player, latest change first, with a search, team chips and a By filter. Its own tab right after Scenario (board.js wires the
// button and ?view=log). It reads GET /api/slate/<slate>/change-log (server/slate/change-log.js) on show, on a slate change and after each new pull; the markup and filters are log-view.js.
// Nothing here writes. On the public site the same route answers from the baked log (site-src/static-api.js).
import { esc } from "./board-util.js?v=703722e08eb3";
import { WAIT_LINE } from "./wait-fetch.js?v=703722e08eb3";
import { barHtml, tableHtml, footHtml, footLines, playerLines, chipTeams } from "./log-view.js?v=703722e08eb3";
import { footNotes, splitLines, whyHtml } from "./foot-notes.js?v=703722e08eb3";

/** Draws the table and foot for the filters on show; the bar is drawn once per load, so the search box keeps its focus. */
function drawBody(c) {
  const all = c.data?.rows ?? [],
    lines = playerLines(all, { q: c.q, teams: c.on, by: c.by }),
    every = playerLines(all), // with no filter on: none means nothing has happened yet, which is not a filter hiding every line
    d = c.data ?? {};
  c.el.querySelector(".lg-body").innerHTML = tableHtml(lines, every[0]?.at ?? null, c.open, !every.length && !d.older);
  const [shown, ...more] = footLines({
    shown: lines.length,
    total: every.length,
    bad: d.bad ?? 0,
    repeats: d.repeats ?? 0,
    older: d.older ?? 0,
    sent: all.length,
    marks: all.filter((r) => r.kind === "start" || r.kind === "roster"),
    state: d.state,
    writeProblem: d.write_problem ?? null,
  });
  const how = more.filter((l) => /^(Logged|Highlighted):/.test(l)),
    { warn, rest } = splitLines(more.filter((l) => !how.includes(l))); // the two explanations are an "i" by the count; warnings stay; the rest is the dropdown's Notes (Adam 12-01)
  footNotes.set("Log", rest, warn);
  c.el.querySelector(".lg-foot").outerHTML = footHtml([shown, ...warn]).replace(
    "</div>",
    `${whyHtml(how.join(" "))}</div>`,
  );
  for (const b of c.el.querySelectorAll("[data-lgteam]"))
    b.classList.toggle("on", b.dataset.lgteam === "" ? !c.on.size : c.on.has(b.dataset.lgteam));
  for (const b of c.el.querySelectorAll("[data-lgby]")) b.classList.toggle("on", b.dataset.lgby === c.by);
}

function render(c) {
  if (!c.shown) return;
  if (c.err) {
    c.el.innerHTML = `<div class="lg-panel"><div class="lg-empty">The Log could not load: ${esc(c.err)} <button type="button" data-lgretry>Try again</button></div></div>`;
    return;
  }
  if (!c.data) {
    c.el.innerHTML = `<div class="lg-panel"><div class="lg-empty">Loading ${esc(c.slate ?? "")}...${c.waiting ? ` ${esc(WAIT_LINE)}` : ""}</div></div>`;
    return;
  }
  const hadFocus = document.activeElement?.id === "lgSearch";
  c.el.innerHTML = `<div class="lg-panel">${barHtml({ q: c.q, teams: chipTeams(c.teams(), c.data.rows), on: c.on, by: c.by })}<div class="lg-body"></div><div class="lg-foot"></div></div>`;
  drawBody(c);
  if (hadFocus) {
    const s = c.el.querySelector("#lgSearch");
    s.focus();
    s.setSelectionRange(s.value.length, s.value.length);
  }
}

async function load(c) {
  const slate = c.slate,
    gen = (c.gen = (c.gen ?? 0) + 1);
  // Only a first read waits for a restarting app; the wait ends when he leaves the tab or the slate, or a newer read starts
  const wait = c.data
    ? undefined
    : {
        current: () => c.shown && slate === c.slate && gen === c.gen,
        say: () => {
          c.waiting = true;
          render(c);
        },
      };
  c.waiting = false;
  try {
    const data = await c.api(`/api/slate/${encodeURIComponent(slate)}/change-log`, wait && { wait });
    if (slate !== c.slate) return;
    Object.assign(c, { data, err: null });
  } catch (e) {
    if (slate === c.slate && gen === c.gen) Object.assign(c, { err: e.message }); // a read a newer one replaced says nothing
  }
  c.waiting = false;
  render(c);
}

/** deps: { el, api (the board's fetch helper), teams () -> the slate's team codes, onToggle(open) (the board's tab bar and the others' state) }. Returns { toggle(open?), close(), isOn(), setSlate(slate), refresh() }. */
export function createLogTab({ el, api, teams = () => [], onToggle = () => {} }) {
  const c = {
    el,
    api,
    teams,
    shown: false,
    slate: null,
    data: null,
    err: null,
    q: "",
    on: new Set(),
    by: "all",
    open: new Set(),
  };
  /** Opens or shuts one player's line; the redraw keeps the keyboard on it. */
  const flip = (line) => {
    const key = line.dataset.lgline,
      focused = document.activeElement === line;
    if (!c.open.delete(key)) c.open.add(key);
    drawBody(c);
    if (focused) [...el.querySelectorAll("[data-lgline]")].find((r) => r.dataset.lgline === key)?.focus();
  };
  el.addEventListener("keydown", (e) => {
    if ((e.key !== "Enter" && e.key !== " ") || !e.target.matches?.("[data-lgline]")) return; // the name in it opens his card
    e.preventDefault();
    flip(e.target);
  });
  el.addEventListener("input", (e) => {
    if (e.target.id === "lgSearch") {
      c.q = e.target.value;
      drawBody(c);
    }
  });
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-lgretry]")) {
      c.err = null;
      render(c);
      load(c);
      return;
    }
    const line = e.target.closest("[data-lgline]");
    if (line) {
      if (!e.target.closest("[data-dk-id]")) flip(line);
      return;
    }
    const t = e.target.closest("[data-lgteam],[data-lgby]");
    if (!t) return;
    if (t.dataset.lgby) c.by = t.dataset.lgby;
    else if (t.dataset.lgteam === "") c.on.clear();
    else if (c.on.has(t.dataset.lgteam)) c.on.delete(t.dataset.lgteam);
    else c.on.add(t.dataset.lgteam);
    drawBody(c);
  });
  const setOpen = (open) => {
    if (open === c.shown) return;
    c.shown = open;
    el.hidden = !open;
    document.body.classList.toggle("log-on", open);
    const q = new URLSearchParams(location.search);
    if (open) q.set("view", "log");
    else if (q.get("view") === "log") q.delete("view");
    history.replaceState(null, "", `?${q}`);
    onToggle(open);
    if (open) {
      if (!c.data) c.err = null; // an error from an earlier visit is not shown while this one reads
      render(c);
      load(c);
    }
  };
  return {
    toggle: (open = !c.shown) => setOpen(open),
    close: () => setOpen(false),
    isOn: () => c.shown,
    setSlate(slate) {
      if (slate === c.slate) return;
      Object.assign(c, { slate, data: null, err: null });
      c.on.clear();
      c.open.clear();
      if (c.shown) {
        render(c);
        load(c);
      }
    },
    refresh: () => (c.shown ? load(c) : Promise.resolve()),
  };
}
