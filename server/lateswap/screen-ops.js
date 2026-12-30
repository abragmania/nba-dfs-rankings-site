// The Late swap screen's steps on its saved state (entries late swap), and with screen-model.js the only code that knows the engine's
// shapes: each takes the saved wrapper { state, spotSync, syncNotes, uploadName, ... } and a request, calls the engine, and returns
// { saved, outcomes, error, ... }. Pure: no fs, no clock (nowMs is passed in). No decision lives here: every legality, freeze, removal-
// stays-in-its-spot and out-man rule is the engine's. A man who is Out or gone makes the engine answer status "confirm"; the screen
// goes ahead only when the request names every man the engine asked about (confirmOut with confirmMen), so a stale click never confirms
// a different lineup.
import {
  startState,
  reuploadEntries,
  moveEntries,
  settleRows,
  dropRows,
  spotNames,
  lineupOf,
  sameLineup,
  restoreUsable,
  confirmOutMan,
  unusableIn,
} from "./maps.js?v=68d30c13e618";
import {
  removeAndReoptimize,
  removeAndLockBackup,
  handSwap,
  resetSpots,
  assignLineup,
  exposureByMode,
} from "./actions.js?v=68d30c13e618";
import { spotOptions, pickOption, reoptimizeSpots } from "./reopt.js?v=68d30c13e618";
import { contextFor, nameOf, outAlert, frozenWhy, spotPins, spotBlocks, spotDisagreements } from "./entry-state.js?v=68d30c13e618";
import { exportChanged, exportAll } from "./export.js?v=68d30c13e618";
import { mapFp } from "./screen-model.js?v=68d30c13e618";
import { dropLateLocks, landLateLocks, recordFor, settleLateLocks } from "./late-locks.js?v=68d30c13e618";
import { suggestShell, shellSummary } from "./shell.js?v=68d30c13e618";
import { LS_MODES, boardExcludes, excludesGap } from "./board-excludes.js?v=68d30c13e618";
import { SLOTS } from "../../slots.js?v=68d30c13e618";
const REFILLS = ["remove", "reoptimize", "options"]; // the ops that fill slots on their own and so need the board's excludes

const refused = (saved, error) => ({ saved, outcomes: [], error });

/** The engine's slate argument: the newest pull's players and its Out list as the slate file has it (the engine reads the men who have left
 *  the board from the state itself). */
export const slateFor = (name, players, out = []) => ({ name, players, out });

/** A first upload or a fresh file: { saved, report, error }. The engine refuses, in words, a file with no entries, no man on the slate,
 *  another night's Game Info date, or no readable salary table. slate = { name, players, out }. */
export function uploadText(saved, text, slate, name, atIso) {
  if (typeof text !== "string" || text.includes("�"))
    return {
      saved,
      error:
        "The file has characters that could not be read (a broken download). Save it from DraftKings again and drop it once more.",
    };
  const read = saved ? reuploadEntries(saved.state, text, slate) : startState(text, slate, { empty: true }); // a new slate starts with nothing filled in
  if (!read.ok) return { saved, error: read.error };
  return {
    saved: {
      ...(saved ?? { spotSync: {}, syncNotes: [], exportedAt: null }),
      state: read.state,
      uploadName: name ?? null,
      uploadedAt: atIso,
    },
    report: read.report ?? null,
    error: null,
  };
}

const sameSet = (ids, allowed) => ids.every((id) => allowed.includes(id));
const alertIds = (alert) => alert.men.map((m) => m.dk_id);

/** What the engine says to applying spots.json's lineup to a spot now, as { kind, outcome?, alert?, why? }: "same" (nothing to do), "apply",
 *  "pending" (an Out or gone man, or a man taken out of this spot earlier, so the screen asks), "refused" (the engine's real refusal). */
const incompleteSlots = (row) =>
  !Array.isArray(row.slots) || row.slots.length !== 8 || !row.slots.every((id) => typeof id === "string" && id);

function inspect(saved, spot, row, { slate, nowMs, ctx }) {
  const s = saved.state;
  if (incompleteSlots(row))
    return { kind: "incomplete", why: `the Lineups tab's lineup ${row.lineup_id} for ${spot} does not hold 8 men` };
  if (sameLineup(lineupOf(s, spot), row.slots)) return { kind: "same" };
  const r = assignLineup(s, { spot, lineup: row.slots, slate, nowMs });
  const o = r.outcomes?.[0];
  if (r.error || !o) return { kind: "error", why: r.error ?? "no answer" };
  if (o.status === "flagged") return { kind: "refused", why: o.reason }; // a lineup the engine refuses can never go in: it never offers a go-ahead
  const back = row.slots.filter((id) => unusableIn(s, spot).includes(id));
  // An Out or gone man in a lineup from the Lineups tab always waits for a click, whatever go-aheads the spot holds from before.
  const alert = outAlert(row.slots, ctx);
  if (alert || o.status === "confirm") return { kind: "pending", alert: alert ?? o.alert, back, outcome: o };
  if (back.length) return { kind: "pending", alert: null, back, outcome: o };
  return { kind: "apply", outcome: o, state: r.state };
}

const nameFor = (saved, id, ctx) => (ctx ? nameOf(id, ctx, saved.state.entries) : id);

/** The note for a lineup that was applied: which spot, which saved lineup, who came out and who went in, with the slot. */
function appliedNote(spot, row, o) {
  const moves = (o.moves ?? [])
    .map((m) => `${m.slot}: ${m.out?.name ?? "empty"} out, ${m.in?.name ?? "empty"} in`)
    .join("; ");
  return `${spot} now holds saved lineup ${row.lineup_id} from the Lineups tab${moves ? ` (${moves})` : ""}.`;
}

/** The note for a lineup the engine refused. Entries that disagree on started men give one sentence per man per slot, a wall of text,
 *  so that case is one short first line with a line per man under it (lsw-main.js folds everything after the first line). */
function refusedNote(spot, row, why, state, ctx) {
  const lead = `${spot}: saved lineup ${row.lineup_id}`;
  const dis = spotDisagreements(state, spot, ctx);
  const blocks = spotBlocks(state, spot, ctx);
  if (!dis.length || why !== blocks.join(" ")) return `${lead} was not applied: ${why}`;
  const entries = new Set(dis.flatMap((d) => [...d.holding, ...d.missing])).size,
    slots = new Set(dis.map((d) => d.slot)).size;
  const held = dis.every((d) => d.why === "his game has started") ? "whose games have started" : "who cannot be moved";
  const others = blocks.filter((b) => !dis.some((d) => d.text === b));
  return [
    `${lead} not applied: its ${entries} entries hold different men ${held} (${slots} ${slots === 1 ? "slot" : "slots"}); split them into separate spots${others.length ? ", and see the other entry problems inside" : ""}.`,
    ...dis.map(
      (d) =>
        `${d.name} at ${d.slot} (${d.why}): ${d.holding.join(", ")} hold him there, ${d.missing.join(", ")} do not.`,
    ),
    ...others,
  ].join("\n");
}

