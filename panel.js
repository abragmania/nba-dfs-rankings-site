// The optimizer panel (build step 5): Cash/GPP switch, settings, team limits with per-team overrides, Build (the server's
// optimizer), the built lineups as cards, Save working lineup with the saved cards, and the DraftKings upload file.
// Every slot placement and lineup check goes through slots.js (the one matcher and validator). A missing figure is an em
// dash with a title, never zero (RULES R1). The pure helpers (totals, dkCsv, lateSwapOrder, pageWindow) are tested in node.
// The settings and ownership rules are in settings-panel.js, the saved lineups in saved-panel.js, late swap mode in
// lateswap-panel.js, the working lineup (row and slot clicks, Build keeping the hand-picked men) in work-panel.js.
import { esc, ICON, keepFocus } from "./board-util.js?v=7c2b0eddae84";
import { SLOTS, arrangeForLateSwap, checkLineup, setKey } from "./slots.js?v=7c2b0eddae84";
import { totals, capLine, cardRowHtml, skippedList, skippedWords, lineupRefusals } from "./card-row.js?v=7c2b0eddae84";
import { lsView, startSlots, forgetUnheld } from "./lateswap-panel.js?v=7c2b0eddae84";
import { lsLineupHtml, lsNotesHtml } from "./lateswap-notes.js?v=7c2b0eddae84";
import { oldRefusal, stateHtml } from "./build-stamps.js?v=7c2b0eddae84";
import { lsDownloadRefusal } from "./lateswap-run.js?v=7c2b0eddae84";
import { storeLate } from "./late-keep.js?v=7c2b0eddae84";
import { csvPick, menNames, csvLine } from "./late-optimize.js?v=7c2b0eddae84";
import { topCountHtml } from "./late-optimize-view.js?v=7c2b0eddae84";
import {
  readSettings,
  overridesKey,
  settingsHtml,
  countHtml,
  slateGames,
  slateTeams,
  gameOrder,
  liveOverrides,
  limitsOf,
  limitEdit,
  applyAllMax,
  readOpenBlocks,
  limitsSummary,
  setLine,
} from "./settings-panel.js?v=7c2b0eddae84";
import { pickedSaved, savedName } from "./saved-panel.js?v=7c2b0eddae84";
import { workView, loadSaved, saveIds, workLineupHtml } from "./work-panel.js?v=7c2b0eddae84";
import { sentLimits, limitCountHtml } from "./row-limits.js?v=7c2b0eddae84";
import { lineupsFile, renderTab, readMarks, readSpotsFor, refit } from "./lineups-panel.js?v=7c2b0eddae84";
import { optChanged } from "./opt-store.js?v=7c2b0eddae84";
import { entriesOf } from "./lineups-tab.js?v=7c2b0eddae84";
import { heldOf, latePinsOf, pinAll, savedMen } from "./recent-builds.js?v=7c2b0eddae84";
import { hasNew } from "./new-lineups.js?v=7c2b0eddae84";
import { excludedLine, noteLoad, stillLoaded } from "./late-load.js?v=7c2b0eddae84";
import { buildButtonsHtml } from "./build-progress.js?v=7c2b0eddae84";
import { toggleLateSwap } from "./panel-clicks.js?v=7c2b0eddae84";
import { rulesHtml, rulesSummary } from "./logic-screen.js?v=7c2b0eddae84";
import { fitList } from "./fit-names.js?v=7c2b0eddae84";
export { build } from "./panel-build.js?v=7c2b0eddae84";
export { onClick, onInput, setSlate, toggleLateSwap } from "./panel-clicks.js?v=7c2b0eddae84";
export { createPanel } from "./panel-create.js?v=7c2b0eddae84";

export const N = SLOTS.length;
export const MODES = ["Cash", "GPP"];

export { totals };

/** The DraftKings upload file: header PG..UTIL, one row of dk_ids per lineup in slot order. Every lineup is checked first;
 *  { ok: true, text } or { ok: false, problems: ["Lineup 2: ..."] }. Entries of `lineups` are 8 men (or null) in SLOTS order.
 *  `pinned` (late swap, dk_id -> slot): a pinned man is written in his pinned slot, never re-seated; every other man is
 *  seated by the late-swap rule. `pinsOf` (i -> pins or null) gives each lineup its own pins instead: the Lineups tab's file of a
 *  Late run's cards beside other builds (walkthrough 12-15, fault 1). */
