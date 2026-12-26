// Late Optimize keeps Adam's own marks across a reload (walkthrough 12-14, fix 2): the men in its slots, his Lock pins, his hand Started
// marks and his started-game marks, per slate. Since walkthrough 12-14 item 1 they are kept on the server (GET/POST
// /api/slate/<name>/late-marks, server/slate/late-marks.js), so another browser and a cleared cache get them back; this browser's
// storage stays as an offline copy and the server copy wins, except over a change of his the server has not saved yet (`unsent`, money
// review 12-15). On the public site the same route runs in the browser (site-src/shim/fs.js).
// Pure helpers plus small storage and server steps; a stored record that cannot be used is counted and said (G62), never silently dropped.
import { SLOTS } from "./slots.js?v=9f50b7717578";

export const lateKey = (slate) => `nbaboard.late.${slate}`;
const marksUrl = (slate) => `/api/slate/${encodeURIComponent(slate)}/late-marks`;
export const MARKS_WAIT_MS = 4000;

/** The marks call's answer, or a refusal once MARKS_WAIT_MS pass: a marks read or save never holds up Late Optimize, a build or a slate move. */
export function inTime(p, ms = MARKS_WAIT_MS) {
  let t;
  const late = new Promise((_, no) => {
    t = setTimeout(() => no(new Error(`no answer in ${ms / 1000} seconds`)), ms);
    t.unref?.();
  });
  return Promise.race([Promise.resolve(p), late]).finally(() => clearTimeout(t));
}

/** The part of the mode's state that is his own marks: slots, Lock marks (userPins, the slots they are drawn in), hand Started marks, started-game marks. Pure. */
export const packLate = (ls) => ({
  slots: ls.slots,
  userPins: ls.userPins,
  handStarted: ls.handStarted ?? [],
  marks: ls.marks ?? {},
  waiting: ls.waiting ?? null, // the men of a lineup brought in who wait for their game (lateswap-panel.js seatWaiting): this browser's copy only, the server keeps none
});

/** The marks as the server keeps them: each slot null or { id, mark } with mark "started" (his hand mark), "lock" (his Lock) or "open"
 *  (seated with no mark of his: held only by his game's tip), and the game marks. Pure. */
export function toServerMarks(ls) {
  const hand = new Set(ls.handStarted ?? []),
    pins = new Set(ls.userPins ?? []);
  return {
    slots: ls.slots.map((id, i) =>
      id == null ? null : { id, mark: hand.has(id) ? "started" : pins.has(i) ? "lock" : "open" },
    ),
    games: { ...(ls.marks ?? {}) },
  };
}

/** One slate's marks as one text, the key every send and every "the server holds this" is told by. Pure. */
export const serverKey = (slate, ls) => `${slate}|${JSON.stringify(toServerMarks(ls))}`;

/** The server's record ({ slots, games }) in the page's own shape (packLate's), for readLateRecord. A Started man is a pin too (markSlot). Pure. */
export function fromServerMarks(rec) {
  const slots = (rec?.slots ?? []).map((s) => s?.id ?? null);
  const at = (marks) => (rec?.slots ?? []).flatMap((s, i) => (s && marks.includes(s.mark) ? [i] : []));
  return {
    slots,
    userPins: at(["started", "lock"]),
    handStarted: at(["started"]).map((i) => slots[i]),
    marks: { ...(rec?.games ?? {}) },
  };
}

/**
 * A stored record read back. byId: the slate's men now. Returns { keep } (the marks to restore, or null when nothing was stored), { gone }
 * (how many stored men are no longer on the slate: still seated, see readLateRecord), { bad } (why the record could not be read, or null)
 * and { unsent } (this browser's copy holds a change the server has not saved). Pure.
 */
export function readLate(text, byId) {
  if (text == null) return { keep: null, gone: 0, bad: null, unsent: false };
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { keep: null, gone: 0, bad: `could not be read (${e.message})`, unsent: false };
  }
  return { ...readLateRecord(raw, byId), unsent: raw?.unsent === true };
}

/** readLate's answer for a record already parsed (this browser's copy, or the server's through fromServerMarks). A man no longer on the slate
 *  keeps his slot, his pin and his hand mark (money review 12-15): lsView draws him as gone and Build refuses until Adam takes him out, so his
 *  slot never opens for a Late build by itself. Pure. */
