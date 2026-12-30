// The Late swap screen (entries late swap): a top-level tab beside the others. This file mounts it, holds its state, talks to the server's
// /lateswap route and draws the always-visible top bar; the five screens are lsw-upload/maps/all/spot/export.js. Nothing is decided
// here: every action is a request to the engine through the route, and the screen draws what comes back. The server reads the slate fresh on
// every request, so a refreshed board shows here on the next one (the screen asks again every 20 seconds while it is open). A reply that
// belongs to another slate, or is older than one already drawn, is thrown away.
import { esc, money, outcomeLine, replyVerdict, tidyReasons, nameOpen, marksFootHtml } from "./lsw-common.js?v=39d04319b672";
import { uploadHtml } from "./lsw-upload.js?v=39d04319b672";
import { allHtml } from "./lsw-all.js?v=39d04319b672";
import { spotHtml } from "./lsw-spot.js?v=39d04319b672";
import { lineupName, entrySpotOptions, lineupOptions, entriesHtml, lineupsHtml, tabStatus } from "./lsw-maps.js?v=39d04319b672";
import { exportHtml } from "./lsw-export.js?v=39d04319b672";
import { gamesHtml } from "./lsw-games.js?v=39d04319b672";
import { byLineupHtml, lateNoLine } from "./lsw-lineups.js?v=39d04319b672";
import { datedStamp, slateRefMs, topStamps, tipMs, keepFocus } from "./board-util.js?v=39d04319b672";
import { figureAsOf } from "./card.js?v=39d04319b672";
import { showActive } from "./lineups-panel.js?v=39d04319b672";
import { refillState } from "./settings-panel.js?v=39d04319b672";
import { LATE } from "./no-picks.js?v=39d04319b672";
import { guardedAct } from "./lsw-export-guard.js?v=39d04319b672";
import { onClick, onChange, onInput } from "./lsw-events.js?v=39d04319b672";
import { readFile, loadSaved } from "./lsw-upload-flow.js?v=39d04319b672";
export {
  askSpot,
  doExport,
  beforeMap,
  afterUpload,
  loadSaved,
  scopeOf,
  manName,
  mapAction,
  fillSpots,
  undoFillSpots,
  askGo,
} from "./lsw-upload-flow.js?v=39d04319b672";

const POLL_MS = 20000;
export const $ = (id) => document.getElementById(id);
export const fresh = () => ({
  slate: null,
  loaded: false,
  has: false,
  M: null,
  uploads: [],
  screen: "upload",
  spot: null,
  sel: new Set(),
  newIds: new Set(),
  moved: new Set(),
  bulkSpot: null,
  allUnSpot: null,
  assignFor: null,
  saved: [],
  savedErr: null,
  filter: "All",
  blunt: { man: "", scope: "holding", spot: "", backup: "" },
  backupText: "",
  outcomes: [],
  msg: null,
  busy: false,
  swapSlot: null,
  swapSort: "proj",
  exportPick: new Set(),
  upMsg: null,
  upName: null,
  boardMs: null,
  boardLabel: null,
  clockOffset: 0,
  injected: false,
  lastMs: null,
  lastFile: null,
  banner: null,
  ask: null,
  exportAsk: null,
  dirty: false,
});
export let L = fresh();
export let root = null,
  fileInput = null,
  open = false,
  poll = null,
  tick = null,
  noApi = null;
const REFILLS = ["remove", "options", "reoptimize"]; // the actions that read the late swap NO list (lateswap-route.js); a picked option does not
export let epoch = 0,
  appliedRev = 0,
  appliedBoot = null; // epoch changes with the slate; appliedRev is the newest server revision drawn, appliedBoot the server start it counted in

const slateName = () => $("slateSel")?.value ?? new URLSearchParams(location.search).get("slate");
const fmtClock = (ms) =>
  `${new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET`;
const url = (slate) => `/api/slate/${encodeURIComponent(slate)}/lateswap`;
/** Only a box being typed in holds a redraw back (a menu is let go of as soon as it is used), and so does a press in progress: a redraw between
 *  the press and the release would take the button out from under the click. */
