// The optimizer panel in late swap mode, Late Optimize (Adam, 2026-10-29, layout A: a switch in the page header; reworked 9:22-9:34 PM
// 12-08). The panel shows the working lineup's 8 slots: a man in a game Adam marks started is locked in his slot, a man he locks from a
// position tab holds that slot, a man Late optimize put there may change, and an empty slot is open; Late optimize fills only the
// slots nobody holds, from games not marked started. Which games have started is his mark per game, a game whose tip has passed marked
// by default (late-optimize.js gameMarks). "Now" comes from the server (GET /api/now), so a test clock there reaches the page too.
// The markup is late-optimize-view.js. Outside the mode none of this runs.
import { esc, isoToEastern } from "./board-util.js";
import { SLOTS, MAX_COUNT } from "./slots.js";
import { nameLink, nameLinks, skippedList, skippedWords } from "./card-row.js";
import {
  slateRefMs,
  startedSplit,
  pinsOf,
  pinTo,
  unpin,
  clockNow,
  nextTipDelay,
  snapshot,
  carryForward,
  lateEntries,
  startedSince,
  rememberSlots,
  goneSlots,
  goneRefusal,
} from "./lateswap.js";
import { gameMarks, startedOfGames, lockAt, takeOut, keepAt, markSlot, seatMarked, tabSlot, slotState, lineupText } from "./late-optimize.js";
import { lockButton, sectionHtml, resultsHtml, runHtml } from "./late-optimize-view.js";
import { sentLimits } from "./row-limits.js";
import { savedCall } from "./saved-panel.js";

const N = SLOTS.length;
/** Beside the note of a build that built nothing, whose earlier cards stay on show. */
export const KEPT_NOTE = "These cards are from the earlier build.";
const etOf = (ms) => (Number.isFinite(ms) ? isoToEastern(new Date(ms).toISOString()) : null) ?? "time unknown";
const REDRAW_MS = 30_000; // the page redraws at least this often in the mode, and at each tip
const names = (ids, byId) => ids.map((id) => byId.get(id)?.name ?? id).join(", ");
/** A note's entries as men: a dk_id on the slate becomes the man; anything else (an older note that kept his name, a man off
 *  the slate) stays plain text. */
const menOf = (list, byId) => list.map((x) => byId.get(x) ?? { dk_id: null, name: x });
/** Late optimize's own lineup count (Adam 9:27 PM 12-08), apart from Build's; 5 until he types one. */
const countOf = (P) => P.lsCount ?? 5;

/** The mode's message: its names (ls.msgMen, the dk_ids it speaks of) are card links; a message with no list stays plain. */
export function lsMsgHtml(ls, byId) {
  const joined = names(ls.msgMen ?? [], byId),
    at = joined ? ls.msg.indexOf(joined) : -1;
  if (at < 0) return esc(ls.msg);
  return esc(ls.msg.slice(0, at)) + nameLinks(menOf(ls.msgMen, byId)) + esc(ls.msg.slice(at + joined.length));
}

/** Everything the page draws in the mode, from the panel state P and the board context c (name, byId, players). The clock
 *  keeps moving: now is the server's last reading plus the time the page has counted since (pageNowMs, the page's clock). */