export function readLateRecord(raw, byId) {
  const slots = raw?.slots;
  if (
    !Array.isArray(slots) ||
    slots.length !== SLOTS.length ||
    slots.some((id) => id != null && typeof id !== "string")
  )
    return { keep: null, gone: 0, bad: "is not a lineup of 8 slots" };
  const seat = slots.map((id) => id ?? null);
  const gone = seat.filter((id) => id != null && !byId.has(id)).length;
  const userPins = (Array.isArray(raw.userPins) ? raw.userPins : []).filter(
    (i) => Number.isInteger(i) && i >= 0 && i < SLOTS.length && seat[i] != null,
  );
  const handStarted = (Array.isArray(raw.handStarted) ? raw.handStarted : []).filter((id) => seat.includes(id));
  const marks = Object.fromEntries(
    Object.entries(raw.marks && typeof raw.marks === "object" ? raw.marks : {}).filter(
      ([, v]) => typeof v === "boolean",
    ),
  );
  const w = waitingIn(raw.waiting, seat);
  const any = seat.some((id) => id != null) || Object.keys(marks).length > 0 || w.waiting != null;
  return {
    keep: any ? { slots: seat, userPins, handStarted, marks, ...(w.waiting ? { waiting: w.waiting } : {}) } : null, // waiting only when there is one
    gone,
    bad: null,
    ...(w.bad ? { waitBad: w.bad } : {}),
  };
}

/** A kept waiting list read back: 8 slots of a dk_id or null, none already seated (he is in the slots by then). { waiting (or null), bad (why a
 *  list there could not be used, or null) }. Pure. */
function waitingIn(raw, seat) {
  if (raw == null) return { waiting: null, bad: null };
  if (!Array.isArray(raw) || raw.length !== SLOTS.length || raw.some((id) => id != null && typeof id !== "string"))
    return { waiting: null, bad: "the men waiting for their game could not be read" };
  const left = raw.map((id) => (id != null && !seat.includes(id) ? id : null));
  return { waiting: left.some((id) => id != null) ? left : null, bad: null };
}

/** The words for waiting men a restore could not keep, or null (G62). ids: the men; why: the reason. Pure. */
export function waitLostLine(ids, byId, why) {
  if (!ids.length) return null;
  const one = ids.length === 1;
  return `${ids.map((id) => byId.get(id)?.name ?? id).join(", ")} ${one ? "was" : "were"} waiting for ${one ? "his" : "their"} game and will no longer come into the slots by ${one ? "himself" : "themselves"}: ${why}. Lock ${one ? "him" : "them"} if you want ${one ? "him" : "them"}.`;
}

/**
 * Reads the server's copy of this slate's marks. Returns { rec } (the server's record, or null when it keeps none) or { err } (why it could
 * not be read: the caller falls back to this browser's copy, says so, and holds back sends with holdLate). A good read remembers what the
 * server holds, so a store sends only what differs, and lifts the hold of an earlier failure (a new start).
 */
export async function fetchLate(X, name) {
  if (!X.marksApi) return { rec: null }; // no server for the marks: this browser's copy alone, as before
  try {
    const got = await inTime(X.marksApi(marksUrl(name)));
    if (got?.unreadable) return { err: got.unreadable };
    const rec = Array.isArray(got?.slots) ? { slots: got.slots, games: got.games ?? {} } : null;
    const knew = X.lateSent;
    X.lateSent = rec ? `${name}|${JSON.stringify(rec)}` : null;
    X.lateTried = null;
    // at: when marks this page did not know of were saved (another window, or before a reload), so a Load can tell which came last (late-load.js)
    return rec && X.lateSent !== knew ? { rec, at: Date.parse(got.saved_at ?? "") || null } : { rec };
  } catch (e) {
    return { err: `The server's saved Late Optimize marks could not be read (${e.message})` };
  }
}

/** After a failed read: the marks now seated are not sent (they may be older than the server's) until Adam himself changes one (money review 12-15). */
export function holdLate(X, name) {
  if (X.P.ls) X.lateTried = serverKey(name, X.P.ls);
}

/** Waits for a send on its way (and the one queued after it), so a read that follows sees what it saved. Never rejects. */
export async function waitLate(X) {
  for (let i = 0; i < 4 && X.lateSending && X.lateFlight; i++) await X.lateFlight;
}

/** Reads this slate's marks. The server's record wins when it keeps one (server: fetchLate's answer), unless this browser's copy holds a change
 *  the server never saved: that copy is seated and is the one sent next. Returns readLate's answer plus `note` (the server could not be read,
 *  so this browser's copy is in use), or null. Remembers whether what it seated is unsent (storeLate keeps that mark). */