const focusedInput = () => {
  const a = document.activeElement;
  return Boolean(a && root?.contains(a) && a.tagName === "INPUT") || L.pressing === true;
};

/** Sends one request for the slate on show. Returns the reply, or { stale: true, discarded: true } when the slate changed or a newer reply is drawn. */
export async function request(body) {
  const slate = L.slate,
    mine = epoch,
    t = performance.now();
  const r = await fetch(
    url(slate),
    body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined,
  );
  const j = await r.json().catch(() => ({}));
  j.roundTrip = Math.round(performance.now() - t);
  if (mine !== epoch) return { discarded: true }; // the slate changed while this was away: its answer, a failure too, is no business of the slate on show now
  if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
  if (j.has === false && j.slate && j.slate !== L.slate) return { discarded: true };
  // The server numbers its answers in the order it made them. A read older than one already drawn is dropped; an action's answer never is
  // (a poll that lands during an action must not swallow the action's own result, which is what put no message on screen once).
  const v = replyVerdict(appliedRev, j.rev, body != null, { seen: appliedBoot, now: j.boot ?? null });
  if (!v.use) return { discarded: true };
  appliedRev = v.applied;
  if (j.boot != null) appliedBoot = j.boot;
  if (!v.takeModel) j.olderModel = true;
  return j;
}

export function take(j) {
  L.lastMs = { server: j.ms, trip: j.roundTrip };
  if (j.has === false) {
    L.has = false;
    L.M = null;
    L.uploads = j.uploads ?? [];
    if (j.nowMs) L.clockOffset = j.nowMs - Date.now();
    L.loaded = true;
    return;
  }
  if (!j.model) return;
  L.has = true;
  L.M = j.model;
  L.uploads = j.model.file.uploads ?? [];
  L.loaded = true;
  L.injected = j.injected === true;
  L.clockOffset = j.model.nowMs - Date.now();
  if (!L.blunt.spot || !j.model.spots.some((s) => s.name === L.blunt.spot)) L.blunt.spot = j.model.spots[0]?.name ?? "";
  if (L.spot && !j.model.spots.some((s) => s.name === L.spot)) L.spot = null;
}

/** The board's own settings and Min %/Max % for a re-optimize, from the browser storage the optimizer panel uses (settings-panel.js); {} when storage cannot be read, which the server names. */
export function boardState() {
  const tryStore = (fn) => {
    try {
      return fn();
    } catch (e) {
      console.warn("Browser storage unreadable:", e.message);
      return null;
    }
  }; // as the panel's: an unreadable entry falls back to the defaults
  try {
    return refillState(tryStore, L.slate);
  } catch (e) {
    console.warn("The board's optimizer settings are unreadable here:", e.message);
    return {};
  }
}

/** A poll or a reload: the model is always taken in; only the redraw waits while a box or menu has the keyboard. */
export async function load(quiet = false) {
  if (!L.slate) return;
  const mine = epoch;
  try {
    const j = await request();
    if (j.discarded) return;
    take(j);
    if (!quiet) L.msg = null;
  } catch (e) {
    if (mine !== epoch) return;
    L.msg = { kind: "err", text: e.message };
  }
  if (quiet && focusedInput()) {
    L.dirty = true;
    return;
  }
  render();
}

/** The one sentence over an action's answer, built from what the engine said spot by spot. */
function titleOf(label, outcomes) {
  const n = (s) => outcomes.filter((o) => o.status === s).length;
  const parts = [`${n("changed")} changed`, `${n("unchanged")} already right`, `${n("flagged")} left as they were`];
  if (n("confirm")) parts.push(`${n("confirm")} waiting for your go-ahead`);
  return `${label}: ${parts.join(", ")}`;
}

/** One action, through the after-export ask (lsw-export-guard.js, review F1 11-19). */
export function act(body, opts) {
  return guardedAct(actOnce, L, body, opts);
}

