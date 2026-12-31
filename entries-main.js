// The Entries page: his DraftKings file in, a name for each entry, a lineup for each name, one file out. This file holds the page's state (E),
// asks the server (lateswap?page=entries, server/slate/entries-route.js), draws the header strip and the view under it, and opens and closes
// the page. The two panels are entries-places.js, the presses entries-acts.js, the messages entries-notes.js, the sums entries-plan.js,
// the new lineups entries-reopt.js and their presses entries-reopt-acts.js.
import { esc, replyVerdict } from "./lsw-common.js?v=8192947a615c";
import { keepFocus } from "./board-util.js?v=8192947a615c";
import { loadSavedNames, namesOf, savedLetterOf } from "./saved-panel.js?v=8192947a615c";
import { brightOf, cash, countdown, countsOf, downloadLabel, fileSign, firstView, plural } from "./entries-plan.js?v=8192947a615c";
import { contestsPanel, lineupsPanel, sideHtml } from "./entries-places.js?v=8192947a615c";
import { listView, menHtml, outLineHtml, switchHtml } from "./entries-list.js?v=8192947a615c";
import { changedView, isRolling, rollsBright, rollsView, runWords, takeOutMenHtml } from "./entries-reopt.js?v=8192947a615c";
import { landed, readReoPool, reoTyped } from "./entries-reopt-acts.js?v=8192947a615c";
import { reoMenHtml } from "./entries-reo-settings.js?v=8192947a615c";
import { oneBright, oneView, poolRowsHtml } from "./entries-one.js?v=8192947a615c";
import { freshPool } from "./entries-one-acts.js?v=8192947a615c";
import { loadRaw, logicKey, refillState } from "./settings-panel.js?v=8192947a615c";
import { noteHtml, notesAt } from "./entries-notes.js?v=8192947a615c";
import { onAct, openText } from "./entries-acts.js?v=8192947a615c";
import { patch } from "./entries-patch.js?v=8192947a615c";

const POLL_MS = 20000;
const RUN_MS = 500; // how often a roll under way is asked how far it is
const LOOKS = [
  "savedFor",
  "dismissNotes",
  "pool",
  "draftStart",
  "draftShow",
  "draftPick",
  "draftMan",
  "draftDiscard",
  "rollAll",
  "rollOne",
  "choices",
  "stopRolls",
]; // the ops that change no name and no lineup of his entries, so Undo stays
const $ = (id) => document.getElementById(id);

/**
 * The views under the strip, each (M, ui, next) -> HTML; next is the one bright thing (brightOf). E.view names the one on show and setView
 * changes it. A view is added here, with its tab in switchHtml (entries-list.js) and its presses in ACTS (entries-acts.js).
 */
const VIEWS = {
  places: (M, ui, next) =>
    `${outLineHtml(M)}<div class="en-places">${contestsPanel(M, ui, next)}${lineupsPanel(M, ui, next)}<aside class="en-side" id="enSide">${sideHtml(M, ui)}</aside></div>`,
  list: (M, ui, next) => `${outLineHtml(M)}${listView(M, ui, next)}`,
  rolls: rollsView, // with a header strip of its own
  changed: changedView,
  one: oneView, // one of the new lineups by itself, with a header strip of its own
};

const keptKey = (slate) => `nbaboard.entries.${slate}`;
/** What this browser remembers of a slate: whether a file has gone through, and the GPP entries he put in Cash himself. */
const kept = (slate) =>
  (slate && opts.tryStore?.(() => JSON.parse(localStorage.getItem(keptKey(slate)) ?? "null"))) || {};
export const keep = () =>
  opts.tryStore?.(() =>
    localStorage.setItem(keptKey(E.slate), JSON.stringify({ through: E.through, cash: [...E.kept] })),
  );

const reoKey = (slate) => `nbaboard.entries.reo.${slate}`;
/** The settings for this re-optimize a reload of this tab keeps, and the sign of those the last roll of all was made with. */
const keptReo = (slate) => {
  const was = (slate && opts.tryStore?.(() => JSON.parse(sessionStorage.getItem(reoKey(slate)) ?? "null"))) || {};
  const list = (v) => (Array.isArray(v) ? v : []);
  return { reo: { men: list(was.men), limits: list(was.limits), off: list(was.off) }, reoSigned: was.signed ?? null };
};
export const keepReo = () =>
  opts.tryStore?.(() => sessionStorage.setItem(reoKey(E.slate), JSON.stringify({ ...E.reo, signed: E.reoSigned })));