export function dkCsv(lineups, { pinned: all = null, pinsOf = null } = {}) {
  const problems = [];
  const pinAt = (i) => (pinsOf ? pinsOf(i) : all);
  lineups.forEach((men, i) => {
    const pinned = pinAt(i);
    const c = checkLineup(men);
    if (!c.ok) problems.push(`Lineup ${i + 1}: ${c.reasons.join(" ")}`);
    const off = pinned ? men.filter((p, k) => p && p.dk_id in pinned && pinned[p.dk_id] !== SLOTS[k]) : [];
    if (off.length)
      problems.push(
        `Lineup ${i + 1}: ${off.map((p) => `${p.name} is pinned at ${pinned[p.dk_id]}`).join(", ")} but sits elsewhere.`,
      );
    const ids = new Set(men.map((p) => p?.dk_id));
    const gone = pinned ? Object.keys(pinned).filter((id) => !ids.has(id)) : [];
    if (gone.length) problems.push(`Lineup ${i + 1}: pinned DraftKings id ${gone.join(", ")} is missing from it.`);
  });
  if (!lineups.length) problems.push("No lineups to write.");
  if (problems.length) return { ok: false, problems };
  // Each checked lineup is written in late-swap order (the same men, re-seated), and that row is checked again.
  const rows = lineups.map((men, i) => lateSwapOrder(men, pinAt(i)));
  rows.forEach((row, i) => {
    const c = checkLineup(row);
    if (!c.ok) problems.push(`Lineup ${i + 1}: ${c.reasons.join(" ")}`);
  });
  if (problems.length) return { ok: false, problems };
  const cell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return {
    ok: true,
    text:
      [SLOTS.join(","), ...rows.map((row) => row.map((p) => cell(String(p.dk_id))).join(","))].join("\r\n") + "\r\n",
    rows: rows.map((row) => row.map((p) => p.dk_id)), // each lineup's dk_ids in the slots written, for Late Optimize's waiting men (forgetUnheld)
  };
}

/**
 * A built or working lineup (8 men in SLOTS order) re-seated for late swap from the men themselves; the men never change. A saved
 * lineup is never re-seated: the server seated it at save (second walkthrough 12-15). It is returned as stored when a man is missing or no longer on the
 * slate, when a man is not legal in his stored slot (so the page still shows what was saved), or when a tip is unreadable.
 * `pinned` (dk_id -> slot) keeps each pinned man in his slot; a pin the stored order breaks returns the lineup as stored.
 */
export function lateSwapOrder(men, pinned = null) {
  return lateSwapSeat(men, pinned).men;
}

/** lateSwapOrder's men plus `untimed`: the men whose missing or unreadable tip kept the lineup from being re-seated. */
export function lateSwapSeat(men, pinned = null) {
  if (men.length !== N || men.some((p, i) => p == null || p.stale || !(p.roster_positions ?? []).includes(SLOTS[i])))
    return { men, untimed: [] };
  if (pinned && men.some((p, i) => p.dk_id in pinned && pinned[p.dk_id] !== SLOTS[i])) return { men, untimed: [] };
  const a = arrangeForLateSwap(men, { pinned });
  return a.arranged ? { men: a.slots, untimed: [] } : { men, untimed: a.untimed };
}

/** A saved lineup's working slots for late swap mode: the slots it was saved in, exactly as the page shows it and the CSV
 *  writes it, so the frozen slots are the ones the DraftKings entry holds; a man off the slate keeps his slot, for Adam to decide. */
export function loadSlots(saved, byId) {
  return startSlots(saved.slots.map((id) => byId.get(id) ?? { dk_id: id, stale: true }));
}

/** The Player list's full-screen choice: the stored "1" or "0" wins; with nothing stored it is on under 900 px wide. */
export function fullScreenPref(stored, width) {
  if (stored === "1") return true;
  if (stored === "0") return false;
  return Number(width) < 900;
}
/** Which page numbers the switcher shows: all when n <= size, else a window of `size` around idx. */
export function pageWindow(n, idx, size = 7) {
  const start = Math.max(0, Math.min(idx - Math.floor(size / 2), n - size));
  return Array.from({ length: Math.min(n, size) }, (_, k) => start + k);
}

// ---------- rendering ----------
/** One slot row of the lineup block (card-row.js). `click` (the slot's index) makes a filled slot empty on a click
 *  (work-panel.js); `hand` marks a hand-picked man, whom Build keeps; `emptyLabel` is what an open slot reads. */