/** One action: sends it, draws what comes back, and reports how long it took. A refusal in words (j.refused) shows on every screen. */
async function actOnce(body, { label = null } = {}) {
  if (L.busy) return null;
  const mine = epoch;
  L.busy = true;
  render();
  try {
    const refill = Boolean(noApi) && REFILLS.includes(body?.op),
      unchecked = refill ? await noApi.settled({ check: true }) : null; // a re-fill reads the saved late swap NO list: a NO click still on its way lands first; on the board, his typed minutes and the console's send too, or it refuses (board.js allSettled)
    const now = refill && "settings" in body && mine === epoch ? { ...body, ...boardState() } : body; // the wait may have brought newer settings from another computer (landmine 5, 12-15)
    const j = await request(now);
    if (mine !== epoch) return null; // another slate is on show now: nothing here is its business, and its busy flag is not ours to touch
    if (j.discarded) {
      L.busy = false;
      render();
      return null;
    }
    if (!j.olderModel) take(j); // a model older than the one already drawn is not drawn again, but what the action said still is
    L.outcomes = j.outcomes ?? [];
    L.busy = false;
    L.ask =
      j.confirms?.length && body.op !== "syncConfirm" ? { body, confirms: j.confirms, armedAt: Date.now() } : null;
    if (L.ask) setTimeout(render, 520); // the go-ahead button wakes up half a second later, so a double click cannot reach it
    L.msg = j.refused ? { kind: "err", text: tidyReasons(j.refused) } : null;
    const lines = (j.overMax ?? []).map(
      (m) =>
        `${m.name} is in ${m.entries} ${m.mode === "Cash" ? "Cash " : ""}entries, past his Max of ${m.most}: ${m.spots.join(", ")}.`,
    );
    if (unchecked && !j.refused) {
      // the app's settings could not be checked (money review 12-15, fault 1): said over what the action did, and with the options it found
      lines.unshift(unchecked);
      if (j.options) j.options = { ...j.options, notes: [unchecked, ...(j.options.notes ?? [])] };
    }
    if (lateNoLine(j.lateNo)) lines.push(lateNoLine(j.lateNo)); // what the late swap NO list did in this re-fill, in one line (G62)
    L.banner =
      label && (L.outcomes.length || lines.length)
        ? { title: titleOf(label, L.outcomes), lines, outcomes: L.outcomes }
        : null;
    render();
    return j;
  } catch (e) {
    if (mine !== epoch) return null;
    L.busy = false;
    L.msg = { kind: "err", text: e.message };
    render();
    return null;
  }
}

// ---------- the top bar ----------
function barHtml() {
  const M = L.M;
  if (!M) return "";
  const nAssigned = M.entries.filter((e) => !e.noSpot).length;
  const chg = M.exports.changed;
  const nSpotsChanged = M.spots.filter((s) => s.changed).length;
  const nHeld = M.exports.all.heldBack.length; // changed or not: every row the full export leaves out
  const board = datedStamp(M.boardStamp, L.slate);
  const st = tabStatus(M),
    cur = L.screen === "entries" ? "entries" : L.screen === "lineups" ? "lineups" : L.screen === "upload" ? "" : "swap";
  const tab = (k, n, title, to) =>
    `<button class="tab3${cur === k ? " on" : ""}${st[k].bad ? " bad" : ""}" data-lsw="go" data-s="${to}"><b>${n}</b><span class="tt">${title}</span><small>${esc(st[k].text)}</small></button>`;
  return `<nav class="tabs3">${tab("entries", 1, "Entries → Spots", "entries")}${tab("lineups", 2, "Spots → Lineups", "lineups")}${tab("swap", 3, "Swap &amp; export", "all")}</nav>
<div class="bar" id="lswBar"><div class="barl"><div class="barr">
<div class="bst"><small>CLOCK</small><b id="lswClock" class="am">${fmtClock(Date.now() + L.clockOffset)}</b>${L.injected ? '<i class="tc" title="This copy runs on a fixed test clock">TEST CLOCK</i>' : ""}</div>
<div class="bst"><small>BOARD AS OF</small><b>${esc(board ?? "no board or salary time")}</b></div>
<div class="bst"><small>TIPPED</small><b>${M.clock.tipped}</b> <span>games</span></div><div class="bst"><small>LEFT</small><b class="gr">${M.clock.left}</b> <span>games</span></div>
<div class="bst"><small>ENTRIES</small><b>${M.entries.length}</b> <span>${nAssigned} in ${M.spots.length} spots</span></div>
<div class="bst"><small>CHANGED</small><b class="${chg.changed.length ? "pk" : ""}">${nSpotsChanged ? `${nSpotsChanged} spot${nSpotsChanged === 1 ? "" : "s"}` : "0"}</b> <span>${chg.changed.length} ${chg.changed.length === 1 ? "entry" : "entries"}${nHeld ? `, ${nHeld} left out` : ""}</span></div></div>
<div class="gms"><span class="gl">TIPS, ET</span>${gamesHtml(M)}</div></div>
<div class="barx"><button class="ol" data-lsw="chooseFile" title="Drop a fresh DraftKings file anywhere on this screen, or choose one here">New DK file</button><button class="ol" data-lsw="go" data-s="upload" title="Recent uploads and the last file">Files</button><button class="go" data-lsw="exportChanged"${chg.written ? "" : ' disabled title="Nothing is changed from the file you uploaded yet, so there is nothing to export"'}>Export changed entries only (${chg.written})</button><button class="go ol2" data-lsw="exportAll"${M.exports.all.written ? "" : ' disabled title="No entry has a spot with a lineup yet, so there is nothing to export"'}>Export all assigned entries (${M.exports.all.written})</button></div></div>`;
}