export function lsView(P, c, pageNowMs = performance.now()) {
  const ls = P.ls;
  const nowMs = clockNow(ls.clock, pageNowMs),
    refMs = slateRefMs(c.name);
  const { untimed } = startedSplit(c.players, { nowMs, refMs });
  const marks = gameMarks(c.players, { marks: ls.marks, nowMs, refMs }),
    started = marks.started; // his started marks per game rule (Adam 9:25 PM 12-08)
  // A man a new pull dropped keeps his slot, drawn by name from his last row; if he had started, he stays frozen. Never an open slot for a build to fill.
  const gone = goneSlots(ls.slots, c.byId, ls.last, { nowMs, refMs });
  for (const g of gone) if (g.started) started.add(g.id);
  const { pinned, frozen } = pinsOf({ slots: ls.slots, userPins: ls.userPins, started });
  // A man he marked Started by hand is a pin and a frozen slot too (Adam 7:06 PM 12-14); `hand` tells his mark from a tip.
  const hand = new Set((ls.handStarted ?? []).filter((id) => ls.slots.includes(id)));
  ls.slots.forEach((id, i) => {
    if (hand.has(id)) {
      frozen.add(i);
      pinned[id] = SLOTS[i];
    }
  });
  const men = ls.slots.map((id) =>
    id == null ? undefined : (c.byId.get(id) ?? { ...(ls.last?.[id]?.row ?? { dk_id: id, stale: true }), gone: true }),
  );
  // busy: a build is running, so the locks and × buttons are off (a lock made now would be lost).
  return {
    nowMs,
    started,
    untimed,
    games: marks.games,
    startedGames: marks.startedGames,
    pinned,
    frozen,
    hand,
    men,
    gone,
    busy: P.running === true,
    inLineup: new Map(ls.slots.map((id, i) => [id, i]).filter(([id]) => id != null)),
  };
}

/** Reads the server's now into the mode's clock (the page clock keeps it moving between reads). The page clock is
 *  performance.now(), which never steps backwards when the computer's clock is reset, so the page's now cannot freeze. */
async function readNow(X) {
  const now = await X.api("/api/now");
  if (!X.P.ls) return;
  X.P.ls.clock = { serverMs: now.now_ms, pageMs: performance.now() };
  X.P.ls.injected = now.injected === true;
}

/** A refresh: records who is in the slots and who has started, for the late-entry check at Build. It only carries
 *  forward (carryForward); declare: true is Adam declaring his entry (switching the mode on, loading a saved lineup in
 *  it), which takes every slot as it is. */
export function refresh(X, { declare = false } = {}) {
  if (!X.P.ls) return;
  const v = lsView(X.P, X.ctx());
  X.P.ls.snap = declare ? snapshot(X.P.ls.slots, v.started) : carryForward(X.P.ls.slots, v.started, X.P.ls.snap);
  X.P.ls.last = rememberSlots(X.P.ls.slots, X.ctx().byId, v.started, X.P.ls.last, X.ctx().knownRow);
}

/** A man Adam locks in himself is his entry, started or not: the late-entry check (lateEntries) never takes him out. */
function admit(ls, id) {
  ls.snap = { slots: [...new Set([...(ls.snap?.slots ?? []), id])], started: ls.snap?.started ?? [] };
}

/** A row by id from men on hand (a lineup's built men), else one this page has held. */
const rowFrom = (men, c) => (id) => men?.find((p) => p?.dk_id === id && p.name) ?? c.knownRow?.(id) ?? null;

/** Takes a gone man out of slot i, Adam's decision. A started man's slot does not change here. */
export function lsTakeOut(X, i) {
  const ls = X.P.ls,
    g = lsView(X.P, X.ctx()).gone.find((x) => x.i === i);
  if (!g || g.started) return;
  X.P.ls = {
    ...ls,
    slots: ls.slots.map((id, k) => (k === i ? null : id)),
    userPins: ls.userPins.filter((k) => k !== i),
    res: null,
    msg: null,
  };
  touched(X.P.ls);
  refresh(X);
}

/** A change to the working lineup (lock, take out, page, load, a started mark): a build that started before it discards its result. */
export const touched = (ls) => {
  ls.rev = (ls.rev ?? 0) + 1;
  ls.handStarted = (ls.handStarted ?? []).filter((id) => ls.slots.includes(id)); // a man out of the slots loses his hand mark
};

/** True while one of the mode's boxes has focus: a redraw then would close it or lose its caret. */
const pickerOpen = () =>
  typeof document !== "undefined" &&
  Boolean(document.activeElement?.matches?.("select[data-lspin], .psel, .rpin, [data-lscount]"));

/** Keeps the mode current: a refresh and redraw every 30 seconds and just after each tip. Stops when the mode is off.
 *  While a picker has focus the redraw waits (the refresh still runs) and is tried again in 2 seconds. */
