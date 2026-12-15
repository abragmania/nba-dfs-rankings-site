// The optimizer panel (build step 5): Cash/GPP switch, settings, team limits with per-team overrides, Build (the server's
// optimizer), the built lineups as cards, Save working lineup with the saved cards, and the DraftKings upload file.
// Every slot placement and lineup check goes through slots.js (the one matcher and validator). A missing figure is an em
// dash with a title, never zero (RULES R1). The pure helpers (totals, dkCsv, lateSwapOrder, pageWindow) are tested in node.
// The settings and ownership rules are in settings-panel.js, the saved lineups in saved-panel.js, late swap mode in
// lateswap-panel.js, the working lineup (row and slot clicks, Build keeping the hand-picked men) in work-panel.js.
import { esc, ICON, keepFocus } from "./board-util.js";
import { SLOTS, arrangeForLateSwap, checkLineup, setKey } from "./slots.js";
import { totals, capLine, cardRowHtml, skippedList, skippedWords, lineupRefusals, isOutNow } from "./card-row.js";
import { lsView, startSlots } from "./lateswap-panel.js";
import { KEPT_NOTE, lsLineupHtml, lsNotesHtml } from "./lateswap-notes.js";
import { lsDownloadRefusal } from "./lateswap-run.js";
import { storeLate } from "./late-keep.js";
import { csvPick, menNames, csvLine } from "./late-optimize.js";
import { topCountHtml } from "./late-optimize-view.js";
import { readSettings, overridesKey, settingsHtml, countHtml, slateGames, liveOverrides } from "./settings-panel.js";
import { pickedSaved, savedName } from "./saved-panel.js";
import { workView, loadSaved, saveIds, workLineupHtml } from "./work-panel.js";
import { startedByTip } from "./swap-list.js";
import { limitsMoved, oversMoved, picksMoved } from "./slate-refresh.js";
import { workKey } from "./worklineup.js";
import { sentLimits, limitCountHtml } from "./row-limits.js";
import { renderTab, readSpotsFor, refit } from "./lineups-panel.js";
import { entriesOf } from "./lineups-tab.js";
import { heldOf, pinAll, savedMen } from "./recent-builds.js";
import { excludedLine, noteLoad, stillLoaded } from "./late-load.js";
import { buildButtonsHtml, withWhatif } from "./build-progress.js";
import { toggleLateSwap } from "./panel-clicks.js";
export { build } from "./panel-build.js";
export { onClick, onInput, setSlate, toggleLateSwap } from "./panel-clicks.js";
export { createPanel } from "./panel-create.js";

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
  { click = null, hand = false, colourOf = null, emptyLabel = "Empty", wk = false, when = null } = {},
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
  const now = from.swapped ? null : (P.saved ?? []).find((x) => String(x.id) === String(from.id) && !x.swapped && setKey(x.slots) === setKey(from.slots)),
    l = now ?? from;
  if (!l.slots.some((id) => c.byId.has(id))) return null;
  if (P.workReady !== false && !stillLoaded(l.slots, P.work, c)) return null; // not read yet (just after a reload): the Load is the last thing known
  return { men: savedMen(l, c.byId), late: heldOf(l.late, l.slots), at: from === load ? load.at : null, say: excludedLine(l.slots, c) };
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

/** "Built before your last projection or ownership change" once Adam's overrides (c.ovKey, board.js) differ from the ones
 *  the build was sent with (res.ovAt); "" otherwise. Plain and late swap builds alike (review round 2). */
const ovStaleHtml = (res, c) =>
  res?.ovAt != null && oversMoved(res.ovAt, c.ovKey, c.byId)
    ? `<div class="actnote">Built before your last projection or ownership change; build again.</div>`
    : "";

/** The one true sentence when the board has moved under a build: the pull it was built on, once the board holds another. */
const pullStaleHtml = (res, c) =>
  res?.lineups.length && res.pullAt?.key != null && c.pull?.key != null && res.pullAt.key !== c.pull.key
    ? `<div class="actnote">Built on the ${esc(res.pullAt.label)} pull; the board has moved since.</div>`
    : "";