/**
 * Applies spots.json's lineups that changed since the last time they were applied (the Lineups tab is live here): { saved, notes, pending }.
 * Nothing is confirmed here. A lineup holding a man who is Out or gone, or a man taken out of that spot earlier, is left unapplied and comes
 * back in pending [{ spot, lineupId, alert, back }] with its stamp unconsumed, so the screen asks and asks again. A stamp is consumed only by a
 * lineup applied or one the engine really refused; a slate that cannot be read (no players, a bad name) changes nothing and consumes nothing.
 * After an export later than the entries file every lineup that would be applied waits instead, its pending entry marked afterExport.
 * Every applied lineup returns a note naming spot, lineup and who changed. lineups: the saved lineups, for a Late one's Started and Lock men,
 * who start out locked on the spot (late-locks.js).
 */
export function syncSpots(saved, spotsFile, { slate, nowMs, dry = false, lineups = [] }) {
  const probe = contextFor(saved.state, slate, nowMs);
  if (probe.error) return { saved, notes: [], pending: [], skipped: probe.error };
  const names = new Set(spotNames(saved.state));
  let cur = saved;
  const spotSync = { ...saved.spotSync },
    pendingSync = { ...(saved.pendingSync ?? {}) },
    notes = [],
    pending = [];
  // After an export later than the entries file (review 11-19 F1) a started man is judged from that old file, so no Lineups-tab lineup is
  // applied unasked: each waits (afterExport) for Use anyway, whose syncConfirm is guarded like every lineup change (exportRefusal).
  const late = lateExport(saved) != null;
  // dry: only look. After an action nothing from the Lineups tab is applied in the same answer (an action may have changed what waits there),
  // and no stamp is used up; the next read applies what can be applied.
  // A stamp that has once waited (pendingSync) keeps waiting, even if what held it back has gone: only Use anyway, or an action on that spot,
  // ends it. So a lineup the screen asked about is never applied later by a read nobody was watching.
  for (const [spot, row] of Object.entries(spotsFile)) {
    if (!names.has(spot) || row?.assigned_at == null) continue;
    // A lineup that cannot be a lineup (not 8 men, or a hole in them) is shown on every read, noted once.
    if (incompleteSlots(row)) {
      pending.push({ spot, lineupId: String(row.lineup_id), alert: null, back: [], incomplete: true });
      if (spotSync[spot] !== row.assigned_at && !dry) {
        notes.push(`${spot}: the Lineups tab's lineup ${row.lineup_id} does not hold 8 men, so it was not applied.`);
        spotSync[spot] = row.assigned_at;
      }
      continue;
    }
    if (spotSync[spot] === row.assigned_at) continue;
    const held = pendingSync[spot] === row.assigned_at;
    const it = inspect(cur, spot, row, { slate, nowMs, ctx: probe.ctx });
    if (it.kind === "error") {
      notes.push(`${spot}: the Lineups tab's lineup could not be checked (${it.why}); it will be looked at again.`);
      continue;
    }
    if (it.kind === "pending" || ((held || late) && it.kind === "apply")) {
      if (!dry) pendingSync[spot] = row.assigned_at;
      pending.push({
        spot,
        lineupId: String(row.lineup_id),
        alert: it.alert ?? null,
        back: (it.back ?? []).map((id) => ({ dk_id: id, name: nameFor(cur, id, probe.ctx) })),
        held: held && it.kind === "apply",
        afterExport: late,
      });
      continue;
    }
    if (dry) continue;
    spotSync[spot] = row.assigned_at;
    delete pendingSync[spot];
    if (it.kind === "refused") {
      notes.push(refusedNote(spot, row, it.why, cur.state, probe.ctx));
      continue;
    }
    if (it.kind === "apply") {
      cur = { ...cur, state: it.state };
      notes.push(appliedNote(spot, row, it.outcome));
    }
    const landed = landLateLocks(cur, spot, recordFor(lineups, row), probe.ctx); // applied, or the spot held these men in these slots already ("same")
    cur = landed.saved;
    notes.push(...landed.notes);
  }
  if (!dry) cur = settleLateLocks(cur);
  // A lineup the Lineups tab gave a spot and then took back (Undo, release, a deleted saved lineup): its row no longer holds one, but the lineup it
  // gave is still in this spot. That is asked about, never undone behind Adam's back, and the spot stays out of the export until it is answered
  // (Reset to upload, or Keep it). A spot already back at its upload, or blank, has nothing to ask: its old stamp is simply let go.
  for (const spot of names) {
    if (!Object.hasOwn(spotSync, spot) || Object.hasOwn(spotsFile, spot)) continue;
    const lineup = lineupOf(cur.state, spot),
      up = Object.hasOwn(cur.state.spots, spot) ? cur.state.spots[spot].atUpload : null;
    if (lineup.every((id) => id == null) || (up && sameLineup(lineup, up))) {
      if (!dry) {
        delete spotSync[spot];
        delete pendingSync[spot];
      }
      continue;
    }
    pending.push({
      spot,
      lineupId: null,
      takenBack: true,
      alert: null,
      back: [],
      holds: lineup.filter((id) => id != null).map((id) => ({ dk_id: id, name: nameFor(cur, id, probe.ctx) })),
      canReset: Boolean(up),
    });
  }
  return { saved: dry ? saved : { ...cur, spotSync, pendingSync }, notes: dry ? [] : notes, pending };
}

/** Lets a taken-back lineup stay: the spot keeps what it holds and the Lineups tab's old stamp is dropped, so the spot is Adam's own again. */
function keepTakenBack(saved, spot, spotsFile) {
  if (!Object.hasOwn(saved.spotSync ?? {}, spot) || Object.hasOwn(spotsFile, spot))
    return refused(saved, `The Lineups tab has not taken a lineup back from ${spot}.`);
  const { [spot]: _s, ...spotSync } = saved.spotSync,
    { [spot]: _p, ...pendingSync } = saved.pendingSync ?? {};
  return { saved: { ...saved, spotSync, pendingSync }, outcomes: [], error: null };
}

/** An action on a spot ends the wait of a lineup the Lineups tab had given it: the stamp is used up, so no later read applies it. A spot given
 *  its row for the first time by this action shows a waiting lineup of the Lineups tab as pending too, rather than taking it later on a read. */
function settleStamps(before, after, body, outcomes, spotsFile) {
  const touched = new Set(
    (outcomes ?? []).filter((o) => o.status !== "flagged" && o.status !== "confirm").map((o) => o.spot),
  );
  if (["allow", "confirmMan", "syncConfirm", "setLineup", "undoSpot"].includes(body.op) && body.spot)
    touched.add(body.spot);
  const spotSync = { ...after.spotSync },
    pendingSync = { ...(after.pendingSync ?? {}) };
  for (const spot of touched)
    if (Object.hasOwn(pendingSync, spot)) {
      spotSync[spot] = pendingSync[spot];
      delete pendingSync[spot];
    }
  for (const spot of Object.keys(after.state.spots)) {
    if (Object.hasOwn(before.state.spots, spot) || !Object.hasOwn(spotsFile, spot)) continue; // a row made just now, for a spot the Lineups tab also holds a lineup for
    const stamp = spotsFile[spot]?.assigned_at;
    if (stamp != null && spotSync[spot] !== stamp) pendingSync[spot] = stamp;
  }
  return { ...after, spotSync, pendingSync };
}

const spotsIn = (state, scope) => (scope?.type === "all" ? { type: "chosen", spots: spotNames(state) } : scope);

/** Puts back every man taken out of the given spots, so a later re-fill may use them again. */
function allowAgain(state, spots) {
  let st = state;
  for (const spot of spots) for (const man of unusableIn(st, spot)) st = restoreUsable(st, { spot, man }).state;
  return st;
}