export function runClock(X, redraw) {
  clearTimeout(X.lsTimer);
  if (!X.P.ls) return;
  const c = X.ctx();
  const v = lsView(X.P, c);
  const tip = nextTipDelay(c.players, { nowMs: v.nowMs, refMs: slateRefMs(c.name) });
  const wait = tip == null ? REDRAW_MS : Math.min(REDRAW_MS, tip + 100);
  const tick = () => {
    if (!X.P.ls) return;
    refresh(X);
    if (pickerOpen()) {
      X.lsTimer = setTimeout(tick, 2000);
      X.lsTimer.unref?.();
      return;
    }
    redraw();
    runClock(X, redraw);
  };
  X.lsTimer = setTimeout(tick, wait);
  X.lsTimer.unref?.(); // in node (the tests) the clock never keeps the process alive; a browser timer has no unref
}

/** The working lineup a switch-on starts from: the lineup the panel shows (its seating as shown), else 8 open slots. A man no longer on the
 *  slate keeps his id in his slot, so his slot never opens silently; lsView draws him and Build refuses until Adam decides. */
export function startSlots(men) {
  if (!men) return new Array(N).fill(null);
  return men.map((p) => p?.dk_id ?? null);
}

/** The table row's lock in the mode (board.js puts it in the row's control cell): it locks him at the position tab's slot. */
export function rowPin(p, v, tab = "ALL") {
  return lockButton(p, v, tab);
}

/** The mode's lineup block: the Late Optimize section (late-optimize-view.js sectionHtml). */
export function lsLineupHtml(P, c, v, { dash, capLine }) {
  const asOf = `<span title="The time Late Optimize reads as now${P.ls.injected ? " (a test clock set on the server)" : ""}">as of ${esc(etOf(v.nowMs))}${P.ls.injected ? " (test clock)" : ""}</span>`;
  return sectionHtml(P, c, v, { dash, capLine, asOf, savedLocks: savedLocksHtml(c) });
}

/** The saved locks, which the table no longer shows in the mode but a build still applies; × removes one through the
 *  page's own unlock path (data-unpick). Empty when there are none. */
export function savedLocksHtml(c) {
  const men = (c.picks?.locked ?? []).map((id) => c.byId.get(id)).filter(Boolean);
  if (!men.length) return "";
  return `<div class="lslocks"><span>Build locks also apply:</span>${men.map((p) => `<span class="ovc">${nameLink(p, "il")}<button data-unpick="${esc(p.dk_id)}" title="Remove the lock on ${esc(p.name)}">×</button></span>`).join("")}</div>`;
}

/** Under Late optimize: the lineups it made (resultsHtml), then the message, the last run's notes and what it set aside. */
export function lsNotesHtml(P, c, v, dash) {
  const out = [];
  const res = P.ls.res?.mode === P.mode ? P.ls.res : null; // a build's notes show under the mode it built
  out.push(resultsHtml(res, c.byId, { dash, colourOf: c.colourOf, showAll: P.lsShowAll === true }));
  const run = (P.builds ?? []).find((b) => b.mode === "Late");
  if (run && P.ls.res?.runId !== run.id) out.push(runHtml(run, c.byId, etOf(run.late?.at), v.busy));
  if (P.ls.msg) out.push(`<div class="actnote">${lsMsgHtml(P.ls, c.byId)}</div>`);
  if (res?.lineups.length && JSON.stringify(res.pinned ?? {}) !== JSON.stringify(v.pinned))
    out.push(`<div class="actnote">Made before your last lock or started-game change; Late optimize again.</div>`);
  if (res?.error) out.push(`<div class="actnote err">${esc(res.error)}</div>`);
  if (res?.droppedLocks?.length)
    out.push(
      `<div class="actnote">Locked but started, so left out: ${nameLinks(menOf(res.droppedLocks, c.byId))}</div>`,
    );
  if (res?.unexcluded?.length)
    out.push(
      `<div class="actnote">In your lineup, so not excluded this run: ${nameLinks(menOf(res.unexcluded, c.byId))}</div>`,
    );
  if (res?.limitsDropped?.length)
    out.push(
      `<div class="actnote">Min % / Max % set aside this run (locked in, or in a started game): ${esc(res.limitsDropped.join(", "))}</div>`,
    );
  if (res?.noLate?.applied?.length)
    out.push(
      `<div class="actnote">Late swap NO, left out of the open slots: ${esc(res.noLate.applied.join(", "))}</div>`,
    );
  if (res?.noLate?.ignored?.length)
    out.push(`<div class="actnote">Late swap NO ignored: ${esc(res.noLate.ignored.join("; "))}</div>`);
  if (res?.note)
    out.push(
      `<div class="actnote wrap${res.partial?.reason === "failed" ? " err" : ""}">${esc(res.note)}${res.kept ? ` ${KEPT_NOTE}` : ""}</div>`,
    );
  if (res?.skipped?.length) {
    out.push(
      `<div class="actnote"><button class="sk" data-op="skipped">${esc(skippedWords(res.skipped))} ${P.showSkipped ? "▾" : "▸"}</button></div>`,
    );
    if (P.showSkipped) out.push(skippedList(res.skipped));
  }
  return out.join("");
}