export const picksKeyOf = (c) => JSON.stringify([c.picks.locked, c.picks.excluded]);
/** The board context with one mode's own picks and NO list in place of the mode on show (ctx.picksOf / ctx.noOf, board.js); as given when the board has none. */
export const modeCtx = (c, mode) => ({
  ...c,
  picks: c.picksOf ? c.picksOf(mode) : c.picks,
  no: c.noOf ? c.noOf(mode) : c.no,
});
/** "Built before your last lock change" once the saved picks differ from the ones the lineups on show were built with (res.picksAt). A man off the slate counts on neither side. */
const picksStaleHtml = (res, c) =>
  res?.lineups.length && res.picksAt != null && picksMoved(res.picksAt, picksKeyOf(c), c.byId)
    ? `<div class="actnote">Built before your last lock change; build again.</div>`
    : "";
/** The open mode's NO list a build reads (no-picks.js), as one string; "Built before your last NO change" once it differs from the build's (res.noAt, review F9b 11-19). Builds only: late swap does not use it. */
export const noKeyOf = (c) => JSON.stringify([c.no ?? []]);
const noStaleHtml = (res, c) =>
  res?.lineups.length && res.noAt != null && picksMoved(res.noAt, noKeyOf(c), c.byId)
    ? `<div class="actnote">Built before your last NO change; build again.</div>`
    : "";

/** The Min % and Max % a build would send, as one string: compared to say a result is out of date. */
const limitsKey = (P, c) => JSON.stringify(sentLimits(P.limits, c.byId)); // the mode on show's own set, as its build sends it

function notesHtml(P, c) {
  const res = P.results[P.mode];
  if (!res) return "";
  const out = [];
  if (res.error) out.push(`<div class="actnote err">${esc(res.error)}</div>`);
  out.push(picksStaleHtml(res, c));
  out.push(noStaleHtml(res, c));
  if (res.lineups.length && res.workKey != null && res.workKey !== workKey(P.work))
    out.push(`<div class="actnote">Built before your last working-lineup change; build again.</div>`);
  out.push(ovStaleHtml(res, c));
  out.push(pullStaleHtml(res, c));
  if (res.lineups.length && res.limAt != null && limitsMoved(res.limAt, limitsKey(P, c), c.byId))
    out.push(`<div class="actnote">Built before your last Min % or Max % change; build again.</div>`);
  if (res.note)
    out.push(
      `<div class="actnote wrap${res.partial?.reason === "failed" ? " err" : ""}">${esc(res.note)}${res.kept ? ` ${KEPT_NOTE}` : ""}</div>`,
    );
  if (res.skipped.length) {
    out.push(
      `<div class="actnote"><button class="sk" data-op="skipped">${esc(skippedWords(res.skipped))} ${P.showSkipped ? "▾" : "▸"}</button></div>`,
    ); // how many, and why in a few words (walk-through 12-01, item 7)
    if (P.showSkipped) out.push(skippedList(res.skipped));
  }
  return out.join("");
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
  const out = await post(X, "optimize", withWhatif(body, X.ctx().whatif), watch.request.signal); // the page's what-if layer goes with the build (build-progress.js withWhatif)
  if (!Array.isArray(out.lineups))
    throw Object.assign(new Error(out.error?.message ?? "the server's answer was cut off"), { code: out.error?.code });
  return out;
}

/** Late Optimize's DK file buttons (walkthrough 12-14, fix 5): the selected lineup, and all of them when there is more than one. */
function csvButtonsHtml(res) {
  const n = res?.lineups.length ?? 0;
  const all = n > 1 ? `<button class="ol csvall" data-op="csv" data-which="all">Download all ${n} lineups</button>` : "";
  return `<button class="ol" data-op="csv" data-which="sel"${n ? "" : " disabled"}>Download DK CSV${n ? ` (lineup ${(res.idx ?? 0) + 1})` : ""}</button>${all}`;
}