export function slotRow(
  slot,
  p,
  locked,
  dash,
  { click = null, hand = false, colourOf = null, emptyLabel = "Empty", wk = false, when = null, mark = null } = {},
) {
  if (p === undefined) return cardRowHtml({ slot, p, dash, cls: "slot", ctl: "", emptyLabel, wk, when });
  const attrs =
    click == null
      ? ""
      : ` data-op="wslot" data-i="${click}" title="${locked ? "Locked: unlock him to take him out" : "Click to empty this slot"}${hand && !locked ? " · hand-picked: Build keeps him" : ""}"`;
  const cls = `slot${click == null ? "" : " pick"}${hand && !locked ? " hand" : ""}`;
  if (p === null || p.stale) return cardRowHtml({ slot, p, dash, cls, attrs, ctl: "", wk, when });
  const lockBtn = locked
    ? `<button class="lkd" data-unpick="${esc(p.dk_id)}" title="Unlock ${esc(p.name)}">${ICON.lock}</button>`
    : `<button class="lkb" data-lock="${esc(p.dk_id)}" title="Lock ${esc(p.name)}">${ICON.lock}</button>`;
  return cardRowHtml({
    slot,
    p,
    dash,
    colourOf,
    cls: `${cls}${locked ? " locked" : ""}`,
    attrs,
    ctl: lockBtn,
    wk,
    when,
    mark,
  });
}

/** Built lineup i of a result as 8 men seated for late swap (the order the CSV writes); null when there is no such lineup.
 *  Pure: tested in node. */
export function builtMen(res, byId, i) {
  const l = res?.lineups[i];
  if (!l) return null;
  return lateSwapSeat(
    l.ids.map((id) => byId.get(id) ?? { ...l.men?.find((m) => m.dk_id === id), dk_id: id, stale: true }),
  ).men; // a man off the slate carries his built row, so late swap can name him and read his tip
}

/** The saved lineup loaded into the panel and not changed since, as Late Optimize starts from it: { men: in the slots it was saved in, late: its
 *  Started and Lock men or null, at: when it was loaded if Late Optimize has seated nothing since, else null, say: the excluded men it holds };
 *  null when the working lineup is not one (late-load.js stillLoaded). load: the Load as recorded (late-load.js readLoad), which outlives a
 *  reload, or null: then the lineup the panel names as loaded. It is read from the saved list as it is now (a Late save may have updated its
 *  slots since the Load), a swap on the card as it was loaded. A man who has left the slate is not in the working lineup; he comes back in his
 *  slot, marked gone. The board's other locks say nothing about the lineup, so the stored slots are read, never the view the locks fill. */
export function loadedStart(P, c, load = null) {
  const from = load && load.mode === P.mode ? load : P.loaded;
  if (!from) return null;
  const now = from.swapped
      ? null
      : (P.saved ?? []).find(
          (x) => String(x.id) === String(from.id) && !x.swapped && setKey(x.slots) === setKey(from.slots),
        ),
    l = now ?? from;
  if (!l.slots.some((id) => c.byId.has(id))) return null;
  if (P.workReady !== false && !stillLoaded(l.slots, P.work, c)) return null; // not read yet (just after a reload): the Load is the last thing known
  return {
    men: savedMen(l, c.byId),
    late: heldOf(l.late, l.slots),
    at: from === load ? load.at : null,
    say: excludedLine(l.slots, c),
  };
}

/** The men late swap starts from: the working lineup when any man is in it, else built lineup `idx` (default the one at
 *  res.idx, else the first), else the working lineup as it is. `idx` given means that built lineup, whatever the working one holds. */
export function lateSwapStartMen(P, c, idx = null) {
  const res = P.results[P.mode];
  const fromBuilt = (i) => builtMen(res, c.byId, i);
  if (idx != null && fromBuilt(idx)) return fromBuilt(idx);
  const work = workView(P, c).men;
  const loaded = loadedStart(P, c);
  if (loaded) return loaded.men;
  // A full working lineup is seated as the CSV seats it (a hand-picked man's clicked slot is not binding).
  if (work.every(Boolean)) return lateSwapSeat(work).men;
  if (work.some((p) => p)) return work;
  return fromBuilt(res?.idx ?? 0) ?? work;
}

/** The last build's notes, for the Lineups tab (the panel: troubleHtml). The build's own line (build-stamps.js stateHtml: old, or what has changed
 *  since) is drawn inside the panel's .act (render), read from the kept build, so it is there after a reload too; the Lineups tab says it over
 *  the cards. While the lineups are old that line carries the reason, and the failed build's note and error are not said again. */