/** Switches the mode on: reads now from the server, starts from the shown lineup's men (startSlots). */
export async function enterLateSwap(X, men) {
  const name = X.ctx().name;
  const now = await X.api("/api/now");
  if (name !== X.ctx().name) return;
  const c = X.ctx(),
    seat = seatStarted(startSlots(men), c, now.now_ms),
    slots = seat.slots;
  X.P.ls = {
    clock: { serverMs: now.now_ms, pageMs: performance.now() },
    injected: now.injected === true,
    slots,
    last: rememberSlots(slots, c.byId, new Set(), null, rowFrom(men, c)),
    userPins: [],
    handStarted: [],
    marks: {},
    plain: false,
    res: null,
    msg: seat.msg,
    snap: null,
    rev: 0,
  };
  refresh(X, { declare: true }); // the lineup Adam brings in is his entry: its started men were in before their tips
}

/** The slots a lineup brought in starts from: only the men whose game has tipped (Started, set by the clock); the rest are counted and
 *  named in the message, never silently dropped (G62). Pure given c ({ name, byId, players }) and nowMs. */
export function seatStarted(slots, c, nowMs) {
  const { started, untimed } = startedSplit(c.players, { nowMs, refMs: slateRefMs(c.name) });
  const noTip = new Set(untimed.map((p) => p.dk_id));
  const out = seatMarked(
    slots,
    new Set([...started].filter((id) => !noTip.has(id))),
  );
  const msg = out.dropped.length
    ? `${out.dropped.length} ${out.dropped.length === 1 ? "man" : "men"} of the lineup you brought in ${out.dropped.length === 1 ? "is" : "are"} not in the slots (${names(out.dropped, c.byId)}): the game has not started. Lock the ones you want to keep.`
    : null;
  return { slots: out.slots, msg };
}

/** Pins man `id` to slot index idx from a picker, after re-reading the server's now (his game may have just started);
 *  a refusal shows as the panel's message. */
export async function lsPin(X, id, idx) {
  const name = X.ctx().name;
  await readNow(X);
  if (name !== X.ctx().name || !X.P.ls) return;
  const c = X.ctx(),
    p = c.byId.get(id),
    v = lsView(X.P, c);
  if (!p) return;
  const out = pinTo(X.P.ls, p, idx, { started: v.started, byId: c.byId });
  if (out.msg) {
    X.P.ls.msg = out.msg;
    X.P.ls.msgMen = null;
    return;
  }
  X.P.ls = { ...X.P.ls, ...out.ls, res: null, msg: null }; // a pin change makes the built lineups out of date
  touched(X.P.ls);
  refresh(X);
}

export function lsUnpin(X, idx) {
  const v = lsView(X.P, X.ctx());
  X.P.ls = { ...X.P.ls, ...unpin(X.P.ls, idx, { started: v.started }), res: null, msg: null };
  touched(X.P.ls);
}

/** A lock from the player list (its lock button or a row click, Adam 9:25 and 9:34 PM 12-08): the man is locked at the position
 *  tab's slot, started or not (lockAt); a man Late optimize put in the lineup is locked where he sits. A refusal is the panel's message. */