const fresh = (slate = null, was = {}) => ({
  slate,
  ...keptReo(slate), // the settings for this re-optimize (entries-reo-settings.js)
  reoOpen: false,
  reoFind: "",
  reoPool: null, // { sign, men, failed }: every man of the slate, read when the panel is first opened
  view: null, // null until there is a file: firstView then says which
  through: was.through === true, // a file of this slate has gone through
  kept: new Set(was.cash), // the GPP entries he put in Cash himself
  filter: [], // the list: the men its lineups are filtered by, with or without (entries-plan.js)
  words: null, // the list: the label, or the typed words, its lineups are filtered by
  sel: new Set(), // the list: the names selected
  anchor: null, // the list: the card clicked last, where a Shift-click's run starts
  shift: false, // Shift was held at the press
  find: "", // the list: what is typed in Find a man
  finding: false, // the list: the men to choose from are showing
  looking: null, // panel 2: the name clicked there, whose lineup shows at the side
  M: null, // the server's answer, null until there is a file
  has: null, // null: not read yet
  failed: null, // why the page could not be read at all
  chosen: "GPP #1", // the name being placed, whose lineup shows at the side until another is clicked in panel 2
  pickFrom: null, // where the names to choose from start, once he has paged them
  hover: null, // { name } or { opt }: what the pointer is on in panel 2
  change: null, // { name, lineups, men }: the open list of saved lineups
  notes: {}, // the last answer to a press, by place (entries-notes.js)
  closed: new Set(), // the standing messages he closed
  undo: null, // { pairs, drop }: what takes back the last naming
  busy: new Set(), // the presses under way, by the button's data-a and data-v
  sent: null, // what the last download held (fileSign)
  saved: [], // his saved lineups, for their names
  savedGpp: 0,
  names: {},
  offset: 0, // the server's clock less this one's
  rolling: null, // the new lineups' own state, down to done: entries-reopt.js says what each is
  queue: null,
  five: null,
  touched: new Map(),
  refused: new Map(),
  last: null,
  confirming: false,
  variance: null,
  done: null,
  one: null, // the lineup opened by itself: entries-one.js
});
let E = fresh(),
  opts = {},
  root = null,
  open = false,
  epoch = 0,
  chain = Promise.resolve(),
  waiting = 0,
  applied = 0,
  boot = null,
  drawn = "",
  pressing = false,
  dirty = false,
  timers = [];

// What the panels ask of the page besides its state.
const helpers = {
  labelOf: (id) => E.names[id] ?? `Lineup ${savedLetterOf({ id }, E.saved)}`,
  savedLike(lineup) {
    if (!lineup) return null;
    const key = [...lineup].sort().join("|");
    return E.saved.find((l) => [...(l.slots ?? [])].sort().join("|") === key)?.id ?? null;
  },
  rowOf: (id) => opts.rowOf?.(id) ?? {},
  colourOf: (team) => opts.colourOf(team),
  lockHtml: () => lockHtml(E.M),
  tryStore: (fn) => opts.tryStore(fn),
  settle: () => opts.settled(),
  rulesOf: () => refillState(opts.tryStore, E.slate),
  onPhone: () => document.body.classList.contains("phone"),
  /** The variance box: what he typed here, else his own Build setting. */
  varianceText() {
    if (E.variance != null) return E.variance;
    const raw = loadRaw(opts.tryStore, "GPP", E.slate);
    return raw.varOn === "1" ? raw.varPct : "0";
  },
};
const ui = () => Object.assign(E, helpers);

const slateName = () => $("slateSel")?.value ?? new URLSearchParams(location.search).get("slate");
const base = () => `/api/slate/${encodeURIComponent(E.slate)}`;

// ---------- asking the server ----------
/** One request for the slate on show: the answer, taken in, or null when the slate changed or a newer answer is already on the page. */
async function ask(body = null) {
  const mine = epoch;
  const j = await opts.api(
    `${base()}/lateswap${body ? "" : "?page=entries"}`,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ page: "entries", ...body }),
        }
      : undefined,
  );
  if (mine !== epoch) return null;
  const v = replyVerdict(applied, j.rev, body != null, { seen: boot, now: j.boot ?? null });
  if (!v.use) return null;
  applied = v.applied;
  boot = j.boot ?? boot;
  if (v.takeModel) take(j);
  return j;
}

