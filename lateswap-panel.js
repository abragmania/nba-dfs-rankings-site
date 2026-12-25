// The optimizer panel in late swap mode, Late Optimize (Adam, 2026-10-29, layout A: a switch in the page header; reworked 9:22-9:34 PM
// 12-08). The panel shows the working lineup's 8 slots (Adam 12:26 PM 12-19): a man whose game has started, or whom he marks Started, stays in
// his slot; a Lock is in every lineup at whatever spot works, so his slot is only where he is drawn; an empty slot is open. Late optimize fills
// the rest from games not marked started. Which games have started is his mark per game, a game whose tip has passed marked
// by default (late-optimize.js gameMarks). "Now" comes from the server (GET /api/now), so a test clock there reaches the page too.
// The markup is late-optimize-view.js. Outside the mode none of this runs.
import { SLOTS, MAX_COUNT, setKey } from "./slots.js?v=f312f1483069";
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
  startedSince,
  rememberSlots,
  goneSlots,
} from "./lateswap.js?v=f312f1483069";
import {
  gameMarks,
  startedOfGames,
  keepAt,
  markSlot,
  tabSlot,
  slotState,
  lineupText,
  menNames,
  savedLine,
} from "./late-optimize.js?v=f312f1483069";
import { lockAt, takeOut, seatLike } from "./late-place.js?v=f312f1483069";
import { lockButton } from "./late-optimize-view.js?v=f312f1483069";
import { names } from "./lateswap-notes.js?v=f312f1483069";
import { loadLate, keepNote, fetchLate, holdLate, waitLate, markSeated } from "./late-keep.js?v=f312f1483069";
import { asked, lateCopyLine, savedCall, savedLetterOf } from "./saved-panel.js?v=f312f1483069";
import {
  replacingLine,
  seatStarted,
  seatChosen,
  waitingOf,
  seatBrought,
  broughtLine,
  keepHeld,
  letGoLine,
} from "./late-seat.js?v=f312f1483069";
import { builtOnOf, heldOf, latePinsOf, savedMen } from "./recent-builds.js?v=f312f1483069";
import { clearLoad } from "./late-load.js?v=f312f1483069";
import { oldRefusal } from "./build-stamps.js?v=f312f1483069";
export { replacingLine, seatStarted, seatChosen }; // moved to late-seat.js (file split at a seam, 12-15); their callers keep this path

const N = SLOTS.length;
const REDRAW_MS = 30_000; // the page redraws at least this often in the mode, and at each tip
/** Late optimize's own lineup count (Adam 9:27 PM 12-08), apart from Build's; 5 until he types one. */
export const countOf = (P) => P.lsCount ?? 5;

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
  // Only a Started man is pinned to his slot (Adam 12:26 PM 12-19): his Lock marks never pin.
  const { pinned, frozen } = pinsOf({ slots: ls.slots, started });
  const byGame = new Set(frozen);
  // A man he marked Started by hand is a pin and a frozen slot too (Adam 7:06 PM 12-14); `hand` tells his mark from a tip.
  const hand = new Set((ls.handStarted ?? []).filter((id) => ls.slots.includes(id)));
  ls.slots.forEach((id, i) => {
    if (hand.has(id)) {
      frozen.add(i);
      pinned[id] = SLOTS[i];
    }
  });
  // Every other seated man is a Lock, marked or not (walkthrough 12-15, fault 1: the run is sent exactly what the panel draws, so a man
  // seated by a game mark he then took off, or by a record with no Lock mark, is never dropped): in every lineup, at any spot.
  const locks = new Set(ls.slots.flatMap((id, i) => (id != null && !frozen.has(i) ? [i] : [])));
  const lateLocks = [...new Set([...locks].map((i) => ls.slots[i]))];
  // A man still carrying a Lock mark whose game has started is Started in a seat the page chose; S, a move or a take-out settles it.
  const check = new Set([...byGame].filter((i) => (ls.userPins ?? []).includes(i) && !hand.has(ls.slots[i])));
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
    byGame,
    hand,
    locks,
    lateLocks,
    held: [...Object.keys(pinned), ...lateLocks],
    check,
    men,
    gone,
    busy: P.running === true,
    inLineup: new Map(ls.slots.map((id, i) => [id, i]).filter(([id]) => id != null)),
  };
}