export const idsOfAlert = (c) => [...(c.alert?.men ?? []).map((m) => m.dk_id), ...(c.back ?? []).map((m) => m.dk_id)];

/** A saved lineup by the name the Lineups tab shows it under (Lineup A, B, C), else by its id. */
const savedNameOf = (id) => {
  const l = (L.saved ?? []).find((x) => String(x.id) === String(id));
  return l ? lineupName(l, L) : `saved lineup ${id}`;
};

/** A note's words: its first line shows, and any further lines open under it on a click or tap. */
export function noteHtml(note) {
  const [first, ...more] = String(note).split("\n");
  if (!more.length) return esc(first);
  return `<details class="lsnote"><summary>${esc(first)}</summary>${more.map((n) => `<div>${esc(n)}</div>`).join("")}</details>`;
}

function bannerHtml() {
  const parts = [];
  if (L.msg)
    parts.push(`<div class="msg ${L.msg.kind}">${esc(L.msg.text)}<button data-lsw="dismissMsg">✕</button></div>`);
  const M = L.M;
  const notes = M?.syncNotes ?? [];
  if (notes.length > 3) {
    // Assign in order can give 150 spots a lineup at once: one summary line, the notes behind it, one Dismiss
    const held = notes.filter((n) => /now holds saved lineup/.test(n)).length;
    const words =
      held === notes.length
        ? `${notes.length} spots now hold lineups from the Lineups tab`
        : `${notes.length} notes about the Lineups tab (${held} spots now hold lineups from it)`;
    parts.push(
      `<div class="msg warn"><details><summary>${esc(words)}. Show the notes</summary>${notes.map((n) => `<div>${noteHtml(n)}</div>`).join("")}</details><button data-lsw="dismissNotes">Dismiss</button></div>`,
    );
  } else {
    for (const n of notes) parts.push(`<div class="msg warn">${noteHtml(n)}</div>`);
    if (notes.length)
      parts.push(
        '<div class="msg warn"><button data-lsw="dismissNotes">Dismiss these notes about the Lineups tab</button></div>',
      );
  }
  const taken = (M?.pendingSpots ?? []).filter((p) => p.takenBack),
    many = taken.length > 1; // Delete all on the Lineups tab takes every spot's lineup back at once: one answer for all of them
  const takenHtml = (p) =>
    `<b>${esc(p.spot)}:</b> the Lineups tab took this lineup back, but ${esc(p.spot)} still holds ${esc(p.holds.map((h) => h.name).join(", "))}. Its entries stay out of the upload file until you answer. ${p.canReset ? `<button class="go red2" data-lsw="resetSpot" data-spot="${esc(p.spot)}">Reset to upload</button> ` : ""}<button class="ol" data-lsw="keepTaken" data-spot="${esc(p.spot)}">Keep it</button>`;
  if (many) {
    const n = taken.filter((p) => p.canReset).length;
    parts.push(
      `<div class="alert"><b>${taken.length} spots:</b> the Lineups tab took their lineups back, and the spots still hold them. Their entries stay out of the upload file until you answer. <button class="go red2" data-lsw="keepAllTaken">Keep all ${taken.length}</button> ${n ? `<button class="ol" data-lsw="resetAllTaken">Reset ${n === taken.length ? "all" : "these"} ${n} to upload</button>` : ""}<details><summary>Answer them one by one</summary>${taken.map((p) => `<div>${takenHtml(p)}</div>`).join("")}</details></div>`,
    );
  }
  for (const p of M?.pendingSpots ?? []) {
    if (p.takenBack) {
      if (!many) parts.push(`<div class="alert">${takenHtml(p)}</div>`);
      continue;
    }
    const why = [
      p.alert?.text,
      p.back?.length ? `It holds ${p.back.map((b) => b.name).join(", ")}, taken out of ${p.spot} earlier.` : "",
      p.afterExport ? "You exported after the entries file, so it waits for your go-ahead." : "",
      p.held ? "It waited for your go-ahead before and still does, so it is never applied behind your back." : "",
    ]
      .filter(Boolean)
      .join(" ");
    if (p.incomplete) {
      parts.push(
        `<div class="alert"><b>${esc(p.spot)}:</b> the Lineups tab gave it ${esc(savedNameOf(p.lineupId))}, which does not hold 8 men, so it cannot be used. Pick another on the Lineups tab.</div>`,
      );
      continue;
    }
    parts.push(
      `<div class="alert"><b>${esc(p.spot)}:</b> the Lineups tab gave it ${esc(savedNameOf(p.lineupId))}, which is not applied yet. ${esc(why)} <button class="go red2" data-lsw="syncGo" data-spot="${esc(p.spot)}">Use anyway</button></div>`,
    );
  }
  // Reset all's questions, one for each spot, for as long as the spot still asks.
  for (const q of L.askMany ?? []) {
    if (!taken.some((p) => p.spot === q.body.spot)) continue;
    parts.push(
      `<div class="alert"><b>${esc(q.body.spot)}:</b> ${esc(q.confirm.alert?.text ?? "")} <button class="go red2" data-lsw="askOne" data-spot="${esc(q.body.spot)}">Use anyway</button></div>`,
    );
  }
  if (L.ask && L.ask.body.op !== "setLineup") {
    const armed = Date.now() - L.ask.armedAt >= 500;
    parts.push(
      `<div class="alert">${L.ask.confirms.map((c) => `<div><b>${esc(c.spot)}:</b> ${esc(c.alert?.text ?? "")}</div>`).join("")}<button class="go red2" data-lsw="askGo"${armed ? "" : " disabled"}>Use anyway</button> <button class="ol" data-lsw="askCancel">Cancel</button></div>`,
    );
  }
  if (L.exportAsk) {
    const bad = M.spots.filter((s) => s.alert);
    const armedX = Date.now() - L.exportAsk.armedAt >= 500;
    parts.push(
      `<div class="outban"><b>Before you download:</b> ${bad.map((s) => `${esc(s.name)} holds ${s.alert.men.map((m) => `${nameOpen(m.name, m.dk_id, "b")} (${esc(m.why)})`).join(", ")}`).join("; ")}. <button class="go red2" data-lsw="exportGo"${armedX ? "" : " disabled"}>Download anyway</button> <button class="ol" data-lsw="exportCancel">Cancel</button></div>`,
    );
  }
  if (L.banner)
    parts.push(
      `<div class="result"><div class="rh"><b>${esc(L.banner.title)}</b>${L.banner.summary ? `<span class="sum">${esc(L.banner.summary)}</span>` : ""}<button data-lsw="dismissBanner">✕</button></div><ul>${(L.banner.lines ?? []).map((l) => `<li>${esc(l)}</li>`).join("")}${L.banner.outcomes.map(outcomeLine).join("")}</ul></div>`,
    );
  return parts.join("");
}