function take(j) {
  E.failed = null;
  E.injected = j.injected === true;
  E.offset = (j.model?.nowMs ?? j.nowMs ?? Date.now()) - Date.now();
  E.has = j.has;
  const ran = E.M?.run?.running === true;
  E.M = j.has ? j.model : null;
  if (ran && E.M?.draft && !E.M.run?.running) setTimeout(landed, 0, E);
  if (E.view === "one" && E.M?.draft) setTimeout(freshPool, 0, E);
  if (E.reoOpen && E.M) setTimeout(readReoPool, 0, E);
}

export async function load() {
  const mine = epoch;
  try {
    await ask();
  } catch (e) {
    if (mine !== epoch) return;
    if (E.M) console.warn("The Entries page could not be read again:", e.message);
    else E.failed = e.message;
  }
  if (mine === epoch) draw();
}

/** His saved lineups' names, as the Lineups page shows them. */
async function loadSaved() {
  const mine = epoch;
  try {
    const { lineups = [] } = await opts.api(`${base()}/lineups`);
    if (mine !== epoch) return;
    E.saved = lineups;
    E.savedGpp = lineups.filter((l) => l.mode === "GPP").length;
    E.names = namesOf(
      lineups,
      loadSavedNames((fn) => fn(), E.slate),
    );
  } catch (e) {
    if (mine !== epoch) return;
    E.notes.lineups = { kind: "err", lines: [`Your saved lineups could not be read: ${e.message}`] };
  }
  draw(true);
}

/**
 * One press sent to the server, after any press before it. el: the button, which shows it is working at once. at: where its answer is said.
 * body: the op, or a function, async or not, that makes it when its turn comes (null: nothing to do). done(j) may add to what is said: { kind, lines, buttons },
 * at, another place to say it (a press that opens another view), and brief, for words his next press takes away.
 */
export function act(el, at, body, done = null) {
  const mine = epoch,
    key = el ? `${el.dataset.a}|${el.dataset.v ?? ""}|${el.dataset.n ?? ""}` : null;
  if (key && E.busy.has(key)) return chain;
  if (key) E.busy.add(key);
  showBusy();
  waiting++;
  chain = chain.then(async () => {
    try {
      if (mine !== epoch) return;
      const what = await (typeof body === "function" ? body() : body);
      if (!what) return;
      const j = await ask(what);
      if (!j) return;
      if (!j.refused && !j.ask && !LOOKS.includes(what.op)) E.undo = null; // Undo takes back the last step, and only while it is the last
      const more = done?.(j) ?? {},
        lines = [j.refused, ...(more.lines ?? []), ...(j.said ?? [])].filter(Boolean);
      delete E.notes[at];
      if (j.ask)
        E.notes[at] = {
          kind: "warn",
          lines: [j.ask.why],
          buttons: [{ a: "yes", words: "Put it in anyway" }],
          again: { at, body: { ...what, confirmOut: true, confirmMen: j.ask.men.map((m) => m.dk_id) }, done },
        };
      else if (lines.length)
        E.notes[more.at ?? at] = {
          kind: more.kind ?? (j.refused ? "warn" : "ok"),
          lines,
          buttons: more.buttons,
          brief: more.brief,
        };
    } catch (e) {
      if (mine !== epoch) return;
      E.notes[at] = {
        kind: "err",
        lines: [/^Nothing was /.test(e.message) ? e.message : `That did not go through: ${e.message}`],
      };
      await load(); // what the server has now, whether or not the press reached it
    } finally {
      waiting--;
      if (mine === epoch) {
        if (key) E.busy.delete(key);
        draw(true);
      }
    }
  });
  return chain;
}

// ---------- drawing ----------
const timeText = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const now = () => Date.now() + E.offset;

function lockHtml(M) {
  const first = !M.games.some((g) => g.started);
  return M.nextLock == null
    ? `<span class="en-lock">All games have started</span>`
    : `<span class="en-lock">${first ? "First" : "Next"} lock <b>${timeText(M.nextLock)}</b> · <span id="enLeft">${countdown(M.nextLock - now())}</span></span>`;
}