function notesHtml(P) {
  const res = P.results[P.mode],
    b = (P.builds ?? []).find((x) => x.mode === P.mode);
  const out = [];
  if (!res) return out.join("");
  if (res.error && !b?.failed) out.push(`<div class="actnote err">${esc(res.error)}</div>`);
  if (res.note && !b?.failed)
    out.push(`<div class="actnote wrap${res.partial?.reason === "failed" ? " err" : ""}">${esc(res.note)}</div>`);
  if (res.skipped.length) {
    out.push(
      `<div class="actnote"><button class="sk" data-op="skipped">${esc(skippedWords(res.skipped))} ${P.showSkipped ? "▾" : "▸"}</button></div>`,
    ); // how many, and why in a few words (walk-through 12-01, item 7)
    if (P.showSkipped) out.push(skippedList(res.skipped));
  }
  return out.join("");
}

/** What the panel itself says of the last build, inside its sticky Build block so it never scrolls away: only a build that failed or came up short (Adam 4:23 PM 12-17: no notes under Build; who was skipped and the
 *  rest are on the Lineups tab, notesHtml). */
function troubleHtml(P) {
  const res = P.results[P.mode];
  if (!res || (P.builds ?? []).find((x) => x.mode === P.mode)?.failed) return "";
  const line = (words) => `<div class="actnote inact err">${esc(words)}</div>`;
  return `${res.error ? line(res.error) : ""}${res.note && (res.partial || res.kept || !res.lineups.length) ? line(res.note) : ""}`;
}

/** What the Rules section draws (logic-screen.js rulesHtml): the mode's rules, the open editor, and what the last build of the mode on show did with each
 *  (Late Optimize's own run while it is on, else the mode's Build). lsRes: Late Optimize's run in this mode, or null. */
function rulesView(P, c, lsRes, teams, games) {
  const res = P.ls ? lsRes : P.results[P.mode];
  return {
    open: P.blkOpen?.lg === true,
    list: P.logicByMode?.[P.mode] ?? [],
    bad: P.logicBad?.[P.mode]
      ? `Your saved ${P.mode} rules could not be read (${P.logicBad[P.mode]}); none are applied and ${P.mode} builds refuse until you start a new list or add a rule.`
      : null,
    ed: P.lgEd?.mode === P.mode ? P.lgEd : null,
    qr: P.qr ?? null, // the quick forms at the top of the block (logic-screen.js quickHtml)
    pick: P.pick ?? null, // the player box taking men from the Player list (panel-clicks.js pickSpot)
    msg: P.lgMsg?.mode === P.mode ? P.lgMsg.text : null,
    rows: res?.logic ?? null,
    built: res?.logicBuilt ?? res?.lineups.length ?? 0,
    nameOf: (id) => c.byId.get(id)?.name ?? c.knownName?.(id) ?? `player ${id}`,
    teamOf: (id) => c.byId.get(id)?.team ?? null,
    players: c.players,
    teams,
    games,
    gpp: P.mode === "GPP", // ownership is offered to a rule in GPP only
    sh: P.lgSh?.mode === P.mode ? P.lgSh : null, // the rule whose share of the lineups he is typing (panel-clicks.js openShare)
  };
}