/** Runs an engine action; when it asks about an Out or gone man and the request names every man asked about, runs it again with the go-ahead. */
function confirmable(run, body) {
  const first = run(false);
  const asks = (first.outcomes ?? []).filter((o) => o.status === "confirm");
  if (!asks.length || body.confirmOut !== true) return first;
  const named = Array.isArray(body.confirmMen) ? body.confirmMen : [];
  return asks.every((o) => sameSet(alertIds(o.alert), named)) ? run(true) : first;
}

/**
 * One atomic change of the entries-to-spots map: pairs [[entryId, spot | null]], made from the map body.mapFp names. A spot must exist,
 * unless it is in `allowedNew`. Nothing is changed unless every pair is good. The answer carries what was there before (prior), for one-step
 * undo, and how many mapped rows were overwritten.
 */
function applyPairs(saved, pairs, body, allowedNew) {
  const s = saved.state;
  if (
    !Array.isArray(pairs) ||
    !pairs.length ||
    !pairs.every(
      (p) =>
        Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && (p[1] === null || typeof p[1] === "string"),
    )
  )
    return refused(saved, "A fill is a list of [entry, spot] pairs.");
  if (typeof body.mapFp !== "string" || body.mapFp !== mapFp(s))
    return refused(
      saved,
      "The entries' spots changed since this screen drew them, so nothing was filled. Look them over and try again.",
    );
  const known = new Set(spotNames(s)),
    allowed = new Set(allowedNew);
  const bad = pairs.find((p) => p[1] !== null && !known.has(p[1]) && !allowed.has(p[1]));
  if (bad) return refused(saved, `No spot called ${bad[1]}; nothing was filled.`);
  if (pairs.some(([id]) => !Object.hasOwn(s.entrySpots, id)))
    return refused(saved, "A named entry is not in the file; nothing was filled.");
  const prior = pairs.map(([id]) => [id, s.entrySpots[id] ?? null]);
  const overwritten = pairs.filter(([, spot], k) => prior[k][1] != null && prior[k][1] !== spot).length;
  const groups = new Map();
  for (const [id, spot] of pairs) groups.set(spot, [...(groups.get(spot) ?? []), id]);
  const priorProposals = Object.fromEntries(
    pairs.filter(([id]) => Object.hasOwn(s.proposals, id)).map(([id]) => [id, s.proposals[id]]),
  );
  // The whole batch is moved first, then rows are settled once: a spot emptied for a moment by one group is not rebuilt from the next group's
  // entries, and an emptied spot keeps its row and its lineup.
  let st = s;
  for (const [spot, ids] of groups) {
    const r = moveEntries(st, { entryIds: ids, spot });
    if (r.error) return refused(saved, r.error);
    st = r.state;
  }
  const before = new Set(Object.keys(st.spots));
  st = settleRows(st);
  const madeRows = Object.keys(st.spots).filter((n) => !before.has(n));
  if (Array.isArray(body.dropRows)) st = dropRows(st, body.dropRows); // an undo drops the rows its fill made, and only those
  // An undo hands back the suggestions the fill cleared, for the rows that are empty again.
  const back =
    body.restoreProposals && typeof body.restoreProposals === "object"
      ? Object.entries(body.restoreProposals).filter(
          ([id]) => st.entrySpots[id] == null && Object.hasOwn(st.entrySpots, id),
        )
      : [];
  if (back.length) st = { ...st, proposals: { ...st.proposals, ...Object.fromEntries(back) } };
  return {
    saved: { ...saved, state: st },
    outcomes: [],
    error: null,
    mapResult: { count: pairs.length, overwritten, prior, priorProposals, madeRows, mapFp: mapFp(st) },
  };
}

/**
 * One action of the screen. body.op: assign, mapSet, autoFill, resetEntries, reassignAll, acceptProposals, setLineup, syncConfirm, confirmMan,
 * remove, swap, reset, undoSpot, undoAll, allow, dismissNotes, options (nothing saved; the answer's options), pickOption, reoptimize,
 * excludeGames, keepMen. resetEntries and reassignAll (resetEntries then autoFill, one saved change) are refused after an export unless
 * body.afterExport is that export's stamp, saved.exportedAt (resetRefusal); so is every op in LINEUP_OPS (exportRefusal). args: { slate, nowMs, lineups, spotsFile }. confirmOut with confirmMen goes ahead for men the engine asked about.
 * Returns { saved, outcomes, error, confirms, overMax, spotWrite }: error is the engine's refusal in words (nothing changed); confirms lists
 * the spots waiting on a go-ahead, each with the alert.
 */
export function applyOp(saved, body, args) {
  const late = exportRefusal(saved, body);
  if (late) return refused(saved, late);
  if (body.op === "reassignAll") return reassignAll(saved, body, args);
  const out = applyOpInner(saved, body, args);
  if (out.error || out.saved === saved) return out;
  return { ...out, saved: settleLateLocks(settleStamps(saved, out.saved, body, out.outcomes, args.spotsFile ?? {})) };
}

const etTime = (iso) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) +
  " ET";

/** The server's one copy of the after-export test (the page's is lsw-export-guard.js): the last export came later than the entries file,
 *  so what DraftKings holds may no longer be that file. { exported, file } as ET times ("an unknown time" for a file with no stamp), or null. */
function lateExport(saved) {
  const ex = Date.parse(saved.exportedAt ?? ""),
    up = Date.parse(saved.uploadedAt ?? "");
  if (!Number.isFinite(ex) || (Number.isFinite(up) && ex <= up)) return null;
  return {
    exported: etTime(saved.exportedAt),
    file: Number.isFinite(up) ? etTime(saved.uploadedAt) : "an unknown time",
    known: Number.isFinite(up),
  };
}

/** His go-ahead after such an export (review 11-19 F3): body.afterExport is the export stamp the page showed, and counts only for that
 *  export, so a newer one asks again even when the page had not refreshed. Nothing else (true, another stamp) is a go-ahead. */
const goAheadFor = (saved, body) => typeof body?.afterExport === "string" && body.afterExport === saved.exportedAt;

/** The refusal of a reset when the last export came after the entries file (Adam 6:30 PM 11-19 review F2): the file's lineups may no
 *  longer be what DraftKings holds, so a reset goes ahead only with that export's stamp in body.afterExport. null when it may go ahead. */
export function resetRefusal(saved, body) {
  const late = lateExport(saved);
  if (!late || goAheadFor(saved, body)) return null;
  return `You exported at ${late.exported}, after the entries file from ${late.file}. If that export went to DraftKings, drop a fresh entries file first, or this puts back the ${late.file} lineups. Nothing was reset.`;
}

/** The ops that change a spot's lineup through the engine, each judging started men against the uploaded entries file; the map ops are here
 *  too (review 11-19 F2): an entry given a spot, or a spot row made from the file, takes a lineup judged from that file. */
export const LINEUP_OPS = [
  "remove",
  "reoptimize",
  "pickOption",
  "swap",
  "reset",
  "undoSpot",
  "undoAll",
  "unfill",
  "setLineup",
  "syncConfirm",
  "assign",
  "mapSet",
  "autoFill",
  "acceptProposals",
];

/** The same refusal for every op that changes lineups (review F1 11-19, the short-term fix): after an export later than the entries file,
 *  a started man is still judged from that file, so a change could move a man DraftKings has locked or put back one from the old file. It
 *  goes ahead only with that export's stamp in body.afterExport (goAheadFor). null when it may go ahead. */