function stripHtml(M, next) {
  const c = countsOf(M);
  const missing = [
    c.noName ? `<span class="en-miss">${plural(c.noName, "entry", "entries")} with no name</span>` : "",
    c.noLineup ? `<span class="en-miss">${plural(c.noLineup, "name")} with no lineup</span>` : "",
  ].join("");
  const took = M.waiting
    ? `<div class="en-took"><b>Did DraftKings take it?</b><span>${esc(M.waiting.fileName ?? "The last file you downloaded")}</span><button class="en-btn${next === "confirm" ? " go" : " ol"}" data-a="took">It went through</button></div>`
    : "";
  return `<div class="en-strip">${switchHtml(M, E.view, next, E.done)}<button class="en-btn" data-a="file" title="${esc(M.file.name ?? "")}. Click to drop in a newer file.">DraftKings file: ${plural(c.entries, "entry", "entries")}, ${plural(c.contests, "contest")}</button><span class="en-total">Total <b>${cash(c.money)}</b></span>${missing}<button class="en-old" data-lswtab="1">Old Entries page</button><span class="en-gap"></span>${lockHtml(M)}<button class="en-btn en-dl${next === "download" ? " go" : " ol"}" data-a="download"${M.changed.entryIds.length ? "" : " disabled"}>${downloadLabel(M)}</button></div>${took}${notesAt(M, E, "top").map(noteHtml).join("")}`;
}

const emptyHtml = () =>
  E.has == null && !E.failed
    ? `<p class="en-lead">Reading your entries…</p>`
    : `${E.failed ? noteHtml({ key: "failed", kind: "err", lines: [E.failed], buttons: [{ a: "again", words: "Try again" }] }) : ""}${notesAt(
        { changed: { heldBack: [] }, notes: [] },
        E,
        "top",
      )
        .map(noteHtml)
        .join(
          "",
        )}<div class="en-drop" id="enDrop"><h2>${helpers.onPhone() ? "Your DraftKings entries file" : "Drop your DraftKings entries file here"}</h2><button class="en-btn go" data-a="file">Choose the file</button><p>It is DKEntries.csv, from the Upload Lineups page on DraftKings.</p></div><button class="en-old" data-lswtab="1">Old Entries page</button>`;

/** Marks the buttons whose press is under way. */
function showBusy() {
  for (const el of root.querySelectorAll("[data-a]"))
    el.classList.toggle("busy", E.busy.has(`${el.dataset.a}|${el.dataset.v ?? ""}|${el.dataset.n ?? ""}`));
}

/** Draws the page when what it shows changed. A press in progress is never interrupted: the draw waits for its release. */
export function draw(always = false) {
  if (!open) return;
  watchRun();
  if (pressing) {
    dirty = true;
    return;
  }
  ui(); // the filter reads the saved lineups through the helpers
  if (E.M) {
    E.view ??= firstView(E.M, E.through, E.reo);
    if (E.view === "rolls" && !E.M.draft) E.view = "list"; // discarded or confirmed, here or in another window
    if (E.view === "changed" && !E.done) E.view = "list";
    if (E.view === "one" && !E.M.draft?.names.some((d) => d.name === E.one?.name))
      E.view = E.M.draft ? "rolls" : "list";
  }
  const next = !E.M
    ? null
    : E.view === "rolls"
      ? rollsBright(E.M, E)
      : E.view === "one"
        ? oneBright(E.M, E)
        : brightOf(E.M, { ...E, sent: E.sent == null || E.sent === fileSign(E.M) });
  const html = E.M
    ? `${E.view === "rolls" || E.view === "one" ? "" : stripHtml(E.M, next)}${VIEWS[E.view](E.M, E, next)}${E.M.marksNotes.length ? `<div class="en-foot">${E.M.marksNotes.map((n) => `<div>${esc(n)}</div>`).join("")}</div>` : ""}`
    : emptyHtml();
  const bare = html.replace(/(<span[^>]* ?id="en(?:Left|Run)"[^>]*>)[^<]*/g, "$1"); // both are written in place
  if (!always && bare === drawn) return;
  drawn = bare;
  const at = new Map([...root.querySelectorAll("[data-keep]")].map((el) => [el.dataset.keep, el.scrollTop]));
  keepFocus(root, () => {
    patch(root, html);
  });
  for (const el of root.querySelectorAll("[data-keep]")) el.scrollTop = at.get(el.dataset.keep) ?? 0;
  showBusy();
}

let watching = null;
/** While lineups roll, asks how far they are and writes it in place; once they are done, reads what they made. */
function watchRun() {
  if (watching || !open || !E.M?.run?.running) return;
  const mine = epoch;
  watching = setTimeout(async () => {
    try {
      const { run } = await opts.api(`${base()}/lateswap?page=entries&progress=1`);
      if (mine === epoch && E.M?.run?.running) {
        if (run?.running) {
          E.M.run = run;
          if ($("enRun")) $("enRun").textContent = runWords(E.M, E);
        } else if (!waiting) await load();
      }
    } catch (e) {
      console.warn("How far the new lineups are could not be read:", e.message);
    }
    watching = null;
    watchRun();
  }, RUN_MS);
}