export function loadLate(X, name, server = null) {
  const byId = X.ctx().byId;
  let text = null;
  X.tryStore?.(() => {
    text = localStorage.getItem(lateKey(name));
  });
  const local = readLate(text, byId);
  const own = local.unsent && !local.bad;
  const out =
    server?.rec && !own
      ? { ...readLateRecord(fromServerMarks(server.rec), byId), unsent: false, note: null }
      : { ...local, note: server?.err ? `${server.err}; this browser's copy is used.` : null };
  // The waiting men are kept in this browser's copy only (the server keeps none): they ride on the server's marks only when those seat the same slots
  // this copy was kept with; otherwise they are named, never dropped silently (money review 12-24, item 3).
  const mine = local.keep?.waiting ?? null;
  let waitNote = local.waitBad
    ? `Your saved Late Optimize marks: ${local.waitBad}, so none of them comes into the slots by himself.`
    : null;
  let keep = out.keep;
  if (server?.rec && !own && mine) {
    const base = keep ?? { slots: new Array(SLOTS.length).fill(null), userPins: [], handStarted: [], marks: {} };
    if (JSON.stringify(base.slots) === JSON.stringify(local.keep.slots)) keep = { ...base, waiting: mine };
    else
      waitNote = waitLostLine(
        mine.filter((id) => id != null),
        byId,
        "the marks saved on the server differ from the ones this browser kept them with",
      );
  }
  return { ...out, keep, waitNote };
}

/** What was just seated in the mode (X.P.ls) is unsent only as far as `unsent` says: a copy restored with its own unsent mark keeps it; a
 *  lineup brought in, or a copy seated because the server could not be read, is not (money review 12-15, item 3). Only a change of
 *  Adam's own after this makes the marks unsent (storeLate). */
export function markSeated(X, name, unsent = false) {
  if (X.P.ls) X.lateFlag = { key: serverKey(name, X.P.ls), unsent: unsent === true };
}

/** Sends the marks to the server, one call at a time: a change made while one is on its way goes after it, the newest state then. A refusal
 *  is said (the marks stay in this browser, marked unsent) and never retried by itself: his next change, or the next good read, sends again. */
function sendLate(X) {
  const ls = X.P.ls;
  if (!X.marksApi || !ls || ls.slate == null || ls.slate !== X.ctx().name || ls.serverPending) return;
  const slate = ls.slate,
    key = serverKey(slate, ls),
    rec = key.slice(slate.length + 1);
  if (X.lateSent === key || X.lateTried === key) return;
  if (X.lateSending) {
    X.lateAgain = true;
    return;
  }
  X.lateSending = true;
  X.lateFlight = inTime(
    X.marksApi(marksUrl(slate), { method: "POST", headers: { "content-type": "application/json" }, body: rec }),
  )
    .then(
      () => {
        X.lateSent = key;
        if (X.lateTried === key) X.lateTried = null;
        if (X.P.ls?.slate === slate) storeLate(X); // this browser's copy is no longer unsent
      },
      (e) => {
        X.lateTried = key; // not sent again by itself (no auto-retry)
        X.toast?.(
          `Your Late Optimize marks are kept in this browser only: the server did not save them (${e.message}).`,
          "err",
        );
      },
    )
    .finally(() => {
      X.lateSending = false;
      if (X.lateAgain) {
        X.lateAgain = false;
        sendLate(X);
      }
    });
}

/** Writes the marks when they changed since the last write: the server's (sendLate), then this browser's copy with `unsent` (true until a send
 *  of these very marks succeeds). Only the slate the state belongs to (ls.slate) is written, so a slate change in flight never overwrites the
 *  other slate's marks. */
export function storeLate(X) {
  const ls = X.P.ls;
  if (!ls || ls.slate == null || ls.slate !== X.ctx().name) return;
  sendLate(X);
  const key = serverKey(ls.slate, ls);
  const unsent = !X.marksApi || X.lateSent === key ? false : X.lateFlag?.key === key ? X.lateFlag.unsent : true;
  X.lateFlag = { key, unsent };
  const text = JSON.stringify({ ...packLate(ls), unsent });
  if (X.lateStored === `${ls.slate}|${text}`) return;
  X.lateStored = `${ls.slate}|${text}`;
  X.tryStore?.(() => localStorage.setItem(lateKey(ls.slate), text));
}

/** The words for what a restore could not use, or null. gone: men no longer on the slate, still in their slots. */
export function keepNote(bad, gone) {
  if (bad) return `Your saved Late Optimize marks ${bad}, so you start with open slots.`;
  if (gone)
    return `${gone} ${gone === 1 ? "man" : "men"} of your saved Late Optimize slots ${gone === 1 ? "is" : "are"} no longer on this slate and ${gone === 1 ? "stays in his slot" : "stay in their slots"} until you take ${gone === 1 ? "him" : "them"} out; Late optimize waits for that.`;
  return null;
}