export function exportRefusal(saved, body) {
  const late = LINEUP_OPS.includes(body?.op) ? lateExport(saved) : null;
  if (!late || goAheadFor(saved, body)) return null;
  return `You exported at ${late.exported}, after the entries file from ${late.file}. If that export went to DraftKings, drop a fresh entries file first: men who have started since are judged from the ${late.known ? late.file : "entries"} file. Nothing was changed.`;
}

/**
 * Reset entries (Adam 6:30 PM 11-19: "there needs to be a way to just reset it"): the state goes back to the shape a first upload of the
 * same file makes (maps.js startState with empty), every entry without a spot, no spot rows, suggestions, take-outs from single spots or
 * Lineups-tab stamps, and his locked men (keptMen, by spot name) dropped, so Auto-fill offers itself again and builds each row from the
 * file's lineups. The slate-wide take-out list, at-least list and excluded games stay. mapResult.reset counts what went, for the answer.
 */
function resetEntries(saved, body) {
  const why = resetRefusal(saved, body);
  if (why) return refused(saved, why);
  const s = saved.state,
    n = (o) => Object.values(o ?? {}).reduce((t, ids) => t + (Array.isArray(ids) ? ids.length : 0), 0);
  const reset = {
    entries: s.entries.length,
    rows: Object.keys(s.spots).length,
    locks: n(saved.keptMen),
    letBack: n(s.unusable),
  };
  const st = {
    ...s,
    entrySpots: Object.fromEntries(s.entries.map((e) => [e.entryId, null])),
    spots: {},
    proposals: {},
    unusable: {},
    gone: [],
  };
  return {
    saved: { ...saved, state: st, spotSync: {}, pendingSync: {}, keptMen: {}, lateLocks: {} },
    outcomes: [],
    error: null,
    mapResult: { reset },
  };
}

/** Re-assign all: exactly resetEntries then autoFill (a fresh upload and its first Auto-fill), saved as one change; refused whole when
 *  either step refuses. body.mapFp is checked against the map the screen drew. The answer carries Auto-fill's counts and the reset's. */
function reassignAll(saved, body, args) {
  if (typeof body.mapFp !== "string" || body.mapFp !== mapFp(saved.state))
    return refused(
      saved,
      "The entries' spots changed since this screen drew them, so nothing was re-assigned. Look them over and try again.",
    );
  const r = applyOp(saved, { ...body, op: "resetEntries" }, args);
  if (r.error) return r;
  const f = applyOp(r.saved, { ...body, op: "autoFill", mapFp: mapFp(r.saved.state) }, args);
  if (f.error) return refused(saved, f.error);
  return { ...f, mapResult: { ...f.mapResult, reset: r.mapResult.reset } };
}

const MODES = ["Cash", "GPP"];
// Settings a re-fill of one spot has no use for: it builds one lineup around the entry's frozen men.
const NOT_FOR_REFILL = ["count", "minUnique", "pinned", "exposure", "variancePct"]; // variance is random: a repeated action must give the same lineup
const NOT_FOR_ROLL = ["count", "pinned", "exposure"];

/**
 * What the board holds that a re-optimize must honour (RULES R4): the excluded men per mode (the saved picks, args.picks), the settings of each mode
 * (body.settings = { Cash: {...}, GPP: {...} }, the optimizer panel's team and game limits, logic rules, ownership rules, max total ownership) and the
 * Max % across the set, each mode's own (body.exposure = { Cash, GPP }; one flat set is GPP's). Returns the engine's { excluded: { Cash, GPP } (each spot reads its mode's), settingsByMode, exposure, notes }; whatever it cannot apply or was not
 * given is named in notes, which the engine puts on every spot it re-fills. A Min % does not apply across a set of entries (actions.js refuses it), so it is dropped and named.
 * roll: for new lineups rolled on the Entries page (reopt.js rollLineup), which use his Min unique and variance, so both are kept.
 */
function boardState(body, picks, state, slate, nowMs, gamesOff = [], lateNo = null, keptMen = {}, roll = false) {
  const notes = [];
  // His excludes per mode (board-excludes.js, Adam 11-20): each spot's re-fill honours its own mode's; the late swap NO men join both.
  const fromBoard = boardExcludes(picks),
    missing = LS_MODES.filter((m) => fromBoard[m] === null);
  if (missing.length === LS_MODES.length)
    notes.push("The board's excluded men were not available to this re-fill, so none were left out for that reason.");
  else
    for (const m of missing)
      notes.push(
        `The board's ${m} excluded men were not available to this re-fill, so none were left out for that reason in ${m} spots.`,
      );
  const ctx = contextFor(state, slate, nowMs).ctx; // the slate's teams, games and men: a stored limit on one that is not on it is dropped and named
  const no = lateNoState(lateNo, ctx, keptMen, state);
  const excluded = Object.fromEntries(LS_MODES.map((m) => [m, [...new Set([...(fromBoard[m] ?? []), ...no.ids])]]));
  notes.push(...no.notes);
  const teams = new Set(ctx?.players.map((p) => p.team)),
    games = new Set(ctx?.players.map((p) => p.game));
  const given = body.settings;
  // The screen names the stored fields it could not read (settings-panel.js refillState); they were left out of what it sent.
  if (body.settingsBad != null && typeof body.settingsBad === "object") {
    for (const m of MODES)
      if (Array.isArray(body.settingsBad[m]) && body.settingsBad[m].length)
        notes.push(
          `The board's ${m} ${body.settingsBad[m].map(String).join(", ")} could not be read, so ${m} spots did not apply ${body.settingsBad[m].length === 1 ? "it" : "them"}.`,
        );
  }
  let settingsByMode = null;
  if (given == null)
    notes.push(
      "The board's saved optimizer settings (team and game limits, logic rules, ownership rules, max total ownership) and Max % were not sent with this request, so this re-fill used none of them.",
    );
  else if (typeof given !== "object" || Array.isArray(given))
    notes.push(
      "The board's saved optimizer settings could not be read (not a Cash and GPP pair), so this re-fill used none of them.",
    );
  else {
    settingsByMode = {};
    for (const m of MODES) {
      const one = given[m];
      if (one == null) {
        notes.push(`The board's ${m} settings were not sent, so ${m} spots used none of them.`);
        continue;
      }
      if (typeof one !== "object" || Array.isArray(one)) {
        notes.push(`The board's ${m} settings could not be read, so ${m} spots used none of them.`);
        continue;
      }
      if (one.minUnique > 1 && !roll)
        notes.push(`Min unique ${one.minUnique} (${m}) was not applied: a re-fill builds one lineup.`);
      if (one.variancePct > 0 && !roll)
        notes.push(`Variance ±${one.variancePct}% (${m}) was not applied: a re-fill repeats exactly.`);
      const unused = roll ? NOT_FOR_ROLL : NOT_FOR_REFILL;
      const kept = Object.fromEntries(Object.entries(one).filter(([k]) => !unused.includes(k)));
      if (ctx) {
        for (const [key, set, word] of [
          ["teamOverrides", teams, "team"],
          ["gameOverrides", games, "game"],
        ]) {
          if (!kept[key] || typeof kept[key] !== "object") continue;
          const gone = Object.keys(kept[key]).filter((k) => !set.has(k));
          if (gone.length) {
            notes.push(`${m} ${word} limit on ${gone.join(", ")} was not applied: not on this slate.`);
            kept[key] = Object.fromEntries(Object.entries(kept[key]).filter(([k]) => set.has(k)));
          }
        }
      }
      settingsByMode[m] = kept;
    }
  }
  // A mode whose saved logic rules the screen could not read (settings-panel.js refillState settingsRefuse): its spots are not re-filled, with
  // the board's own sentence (actions.js keptFill), as its builds refuse; never re-filled as if he had no rules.
  if (body.settingsRefuse != null && typeof body.settingsRefuse === "object" && !Array.isArray(body.settingsRefuse))
    for (const m of MODES) {
      const why = body.settingsRefuse[m];
      if (typeof why !== "string" || !why) continue;
      settingsByMode ??= {};
      settingsByMode[m] = { refuse: why.slice(0, 400) };
    }
  // Each mode's own Max % binds its own spots (Cash obeys its own, question Q9; landmine 8, 12-15).
  const sent = exposureByMode(body.exposure),
    exposure = {};
  for (const m of MODES) {
    const set = {},
      its = m === "Cash" ? "Cash " : "";
    for (const [id, l] of sent[m] != null && typeof sent[m] === "object" && !Array.isArray(sent[m])
      ? Object.entries(sent[m])
      : []) {
      if (ctx && !ctx.man(id)) {
        notes.push(`${its}Max % on ${id} was not applied: he is not on this slate.`);
        continue;
      }
      if (l?.min != null)
        notes.push(
          `${ctx ? nameOf(id, ctx) : id}'s ${its}Min % of ${l.min} was not applied: a Min % does not apply across a set of entries.`,
        );
      if (l?.max != null) set[id] = { max: l.max };
    }
    exposure[m] = Object.keys(set).length ? set : null;
  }
  // The games excluded on this screen (saved with its state); one no longer on the slate is named and dropped, never a refusal of the run.
  const offSlate = ctx ? gamesOff.filter((g) => !games.has(g)) : [];
  if (offSlate.length) notes.push(`Excluded ${offSlate.join(", ")} is not on this slate now, so it was not applied.`);
  return {
    excluded,
    settingsByMode,
    exposure,
    excludedGames: gamesOff.filter((g) => !offSlate.includes(g)),
    notes,
    noIds: no.ids,
    lateNo: no.summary,
  };
}