/** Opens a view, at its top. */
export function setView(view) {
  E.view = view;
  E.find = "";
  E.confirming = false;
  E.hover = null;
  E.finding = false;
  draw(true);
  window.scrollTo(0, 0);
}

/** Shows or hides the men under Find a man, without redrawing the page he is typing in. */
function drawMen(on) {
  E.finding = on;
  const el = $("enMen");
  if (!el || !E.M) return;
  el.hidden = !on;
  el.innerHTML = !on ? "" : E.view === "rolls" ? takeOutMenHtml(E.M, ui()) : menHtml(E.M, ui());
}

const drawSide = () => {
  const side = $("enSide");
  if (side && E.M) side.innerHTML = sideHtml(E.M, ui());
};
function onHover(e) {
  if (!E.M || !e.target.closest) return;
  const opt = e.target.closest("[data-opt]")?.dataset.opt,
    name = e.target.closest("[data-row]")?.dataset.row,
    next = opt != null ? { opt } : name != null ? { name } : null;
  if (JSON.stringify(next) === JSON.stringify(E.hover)) return;
  E.hover = next;
  drawSide();
}

/** His Build settings as this browser holds them, as text: the board can take them in after this page is drawn. */
const settingsNow = () =>
  opts.tryStore(() =>
    ["Cash", "GPP"]
      .flatMap((mode) => [`nbaboard.opt.${mode}.${E.slate}`, logicKey(E.slate, mode)])
      .map((key) => localStorage.getItem(key))
      .join("\n"),
  );

let boardWas = [];
/** The rows, the colours and his settings come from the board, which can be read after this page is drawn, or again: the page is drawn anew with them. */
function followBoard() {
  const board = [...(opts.board?.() ?? []), settingsNow(), helpers.onPhone()];
  if (board.every((x, i) => x === boardWas[i])) return;
  boardWas = board;
  draw();
}

function tick() {
  followBoard();
  const left = $("enLeft");
  if (!left || !E.M?.nextLock || E.injected) return;
  const ms = E.M.nextLock - now();
  left.textContent = countdown(ms);
  if (ms <= 0 && !waiting) load();
}

// ---------- opening and closing ----------
/** The page's own button is lit while it, or the old page behind it, is open; a new slate in the header starts the page again. */
function decorate() {
  const b = $("top")?.querySelector("[data-entab]");
  b?.classList.toggle("on", open || document.body.classList.contains("lsw-on"));
  const name = slateName();
  if (open && name && name === E.slate) followBoard();
  if (!open || !name || name === E.slate) return;
  epoch++;
  applied = 0;
  E = fresh(name, kept(name));
  draw(true);
  load();
  loadSaved();
}

function setOpen(on) {
  if (on === open) return;
  if (on)
    for (const [cls, id] of Object.entries({
      "console-on": "csBtn",
      "log-on": "lgBtn",
      "scenario-on": "snBtn",
      "cv-on": "cvBtn",
      "minutes-on": "mwBtn",
    }))
      if (document.body.classList.contains(cls)) $(id)?.click(); // the other tabs are not hidden by this page, so each is closed first
  open = on;
  document.body.classList.toggle("ent-on", on);
  root.hidden = !on;
  timers.forEach(clearInterval);
  timers = [];
  const slate = E.slate;
  decorate();
  if (!on) return;
  opts.onOpen?.();
  if (E.slate && E.slate === slate) {
    draw(true);
    load();
    loadSaved();
  }
  timers = [
    setInterval(() => {
      if (!waiting && E.M && !document.hidden) load();
    }, POLL_MS),
    setInterval(tick, 1000),
  ];
}

/** A file he chose or dropped. */
async function readFile(file) {
  if (!file) return;
  try {
    openText(E, await file.text(), file.name);
  } catch (e) {
    E.notes.top = { kind: "err", lines: [`The file could not be read: ${e.message}`] };
    draw(true);
  }
}

/** opts: api (the board's request), colourOf(team), rowOf(id) (a man's row on the board), board() ([what both are read from]), onOpen(), tryStore, settled() (his board's
 *  saves are in, before a roll reads his settings; resolves to a line to say, or null). */