export function lsLock(X, id, tab = "ALL") {
  const ls = X.P.ls;
  if (!ls) return;
  if (X.P.running) {
    X.toast?.("A build is running; lock men after it finishes.");
    return;
  }
  const c = X.ctx(),
    p = c.byId.get(id);
  if (!p) return;
  const v = lsView(X.P, c),
    at = ls.slots.indexOf(id),
    idx = tabSlot(tab);
  const out = lockAt(ls, p, idx, { started: v.started });
  if (out.msg) {
    ls.msg = out.msg;
    ls.msgMen = null;
    return;
  }
  X.P.ls = { ...ls, ...out.ls, msg: null };
  if (out.at != null) admit(X.P.ls, id);
  touched(X.P.ls);
  refresh(X);
}

/** Slot i switched to Started (his hand mark), Lock or empty (Adam 7:06 PM 12-14). A hand-marked man is his entry: Build never takes him out as a late entry. */
export function lsMarkSlot(X, i, mode) {
  const ls = X.P.ls;
  if (!ls || X.P.running || ls.slots[i] == null) return;
  const id = ls.slots[i];
  X.P.ls = { ...ls, ...markSlot(ls, i, mode), msg: null };
  if (mode === "started") admit(X.P.ls, id);
  touched(X.P.ls);
  refresh(X);
}

/** Empties slot i (any man: a leftover started man too, since the working lineup is not his entry until he says so). */
export function lsOut(X, i) {
  if (X.P.running || !X.P.ls) return;
  X.P.ls = { ...X.P.ls, ...takeOut(X.P.ls, i), msg: null };
  touched(X.P.ls);
  refresh(X);
}

/** The Lineups box of the section: a whole number from 1 to MAX_COUNT is kept; anything else is marked on the box and not kept. True when the box was this one. */
export function lsInput(X, target) {
  if (!target?.matches?.("[data-lscount]")) return false;
  const t = String(target.value).trim(),
    n = /^\d+$/.test(t) ? Number(t) : NaN;
  const bad = n >= 1 && n <= MAX_COUNT ? null : `Lineups must be a whole number from 1 to ${MAX_COUNT}.`;
  if (!bad) X.P.lsCount = n;
  X.P.lsCountBad = bad;
  target.classList.toggle("bad", Boolean(bad));
  target.title = bad ?? "";
  return true;
}

/** Selects built lineup i (the one Save working lineup keeps); the slots keep only his Started and Lock men (Adam 7:06 PM 12-14), the
 *  built lineups are all drawn under them. A lineup holding a man whose game started after the build is flagged; Build takes him out. */
export function lsPage(X, i) {
  const res = X.P.ls.res;
  res.idx = Math.max(0, Math.min(res.lineups.length - 1, i));
  const ids = res.lineups[res.idx].ids;
  const fresh = startedSince(res.started ?? [], lsView(X.P, X.ctx()).started).filter((id) => ids.includes(id));
  X.P.ls.msg = fresh.length
    ? `This lineup holds ${names(fresh, X.ctx().byId)}, whose game started after the build; Late optimize will take him out.`
    : null;
  X.P.ls.msgMen = fresh;
}

/** Copies lineup i for DraftKings (one line per slot: slot, name, id), saying whether it worked. */
async function lsCopy(X, i) {
  const l = X.P.ls?.res?.lineups[i];
  if (!l) return;
  const text = lineupText(
    l.ids.map((id) => X.ctx().byId.get(id) ?? l.slots.find((m) => m.dk_id === id) ?? { dk_id: id }),
  );
  try {
    await navigator.clipboard.writeText(text);
    X.toast?.(`Lineup ${i + 1} copied for DraftKings.`);
  } catch (e) {
    X.toast?.(`Lineup ${i + 1} could not be copied (${e.message}).`, "err");
  }
}

/** What a Late optimize run sends: with Settings on, every Build setting of the clicked mode plus its Min % and Max % (Adam 9:26 PM
 *  12-08); with Settings off only the count (the server reads no setting or pick of his then). Pure. */