// The spot buttons (lsw.css .spotbtns, .spp) scroll inside their own box: a redraw keeps where each was; a new screen starts with its
// active button in view.
const HELD_BOXES = ".spotbtns,.spp";

/** A spot menu drawn with only what it holds (lsw-maps.js) takes its whole list when it is first focused or pressed. */
function fillChoices(e) {
  const sel = e.target?.closest?.("select[data-lazy]");
  if (!sel || !L.M) return;
  const kind = sel.dataset.lazy;
  delete sel.dataset.lazy;
  if (kind === "entry") {
    const row = L.M.entries.find((x) => x.entryId === sel.dataset.id);
    if (row) sel.innerHTML = entrySpotOptions(L.M, row);
  } else {
    const sp = L.M.spots.find((x) => x.name === sel.dataset.spot);
    if (sp) sel.innerHTML = lineupOptions(sp, L.M, L);
  }
}
let drawnScreen = null;

export function render() {
  if (!root || !open) return;
  L.dirty = false;
  L.no = noApi ? { ids: noApi.ids(LATE), error: noApi.error(LATE) } : null; // the late swap NO list the cards draw (lsw-lineups.js)
  L.drawnNotes = [...(L.M?.syncNotes ?? [])];
  L.drawnFp = L.M?.fp ?? null; // what the page is about to show: an export names this fingerprint, not a newer model that was never drawn
  if (L.M && L.sel.size) {
    const ids = new Set(L.M.entries.map((e) => e.entryId));
    L.sel = new Set([...L.sel].filter((id) => ids.has(id)));
  } // a selection survives a refresh, minus rows no longer in the file
  const body = !L.loaded
    ? '<div class="rs">Loading…</div>'
    : L.screen === "upload" || !L.has
      ? uploadHtml({ ...L, uploads: L.uploads, boardAge: boardAgeNow() })
      : L.screen === "entries"
        ? entriesHtml(L.M, L)
        : L.screen === "lineups"
          ? lineupsHtml(L.M, L)
          : L.screen === "spot"
            ? spotHtml(L.M, L)
            : L.screen === "export"
              ? exportHtml(L.M, L)
              : L.screen === "allOld"
                ? allHtml(L.M, L)
                : byLineupHtml(L.M, L); // step 3 is by lineup (Adam 6:17 PM 11-18)
  const y = window.scrollY;
  const sub =
    L.has && ["all", "spot", "export"].includes(L.screen)
      ? `<div class="subtabs"><button class="${L.screen === "export" ? "" : "on"}" data-lsw="go" data-s="all">Swap</button><button class="${L.screen === "export" ? "on" : ""}" data-lsw="go" data-s="export">Export</button></div>`
      : "";
  const kept = drawnScreen === L.screen ? [...root.querySelectorAll(HELD_BOXES)].map((b) => b.scrollTop) : null;
  const openNotes = [...root.querySelectorAll("details.lsnote[open] summary")].map((s) => s.textContent);
  keepFocus(root, () => {
    root.innerHTML = `${barHtml()}<div class="body${L.busy ? " busy" : ""}">${bannerHtml()}${sub}${body}${L.loaded && L.has ? marksFootHtml(L.M) : ""}</div>`;
  }); // the foot: a mode whose thumbs and stars could not be read (G62, G64)
  root.querySelectorAll("details.lsnote").forEach((d) => {
    d.open = openNotes.includes(d.querySelector("summary").textContent); // a redraw leaves an opened note open
  });
  root.querySelectorAll(HELD_BOXES).forEach((b, i) => {
    if (!kept) showActive(b);
    else if (kept[i]) b.scrollTop = kept[i];
  });
  drawnScreen = L.screen;
  window.scrollTo(0, y);
}