// ---------- controller: module-level steps on X = { P (panel state), el, api, toast, tryStore, dash, ctx } ----------
const post = (X, what, body, signal) =>
  X.api(`/api/slate/${encodeURIComponent(X.ctx().name)}/${what}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
export async function postBuild(X, body, watch) {
  // the optimize call: a long build's 200 starts before the search ends, so a late failure or a cut-off answer shows only in the body
  const out = await post(X, "optimize", body, watch.request.signal);
  if (!Array.isArray(out.lineups))
    throw Object.assign(new Error(out.error?.message ?? "the server's answer was cut off"), { code: out.error?.code });
  return out;
}

/** Late Optimize's DK file buttons (walkthrough 12-14, fix 5): the selected lineup, and all of them when there is more than one. */
function csvButtonsHtml(res) {
  const n = res?.lineups.length ?? 0,
    why = "Not for entries: the lineups alone, with no entry ids",
    off = !n || res.failed ? " disabled" : ""; // lineups a later run failed to replace are in no file (landmine 1, 12-15); their line says why
  const all =
    n > 1
      ? `<button class="ol csvall" data-op="csv" data-which="all"${off} title="${why}">Download lineups only (all ${n})</button>`
      : "";
  return `<button class="ol" data-op="csv" data-which="sel"${off} title="${why}">Download lineups only${n > 1 ? ` (lineup ${(res.idx ?? 0) + 1})` : ""}</button>${all}`;
}

export function render(X) {
  const { P, el, dash } = X,
    c = X.ctx();
  if (!c.name) return;
  P.blkOpen ??= readOpenBlocks(X.tryStore); // Team limits and Rules: closed unless he left them open in this browser
  const teams = slateTeams(c.players),
    games = slateGames(c.players);
  // Late swap mode (lateswap-panel.js) draws its own lineup block and notes; everything else is shared.
  const v = P.ls ? lsView(P, c) : null;
  const lsRes = P.ls?.res && P.ls.res.mode === P.mode ? P.ls.res : null;
  const n = v ? (lsRes?.lineups.length ?? 0) : (P.results[P.mode]?.lineups.length ?? 0);
  const canSave = v ? n > 0 && !lsRes.failed : saveIds(P, c, workOrder) != null && !P.loaded; // a loaded lineup is saved already
  // The built and the saved lineups are on the Lineups tab (lineups-tab.js); this panel keeps Adam's working lineup, the mode,
  // the count and Build, with the other build settings one click away.
  const lineup = v ? lsLineupHtml(P, c, v, { dash, capLine }) : workLineupHtml(P, c, { slotRow, capLine, dash }); // Late Optimize's section (lateswap-panel.js), with its own lineup count
  const done = (P.builds ?? []).find((b) => b.mode === P.mode), // this mode's last build, for its state line
    built = entriesOf(P, true).build.length; // every built lineup that exists, for the button that opens the tab: there on a fresh load, whatever mode is on show
  // Late Optimize's own count rides the phone's top row too (topCountHtml, fault 8 12-15; hidden on the desktop, which keeps the section's)
  const rules = P.setOpen ? rulesHtml(rulesView(P, c, lsRes, teams, games)) : "";
  // Build rides the Lineups line at the top of the panel and sticks there, so it is in view the moment the page opens (Adam 2:48 PM 12-24, idea 5); Late Optimize keeps its own under its section.
  const buildBtn = buildButtonsHtml(P, ICON.bolt, v ? "Late optimize" : "Build");
  const set = P.setOpen
    ? { text: "" }
    : setLine(
        limitsSummary(P.raw[P.mode], liveOf(X), P.tlHeld?.[P.mode] ?? {}),
        P.mode === "GPP" ? (P.raw.GPP?.lowRules?.length ?? 0) : 0,
        rulesSummary(P.logicByMode?.[P.mode] ?? [], P.logicBad?.[P.mode] ?? null),
      );
  const setSaid = set.text ? ` <span class="setsum${set.bad ? " bad" : ""}">${esc(set.text)}</span>` : "";
  // The count and Build stand on top, the Build settings right under them and over the working lineup, so he never scrolls to reach them (Adam 1:13 PM 12-31, taking back 1:40 PM 12-30).
  const count = v ? topCountHtml(P.lsCount ?? 5, P.lsCountBad ?? null) : countHtml(P, games, teams, buildBtn);
  const settings = `<button class="setop" data-op="setopen" aria-expanded="${P.setOpen === true}">Build settings ${P.setOpen ? "▾" : "▸"}${setSaid}</button>${P.setOpen ? settingsHtml(P, teams, games, { count: false, order: gameOrder(c.players, c.name), rules }) : ""}`;
  // The panel redraws on many events: a keyboard user keeps his place (a text box its caret) through every one.
  // The markup is built first and put on the page only when it differs from what is there (walkthrough 12-14, fix 4): a redraw every second
  // replaced the buttons under the pointer, so a click landed on a node that was gone and a Select took the lineup the page had before.
  const hide = v
    ? ""
    : `<button type="button" class="ohide" title="Hide the optimizer" aria-label="Hide the optimizer">▶</button>`; // runs the toolbar's Full screen toggle (board-fullscreen.js); Late Optimize cannot hide the panel
  const buildLine = v || !done ? "" : stateHtml(done, P, c, "actnote bstate"); // inside the sticky .act, so it never slides behind the Build block
  const html = `<div class="oh"><h3>${hide}Optimizer</h3><div class="seg">${MODES.map((m) => `<button data-op="mode" data-m="${m}" class="${m === P.mode ? "on" : ""}"${P.running ? ' disabled title="A build is running; switch after it finishes."' : ""}>${m}</button>`).join("")}</div></div>
${count}${settings}
<div class="lu${v ? "" : " wk"}">${lineup}</div>
<div class="act">${v ? buildBtn : ""}${v || !built ? "" : `<button class="ol opentab" data-op="opentab">${built} lineup${built === 1 ? "" : "s"} built: open Lineups</button>`}${buildLine}${v ? "" : troubleHtml(P)}${v && P.ls.plain ? "" : limitCountHtml(sentLimits(P.limits, c.byId))}
<div class="two"><button class="ol" data-op="save"${canSave ? "" : " disabled"}>Save working lineup</button>${v ? csvButtonsHtml(lsRes) : ""}</div></div>
${v ? lsNotesHtml(P, c, v, dash) : ""}`;
  if (X.shown !== html || el.innerHTML === "") {
    X.shown = html;
    P.drawing = true; // a box the redraw lifts away is not being left (savedNameBlur)
    keepFocus(el, () => {
      el.innerHTML = html;
    });
    P.drawing = false;
  }
  if (v) storeLate(X); // his own Late marks are kept for a reload (late-keep.js)
  refit(el); // a name too wide for its row (late swap's; the working lineup sets its own, card-row.js) shows its first name as an initial
  const qrLines = el.querySelector?.(".qrlns");
  if (qrLines && typeof document !== "undefined") fitList(qrLines); // the quick IF form's cut and raise lines keep to one row: one name form for every line
  renderTab(X, c, own);
  const fresh = hasNew(P.builds); // the Lineups button's NEW comes and goes without a whole-page redraw
  if (X.tabNew !== fresh) {
    X.tabNew = fresh;
    X.onTabs?.();
  }
}

// The panel's own steps, handed to the late swap and saved-lineup steps (lateswap-panel.js, saved-panel.js), which never
// import this file back.
// A full working lineup is saved in late-swap order, the rule a build's lineups follow, so every saved lineup is in one order.
const workOrder = (men) => lateSwapOrder(men);
export const own = {
  render,
  post,
  loadSlots,
  // a lineup's dk_ids in the slots the late-swap rule seats them, as the DK file writes them (lateswap-panel.js lsSave); a man off the slate keeps his place
  seatedIds: (ids, pinned, byId) => {
    const men = ids.map((id) => byId.get(id) ?? null);
    return men.some((p) => !p) ? ids : lateSwapOrder(men, pinned).map((p) => p.dk_id);
  },
  showSlots,
  downloadSaved,
  loadSaved: (X, l) => {
    if (loadSaved(X, l, own)) {
      noteLoad(X, l, X.ctx().byId); // newer than any Late marks kept so far (enterLateSwap)
      if (l.swapped) {
        X.P.loaded = null;
        render(X);
      }
      /* a swap not yet saved is not "saved already": the working lineup can be saved */ showSlots(X);
      X.onView("list");
    }
  },
  readSpots: (X) => readSpotsFor(X, X.ctx().name, own),
  readMarks: (X) => readMarks(X, own), // asked at a file's or a save's click: builds another window marked old (lineups-send.js)
  notesHtml,
  savedRefusal: (l, byId, nameOf) => savedRefusal(l, byId, nameOf),
  lateSwapSeat,
  dkCsv,
  saveFile,
  lateSwapFrom: (X, men, late = null) => toggleLateSwap(X, null, men, late), // late: a Late run's { started, lock } (money review 12-15, item 1)
  lateSwapOff: (X) => (X.P.ls ? toggleLateSwap(X) : null),
  saveIds: (X) => saveIds(X.P, X.ctx(), workOrder),
};

/** After a Load (A12): the page comes back to the slots, unless their sticky band is on screen already. */
function showSlots(X) {
  const lu = X.el.querySelector(".lu"),
    r = lu?.getBoundingClientRect?.();
  if (r && (r.top < 0 || r.bottom > window.innerHeight)) lu.scrollIntoView({ block: "start" });
}

/** The overrides a build reads: what is stored, without a game no longer on this slate. */
export const liveOf = (X) => liveOverrides(X.P.overrides, slateGames(X.ctx().players));

/** A mode's logic rules as a build sends them (settings-panel.js readSettings), or null with none kept. */
export const logicOf = (P, mode) => P.logicByMode?.[mode] ?? null;

/** What readSettings judges the limits against (settings-panel.js limitsOf): the slate's games and teams and the limit boxes holding unsaved text. */
export const limOf = (X) => limitsOf(X.P, slateGames(X.ctx().players), slateTeams(X.ctx().players));

export function markBad(X) {
  const { P, el } = X;
  const raw = P.raw[P.mode];
  const { bad } = readSettings(raw, P.mode, liveOf(X), limOf(X), logicOf(P, P.mode));
  el.querySelectorAll("[data-f]").forEach((i) => {
    i.classList.toggle("bad", Boolean(bad[i.dataset.f]));
    i.title = bad[i.dataset.f] ?? "";
  });
  // A blank team box shows the default it falls back to, which the Min per team and Max per team boxes have just changed.
  el.querySelectorAll('[data-tl][data-b="min"], [data-tl][data-b="max"]').forEach((i) => {
    if (i.dataset.tl.includes("@")) return;
    const t = String(raw?.[i.dataset.b === "min" ? "teamMin" : "teamMax"] ?? "").trim();
    i.placeholder = t === "" ? (i.dataset.b === "min" ? "0" : String(N)) : t;
  });
  // The Team limits line says what is set, which a typed box has just changed (no redraw while he types).
  const sum = el.querySelector('[data-sum="tl"]');
  if (sum) {
    const s = limitsSummary(raw, liveOf(X), P.tlHeld?.[P.mode] ?? {});
    sum.textContent = s.text;
    sum.classList.toggle("bad", s.bad);
  }
  // The message sits under the settings when they are open, and under the count box when they are closed (never a missing element).
  const msg = Object.values(bad)[0] ?? "";
  el.querySelectorAll(".setmsg, .cntmsg").forEach((m) => {
    m.textContent = msg;
    m.title = msg;
    m.hidden = !msg || (m.classList.contains("cntmsg") && P.setOpen === true);
  });
}

/** The DK file. In Late Optimize `which` is "sel" (the selected lineup, the default) or "all"; the page then says who is in the file and where it went. */
export async function download(X, which = "sel") {
  if (!(await own.readMarks(X))) return; // the page moved to another slate meanwhile
  if (X.P.ls) {
    const refusal = await lsDownloadRefusal(X); // late swap re-reads now first (lateswap-run.js)
    if (refusal) return X.toast(refusal);
  }
  const c = X.ctx(),
    ls = X.P.ls,
    res = ls ? ls.res : X.P.results[X.P.mode],
    old = ls ? null : (X.P.builds ?? []).find((b) => b.mode === X.P.mode && b.failed); // Late's own is refused above (lsDownloadProblem)
  if (old) return X.toast(oldRefusal(old, "DK file not written."), "err");
  const pick = ls ? csvPick(res, which) : { lineups: res.lineups, nums: res.lineups.map((_, i) => i + 1) };
  // A man a new pull took off the slate is named before anything else is checked.
  const refused = pick.lineups
    .map((l, i) => {
      const words = lineupRefusals(l.men ?? l.slots ?? [], c.byId);
      return words.length ? `Lineup ${pick.nums[i]}: ${words.join(", ")}.` : null;
    })
    .find(Boolean);
  if (refused) return X.toast(`DK file not written. ${refused}`, "err");
  // In late swap mode a Started or Lock man is written in the slot the lineup on screen has him in, never re-seated; every other man is
  // seated by the late-swap rule.
  const out = dkCsv(
    pick.lineups.map((l) => l.ids.map((id) => c.byId.get(id) ?? null)),
    { pinsOf: (i) => (ls ? (latePinsOf(res, pick.lineups[i].ids) ?? res.pinned) : null) },
  );
  if (!out.ok) return X.toast(`DK file not written. ${out.problems[0]}`, "err");
  const one = pick.nums.length === 1 ? `-lineup${pick.nums[0]}` : `-${pick.lineups.length}lineups`;
  const file = lineupsFile(`${c.name}-${X.P.mode}${ls ? "-lateswap" : ""}${one}`);
  saveFile(out.text, file);
  if (ls) {
    ls.csvNote = csvLine(pick, (l) => menNames(l, c.byId), file);
    forgetUnheld(X, out.rows, "the DK file"); // the file is his entry now: a waiting man it does not hold in his slot no longer comes in at his tip (money review 12-24, item 1)
    render(X);
  }
}

function saveFile(text, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Why a saved lineup cannot go in the DK file, naming its card and any man off the slate (a saved lineup keeps only his id); null when it can. */
export function savedRefusal(l, byId, nameOf = null) {
  const gone = l.slots.filter((id) => !byId.has(id));
  if (gone.length)
    return `${savedName(l)}: ${gone.map((id) => nameOf?.(id) ?? `DraftKings id ${id}`).join(", ")} ${gone.length === 1 ? "is" : "are"} no longer on this slate.`;
  const out = dkCsv([l.slots.map((id) => byId.get(id))]);
  return out.ok ? null : `${savedName(l)}: ${out.problems[0].replace(/^Lineup 1: /, "")}`;
}

/** The DK file for the ticked saved lineups (A12), checked as a build's are and written slot for slot as saved; one that is not legal now stops the file. */
function downloadSaved(X) {
  const c = X.ctx(),
    picked = pickedSaved(X.P);
  const refused = picked.map((l) => savedRefusal(l, c.byId, c.knownName)).find(Boolean);
  if (refused) return X.toast(`DK file not written. ${refused}`, "err");
  const out = dkCsv(
    picked.map((l) => l.slots.map((id) => c.byId.get(id))),
    { pinsOf: (i) => pinAll(picked[i].slots) },
  );
  if (!out.ok) return X.toast(`DK file not written. ${out.problems[0]}`, "err");
  saveFile(out.text, lineupsFile(`${c.name}-saved-${picked.length}lineups`));
}

// Browser storage holds this browser's own copy of the viewer's typed settings and team limits, never a figure; the app keeps them for every
// computer (opt-store.js; landmine 5, 12-15), and the public site, which has no app behind it, keeps them here only.
export const LX_KEY = "nbaboard.phone.lx";
/** change: { team or game: the side or sides he just set ({ max: 2 }) or took off ({ min: null }) }, all the app is sent (opt-change.js). */
function saveOverrides(X, change) {
  const { mode, overrides } = X.P;
  X.tryStore(() => localStorage.setItem(overridesKey(X.ctx().name, mode), JSON.stringify(overrides))); // the mode in force keeps its own set
  optChanged(X, mode, { teams: change });
}

/**
 * One limit box typed (settings-panel.js limitEdit): a good value is saved at once; text that cannot be saved stays in the box, marked, and is held
 * in P.tlHeld (per mode) with its reason, which stops a build until it is fixed or cleared (never dropped silently). The other side of the same
 * team or game, held only because the pair did not stand, is tried again. box: the input, marked without a redraw so the caret stays.
 */
export function typeLimit(X, key, side, text, box = null) {
  const { P } = X,
    id = `${key}|${side}`,
    otherSide = side === "min" ? "max" : "min";
  const held = { ...(P.tlHeld?.[P.mode] ?? {}) };
  delete held[id];
  const out = limitEdit(P.overrides, key, side, text);
  if (out.msg) held[id] = { text, msg: out.msg };
  else {
    let next = out.overrides,
      change = out.change;
    const other = held[`${key}|${otherSide}`],
      again = other ? limitEdit(next, key, otherSide, other.text) : null;
    if (again && !again.msg) {
      delete held[`${key}|${otherSide}`];
      next = again.overrides;
      if (again.change) change = { [key]: { ...change?.[key], ...again.change[key] } };
    }
    if (change) {
      P.overrides = next;
      saveOverrides(X, change);
    }
  }
  P.tlHeld = { ...P.tlHeld, [P.mode]: held };
  if (P.tlMsg?.mode === P.mode) P.tlMsg = null;
  if (box) {
    box.classList?.toggle("bad", Boolean(out.msg));
    box.title = out.msg ?? "";
  }
  markBad(X);
}

/** Apply all (settings-panel.js applyAllMax): every team's own max becomes the Max per team as typed; refused whole, said in the section, when it cannot. */
export function applyAll(X) {
  const { P } = X,
    out = applyAllMax(P.overrides, slateTeams(X.ctx().players), P.raw[P.mode].teamMax);
  if (out.msg) {
    P.tlMsg = { mode: P.mode, text: out.msg };
    return render(X);
  }
  const held = { ...(P.tlHeld?.[P.mode] ?? {}) };
  for (const t of Object.keys(out.change)) delete held[`${t}|max`]; // a max box he was mid-way through is replaced too
  P.tlHeld = { ...P.tlHeld, [P.mode]: held };
  P.tlMsg = null;
  P.overrides = out.overrides;
  saveOverrides(X, out.change);
  // The boxes he typed in changed on the page without a redraw, so the markup can equal what was last drawn while the boxes show other numbers: drawn anew.
  X.shown = null;
  render(X);
}

/** The × on a stored game limit the slate has lost (settingsHtml's "ignored" line). */
export function removeOverride(X, team, bound) {
  const o = { ...X.P.overrides[team] };
  delete o[bound];
  const next = { ...X.P.overrides };
  if (o.min == null && o.max == null) delete next[team];
  else next[team] = o;
  X.P.overrides = next;
  saveOverrides(X, { [team]: { [bound]: null } });
  render(X);
}