/**
 * What the board holds for a roll or a Confirm on the Entries page (draft.js planRolls and confirmDraft, their `board`): boardState's answer with his Min unique and variance
 * kept, and gap, why no lineup may be rolled now (his excludes cannot be read), or null. body: { settings, settingsBad?, settingsRefuse?, exposure }, as a re-fill sends them.
 */
export function rollBoard(saved, body, { slate, nowMs, picks = null, lateNo = null }) {
  const { excludedGames = [], keptMen = {} } = saved;
  return {
    ...boardState(body, picks, saved.state, slate, nowMs, excludedGames, lateNo, keptMen, true),
    gap: excludesGap(picks),
  };
}

/**
 * The late swap NO list on this screen (lineup/no-list.js, Adam 5:28 PM 11-19: late swap has its own NO, never the build's): its men are
 * left out of every open slot a re-fill fills, and nothing else (Adam 6:16 and 6:19 PM 11-19: no notes, tags or flags where he chose a man
 * himself). A NO man frozen by his game (started, or a tip that cannot be read) stays where he is; one locked in the DraftKings file in a
 * spot, or kept in a spot on this screen, stays in that spot. lateNo: { ids, dropped } as read, or null when the route read none.
 * Returns { ids (to leave out), notes (the men left out, and any no longer on the slate, G62), summary: { applied: [name],
 * pinned: ["Name (why)"] (data only, never shown), ignored: [words] } }. Pure.
 * It applies nothing when ctx is missing: contextFor failed (another slate's entries), and every engine action this feeds then refuses on
 * that same contextFor, so no re-fill runs without the list (review F8).
 */
export function lateNoState(lateNo, ctx, keptMen = {}, state = null) {
  const none = { ids: [], notes: [], summary: { applied: [], pinned: [], ignored: [] } };
  if (!lateNo || !ctx) return none;
  const name = (id) => nameOf(id, ctx);
  const on = (lateNo.ids ?? []).map(String).filter((id) => ctx.man(id));
  const why = new Map();
  for (const id of on) {
    const f = frozenWhy(id, ctx);
    if (f) why.set(id, f);
  }
  const frozen = on.filter((id) => why.has(id));
  for (const spot of state ? spotNames(state) : []) {
    const pins = spotPins(state, spot, ctx);
    for (const id of on) if (!why.has(id) && id in pins) why.set(id, `locked in the DraftKings file in ${spot}`);
  }
  for (const [spot, ids] of Object.entries(keptMen ?? {}))
    for (const id of ids ?? [])
      if (on.includes(String(id)) && !why.has(String(id))) why.set(String(id), `kept in ${spot}`);
  const ids = on.filter((id) => !frozen.includes(id)); // a man held in one spot stays there (the engine keeps him) and is left out of every other
  const stay = on.filter((id) => why.has(id));
  const ignored = [
    ...(lateNo.dropped ?? []).map((d) => `${d.name ?? `DraftKings id ${d.id}`} (no longer on this slate)`),
    ...(lateNo.ids ?? [])
      .map(String)
      .filter((id) => !ctx.man(id))
      .map((id) => `DraftKings id ${id} (not on this slate)`),
  ];
  const applied = ids.filter((id) => !why.has(id));
  const pinned = stay.map((id) => `${name(id)} (${why.get(id)})`);
  const notes = [];
  if (applied.length) notes.push(`Late swap NO, left out of the open slots: ${applied.map(name).join(", ")}.`);
  if (ignored.length) notes.push(`Late swap NO ignored: ${ignored.join(", ")}.`);
  return { ids, notes, summary: { applied: applied.map(name), pinned, ignored } };
}

/** The games excluded on this screen, set whole from body.games: { saved } or { error }. A game not on the slate is refused by name; so is
 *  excluding a game that has started (its men are fixed already). Letting a started game back in is always allowed. */
function setExcludedGames(saved, body, slate, nowMs) {
  const list = body.games;
  if (!Array.isArray(list) || !list.every((g) => typeof g === "string"))
    return { error: "Excluded games must be a list of games, like ATL@CHA." };
  const { ctx, error } = contextFor(saved.state, slate, nowMs);
  if (error) return { error };
  const onSlate = new Set(ctx.players.map((p) => p.game));
  const unknown = list.filter((g) => !onSlate.has(g));
  if (unknown.length) return { error: `No game ${unknown.join(", ")} on this slate, so nothing was changed.` };
  const had = saved.excludedGames ?? [];
  const tipped = list.filter(
    (g) =>
      !had.includes(g) &&
      ctx.players.some((p) => p.game === g && (ctx.started.has(p.dk_id) || ctx.untimed.has(p.dk_id))),
  );
  if (tipped.length)
    return {
      error: `${tipped.join(", ")} has started (or its tip cannot be read), so its men are fixed already; it was not excluded.`,
    };
  return { saved: { ...saved, excludedGames: [...new Set(list)].sort() } };
}