/** Where a slate lands: the first tab with something empty, else the swap tab. */
export function landing(M) {
  if (M.entries.some((e) => e.noSpot)) return "entries";
  if (M.spots.some((s) => s.blank)) return "lineups";
  return "all";
}

// ---------- tab and visibility ----------
function decorate() {
  const top = $("top");
  if (!top) return;
  let v = top.querySelector(".vtabs");
  if (!v) {
    v = document.createElement("span");
    v.className = "vtabs own";
    v.innerHTML = '<button data-lsw-list="1">Player list</button>';
    top.append(v);
  }
  let b = top.querySelector("[data-lswtab]");
  if (!b) {
    const w = document.createElement("span");
    w.className = "lswnav";
    b = document.createElement("button");
    b.dataset.lswtab = "1";
    b.textContent = "Entries";
    w.append(b);
    v.after(w);
  } // its own framed button beside the tabs (lineups.css .lswnav)
  b.classList.toggle("on", open);
  if (!open && v.classList.contains("own")) v.querySelector("[data-lsw-list]")?.classList.add("on");
  const name = slateName();
  if (name && name !== L.slate) {
    epoch++;
    L = { ...fresh(), slate: name, screen: "upload" };
    if (open) {
      render();
      readSlate();
    }
  }
}

/** The open screen's reads for L.slate. With no slate known yet (?view=lateswap opened directly: the slate list is still on its way) nothing is asked; decorate calls again when the board names it. */
function readSlate() {
  if (!L.slate) return;
  load().then(() => {
    if (L.has && L.screen === "upload" && L.firstOpen !== true) {
      L.firstOpen = true;
      L.screen = landing(L.M);
      render();
    }
  });
  loadSaved().then(render); // the saved lineups are there when the Lineups tab is opened
  boardAge();
}