export function lateSettings({ settings, count, plain, limits }) {
  if (plain) return { count };
  return { ...settings, count, ...(limits ? { exposure: limits } : {}) };
}

/**
 * Builds in the mode: re-reads now (a game may have started since), pins every frozen and pinned man, and asks the server
 * to fill the open slots. `post` is the panel's POST helper; the server leaves out every man of a game marked started who is not pinned.
 * `current` is false once the panel has abandoned this build (a move to another slate, even if it has moved back). `mode` is the mode
 * taken at the click (panel.js buildLateSwap), with `settings` read for it then: never the mode on show later (review 11-20, money).
 */
export async function lsBuild(X, settings, post, current = () => true, mode = X.P.mode) {
  const name = X.ctx().name;
  const ls0 = X.P.ls; // the state this build started from; a mode switched off and on again replaces it
  await readNow(X);
  if (name !== X.ctx().name || X.P.ls !== ls0 || !current()) return;
  const byId = X.ctx().byId;
  const v = lsView(X.P, X.ctx());
  const refusal = goneRefusal(v.gone, SLOTS);
  if (refusal) {
    X.P.ls.msg = refusal;
    X.P.ls.msgMen = null;
    return;
  } // fails closed: nothing is sent, and his slot is never filled for him
  // A man whose game started before the last refresh saw him in the slots came in after his tip: DraftKings would refuse
  // that entry, so he is taken out and named, and nothing is built.
  const late = lateEntries({ slots: X.P.ls.slots, started: v.started, snap: X.P.ls.snap });
  if (late.length) {
    X.P.ls.slots = X.P.ls.slots.map((id) => (late.includes(id) ? null : id));
    X.P.ls.userPins = X.P.ls.userPins.filter((i) => X.P.ls.slots[i] != null);
    X.P.ls.res = null;
    X.P.ls.msg = `Taken out, his game started before he was in the lineup: ${names(late, byId)}. Late optimize again.`;
    X.P.ls.msgMen = late;
    refresh(X);
    return;
  }
  const rev = X.P.ls.rev,
    plain = X.P.ls.plain === true;
  const sent = lateSettings({
    settings,
    count: countOf(X.P),
    plain,
    limits: sentLimits(X.P.limByMode?.[mode] ?? {}, byId),
  });
  const out = await post(X, "optimize", {
    mode,
    settings: { ...sent, pinned: v.pinned },
    lateSwap: true,
    startedGames: v.startedGames,
    ...(plain ? { plain: true } : {}),
  });
  if (name !== X.ctx().name || !X.P.ls || !current()) return;
  // A lock, take-out, page, load, started mark or Cash/GPP switch (the counter), or a new entry (a replaced state object): the result is stale.
  if (X.P.ls !== ls0 || X.P.ls.rev !== rev) {
    X.P.ls.msg = "The working lineup changed during the build; build again.";
    X.P.ls.msgMen = null;
    return;
  }
  const prev = X.P.ls.res;
  if (!out.lineups.length && prev?.lineups.length) {
    X.P.ls.res = { ...prev, note: out.note ?? null, partial: out.partial ?? null, error: null, kept: true };
    X.P.ls.msg = null;
    refresh(X);
    return;
  } // nothing built (a stop, or a note saying why): the lineups on show stay, the note at the foot of the tab
  X.P.ls.res = {
    idx: 0,
    mode,
    plain,
    pinned: v.pinned,
    started: [...v.started],
    lineups: out.lineups.map((l) => ({ ...l, ids: l.slots.map((p) => p.dk_id) })),
    note: out.note ?? null,
    partial: out.partial ?? null,
    error: null,
    skipped: out.skipped ?? [],
    droppedLocks: out.late_swap?.dropped_locks ?? [],
    unexcluded: out.late_swap?.pinned_not_excluded ?? [],
    limitsDropped: out.late_swap?.limits_dropped ?? [],
    noLate: out.late_swap?.no ?? null, // the late swap NO list as applied (lineup/no-list.js noForBuild, Adam 5:28 PM 11-19)
    rerun: out.rerun ?? null,
    late: lateRecord(X.P.ls.slots, v, { mode, plain }), // what the run is kept with as a "Late" build (Adam 7:17 PM 12-14)
  };
  X.P.ls.msg = null; // the built lineups are drawn under the slots (resultsHtml); the slots keep only his marked men
  refresh(X);
}