/** The men Adam locked into one spot, set whole from body.keep: { saved } or { error }. Every later run on that spot keeps them. A man not
 *  on the slate, one taken out of that spot earlier, or one newly locked whose game has started (he is frozen already) is refused by name. */
function setKeptMen(saved, body, slate, nowMs) {
  const s = saved.state,
    list = body.keep;
  if (!spotNames(s).includes(body.spot)) return { error: `No such spot: ${JSON.stringify(body.spot ?? null)}.` };
  if (!Array.isArray(list) || !list.every((id) => typeof id === "string" && id))
    return { error: "Kept men must be a list of DraftKings ids." };
  const { ctx, error } = contextFor(s, slate, nowMs);
  if (error) return { error };
  const had = saved.keptMen?.[body.spot] ?? [];
  const off = list.filter((id) => !ctx.man(id));
  if (off.length)
    return { error: `${off.join(", ")} ${off.length === 1 ? "is" : "are"} not on this slate, so nothing was locked.` };
  const out = list.filter((id) => unusableIn(s, body.spot).includes(id));
  if (out.length)
    return {
      error: `${out.map((id) => nameOf(id, ctx)).join(", ")} ${out.length === 1 ? "was" : "were"} taken out of ${body.spot} earlier; allow him back there first.`,
    };
  const fixed = list.filter((id) => !had.includes(id) && (ctx.started.has(id) || ctx.untimed.has(id)));
  if (fixed.length)
    return {
      error: `${fixed.map((id) => nameOf(id, ctx)).join(", ")}: his game has started (or its tip cannot be read), so he is fixed already and needs no lock.`,
    };
  const { [body.spot]: _old, ...rest } = saved.keptMen ?? {};
  return { saved: { ...saved, keptMen: list.length ? { ...rest, [body.spot]: [...new Set(list)] } : rest } };
}

/** The screen's two lists, set whole: takeOut [dk_id] (left out of every option and re-optimize) and atLeast { dk_id: percent }. A man
 *  dropped from takeOut is usable again in every spot he was taken out of. { saved } or { error }. */
function setLists(saved, body, slate, nowMs) {
  const s = saved.state,
    { takeOut, atLeast } = body;
  if (!Array.isArray(takeOut) || !takeOut.every((id) => typeof id === "string" && id))
    return { error: "The take-out list must be DraftKings ids." };
  if (
    !atLeast ||
    typeof atLeast !== "object" ||
    Array.isArray(atLeast) ||
    !Object.values(atLeast).every((p) => Number.isFinite(p) && p > 0 && p <= 100)
  )
    return { error: "Put in at least takes a percent from 1 to 100 for each man." };
  const { ctx, error } = contextFor(s, slate, nowMs);
  if (error) return { error };
  const off = [...takeOut, ...Object.keys(atLeast)].filter((id) => !ctx.man(id));
  if (off.length) return { error: `${off.join(", ")} ${off.length === 1 ? "is" : "are"} not on this slate.` };
  const both = takeOut.filter((id) => Object.hasOwn(atLeast, id));
  if (both.length)
    return { error: `${both.map((id) => nameOf(id, ctx)).join(", ")} cannot be taken out and put in at once.` };
  const back = (saved.takeOut ?? []).filter((id) => !takeOut.includes(id));
  let st = s;
  for (const spot of spotNames(st))
    for (const id of back) if (unusableIn(st, spot).includes(id)) st = restoreUsable(st, { spot, man: id }).state;
  return { saved: { ...saved, state: st, takeOut: [...new Set(takeOut)], atLeast: { ...atLeast } } };
}

/** A picked option (review F2 to F5 11-19). body.current is the lineup the options were worked out from; one that is not the spot's lineup
 *  now is refused (a stale screen). The pick is checked again against what Adam set, never trusted as sent: the board's excludes and NO men,
 *  excluded games, kept men, the saved take-out list and each spot's own take-outs; a man it carries past his Max % is named; the board's
 *  notes ride on every outcome. b: applyOpInner's board(); done: its answer maker. */
function pickCase(saved, body, b, done, { slate, nowMs }) {
  const s = saved.state;
  if (
    spotNames(s).includes(body.spot) &&
    !(Array.isArray(body.current) && body.current.length === 8 && sameLineup(lineupOf(s, body.spot), body.current))
  )
    return refused(saved, "This lineup changed since these options were shown; open the options again.");
  const args = {
    spot: body.spot,
    lineup: body.lineup,
    proven: body.proven ?? null,
    remove: body.remove ?? [],
    excluded: b.excluded,
    noIds: b.noIds,
    excludedGames: b.excludedGames,
    keep: b.keep,
    takeOut: saved.takeOut ?? [],
    exposure: b.exposure,
    notes: b.notes,
    slate,
    nowMs,
  };
  return done(
    confirmable((ok) => pickOption(s, { ...args, confirmOut: ok }), body),
    { lateNo: b.lateNo },
  );
}