/** Reads the server's now into the mode's clock (the page clock keeps it moving between reads). The page clock is
 *  performance.now(), which never steps backwards when the computer's clock is reset, so the page's now cannot freeze. */
export async function readNow(X) {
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

/** A row by id from men on hand (a lineup's built men), else one this page has held, else the name saved with the lineup (a row with no tip). */
const rowFrom = (men, c) => (id) => {
  const mine = men?.find((p) => p?.dk_id === id && p.name) ?? null;
  return mine?.tip ? mine : (c.knownRow?.(id) ?? mine);
};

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
  ls.saveNote = null; // the lines about the last Save and DK file are about lineups that may no longer be the ones on show
  ls.csvNote = null;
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
    if (!X.P.running) seatWaiting(X); // a game of the lineup brought in tipped: its men are in his entry now (a build running waits for the next tick)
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

/** The table row's lock in the mode (board.js puts it in the row's control cell); the tab picks the slot of a Started man only. */
export function rowPin(p, v, tab = "ALL") {
  return lockButton(p, v, tab);
}

/** Switches the mode on: reads now from the server, starts from the shown lineup's men (startSlots); his own marks kept for this
 *  slate (late-keep.js) come back instead, and what could not be restored is said. The newer act wins (third walkthrough 12-15): a lineup
 *  he chose on a card, or a saved one he loaded since the mode was last on (loadedAt: when, late-load.js), replaces the kept marks, with a line
 *  saying so, unless marks saved elsewhere are newer still; kept marks with nobody in the slots (cleared, or never filled) are no marks at
 *  all, and only their game marks are used. say: words about the lineup brought in (its excluded men). */
export async function enterLateSwap(X, men, { chosen = false, loadedAt = null, late = null, say = null } = {}) {
  const name = X.ctx().name;
  // The server's copy of his marks wins over this browser's (item 1, 12-14), read after any send of his still on its way (money review 12-15).
  const [now, server] = await Promise.all([X.api("/api/now"), waitLate(X).then(() => fetchLate(X, name))]);
  if (name !== X.ctx().name) return;
  const c = X.ctx(),
    kept = loadLate(X, name, server); // his own marks from before a reload (fix 2): they win over the lineup brought in by the switch
  const games = kept.keep?.marks ?? {},
    seat = seatChosen(startSlots(men), c, now.now_ms, games, late);
  // Late swap on a lineup card (chosen, walkthrough 12-15 fault 4) is his choice of entry: that lineup replaces the kept marks, said in the message.
  const brought = chosen || (loadedAt != null && !(server.at > loadedAt)),
    own = brought || !(kept.keep?.slots.some((id) => id != null) || kept.keep?.waiting) ? null : kept.keep, // men still waiting for their game are his marks too
    slots = own ? own.slots : seat.slots;
  const swapNote = brought ? replacingLine(kept.keep?.slots ?? [], seat.slots, c.byId) : null;
  X.P.ls = {
    clock: { serverMs: now.now_ms, pageMs: performance.now() },
    injected: now.injected === true,
    slate: name,
    slots,
    last: rememberSlots(slots, c.byId, new Set(), null, rowFrom(men, c)),
    userPins: own ? own.userPins : seat.userPins,
    handStarted: own ? own.handStarted : seat.handStarted,
    marks: own ? own.marks : games,
    // the lineup's men left out until their game starts (seatWaiting); restored with his kept marks (late-keep.js), a fresh lineup's own otherwise
    waiting: own ? (own.waiting ?? null) : waitingOf(startSlots(men), seat.slots),
    plain: false,
    res: null,
    // a card chosen while the server could not be read says so too (money review 12-15, item 4); waiting men a restore could not keep are named (kept.waitNote)
    msg: brought
      ? [kept.note, swapNote, say, seat.msg].filter(Boolean).join(" ") || null
      : [
          keepNote(kept.bad, kept.gone) ??
            kept.note ??
            (own ? null : [say, seat.msg].filter(Boolean).join(" ") || null),
          own ? kept.waitNote : null,
        ]
          .filter(Boolean)
          .join(" ") || null,
    snap: null,
    rev: 0,
  };
  clearLoad(X, name); // from here his marks are the newer act, until he loads a lineup again
  // A lineup brought in by the switch is never unsent by itself (money review 12-15); one he chose on a card or loaded is his own change of
  // marks, unless the server could not be read: then its game marks may be older than the server's (item 4).
  markSeated(X, name, brought ? !server.err : kept.unsent);
  if (server.err) holdLate(X, name); // the server could not be read: these marks may be older than its own, so none is sent until he changes one (money review 12-15)
  refresh(X, { declare: true }); // the lineup Adam brings in is his entry: its started men were in before their tips
}

/** Late swap on a lineup card while the mode is already on (fault 4): the card's lineup replaces the slots at once, his game marks stay, and
 *  the mode never switches off. A build running refuses it. */
export function lsReplace(X, men, late = null) {
  const ls = X.P.ls;
  if (!ls) return;
  if (X.P.running) {
    X.toast?.("A build is running; start late swap from a lineup after it finishes.");
    return;
  }
  const c = X.ctx(),
    seat = seatChosen(startSlots(men), c, lsView(X.P, c).nowMs, ls.marks, late); // a Late run's held men stay (money review 12-15, item 1)
  const note = replacingLine(ls.slots, seat.slots, c.byId);
  X.P.ls = {
    ...ls,
    slots: seat.slots,
    last: rememberSlots(seat.slots, c.byId, new Set(), ls.last, rowFrom(men, c)),
    userPins: seat.userPins,
    handStarted: seat.handStarted,
    waiting: waitingOf(startSlots(men), seat.slots),
    res: null,
    msg: [note, seat.msg].filter(Boolean).join(" ") || null,
    msgMen: null,
  };
  touched(X.P.ls);
  refresh(X, { declare: true });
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

/** A lock from the player list (its lock button or a row click; late-place.js lockAt): a man not started becomes a Lock at any spot, a Started
 *  man goes to the position tab's slot, the Locks moving out of his way. A refusal is the panel's message, and a toast where he pressed. */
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
  const v = lsView(X.P, c);
  const out = lockAt(ls, p, tabSlot(tab), {
    started: new Set([...v.started, ...v.hand]),
    rowOf: (man) => c.byId.get(man) ?? ls.last?.[man]?.row ?? null,
  });
  if (out.msg) {
    ls.msg = out.msg;
    ls.msgMen = null;
    X.toast?.(out.msg);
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

/** Draws the Lock men where the selected lineup seats them, so a Lock whose game then starts is drawn where that lineup has him. */
export function seatSelected(X) {
  const ls = X.P.ls,
    l = ls.res?.lineups[ls.res.idx];
  if (l) Object.assign(ls, seatLike(ls, l.ids, new Set(Object.keys(lsView(X.P, X.ctx()).pinned))));
}

/** Selects built lineup i (the one Save working lineup keeps); the slots keep only his Started and Lock men (Adam 7:06 PM 12-14), each Lock
 *  drawn where that lineup seats him; the built lineups are all drawn under them. A lineup holding a man Late optimize added whose game started
 *  after the build is flagged; Build takes him out. */
export function lsPage(X, i) {
  const res = X.P.ls.res;
  if (!res?.lineups.length) return;
  res.idx = Math.max(0, Math.min(res.lineups.length - 1, i));
  X.P.ls.saveNote = null; // the Save and file lines named the lineup selected before
  X.P.ls.csvNote = null;
  seatSelected(X);
  const ids = res.lineups[res.idx].ids;
  const fresh = startedSince(res.started ?? [], lsView(X.P, X.ctx()).started).filter(
    (id) => ids.includes(id) && !X.P.ls.slots.includes(id), // a man in his slots stays: he is Started there now
  );
  X.P.ls.msg = fresh.length
    ? `This lineup holds ${names(fresh, X.ctx().byId)}, whose game started after the build; Late optimize will take him out.`
    : null;
  X.P.ls.msgMen = fresh;
}

/** When the server saved nothing new because the same men in the same mode are already saved (store.js: `already`): "Lineup 2 is already
 *  saved as Lineup C (GPP); nothing new was saved." (walkthrough 12-15, fault 6), else null. out: the save's answer; P: svNames, saved. Pure. */
export function twinLine(out, ids, mode, n, P) {
  if (!(out?.already > 0) || out.saved > 0) return null;
  const twin = (out.lineups ?? []).find((x) => x.mode === mode && setKey(x.slots ?? []) === setKey(ids));
  if (!twin) return `Lineup ${n} is already saved (${mode}); nothing new was saved.`;
  const label = P.svNames?.[twin.id] ?? `Lineup ${savedLetterOf(twin, out.lineups)}`;
  return `Lineup ${n} is already saved as ${label} (${mode}); nothing new was saved.`;
}

/** Saves lineup `at` of the run `res`, both as they were at the click. A run that is old by now (a later one made none, here or in another
 *  window) is refused (landmine 1, 12-15). */
function lsSave(X, res, at, own) {
  const now = X.P.ls?.res,
    old = res.failed ?? (res.runId != null && now?.runId === res.runId ? now.failed : null);
  if (old) return X.toast?.(oldRefusal({ failed: old }, "Not saved."), "err");
  const l = res.lineups[at],
    line = savedLine(at + 1, res.lineups.length, res.mode, menNames(l, X.ctx().byId));
  // One confirmation, in the panel (fault 5, 12-15); a lineup the server already holds is named, never relabelled (fault 6).
  const late = heldOf(res.late, l.ids), // its Started and Lock men are kept with it (second walkthrough 12-15)
    on = builtOnOf(res),
    body = {
      slots: l.ids,
      mode: res.mode,
      pinned: latePinsOf(res, l.ids) ?? res.pinned ?? {},
      ...(late ? { late } : {}),
      ...(on ? { built_on: on } : {}),
    };
  savedCall(X, body, "save the lineup", own, (out) => {
    if (X.P.ls) X.P.ls.saveNote = lateCopyLine(out, X.P)?.text ?? twinLine(out, l.ids, res.mode, at + 1, X.P) ?? line;
    // the saved lineup is his entry now: a waiting man it does not hold in his slot no longer comes in at his tip (money review 12-24, item 1)
    forgetUnheld(X, [own.seatedIds ? own.seatedIds(l.ids, body.pinned, X.ctx().byId) : l.ids], "the lineup you saved");
    return true;
  });
}

/** Lets go of the waiting men the lineups he has taken out (the DK file, a saved Late lineup; each 8 dk_ids in the slots written) do not hold in
 *  their slot (late-seat.js keepHeld), naming them in the panel's message. True when any was let go. */
export function forgetUnheld(X, lineups, where) {
  const ls = X.P.ls;
  if (!ls?.waiting) return false;
  const out = keepHeld(ls.waiting, lineups);
  if (!out.dropped.length) return false;
  const line = letGoLine(out.dropped, X.ctx().byId, where);
  X.P.ls = { ...ls, waiting: out.waiting, msg: [ls.msg, line].filter(Boolean).join(" "), msgMen: null };
  return true;
}

/** Copies lineup i for DraftKings (one line per slot: slot, name, id), saying whether it worked. */
async function lsCopy(X, i, own = null) {
  const l = X.P.ls?.res?.lineups[i];
  if (!l) return;
  if (X.P.ls.res.failed) return X.toast?.(oldRefusal(X.P.ls.res, "Not copied."), "err");
  const text = lineupText(
    l.ids.map((id) => X.ctx().byId.get(id) ?? l.slots.find((m) => m.dk_id === id) ?? { dk_id: id }),
  );
  try {
    await navigator.clipboard.writeText(text);
    X.toast?.(`Lineup ${i + 1} copied for DraftKings.`);
    if (forgetUnheld(X, [l.ids], "the lineup you copied")) own?.render(X); // copied for his entry, as the DK file
  } catch (e) {
    X.toast?.(`Lineup ${i + 1} could not be copied (${e.message}).`, "err");
  }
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
    late.started.filter((id) => first.includes(id)).map((id) => [id, SLOTS[first.indexOf(id)]]), // a Lock has no slot of his own (late.lock names him)
  );
  const sum = (men, k) => (men.every((m) => typeof m?.[k] === "number") ? men.reduce((t, m) => t + m[k], 0) : null);
  ls.res = {
    idx: 0,
    mode: late.mode,
    plain: late.plain === true,
    pinned,
    started: [...startedOfGames(c.players, late.started_games)],
    // The men as the run answered with them, so the total is the one it was built at (landmine 3, 12-15); one with no kept row is the board's.
    lineups: b.lineups.map((l) => {
      const men = l.ids.map((id) => l.men?.find((m) => m.dk_id === id) ?? c.byId.get(id) ?? { dk_id: id, stale: true });
      return { ids: [...l.ids], slots: men, men, projection: sum(men, "projection"), salary: sum(men, "salary") };
    }),
    failed: b.failed ?? null,
    note: b.note ?? null,
    partial: b.partial ?? null,
    error: null,
    skipped: b.skipped ?? [],
    droppedLocks: [],
    unexcluded: [],
    limitsDropped: [],
    noLate: null,
    rerun: b.rerun ?? null,
    used: b.used ?? null,
    late,
    runId: b.id,
    kept: true,
  };
  X.P.mode = late.mode;
  ls.msg = null;
  touched(ls);
}

/** A started mark flipped for one game (Adam 9:25 PM 12-08): his mark rules until its tip; a game that has tipped stays Started (landmine 2, 12-15). */
function lsMark(X, game) {
  const g = lsView(X.P, X.ctx()).games.find((x) => x.game === game);
  if (!g) return;
  if (g.tipped) {
    X.toast?.(`${game} has tipped, so it stays Started.`);
    return;
  }
  X.P.ls = { ...X.P.ls, marks: { ...(X.P.ls.marks ?? {}), [game]: !g.started }, msg: null };
  touched(X.P.ls);
  seatWaiting(X); // the lineup's men of a game just marked Started come into their slots, as when the mark came first
  refresh(X);
}

/** The men of the lineup he brought in who were left out because their game had not started, seated now it has (late-seat.js seatBrought), each admitted
 *  to his entry (he was in the lineup he declared); what is seated, or could not be, is the panel's message. True when anything changed. */
export function seatWaiting(X) {
  const ls = X.P.ls;
  if (!ls?.waiting) return false;
  const c = X.ctx(),
    v = lsView(X.P, c);
  const out = seatBrought(ls.slots, ls.waiting, v.started);
  if (!out.seated.length && !out.blocked.length && sameIds(out.waiting, ls.waiting)) return false;
  const line = broughtLine(out, c.byId, (i) => SLOTS[i]);
  X.P.ls = {
    ...ls,
    slots: out.slots,
    waiting: out.waiting,
    ...(line ? { msg: line, msgMen: null } : {}),
  };
  for (const id of out.seated) admit(X.P.ls, id);
  if (out.seated.length) touched(X.P.ls);
  return true;
}
const sameIds = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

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
        P.ls = { ...ls, slots: new Array(N).fill(null), userPins: [], handStarted: [], waiting: null, msg: null }; // Clear lets go of the lineup brought in too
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
      lsOpenRun(
        X,
        (P.builds ?? []).find((b) => b.id === d.b),
      );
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
      asked(X, own, () => lsCopy(X, +d.i, own));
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
      // The selected built lineup, its Started and Lock men held where it seats them, not where today's marks do.
      if (ls.res?.lineups.length) {
        // The lineup is read once, here, from the selected index at this click; the line on the page names it (walkthrough 12-14, fix 4).
        const res = ls.res,
          at = res.idx ?? 0;
        asked(X, own, () => lsSave(X, res, at, own));
      }
      return true;
    case "load": {
      // In the slots it was saved in, which its DK file and its spots hold, with the Started and Lock men saved with a Late lineup.
      const l = P.saved.find((x) => x.id === d.id);
      // Loading is Adam declaring his entry, so every slot is taken as it is (declare); a build in flight is discarded.
      if (l) {
        const c = X.ctx(),
          slots = own.loadSlots(l, c.byId),
          seat = seatChosen(slots, c, lsView(P, c).nowMs, ls.marks, heldOf(l.late, l.slots));
        P.ls = {
          ...ls,
          slots: seat.slots,
          last: rememberSlots(seat.slots, c.byId, new Set(), ls.last, rowFrom(savedMen(l, c.byId), c)),
          userPins: seat.userPins,
          handStarted: seat.handStarted,
          waiting: waitingOf(slots, seat.slots),
          res: null,
          msg: seat.msg,
        };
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