export function mountEntries(given) {
  if (root) return;
  opts = given;
  root = document.createElement("section");
  root.id = "entries";
  root.hidden = true;
  $("console").after(root);
  const input = document.createElement("input");
  Object.assign(input, { type: "file", id: "enFile", accept: ".csv,text/csv", hidden: true });
  document.body.append(input);
  input.addEventListener("change", () => {
    const f = input.files?.[0];
    input.value = "";
    readFile(f);
  });
  root.addEventListener("click", (e) => {
    const el = e.target.closest("[data-a]");
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
    if (el.classList.contains("en-card") && e.target.closest("[data-dk-id]")) return; // a man's name opens his player card and selects nothing
    E.shift = e.shiftKey;
    if (el.dataset.a === "file") input.click();
    else onAct(el, E);
  });
  root.addEventListener("mousedown", (e) => {
    if (e.shiftKey && e.target.closest(".en-card.pick")) e.preventDefault(); // Shift-click picks a run of cards, never the page's text
  });
  root.addEventListener("focusin", (e) => {
    if (e.target.dataset.find && !E.finding) drawMen(true);
  });
  root.addEventListener("input", (e) => {
    if (e.target.dataset.variance) E.variance = e.target.value;
    if (e.target.dataset.reolim || e.target.dataset.reoadd) reoTyped(E, e.target);
    if (e.target.dataset.reoseek) {
      E.reoFind = e.target.value;
      $("enReoMen").innerHTML = reoMenHtml(ui(), E.view !== "list" && isRolling(E.M, E));
    }
    if (e.target.dataset.seek && E.one) {
      E.one.find = e.target.value;
      $("enPool").innerHTML = poolRowsHtml(E.M, ui());
    }
    if (!e.target.dataset.find) return;
    E.find = e.target.value;
    drawMen(true);
  });
  root.addEventListener("keydown", (e) => {
    if (e.target.dataset.reoseek && e.key === "Escape" && E.reoFind) {
      e.stopPropagation(); // the first press empties the search, the next closes the panel
      E.reoFind = e.target.value = "";
      $("enReoMen").innerHTML = "";
    }
    if (!e.target.dataset.find) return;
    if (e.key === "Escape") drawMen(false);
    if (e.key === "Enter") {
      const first = $("enMen")?.querySelector("[data-a]");
      if (first) e.target.blur(); // the box stays on the page: left focused it would open over the cards again
      first?.click();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!open || e.key !== "Escape" || !(E.confirming || E.reoOpen)) return;
    E.confirming = E.reoOpen = false;
    draw(true);
  });
  document.addEventListener("click", (e) => {
    if (E.reoOpen && e.target.isConnected && !e.target.closest(".en-reo")) {
      E.reoOpen = false;
      draw(true);
    }
    if (E.finding && !e.target.closest(".en-find")) drawMen(false);
  });
  root.addEventListener("mouseover", onHover);
  root.addEventListener("mouseleave", () => {
    if (E.hover) {
      E.hover = null;
      drawSide();
    }
  });
  let release = null;
  const released = () => {
    clearTimeout(release);
    if (!pressing) return;
    setTimeout(() => {
      pressing = false;
      if (dirty) {
        dirty = false;
        draw(true);
      }
    }, 0);
  };
  root.addEventListener("pointerdown", () => {
    pressing = true;
    clearTimeout(release);
    release = setTimeout(released, 3000); // a release that never comes does not hold the page
  });
  document.addEventListener("pointerup", released);
  document.addEventListener("pointercancel", released);
  for (const ev of ["dragover", "drop"])
    document.addEventListener(ev, (e) => {
      if (!open || !e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      root.classList.toggle("over", ev === "dragover");
      if (ev === "drop") readFile(e.dataTransfer.files?.[0]);
    });
  document.addEventListener("dragleave", (e) => {
    if (e.relatedTarget == null) root.classList.remove("over");
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-entab]")) setOpen(true);
    else if (open && e.target.closest("[data-view],[data-bv],[data-lswtab],#csBtn,#lsBtn,#lgBtn,#snBtn,#cvBtn,#mwBtn"))
      setOpen(false);
  });
  new MutationObserver(decorate).observe($("top"), { childList: true });
  new MutationObserver(decorate).observe(document.body, { attributes: true, attributeFilter: ["class"] }); // the old page opening or closing changes which button is lit
  if (new URLSearchParams(location.search).get("view") === "entries") setTimeout(() => setOpen(true)); // once the board's own script has run to its end: opening closes the player card, which needs all of it
}
