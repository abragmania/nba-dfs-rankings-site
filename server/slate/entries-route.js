// The Entries page's answers at /api/slate/<slate>/lateswap (lateswap-route.js hands them over):
//   GET  ?page=entries              { has: true, model } (lateswap/entries-model.js), or { has: false, slate, places } before any DraftKings file
//   GET  ?page=entries&progress=1   { run, draftRev } alone, without reading the slate
//   POST { page: "entries", op }    openFile { text, fileName } | nameEntries { pairs, mapFp, drop? } | putLineup { name, lineupId, confirmOut?, confirmMen? } |
//        swapNames { a, b, confirmOut?, confirmMen? } | fillInOrder { lineupIds?, replace? } | savedFor { name } | pool { name } |
//        draftStart { names, takeOut?, locks?, excludes?, replace? } | rollAll { variance?, ...rules } | rollOne { name, ...rules } |
//        choices { name, count, ...rules } | stopRolls | draftShow { name, version } | draftPick { name, on } | draftMan { name | null, man, as } |
//        draftDiscard | confirm { rev } | download { kind, fp } | wentThrough, and the old screens' own ops in entries-ops.js SHARED_OPS.
//        rules: { settings, settingsBad?, settingsRefuse?, exposure } as the old screens send them with a re-fill.
// Every answer to an op holds the whole model after it. refused: one plain sentence, and nothing changed. ask: { why, men }: the same op again
// with confirmOut: true and confirmMen (their ids) goes ahead. The other parts an op adds are listed in the design note (handoff/).
// Lineups roll in the optimizer's worker, one run for each slate, while the server goes on answering. What a run finished is put on the saved
// file as it is when the run ends or is stopped (lateswap/draft.js landRolls), so nothing he did meanwhile is written over.
import { error } from "../../site/shim/log.js?v=8192947a615c";
import { openLook, withLook } from "../lib/file-looks.js?v=8192947a615c";
import { topStamps } from "../../board-util.js?v=8192947a615c";
import { figureAsOf } from "../../card.js?v=8192947a615c";
import { OPTIMIZE_CEILING_MS, runInWorker } from "../lineup/build-run.js?v=8192947a615c";
import { readNoKind, LATE } from "../lineup/no-list.js?v=8192947a615c";
import {
  confirmDraft,
  discardDraft,
  landRolls,
  pickVersion,
  planRolls,
  setMan,
  showVersion,
  startDraft,
} from "../lateswap/draft.js?v=8192947a615c";
import { entriesModel } from "../lateswap/entries-model.js?v=8192947a615c";
import {
  SHARED_OPS,
  download,
  fillInOrder,
  nameEntries,
  openFile,
  pool,
  putLineup,
  savedFor,
  sharedOp,
  splitApart,
  swapNames,
  wentThrough,
} from "../lateswap/entries-ops.js?v=8192947a615c";
import { answerInWords, pageWords } from "../lateswap/entries-words.js?v=8192947a615c";
import { spotNames } from "../lateswap/maps.js?v=8192947a615c";
import { rollBoard, syncSpots } from "../lateswap/screen-ops.js?v=8192947a615c";
import { readSaved, writeSaved, saveExport, saveUpload } from "./lateswap-store.js?v=8192947a615c";
import { placeLineups } from "./entries-places.js?v=8192947a615c";
import { BOOT, heldOf, landing, mergeNotes, nextRevision, otherSlateWords, slateNow } from "./lateswap-shared.js?v=8192947a615c";
import { hisProblem } from "./out-pool.js?v=8192947a615c";
import { applySpots, readSpotsShown, writeSpots } from "./spots.js?v=8192947a615c";
import { readLineups, readPicks, readSlate } from "./store.js?v=8192947a615c";