/** A Late Optimize run's record (slate/builds.js checkLate): the board mode it ran in, the time, the Started men (frozen slots) and the Lock
 *  men (the other pins) by dk_id, and the games marked started. slots: the working lineup's dk_ids; v: lsView's answer. Pure. */
export function lateRecord(slots, v, { mode, plain, at = Date.now() }) {
  const ids = (frozen) => slots.filter((id, i) => id != null && v.pinned[id] != null && v.frozen.has(i) === frozen);
  return { mode, at, plain: plain === true, started: ids(true), lock: ids(false), started_games: [...v.startedGames] };
}

/** Reopens the kept Late run `b` (a "Late" build) in the panel: its lineups are drawn in full under the slots and the DK file reads them. The
 *  games it was built with count as started, so a game that started since still stops the download (lsDownloadProblem). */
export function lsOpenRun(X, b) {
  const ls = X.P.ls,
    late = b?.late;
  if (!ls || !late || X.P.running) return;
  const c = X.ctx(),
    first = b.lineups[0]?.ids ?? [];
  const pinned = Object.fromEntries(
    [...late.started, ...late.lock].filter((id) => first.includes(id)).map((id) => [id, SLOTS[first.indexOf(id)]]),
  );
  const sum = (men, k) => (men.every((m) => typeof m?.[k] === "number") ? men.reduce((t, m) => t + m[k], 0) : null);
  ls.res = {
    idx: 0,
    mode: late.mode,
    plain: late.plain === true,
    pinned,
    started: [...startedOfGames(c.players, late.started_games)],
    lineups: b.lineups.map((l) => {
      const men = l.ids.map((id) => c.byId.get(id) ?? l.men?.find((m) => m.dk_id === id) ?? { dk_id: id, stale: true });
      return { ids: [...l.ids], slots: men, projection: sum(men, "projection"), salary: sum(men, "salary") };
    }),
    note: b.note ?? null,
    partial: b.partial ?? null,
    error: null,
    skipped: b.skipped ?? [],
    droppedLocks: [],
    unexcluded: [],
    limitsDropped: [],
    noLate: null,
    rerun: b.rerun ?? null,
    late,
    runId: b.id,
    kept: true,
  };
  X.P.mode = late.mode;
  ls.msg = null;
  touched(ls);
}

/** Before the DK file is written: re-reads now; when a game has started since the build, returns the refusal (the built
 *  lineups may hold men DraftKings no longer lets in), else null. */
export async function lsDownloadProblem(X) {
  await readNow(X);
  const res = X.P.ls?.res;
  if (!res) return "Nothing built in late swap mode yet.";
  const fresh = startedSince(res.started ?? [], lsView(X.P, X.ctx()).started);
  if (!fresh.length) return null;
  const games = [...new Set(fresh.map((id) => X.ctx().byId.get(id)?.game ?? id))].sort();
  return `${games.join(", ")} started after these lineups were built; build again before downloading.`;
}

/** The DK file in the mode: re-read now first; a game that started since the build refuses the file (build again).
 *  Returns the refusal to show, or null when the file may be written. */
export async function lsDownloadRefusal(X) {
  let problem;
  try {
    problem = await lsDownloadProblem(X);
  } catch (e) {
    problem = `could not read the server's time (${e.message})`;
  }
  return problem ? `DK file not written. ${problem}` : null;
}

/** A started mark flipped for one game (Adam 9:25 PM 12-08): his mark rules over the tip time from now on. */
function lsMark(X, game) {
  const g = lsView(X.P, X.ctx()).games.find((x) => x.game === game);
  if (!g) return;
  X.P.ls = { ...X.P.ls, marks: { ...(X.P.ls.marks ?? {}), [game]: !g.started }, msg: null };
  touched(X.P.ls);
  refresh(X);
}