function applyOpInner(saved, body, { slate, nowMs, lineups = [], spotsFile = {}, picks = null, lateNo = null }) {
  const s = saved.state;
  const gap = REFILLS.includes(body.op) ? excludesGap(picks) : null; // who is excluded unknown: a re-fill refuses (board-excludes.js, review 11-20)
  if (gap) return refused(saved, gap);
  // What a re-fill honours: the board's state (boardState) and his kept men as he set them. chosen: the men he put in himself in this
  // action (the backup he picked, each man he put in at least N%): a NO man among them is used as he chose, with no note and no refusal
  // (Adam 6:16 and 6:19 PM 11-19: NO keeps a man out of what the optimizer picks on its own, nothing else).
  const board = (chosen = []) => {
    const keep = saved.keptMen ?? {};
    const b = boardState(body, picks, s, slate, nowMs, saved.excludedGames ?? [], lateNo, keep);
    const mine = chosen.filter((id) => b.noIds.includes(id));
    if (!mine.length) return { ...b, keep };
    const fromBoard = boardExcludes(picks); // his board exclude (of that mode) still stands; only the NO is set aside
    const ctx0 = contextFor(s, slate, nowMs).ctx,
      names = new Set(mine.map((id) => (ctx0 ? nameOf(id, ctx0) : id)));
    const applied = b.lateNo.applied.filter((n) => !names.has(n)); // the "left out" line names only the men the re-fill left out
    const notes = [
      ...b.notes.filter((n) => !/^Late swap NO, left out/.test(n)),
      ...(applied.length ? [`Late swap NO, left out of the open slots: ${applied.join(", ")}.`] : []),
    ];
    const excluded = Object.fromEntries(
      LS_MODES.map((m) => [m, b.excluded[m].filter((id) => !mine.includes(id) || (fromBoard[m] ?? []).includes(id))]),
    );
    // noHeld: the same men, still kept out of every slot a re-fill picks on its own (reopt.js outOf); only where his Min % or his backup lock puts them are they in (review F1 11-19)
    return {
      ...b,
      keep,
      excluded,
      noIds: b.noIds.filter((id) => !mine.includes(id)),
      noHeld: mine,
      notes,
      lateNo: { ...b.lateNo, applied },
    };
  };
  /** The men a remove or re-optimize puts in by his own choice: the backup he picked, and each man he gave a Min % above 0 ("Put in at least"). */
  const chosenIn = () =>
    [
      ...Object.entries(
        body.atLeast && typeof body.atLeast === "object" && !Array.isArray(body.atLeast) ? body.atLeast : {},
      )
        .filter(([, pct]) => Number(pct) > 0)
        .map(([id]) => id),
      ...(body.backup != null ? [body.backup] : []),
    ].map(String);
  const done = (r, extra = {}) => {
    if (r.error) return refused(saved, r.error);
    const confirms = (r.outcomes ?? [])
      .filter((o) => o.status === "confirm")
      .map((o) => ({ spot: o.spot, alert: o.alert }));
    return {
      saved: { ...saved, state: r.state },
      outcomes: r.outcomes ?? [],
      error: null,
      confirms,
      overMax: r.overMax ?? [],
      minResults: r.minResults ?? [],
      ...extra,
    };
  };
  /** done's answer for a reset or undo: the spots it put back keep no lock a Late lineup had brought (late-locks.js dropLateLocks). */
  const putBack = (r) => {
    const out = done(r);
    if (out.error) return out;
    return {
      ...out,
      saved: dropLateLocks(
        out.saved,
        out.outcomes.filter((o) => o.status === "changed" || o.status === "unchanged").map((o) => o.spot),
      ),
    };
  };
  switch (body.op) {
    case "assign": {
      const r = moveEntries(s, { entryIds: body.entryIds, spot: body.spot ?? null, derive: true });
      return r.error ? refused(saved, r.error) : { saved: { ...saved, state: r.state }, outcomes: [], error: null };
    }
    case "mapSet":
      return applyPairs(saved, body.pairs, body, Array.isArray(body.newSpots) ? body.newSpots : []);
    case "autoFill": {
      // Only unmapped rows, only when asked; the spots it needs are made here and named in the answer (the one place a name appears unasked).
      if (typeof body.mapFp !== "string" || body.mapFp !== mapFp(s))
        return refused(
          saved,
          "The entries' spots changed since this screen drew them, so nothing was filled. Look them over and try again.",
        );
      const plan = suggestShell(s.entries, s.entrySpots, Object.keys(s.spots));
      if (!plan.pairs.length) return refused(saved, "Every row has a spot already; nothing to fill.");
      const r = applyPairs(saved, plan.pairs, body, plan.created);
      return r.error
        ? r
        : { ...r, mapResult: { ...r.mapResult, created: plan.created, summary: shellSummary(plan.counts) } };
    }
    case "resetEntries":
      return resetEntries(saved, body);
    case "acceptProposals": {
      let st = s;
      for (const spot of new Set(Object.values(s.proposals))) {
        const ids = Object.keys(s.proposals).filter((id) => s.proposals[id] === spot && s.entrySpots[id] == null);
        if (ids.length) st = moveEntries(st, { entryIds: ids, spot, derive: true }).state;
      }
      return { saved: { ...saved, state: st }, outcomes: [], error: null };
    }
    case "setLineup": {
      const l = lineups.find((x) => String(x.id) === String(body.lineupId));
      if (!l) return refused(saved, "No saved lineup with that id.");
      const real = (l.reasons ?? []).filter((x) => !/^No longer on this slate/.test(x)); // a man gone from the slate is the engine's to alert, not ours to refuse
      if (l.legal === false && real.length)
        return refused(saved, `That saved lineup cannot hold a spot: ${real.join(" ")}`);
      const r = confirmable(
        (ok) => assignLineup(s, { spot: body.spot, lineup: l.slots, confirmOut: ok, slate, nowMs }),
        body,
      );
      if (r.error) return refused(saved, r.error);
      const o = r.outcomes[0];
      if (o?.status === "confirm")
        return {
          saved,
          outcomes: r.outcomes,
          error: null,
          confirms: [{ spot: o.spot, alert: o.alert }],
          confirm: o.alert,
        };
      if (o?.status === "flagged") return { saved, outcomes: r.outcomes, error: o.reason };
      const landed = landLateLocks(
        { ...saved, state: r.state },
        body.spot,
        l.late ?? null,
        contextFor(r.state, slate, nowMs).ctx,
      ); // a Late lineup's Started and Lock men start out locked here
      return {
        saved: landed.saved,
        outcomes: r.outcomes,
        error: null,
        notes: landed.notes,
        spotWrite: { spot: body.spot, lineupId: String(l.id) },
      };
    }
    case "syncConfirm": {
      // The Lineups tab's lineup for this spot, held back for an Out or gone man or a man taken out of the spot: applied on the go-ahead.
      if (!Object.hasOwn(spotsFile, body.spot))
        return refused(saved, `The Lineups tab holds no lineup for ${body.spot}.`);
      const probe = contextFor(s, slate, nowMs);
      if (probe.error) return refused(saved, probe.error);
      const row = spotsFile[body.spot],
        it = inspect(saved, body.spot, row, { slate, nowMs, ctx: probe.ctx });
      if (it.kind === "incomplete") return refused(saved, `${it.why}, so it cannot be applied.`);
      /** The lineup landed: its stamp is used up, it waits no more, and a Late one's Started and Lock men are locked (late-locks.js). */
      const landed = (state, outcomes, notes) => {
        const l = landLateLocks(
          {
            ...saved,
            state,
            spotSync: { ...saved.spotSync, [body.spot]: row.assigned_at },
            pendingSync: Object.fromEntries(Object.entries(saved.pendingSync ?? {}).filter(([k]) => k !== body.spot)),
          },
          body.spot,
          recordFor(lineups, row),
          probe.ctx,
        );
        return { saved: l.saved, outcomes, error: null, notes: [...notes, ...l.notes] };
      };
      if (it.kind === "same") return landed(s, [], []);
      if (it.kind === "apply" && saved.pendingSync?.[body.spot] === row.assigned_at && body.confirmOut === true)
        return landed(it.state, [it.outcome], [appliedNote(body.spot, row, it.outcome)]); // it waited once and nothing holds it back now: the go-ahead applies it
      if (it.kind !== "pending")
        return refused(saved, it.kind === "refused" ? it.why : "That lineup needs no go-ahead now.");
      const named = Array.isArray(body.confirmMen) ? body.confirmMen : [];
      if (body.confirmOut !== true || !sameSet([...(it.alert ? alertIds(it.alert) : []), ...it.back], named))
        return {
          saved,
          outcomes: [it.outcome],
          error: null,
          confirms: [{ spot: body.spot, alert: it.alert, back: it.back }],
        };
      const r = assignLineup(s, { spot: body.spot, lineup: row.slots, confirmOut: true, slate, nowMs });
      if (r.error || r.outcomes[0]?.status === "flagged") return refused(saved, r.error ?? r.outcomes[0].reason);
      return landed(r.state, r.outcomes, [appliedNote(body.spot, row, r.outcomes[0])]);
    }
    case "keepTakenBack":
      return keepTakenBack(saved, body.spot, spotsFile);
    case "confirmMan": {
      const r = confirmOutMan(s, { spot: body.spot, man: body.man });
      return r.error ? refused(saved, r.error) : { saved: { ...saved, state: r.state }, outcomes: [], error: null };
    }
    case "remove": {
      const { lateNo: no, ...b } = board(chosenIn()); // a NO backup he picked, or a NO man he put in at least N%, is used as he chose (Adam 6:16 and 6:19 PM 11-19)
      const base = {
        man: body.man,
        backup: body.backup ?? undefined,
        scope: spotsIn(s, body.scope),
        slate,
        nowMs,
        ...b,
      };
      if (body.atLeast != null) {
        // with a Min %: the removal re-fills only the spots holding him, the Min % plan may change other spots in scope (each says so), and a backup is a Min 100% held to his Max
        const { man, backup, ...rest } = base;
        const atLeast =
          typeof body.atLeast === "object" && !Array.isArray(body.atLeast) && backup
            ? { ...body.atLeast, [backup]: 100 }
            : body.atLeast;
        return done(
          confirmable(
            (ok) =>
              reoptimizeSpots(s, {
                ...rest,
                remove: typeof man === "string" && man ? [man] : [],
                atLeast,
                onlyHolding: true,
                confirmOut: ok,
              }),
            body,
          ),
          { lateNo: no },
        );
      }
      return done(
        confirmable(
          (ok) => (body.backup ? removeAndLockBackup(s, { ...base, confirmOut: ok }) : removeAndReoptimize(s, base)),
          body,
        ),
        { lateNo: no },
      );
    }
    case "reoptimize": {
      const { lateNo: no, ...b } = board(chosenIn()); // a NO man he put in at least N% is used as he chose
      const base = {
        scope: spotsIn(s, body.scope),
        remove: body.remove ?? [],
        atLeast: body.atLeast ?? null,
        slate,
        nowMs,
        ...b,
      };
      return done(
        confirmable((ok) => reoptimizeSpots(s, { ...base, confirmOut: ok }), body),
        { lateNo: no },
      );
    }
    case "options": {
      const b = board();
      const keep = Object.hasOwn(b.keep, body.spot) ? b.keep[body.spot] : [];
      const r = spotOptions(s, {
        spot: body.spot,
        count: body.count ?? 5,
        remove: body.remove ?? [],
        keep,
        excluded: b.excluded,
        excludedGames: b.excludedGames,
        settingsByMode: b.settingsByMode,
        exposure: b.exposure,
        slate,
        nowMs,
      });
      if (r.error) return refused(saved, r.error);
      return { saved, outcomes: [], error: null, options: { ...r, notes: [...b.notes, ...r.notes] }, lateNo: b.lateNo };
    }
    case "pickOption":
      return pickCase(saved, body, board(), done, { slate, nowMs });
    case "excludeGames": {
      const r = setExcludedGames(saved, body, slate, nowMs);
      return r.error ? refused(saved, r.error) : { saved: r.saved, outcomes: [], error: null };
    }
    case "keepMen": {
      // spots: the same lock for every spot holding one lineup (the screen's card stands for all of them)
      let cur = saved;
      for (const spot of Array.isArray(body.spots) ? body.spots : [body.spot]) {
        const r = setKeptMen(cur, { ...body, spot }, slate, nowMs);
        if (r.error) return refused(saved, r.error);
        cur = r.saved;
      }
      return { saved: cur, outcomes: [], error: null };
    }
    case "lists": {
      const r = setLists(saved, body, slate, nowMs);
      return r.error ? refused(saved, r.error) : { saved: r.saved, outcomes: [], error: null };
    }
    case "swap":
      return done(
        confirmable(
          (ok) => handSwap(s, { spot: body.spot, slot: body.slot, inId: body.inId, confirmOut: ok, slate, nowMs }),
          body,
        ),
      ); // his own swap: NO never touches it
    case "reset":
      return putBack(
        confirmable(
          (ok) => resetSpots(s, { scope: spotsIn(s, body.scope), man: body.man ?? null, confirmOut: ok, slate, nowMs }),
          body,
        ),
      );
    case "undoSpot": {
      const r = confirmable(
        (ok) => resetSpots(s, { scope: { type: "one", spot: body.spot }, confirmOut: ok, slate, nowMs }),
        body,
      );
      if (r.error) return refused(saved, r.error);
      const o = r.outcomes[0];
      const state = o && o.status !== "flagged" && o.status !== "confirm" ? allowAgain(r.state, [body.spot]) : r.state;
      return putBack({ ...r, state });
    }
    // Undo of "Fill spots from saved lineups": each spot it changed held his uploaded lineup or none, and goes back to just that, never to a
    // lineup the request names. stamps: the Lineups tab's stamp the spot had used up before the fill, which the page then puts back in its file.
    case "unfill": {
      const names = body.spots;
      if (
        !Array.isArray(names) ||
        !names.length ||
        !names.every((n) => spotNames(s).includes(n) && Object.hasOwn(s.spots, n))
      )
        return refused(saved, "Say which spots go back.");
      const up = names.filter((n) => s.spots[n].atUpload);
      const r = up.length
        ? resetSpots(s, { scope: { type: "chosen", spots: up }, confirmOut: true, slate, nowMs })
        : { state: s, outcomes: [], error: null };
      if (r.error) return refused(saved, r.error);
      const rows = { ...r.state.spots };
      for (const n of up) rows[n] = { ...rows[n], confirmedOut: s.spots[n].confirmedOut }; // putting it back is no go-ahead for an Out man
      for (const n of names)
        if (!s.spots[n].atUpload) rows[n] = { ...rows[n], lineup: SLOTS.map(() => null), proven: null };
      const outcomes = [
        ...r.outcomes,
        ...names.filter((n) => !s.spots[n].atUpload).map((spot) => ({ spot, status: "changed" })),
      ];
      const spotSync = { ...saved.spotSync };
      for (const n of names) {
        if (typeof body.stamps?.[n] === "string") spotSync[n] = body.stamps[n];
        else delete spotSync[n];
      }
      const out = putBack({ ...r, state: { ...r.state, spots: rows }, outcomes });
      return { ...out, saved: { ...out.saved, spotSync } };
    }
    case "undoAll": {
      const r = confirmable(
        (ok) => resetSpots(s, { scope: { type: "chosen", spots: spotNames(s) }, confirmOut: ok, slate, nowMs }),
        body,
      );
      if (r.error) return refused(saved, r.error);
      const okSpots = r.outcomes.filter((o) => o.status !== "flagged" && o.status !== "confirm").map((o) => o.spot);
      return putBack({ ...r, state: allowAgain(r.state, okSpots) });
    }
    case "allow": {
      const r = restoreUsable(s, { spot: body.spot, man: body.man });
      return r.error ? refused(saved, r.error) : { saved: { ...saved, state: r.state }, outcomes: [], error: null };
    }
    case "dismissNotes": {
      // Only the notes the page drew are dismissed: one that arrived after it was drawn is still there to be seen.
      if (!Array.isArray(body.notes)) return refused(saved, "Say which notes are dismissed.");
      return {
        saved: { ...saved, syncNotes: (saved.syncNotes ?? []).filter((n) => !body.notes.includes(n)) },
        outcomes: [],
        error: null,
      };
    }
    default:
      return refused(saved, `Unknown action ${JSON.stringify(body.op ?? null)}.`);
  }
}

/** The upload file: the engine's export result. kind "changed" | "all"; spots (optional) narrows either to those spots. */
export function exportFile(saved, body, { slate, nowMs, hold = [] }) {
  if (body.kind !== "all" && body.kind !== "changed")
    return { ok: false, error: "Say what to export: changed or all." };
  if (body.spots != null && (!Array.isArray(body.spots) || !body.spots.length))
    return { ok: false, error: "Pick at least one spot." };
  const args = { slate, nowMs, spots: body.spots ?? null, hold };
  return body.kind === "all" ? exportAll(saved.state, args) : exportChanged(saved.state, args);
}