const DRAFT_URL = new URL("../lateswap/draft.js?v=8192947a615c", import.meta.url).href;
const ROLLS = ["rollAll", "rollOne", "choices"];
const DRAFT_CHANGES = ["draftStart", "draftShow", "draftPick", "draftMan", "confirm", ...ROLLS];
const NEEDS_LINEUPS = ["putLineup", "fillInOrder", "savedFor", "syncConfirm"];
const LINEUP_OPS = { nameEntries, putLineup, swapNames, fillInOrder, savedFor, pool, wentThrough };

const runs = new Map(); // slate -> the run under way: { id, name, of, done, results, reason, stop, ended }, or { failed } after one that could not be saved
const revs = new Map(); // slate -> the saved draft's rev, so a progress read opens no file

const runView = (slate) => {
  const r = runs.get(slate);
  if (!r) return null;
  return r.failed ? { running: false, error: r.failed } : { running: true, name: r.name, done: r.done, of: r.of };
};
const rolling = (slate) => (runs.get(slate)?.failed ? null : (runs.get(slate) ?? null));

function save(slate, saved) {
  writeSaved(slate, saved);
  revs.set(slate, saved.draft?.rev ?? null);
}

/** Puts what a run finished in the draft, on the saved file as it is now. */
function landRun(slate, run, notes) {
  try {
    const file = readSaved(slate);
    if (!file.ok || !file.saved) throw new Error(file.error ?? "there is no saved DraftKings file");
    const whole = run.results.length === run.of; // stopped as the last one came in: nothing is missing
    const r = landRolls(file.saved, {
      id: run.id,
      results: run.results,
      of: run.of,
      reason: whole ? null : run.reason,
      ceilingMs: OPTIMIZE_CEILING_MS,
      notes,
    });
    if (!r.error) save(slate, r.saved);
    runs.delete(slate);
  } catch (e) {
    error("the rolled lineups were not saved", { slate, message: e.message });
    runs.set(slate, { failed: `The new lineups could not be saved: ${e.message}. Your lineups are as they were.` });
  }
}

function startRun(slate, plan, name) {
  const run = { id: plan.id, name, of: plan.of, done: 0, results: [], reason: null };
  const job = runInWorker({
    url: DRAFT_URL,
    fn: "runRolls",
    args: plan.args,
    timeoutMs: OPTIMIZE_CEILING_MS,
    setTimer: (end, ms) =>
      setTimeout(() => {
        run.reason ??= "ceiling";
        end();
      }, ms),
    onProgress: (p) => {
      run.done = p.done;
      run.results.push(p.result);
    },
  });
  run.stop = () => {
    run.reason ??= "stopped";
    job.stop();
  };
  runs.set(slate, run);
  run.ended = job.done
    .catch((e) => {
      if (run.reason) return;
      run.reason = "failed";
      error("rolling lineups failed", { slate, done: run.done, of: run.of, message: e.message });
    })
    .then(() => landRun(slate, run, plan.notes));
}

/** GET ?page=entries&progress=1. */
export function entriesProgress(res, ctx, slate) {
  if (!revs.has(slate)) {
    const file = readSaved(slate);
    if (!file.ok) return ctx.fail(res, 500, "LATESWAP_STATE", file.error);
    revs.set(slate, file.saved?.draft?.rev ?? null);
  }
  return ctx.send(res, 200, { run: runView(slate), draftRev: revs.get(slate) });
}

/** What of his board a roll or a Confirm follows: { picks, lateNo, error }. Unreadable excludes come back as null (draft.js planRolls refuses
 *  to roll on them); an unreadable NO list is an error for a roll, and a Confirm never reads it (his choice, as a picked option is). */
function boardChoices(slate, slateData, op) {
  let picks = null;
  try {
    picks = readPicks(slate, slateData);
  } catch (e) {
    error("entries: the board's picks could not be read", { slate, op, message: e.message });
  }
  if (op === "confirm") return { picks, lateNo: null, error: null };
  try {
    const r = readNoKind(slate, slateData, "late");
    return { picks, lateNo: { ids: r[LATE], dropped: r.dropped }, error: null };
  } catch (e) {
    error("entries: the late swap NO list could not be read", { slate, op, message: e.message });
    return {
      picks,
      lateNo: null,
      error: "Your late swap NO list could not be read, so nothing was rolled. Reset it from the red NO chip.",
    };
  }
}