export function render(X) {
  const { P, el, dash } = X,
    c = X.ctx();
  if (!c.name) return;
  const teams = [...new Set(c.players.map((p) => p.team).filter(Boolean))].sort();
  // Late swap mode (lateswap-panel.js) draws its own lineup block and notes; everything else is shared.
  const v = P.ls ? lsView(P, c) : null;
  const lsRes = P.ls?.res && P.ls.res.mode === P.mode ? P.ls.res : null;
  const n = v ? (lsRes?.lineups.length ?? 0) : (P.results[P.mode]?.lineups.length ?? 0);
  const canSave = v ? n > 0 : saveIds(P, c, workOrder) != null && !P.loaded; // a loaded lineup is saved already
  // The built and the saved lineups are on the Lineups tab (lineups-tab.js); this panel keeps Adam's working lineup, the mode,
  // the count and Build, with the other build settings one click away.
  const lineup = v ? lsLineupHtml(P, c, v, { dash, capLine }) : workLineupHtml(P, c, { slotRow, capLine, dash }); // Late Optimize's section (lateswap-panel.js), with its own lineup count
  const done = (P.builds ?? []).find((b) => b.mode === P.mode),
    built = done?.lineups.length ?? 0; // the last build of this mode, for the button that opens the tab
  // Late Optimize's own count rides the phone's top row too (topCountHtml, fault 8 12-15; hidden on the desktop, which keeps the section's)
  const settings = `${v ? topCountHtml(P.lsCount ?? 5, P.lsCountBad ?? null) : countHtml(P, slateGames(c.players))}<button class="setop" data-op="setopen" aria-expanded="${P.setOpen === true}">Build settings ${P.setOpen ? "▾" : "▸"}</button>${P.setOpen ? settingsHtml(P, teams, slateGames(c.players), { count: false }) : ""}`;
  // The panel redraws on many events: a keyboard user keeps his place (a text box its caret) through every one.
  // The markup is built first and put on the page only when it differs from what is there (walkthrough 12-14, fix 4): a redraw every second
  // replaced the buttons under the pointer, so a click landed on a node that was gone and a Select took the lineup the page had before.
  const html = `<div class="oh"><h3>Optimizer</h3><div class="seg">${MODES.map((m) => `<button data-op="mode" data-m="${m}" class="${m === P.mode ? "on" : ""}"${P.running ? ' disabled title="A build is running; switch after it finishes."' : ""}>${m}</button>`).join("")}</div></div>
${settings}<div class="lu${v ? "" : " wk"}">${lineup}</div>
<div class="act">${buildButtonsHtml(P, ICON.bolt, v ? "Late optimize" : "Build")}${v || !built ? "" : `<button class="ol opentab" data-op="opentab">${built} lineup${built === 1 ? "" : "s"} built: open Lineups</button>`}${v && P.ls.plain ? "" : limitCountHtml(sentLimits(P.limits, c.byId))}
<div class="two"><button class="ol" data-op="save"${canSave ? "" : " disabled"}>Save working lineup</button>${v ? csvButtonsHtml(lsRes) : ""}</div></div>
${v ? lsNotesHtml(P, c, v, dash) + ovStaleHtml(lsRes, c) + picksStaleHtml(lsRes, c) + pullStaleHtml(lsRes, c) : notesHtml(P, c)}`;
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
  renderTab(X, c, own);
  const count = entriesOf(P).build.length;
  if (X.tabCount !== count) {
    X.tabCount = count;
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
  notesHtml,
  savedRefusal: (l, byId, nameOf, started) => savedRefusal(l, byId, nameOf, started),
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

export function markBad(X) {
  const { P, el } = X;
  const { bad } = readSettings(P.raw[P.mode], P.mode, liveOf(X));
  el.querySelectorAll("[data-f]").forEach((i) => {
    i.classList.toggle("bad", Boolean(bad[i.dataset.f]));
    i.title = bad[i.dataset.f] ?? "";
  });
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
  if (X.P.ls) {
    const refusal = await lsDownloadRefusal(X); // late swap re-reads now first (lateswap-run.js)
    if (refusal) return X.toast(refusal);
  }
  const c = X.ctx(),
    ls = X.P.ls,
    res = ls ? ls.res : X.P.results[X.P.mode];
  const pick = ls ? csvPick(res, which) : { lineups: res.lineups, nums: res.lineups.map((_, i) => i + 1) };
  // A man a new pull took off the slate, or newly Out, is named before anything else is checked.
  const refused = pick.lineups
    .map((l, i) => {
      const words = lineupRefusals(l.men ?? l.slots ?? [], c.byId, c.outNames, startedByTip(c));
      return words.length ? `Lineup ${pick.nums[i]}: ${words.join(", ")}.` : null;
    })
    .find(Boolean);
  if (refused) return X.toast(`DK file not written. ${refused}`, "err");
  // In late swap mode a pinned man is written in his pinned slot, never re-seated; every other man is seated by the
  // late-swap rule.
  const out = dkCsv(
    pick.lineups.map((l) => l.ids.map((id) => c.byId.get(id) ?? null)),
    { pinned: ls ? res.pinned : null },
  );
  if (!out.ok) return X.toast(`DK file not written. ${out.problems[0]}`, "err");
  const one = pick.nums.length === 1 ? `-lineup${pick.nums[0]}` : `-${pick.lineups.length}lineups`;
  const file = `${c.name}-${X.P.mode}${ls ? "-lateswap" : ""}${one}.csv`;
  saveFile(out.text, file);
  if (ls) {
    ls.csvNote = csvLine(pick, (l) => menNames(l, c.byId), file);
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
export function savedRefusal(l, byId, nameOf = null, started = null) {
  const gone = l.slots.filter((id) => !byId.has(id));
  if (gone.length)
    return `${savedName(l)}: ${gone.map((id) => nameOf?.(id) ?? `DraftKings id ${id}`).join(", ")} ${gone.length === 1 ? "is" : "are"} no longer on this slate.`;
  const outNow = l.slots.map((id) => byId.get(id)).filter((p) => isOutNow(p) && !started?.has(p.dk_id)); // an Out man whose game has started is the card's note only
  if (outNow.length)
    return `${savedName(l)}: ${outNow.map((p) => p.name).join(", ")} ${outNow.length === 1 ? "is" : "are"} Out now.`;
  const out = dkCsv([l.slots.map((id) => byId.get(id))]);
  return out.ok ? null : `${savedName(l)}: ${out.problems[0].replace(/^Lineup 1: /, "")}`;
}

/** The DK file for the ticked saved lineups (A12), checked as a build's are and written slot for slot as saved; one that is not legal now stops the file. */
function downloadSaved(X) {
  const c = X.ctx(),
    picked = pickedSaved(X.P);
  const refused = picked.map((l) => savedRefusal(l, c.byId, c.knownName, startedByTip(c))).find(Boolean);
  if (refused) return X.toast(`DK file not written. ${refused}`, "err");
  const out = dkCsv(
    picked.map((l) => l.slots.map((id) => c.byId.get(id))),
    { pinsOf: (i) => pinAll(picked[i].slots) },
  );
  if (!out.ok) return X.toast(`DK file not written. ${out.problems[0]}`, "err");
  saveFile(out.text, `${c.name}-saved-${picked.length}lineups.csv`);
}

// Browser storage holds per-viewer conveniences only (the viewer's own typed settings and team limits), the one use
// the storage rule allows; it never holds a figure or shared state, and a failed write only loses the convenience.
export const LX_KEY = "nbaboard.phone.lx";
const saveOverrides = (X) =>
  X.tryStore(() => localStorage.setItem(overridesKey(X.ctx().name, X.P.mode), JSON.stringify(X.P.overrides))); // the mode in force keeps its own set

export function addOverride(X) {
  const { P, el } = X;
  const team = el.querySelector('[data-ov="team"]').value;
  const read = (k) => {
    const t = el.querySelector(`[data-ov="${k}"]`).value.trim();
    return t === "" ? null : /^\d+$/.test(t) && +t <= N ? +t : NaN;
  };
  const min = read("min"),
    max = read("max");
  let msg = null;
  if (Number.isNaN(min) || Number.isNaN(max)) msg = `Min and max are whole numbers from 0 to ${N}.`;
  else if (min == null && max == null) msg = "Give a min, a max or both.";
  else if (min != null && max != null && min > max) msg = "The min is more than the max.";
  if (msg) {
    P.ovMsg = msg;
    const m = el.querySelector(".ovmsg");
    if (m) m.textContent = msg;
    return;
  }
  const o = { ...(P.overrides[team] ?? {}) };
  if (min != null) o.min = min;
  if (max != null) o.max = max;
  P.overrides = { ...P.overrides, [team]: o };
  P.ovOpen = false;
  P.ovMsg = null;
  P.ovForm = {};
  saveOverrides(X);
  render(X);
}

export function removeOverride(X, team, bound) {
  const o = { ...X.P.overrides[team] };
  delete o[bound];
  const next = { ...X.P.overrides };
  if (o.min == null && o.max == null) delete next[team];
  else next[team] = o;
  X.P.overrides = next;
  saveOverrides(X);
  render(X);
}