function setOpen(on) {
  if (on === open) return;
  if (on && document.body.classList.contains("console-on")) $("csBtn")?.click(); // the console is another view of the page: close it first
  if (on && document.body.classList.contains("log-on")) $("lgBtn")?.click(); // and the Log, Scenario and Constellation tabs, which this screen does not hide
  if (on && document.body.classList.contains("scenario-on")) $("snBtn")?.click();
  if (on && document.body.classList.contains("cv-on")) $("cvBtn")?.click();
  if (on && document.body.classList.contains("minutes-on")) $("mwBtn")?.click();
  open = on;
  document.body.classList.toggle("lsw-on", on);
  root.hidden = !on;
  const before = L;
  decorate();
  clearInterval(poll);
  clearInterval(tick);
  if (!on) return;
  if (L === before) {
    // decorate found no new slate; where it did, it has already drawn and read it
    L.slate = slateName();
    L.loaded = false;
    render();
    readSlate();
  }
  poll = setInterval(() => {
    if (!L.busy && L.has) {
      load(true);
      boardAge();
    }
  }, POLL_MS); // always fetch; only the redraw waits for a free keyboard
  tick = setInterval(() => {
    const c = $("lswClock");
    if (c && !L.injected) c.textContent = fmtClock(Date.now() + L.clockOffset);
  }, 1000);
}

async function boardAge() {
  if (!L.slate) return;
  const mine = epoch;
  try {
    const s = await (await fetch(`/api/slate/${encodeURIComponent(L.slate)}`)).json();
    if (mine !== epoch) return;
    const stamp = figureAsOf(s) ?? topStamps(s).board,
      ms = tipMs(stamp, slateRefMs(L.slate) ?? Date.now());
    L.boardMissing = ms == null;
    L.boardMs = ms;
    L.boardLabel = datedStamp(stamp, L.slate);
    if (!focusedInput()) render();
  } catch (e) {
    console.warn("Board age unavailable:", e.message);
  }
}

/** The board's age at the clock the screen runs on (the server's now, injected or real), worked out at draw time. The slate and the
 *  server's clock arrive in either order, so the age is never fixed before both are known. */
function boardAgeNow() {
  if (L.boardMs == null || !L.loaded) return null;
  return { label: L.boardLabel, minutes: Math.max(0, Math.round((Date.now() + L.clockOffset - L.boardMs) / 60000)) };
}

/** The page's NO lists changed (board.js): the cards redraw when the screen is open, after a box being typed in lets go. */
export function lateSwapNoChanged() {
  if (!open) return;
  if (focusedInput()) {
    L.dirty = true;
    return;
  }
  render();
}