/** The changes to new lineups waiting for Confirm, and the rolls: { saved, error, start? (a planned run), ... }. */
function draftOp(saved, body, env, slate, slateData) {
  const at = { slate: env.slate, nowMs: env.nowMs },
    name = body.name ?? null;
  switch (body.op) {
    case "draftStart":
      return startDraft(saved, { ...body, ...at });
    case "draftShow":
      return showVersion(saved, { name, version: body.version ?? null });
    case "draftPick":
      return pickVersion(saved, { name, on: body.on });
    case "draftMan":
      return setMan(saved, { name, man: body.man, as: body.as ?? null, ...at });
    case "draftDiscard":
      return discardDraft(saved);
  }
  const mine = boardChoices(slate, slateData, body.op);
  if (mine.error) return { saved, error: mine.error };
  const board = rollBoard(saved, body, { ...at, picks: mine.picks, lateNo: mine.lateNo });
  if (body.op === "confirm") {
    if (!Number.isInteger(body.rev)) return { saved, error: "Look the new lineups over before you confirm them." };
    const {
      saved: next,
      error: why,
      ...confirmed
    } = confirmDraft(saved, { rev: body.rev, board, places: env.places, ...at });
    const unread =
      board.gap && !why ? ["Your excludes could not be read, so the new lineups were not checked against them."] : [];
    return { saved: next, error: why, confirmed: { ...confirmed, notes: unread } };
  }
  if (body.op !== "rollAll" && name === null) return { saved, error: "Say which lineup to roll." };
  const plan = planRolls(saved, {
    name: body.op === "rollAll" ? null : name,
    count: body.op === "choices" ? body.count : 1,
    variance: body.variance ?? false,
    board,
    ...at,
  });
  return plan.error ? { saved, error: plan.error } : { saved, error: null, start: plan };
}

/** Writes lineups into the app's saved places, all or none: { rows } or { fail }. His yes for a man off the slate has been given by now. */
function writePlaces(slate, rows, writes, lineups) {
  const w = applySpots(
    rows,
    {
      kind: "bulk",
      assignments: writes.map((x) => ({ spot: x.name, lineupId: x.lineupId })),
      expect: Object.fromEntries(writes.map((x) => [x.name, rows[x.name]?.lineup_id ?? null])),
      confirmed: writes.map((x) => x.lineupId),
    },
    lineups,
  );
  if (!w.ok) return { fail: w.message };
  writeSpots(slate, w.spots);
  return { rows: w.spots };
}

/** Notes he dismisses as they are stored: the page was given them in its own words. */
const asStored = (body, saved, words) =>
  body.op === "dismissNotes" && Array.isArray(body.notes)
    ? {
        ...body,
        notes: (saved.syncNotes ?? []).filter((n) => body.notes.includes(n) || body.notes.includes(words(n))),
      }
    : body;

/** The Entries page's GET and POST, once the body has arrived. */
export async function entriesPage(res, ctx, slate, openedSlate, body, t0) {
  let slateData = openedSlate;
  try {
    const run = rolling(slate);
    if (run && ["stopRolls", "draftDiscard"].includes(body?.op)) {
      run.stop();
      await run.ended;
      slateData = readSlate(slate) ?? slateData;
    }
    const held = await openLook(); // the files behind the players' figures, looked at all at once: one after another they were over half of every press
    slateData = readSlate(slate) ?? slateData; // a pull may have landed meanwhile
    return answer(res, ctx, slate, slateData, body, t0, held); // from here on nothing awaits, so overlapping requests each apply onto the other's saved result
  } catch (e) {
    error("entries page failed", { slate, op: body?.op ?? null, message: e.message });
    return ctx.fail(res, 500, "LATESWAP_FAILED", `The Entries page could not finish: ${e.message}`);
  }
}

