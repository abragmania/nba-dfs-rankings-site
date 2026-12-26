// The optimizer panel's Late optimize run, moved out of lateswap-panel.js (a file over 600 lines is split at a seam): what a run sends, the
// build itself, the record a run is kept with and the checks before the DK file. The working lineup's own steps stay in lateswap-panel.js.
import { SLOTS } from "./slots.js?v=d76758dd28dd";
import { goneRefusal, lateEntries, startedSince } from "./lateswap.js?v=d76758dd28dd";
import { sentLimits } from "./row-limits.js?v=d76758dd28dd";
import { lsView, refresh, readNow, countOf, seatSelected } from "./lateswap-panel.js?v=d76758dd28dd";
import { names } from "./lateswap-notes.js?v=d76758dd28dd";
import { frozenMen } from "./lineups-list.js?v=d76758dd28dd";
import { oldLine } from "./build-stamps.js?v=d76758dd28dd";

/** What a Late optimize run sends: with Settings on, every Build setting of the clicked mode plus its Min % and Max % (Adam 9:26 PM
 *  12-08); with Settings off only the count and, in Cash, the number it builds on (the server reads no other setting and no pick of his then). Pure. */
export function lateSettings({ settings, count, plain, limits }) {
  if (plain) return { count, ...(settings?.buildOn ? { buildOn: settings.buildOn } : {}) };
  return { ...settings, count, ...(limits ? { exposure: limits } : {}) };
}

/**
 * Builds in the mode: re-reads now (a game may have started since), pins every Started man to his slot, sends the Lock men as lateLocks (in
 * every lineup, at any spot), and asks the server to fill the rest. `post` is the panel's POST helper; the server leaves out every man of a
 * game marked started who is not pinned, and refuses a Lock whose game has started by its own clock.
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
  // With every game started no open slot can be filled; the optimizer's own words for that empty pool ("Every player is excluded") name the wrong reason.
  if (v.games.length && v.games.every((g) => g.started) && X.P.ls.slots.some((id) => id == null)) {
    X.P.ls.msg = "Every game has started, so no player can be swapped.";
    X.P.ls.msgMen = null;
    refresh(X);
    return;
  }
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
    lateLocks: v.lateLocks,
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
    X.P.ls.res = {
      ...prev,
      note: out.note ?? null,
      partial: out.partial ?? null,
      error: null,
      kept: true,
      logic: out.logic ?? null,
      logicBuilt: 0,
    }; // the Rules section says what this run did with each rule, colliding ones named
    X.P.ls.msg = null;
    refresh(X);
    return;
  } // nothing built (a stop, or a note saying why): the lineups on show stay, marked old by panel-build.js buildLateSwap (landmine 1, 12-15)
  X.P.ls.res = {
    idx: 0,
    mode,
    plain,
    pinned: v.pinned,
    started: [...v.started],
    lineups: out.lineups.map((l) => ({ ...l, ids: l.slots.map((p) => p.dk_id), men: frozenMen(l.slots, byId) })), // men: as built, so each total and the men under it agree (landmine 3, 12-15)
    used: out.used ?? null, // the times and figures it was made with (build-stamps.js); panel-build.js adds his lists at the click
    note: out.note ?? null,
    partial: out.partial ?? null,
    error: null,
    skipped: out.skipped ?? [],
    droppedLocks: out.late_swap?.dropped_locks ?? [],
    unexcluded: out.late_swap?.pinned_not_excluded ?? [],
    limitsDropped: out.late_swap?.limits_dropped ?? [],
    noLate: out.late_swap?.no ?? null, // the late swap NO list as applied (lineup/no-list.js noForBuild, Adam 5:28 PM 11-19)
    rerun: out.rerun ?? null,
    logic: out.logic ?? null, // per rule: its state and the lineups it touched, drawn beside each rule (logic-screen.js)
    logicBuilt: out.lineups.length,
    late: lateRecord(X.P.ls.slots, v, { mode, plain }), // what the run is kept with as a "Late" build (Adam 7:17 PM 12-14)
  };
  X.P.ls.saveNote = null; // the lines about the last lineups' save and file belong to those lineups
  X.P.ls.csvNote = null;
  X.P.ls.msg = null; // the built lineups are drawn under the slots (resultsHtml); the slots keep only his marked men
  seatSelected(X); // each Lock drawn where lineup 1, now the selected one, seats him
  refresh(X);
}

/** A Late Optimize run's record (slate/builds.js checkLate): the board mode it ran in, the time, the Started men (frozen slots) and the Lock
 *  men (every other seated man) by dk_id, and the games marked started. slots: the working lineup's dk_ids; v: lsView's answer. Pure. */
export function lateRecord(slots, v, { mode, plain, at = Date.now() }) {
  const ids = (frozen) => slots.filter((id, i) => id != null && v.frozen.has(i) === frozen);
  return { mode, at, plain: plain === true, started: ids(true), lock: ids(false), started_games: [...v.startedGames] };
}

/** Before the DK file is written: re-reads now; when a game has started since the build, returns the refusal (the built
 *  lineups may hold men DraftKings no longer lets in), else null. */
export async function lsDownloadProblem(X) {
  await readNow(X);
  const res = X.P.ls?.res;
  if (!res) return "Nothing built in late swap mode yet.";
  if (res.failed) return oldLine(res); // lineups a later run failed to replace (landmine 1, 12-15)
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