/** opts.noPicks: the page's NO lists (no-picks.js), shared with the Player list so both show and save the one late swap list. */
export function mountLateSwap(opts = {}) {
  noApi = opts.noPicks ?? null;
  if (root) return;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "lsw.css?v=39d04319b672";
  document.head.append(css);
  root = document.createElement("section");
  root.id = "lsw";
  root.hidden = true;
  const after = document.querySelector("#console");
  if (after) after.after(root);
  else document.body.append(root);
  // One file box for the page's life, outside the screen the polls redraw: a chosen file cannot be lost to a redraw, and the first click works.
  fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.id = "lswFile";
  fileInput.accept = ".csv,text/csv";
  fileInput.hidden = true;
  document.body.append(fileInput);
  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    fileInput.value = "";
    readFile(f);
  });
  root.addEventListener("click", onClick);
  root.addEventListener("change", onChange);
  root.addEventListener("input", onInput);
  // The boxes are role=checkbox spans with a tab stop: Space and Enter press them like a click (Shift+Space selects a range).
  root.addEventListener("keydown", (e) => {
    const box = e.target.closest?.("[role=checkbox][data-lsw]");
    if (box && (e.key === " " || e.key === "Enter")) {
      e.preventDefault();
      onClick({ target: box, shiftKey: e.shiftKey });
    }
  });
  root.addEventListener("pointerdown", fillChoices, true);
  root.addEventListener("focusin", fillChoices);
  root.addEventListener("focusout", () =>
    setTimeout(() => {
      if (L.dirty && !focusedInput()) render();
    }, 0),
  ); // a redraw that waited for the keyboard happens now
  // A press holds redraws back until its click is done, so a poll cannot take a button away between the press and the release.
  // A press on a menu is not counted (its native popup can take the release, and a menu acts on change, not on click), and any other press
  // lets go by itself after 3 seconds, so a release that never arrives cannot hold redraws back for good.
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest?.("select")) return;
    L.pressing = true;
    clearTimeout(L.pressTimer);
    L.pressTimer = setTimeout(() => {
      if (L.pressing) {
        L.pressing = false;
        if (L.dirty && !focusedInput()) render();
      }
    }, 3000);
  });
  const released = () => {
    if (!L.pressing) return;
    setTimeout(() => {
      L.pressing = false;
      if (L.dirty && !focusedInput()) render();
    }, 0);
  };
  document.addEventListener("pointerup", released);
  document.addEventListener("pointercancel", released);
  root.addEventListener("dragover", (e) => {
    e.preventDefault();
    root.querySelector("#lswDrop")?.classList.add("over");
  });
  root.addEventListener("dragleave", () => root.querySelector("#lswDrop")?.classList.remove("over"));
  root.addEventListener("drop", (e) => {
    e.preventDefault();
    readFile(e.dataTransfer?.files?.[0]);
  });
  for (const ev of ["dragover", "drop"])
    document.addEventListener(ev, (e) => {
      if (open && e.dataTransfer?.types?.includes("Files") && !root.contains(e.target)) {
        e.preventDefault();
        if (ev === "drop") readFile(e.dataTransfer.files?.[0]);
      }
    });
  // The tab lives in the page's header, which the board redraws; it is put back each time, and any other view's own buttons close this one.
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-lswtab]")) return setOpen(true); // the tab already on show stays on show (the other tabs are the way out)
    if (open && e.target.closest("[data-view],[data-lsw-list],[data-entab],#csBtn,#lsBtn,#lgBtn,#snBtn,#cvBtn,#mwBtn"))
      setOpen(false); // the Log, Scenario and Constellation too: their screens are not hidden by this one's, so both showed (walkthrough 12-24)
  });
  const top = $("top");
  if (top) new MutationObserver(decorate).observe(top, { childList: true, subtree: true }); // decorate changes nothing when the tab is already there, so it cannot loop
  decorate();
  if (new URLSearchParams(location.search).get("view") === "lateswap") setOpen(true);
}
export { money, titleOf };