function answer(res, ctx, slate, slateData, body, t0, held) {
  const file = readSaved(slate);
  if (!file.ok) return ctx.fail(res, 500, "LATESWAP_STATE", pageWords()(file.error));
  const op = body?.op ?? null,
    nowMs = ctx.now();
  let rows = readSpotsShown(slate).spots,
    saved = file.saved;
  const words = () => pageWords([...(saved ? spotNames(saved.state) : []), ...Object.keys(rows)]);
  const send = (data) =>
    ctx.send(res, 200, {
      ...answerInWords(data, words()),
      rev: nextRevision(),
      boot: BOOT,
      injected: ctx.injected ?? false,
      ms: Date.now() - t0,
    });
  if (!saved && op !== "openFile")
    return send({
      has: false,
      slate,
      nowMs,
      places: Object.entries(rows).map(([name, r]) => ({ name, lineupId: r.lineup_id, lineup: r.slots })),
      ...(op ? { refused: "Drop in your DraftKings file first." } : {}),
    });
  const sl = withLook(held, () => slateNow(res, ctx, slate, slateData));
  if (!sl) return undefined;
  const at = { slate: sl, nowMs };
  let pending = [];

  /** The places' lineups that changed since they were last looked at go in their names (screen-ops.js syncSpots), after any split. */
  const settle = (now, dry = false) => {
    const places = heldOf(rows),
      split = splitApart(now, { ...at, places });
    const sync = syncSpots(split.saved, places, {
      ...at,
      dry,
      lineups: landing(slate, slateData, split.saved, places),
    });
    pending = sync.pending;
    return mergeNotes(sync.saved, [...split.notes, ...sync.notes]);
  };
  const reply = (extra = {}) => {
    const model = entriesModel(saved, {
      ...at,
      places: heldOf(rows),
      placeRows: rows,
      pending,
      run: runView(slate),
      pull: slateData.as_of?.pull_started ?? null,
      boardStamp: figureAsOf(slateData) ?? topStamps(slateData).board,
    });
    if (!model.ok) return ctx.fail(res, 500, "LATESWAP_MODEL", model.error);
    return send({ has: true, model, ...extra });
  };

  if (op === "openFile") {
    if (typeof body.text !== "string" || !body.text)
      return ctx.fail(res, 400, "BAD_UPLOAD", "Send the DraftKings file's text.");
    const name = typeof body.fileName === "string" ? body.fileName : null;
    const r = openFile(saved, { text: body.text, fileName: name }, { ...at, places: heldOf(rows) });
    if (r.error) {
      const refused = otherSlateWords(slate, body.text, r.error) ?? r.error;
      return saved ? reply({ refused }) : send({ has: false, slate, nowMs, places: [], refused });
    }
    saveUpload(slate, body.text, name, nowMs);
    saved = settle(r.saved);
    save(slate, saved);
    return reply({ opened: r.opened });
  }

  const before = saved;
  saved = settle(saved);
  const shape = ({ state: _s, ...rest }) => JSON.stringify(rest);
  if (saved.state !== before.state || shape(saved) !== shape(before)) save(slate, saved);
  else revs.set(slate, saved.draft?.rev ?? null);
  if (!op || op === "stopRolls") return reply();
  if (rolling(slate) && DRAFT_CHANGES.includes(op))
    return reply({ refused: "New lineups are being rolled now. Wait for them, or press Stop." });

  if (op === "confirm" || op === "download") {
    if (ctx.injected && !process.env.NBADFS_DATA_DIR)
      return ctx.fail(
        res,
        403,
        "TEST_CLOCK",
        "This server runs on a test clock without a data folder of its own, so it will not change lineups or make a file.",
      );
    const unknown = hisProblem(slateData); // who is Out is unknown, so nothing goes toward DraftKings (fail closed)
    if (unknown) return reply({ refused: unknown });
  }
  const places = heldOf(rows);
  const env = {
    ...at,
    places,
    placeRows: rows,
    hold: pending.filter((p) => p.takenBack).map((p) => p.spot),
    lineups: NEEDS_LINEUPS.includes(op) ? readLineups(slate, slateData).lineups : [],
  };
  let out;
  if (Object.hasOwn(LINEUP_OPS, op)) out = LINEUP_OPS[op](saved, body, env);
  else if (SHARED_OPS.includes(op)) out = sharedOp(saved, asStored(body, saved, words()), env);
  else if (op === "download") {
    if (body.kind !== "changed" && body.kind !== "all")
      return reply({ refused: "Choose the changed entries or all of them." });
    const now = entriesModel(saved, {
      ...env,
      pending,
      pull: slateData.as_of?.pull_started ?? null,
      boardStamp: figureAsOf(slateData) ?? topStamps(slateData).board,
    });
    if (now.ok && body.fp !== now.fp)
      return reply({
        stale: true,
        refused:
          "Something changed since this page drew your lineups, so no file was made. Look them over and press Download again.",
      });
    out = download(saved, body.kind, env);
  } else if (DRAFT_CHANGES.includes(op) || op === "draftDiscard") out = draftOp(saved, body, env, slate, slateData);
  else return reply({ refused: `This page cannot do ${JSON.stringify(op)}.` });

  const { saved: next, error: refused, notes = [], placeWrites = [], start = null, ...extra } = out;
  if (refused) return reply({ refused, ...extra });
  if (extra.ask) return reply(extra);
  if (start) {
    startRun(slate, start, body.op === "rollAll" ? null : body.name);
    return reply();
  }
  if (next === saved && !placeWrites.length) return reply({ ...extra, ...(notes.length ? { said: notes } : {}) });

  let changed = next;
  if (placeWrites.length) {
    const w = writePlaces(slate, rows, placeWrites, env.lineups);
    if (w.fail) return reply({ refused: `Nothing was changed: ${w.fail}` });
    rows = w.rows;
    const spotSync = { ...changed.spotSync },
      pendingSync = { ...changed.pendingSync };
    for (const { name } of placeWrites) {
      spotSync[name] = rows[name].assigned_at;
      delete pendingSync[name];
    }
    changed = { ...changed, spotSync, pendingSync };
  }
  // Entries just named to a place that holds a lineup show it at once; after any other op the places are only looked at again.
  saved = settle(changed, op !== "nameEntries");
  save(slate, saved);
  // His entries hold the new lineups by now; the Lineups page follows. If its files cannot be written the entries stand, and he is told.
  const moved = extra.confirmed?.changed.map((c) => c.name) ?? (extra.swapped ? [body.a, body.b] : []);
  if (moved.length) {
    try {
      const r = placeLineups(slate, moved, { saved, rows, ...at, slateData });
      save(slate, r.saved);
      ({ rows, saved } = r);
      notes.push(...r.notes);
      if (extra.confirmed) extra.confirmed.foot = r.foot;
      else notes.push(...r.foot);
      pending = pending.filter((p) => !moved.includes(p.spot));
    } catch (e) {
      error("the Lineups page's places were not updated", { slate, op, message: e.message });
      notes.push(
        "Your entries have the new lineups, but the Lineups page could not be updated and may still show the old ones.",
      );
    }
  }
  if (extra.file) {
    // A copy stays on this computer; the browser's own download goes to its downloads folder, which the app cannot see.
    try {
      extra.file.savedPath = saveExport(slate, extra.file.text, extra.file.fileName);
    } catch (e) {
      extra.file.savedPath = null;
      extra.file.saveError = e.message;
      error("export copy not kept", { slate, message: e.message });
    }
  }
  return reply({ ...extra, ...(notes.length ? { said: notes } : {}) });
}