/**
 * The panel's clicks in the mode: its own locks, take-outs, started marks, count, Settings switch, list, copy, save and load. True
 * when the click was one of these; build, CSV, delete and the settings are shared (panel.js). `own` is the panel's { render, post,
 * loadSlots } (panel.js), passed in so this file never imports panel.js back.
 */
export function lsClick(X, d, own) {
  const { P } = X,
    ls = P.ls;
  const redraw = () => {
    own.render(X);
    X.onLateSwap();
  }; // the table's locks follow the working lineup
  const idle = !P.running; // locks and marks are off while a build runs (a change then would be lost)
  switch (d.op) {
    // A Cash/GPP switch counts as a change: a build still running for the other mode is discarded, not shown.
    case "mode": // off during a build, as outside late swap (panel.js; review 11-20, money): a build reads the mode it was clicked in
      if (P.running) {
        X.toast("A build is running; switch Cash or GPP after it finishes.");
        return true;
      }
      ls.res = null;
      touched(ls);
      Object.assign(P, { mode: d.m, showSkipped: false });
      own.render(X);
      return true;
    case "lsunpin":
      if (idle) lsUnpin(X, +d.i);
      redraw();
      return true;
    case "lsgone":
      if (idle) lsTakeOut(X, +d.i);
      redraw();
      return true;
    case "lsout":
      if (idle) lsOut(X, +d.i);
      redraw();
      return true;
    case "lskeep":
      if (idle) {
        P.ls = { ...ls, ...keepAt(ls, +d.i) };
        touched(P.ls);
      }
      redraw();
      return true;
    case "lsclear":
      if (idle) {
        P.ls = { ...ls, slots: new Array(N).fill(null), userPins: [], handStarted: [], msg: null };
        touched(P.ls);
        refresh(X);
      }
      redraw();
      return true;
    case "lsmark":
      if (idle) lsMarkSlot(X, +d.i, d.m);
      redraw();
      return true;
    case "lsopen":
      lsOpenRun(X, (P.builds ?? []).find((b) => b.id === d.b));
      redraw();
      return true;
    case "lsall":
      P.lsShowAll = !P.lsShowAll;
      own.render(X);
      return true;
    case "lsgame":
      if (idle) lsMark(X, d.g);
      redraw();
      return true;
    case "lsplain":
      ls.plain = !ls.plain;
      own.render(X);
      return true;
    case "lscount":
      P.lsCount = Math.max(1, Math.min(MAX_COUNT, countOf(P) + Number(d.s)));
      P.lsCountBad = null;
      own.render(X);
      return true;
    case "lscopy":
      lsCopy(X, +d.i);
      return true;
    case "lspage":
      if (idle) lsPage(X, +d.i);
      redraw();
      return true;
    case "lsprev":
      if (idle) lsPage(X, ls.res.idx - 1);
      redraw();
      return true;
    case "lsnext":
      if (idle) lsPage(X, ls.res.idx + 1);
      redraw();
      return true;
    // The pins go with it (a started man keeps his slot when the server seats the saved lineup), so choosing it later is not refused.
    case "save":
      // The selected built lineup, with the pins it was built under (its men sit in those slots), not today's marks.
      savedCall(X, { slots: ls.res.lineups[ls.res.idx ?? 0].ids, mode: ls.res.mode, pinned: ls.res.pinned ?? {} }, "save the lineup", own);
      return true;
    case "load": {
      // Seated for late swap first, as on the way in, so the frozen slots match the DraftKings entry the CSV wrote.
      const l = P.saved.find((x) => x.id === d.id);
      // Loading is Adam declaring his entry, so every slot is taken as it is (declare); a build in flight is discarded.
      if (l) {
        const seat = seatStarted(own.loadSlots(l, X.ctx().byId), X.ctx(), lsView(P, X.ctx()).nowMs);
        P.ls = { ...ls, slots: seat.slots, userPins: [], handStarted: [], res: null, msg: seat.msg };
        touched(P.ls);
        refresh(X, { declare: true });
      }
      redraw();
      if (l) own.showSlots?.(X);
      return true;
    }
  }
  return false;
}
