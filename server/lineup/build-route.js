// The optimizer's routes: a build, its progress and its stop. Moved out of server/server.js unchanged (file split, 11-17); the route
// order stays in server.js route(); handleOptimize's origin and JSON guards come from openSlate and readJson in slate/http-helpers.js,
// while handleBuildStop and handleBuildProgress check origin themselves.
import crypto from "../../site/shim/crypto.js?v=d76758dd28dd"; // default only: the public site's shim (site-src/shim/crypto.js) gives createHash (sha256, hex) alone
import { info, error } from "../../site/shim/log.js?v=d76758dd28dd";
import { refuseNonJsonPost, refuseCrossSiteRead } from "../lib/origin.js?v=d76758dd28dd";
import { optimizeErrorKind } from "../server-util.js?v=d76758dd28dd";
import { SLATE_NAME, modePicks, PICK_MODES, checkWorking } from "../slate/store.js?v=d76758dd28dd";
import { hisProblem } from "../slate/out-pool.js?v=d76758dd28dd";
import { send, fail, readJson, openSlate } from "../slate/http-helpers.js?v=d76758dd28dd";
import { effectivePlayers } from "../slate/effective-players.js?v=d76758dd28dd";
import { slateRefMs } from "../../lateswap.js?v=d76758dd28dd";
import { readLateBody, readLateLocks, lateFill, plainSettings, afterNoList } from "./late-fill.js?v=d76758dd28dd";
import { DEFAULT_COUNT, SLOTS } from "../../slots.js?v=d76758dd28dd";
import { ONE_GAME_NOTE, MAX_SEED, isSeed } from "./optimize.js?v=d76758dd28dd";
import { APP_MAX_STEPS, newJob, runOptimize, keepAnswerOpen, partialResult } from "./build-run.js?v=d76758dd28dd";
import { noForBuild } from "./no-list.js?v=d76758dd28dd";
import { usedBy, droppedPicksNote } from "./build-used.js?v=d76758dd28dd";
import { ownBuildNote } from "../ownership/board-own.js?v=d76758dd28dd";
import { noOwnershipKnown } from "../ownership/live.js?v=d76758dd28dd";
import { layeredForBuild } from "../slate/whatif-temp.js?v=d76758dd28dd";

/** Whether a build's search reads ownership: GPP with a total-ownership cap or ownership rules (optimize.js reads them in GPP only). Pure. */
export const readsOwnership = (mode, settings) => {
  const lo = settings?.lowOwned;
  return mode === "GPP" && (settings?.maxTotalOwn != null || (Array.isArray(lo) ? lo.length > 0 : lo != null));
};

export const LATE_ONE_GAME_NOTE =
  "Only one game left unstarted; DraftKings needs players from at least two games, so pin or keep a started man.";

/** POST { mode, settings, handPicks?, seed? }: lineups for the slate's players; locked and excluded come from the mode's saved picks, never the body.
 *  One search at a time per server (409 while one runs), so builds cannot pile up workers. A Stop or the ceiling answers 200
 *  with the finished lineups, a sentence in note and a partial field (lineup/build-run.js). */
export async function handleOptimize(req, res, slate, opts) {
  const marks = { start: performance.now() }; // the build's timing line (buildTiming)
  const slateData = openSlate(req, res, slate, "Optimizer settings", { getOk: false });
  if (!slateData) return;
  const read = await readJson(req, res);
  if (!read) return;
  const { body } = read;
  if (!body || typeof body !== "object" || Array.isArray(body))
    return fail(res, 400, "BAD_SETTINGS", "Body must be a JSON object.");
  if (body.settings != null && (typeof body.settings !== "object" || Array.isArray(body.settings)))
    return fail(res, 400, "BAD_SETTINGS", '"settings" must be an object.');
  // The client left while the body was read. (req.destroyed is no sign: a fully read request is destroyed on its own.)
  if (res.destroyed || res.closed || !res.socket || res.socket.destroyed) return;
  // The app has no min salary setting (Adam's ruling, 2026-10-29), though the core still reads one: refused here.
  if (body.settings && "minSalary" in body.settings)
    return fail(res, 400, "BAD_SETTINGS", "There is no min salary setting.");
  // Late swap (Adam, 2026-10-29): pins are sent only in late swap mode; outside it the build is exactly as before.
  if (body.lateSwap != null && typeof body.lateSwap !== "boolean")
    return fail(res, 400, "BAD_SETTINGS", '"lateSwap" must be true or false.');
  const lateSwap = body.lateSwap === true;
  const pinned = body.settings?.pinned;
  if (!lateSwap && pinned !== undefined) return fail(res, 400, "BAD_SETTINGS", "Pins are used only in late swap mode.");
  if (lateSwap && pinned != null && (typeof pinned !== "object" || Array.isArray(pinned)))
    return fail(res, 400, "BAD_SETTINGS", "Pinned must map DraftKings ids to roster slots.");
  // Late Optimize (Adam 9:25-9:26 PM 12-08): the games he marked started and Settings off; Min % and Max % apply in late swap too (late-fill.js).
  const late = readLateBody(body, slateData.players, lateSwap);
  if (late.error) return fail(res, 400, "BAD_SETTINGS", late.error);
  const lateLockList = readLateLocks(body, slateData.players, lateSwap, pinned); // his Lock men: in every lineup, at any spot (Adam 12:26 PM 12-19)
  if (lateLockList.error) return fail(res, 400, "BAD_SETTINGS", lateLockList.error);
  const { lateLocks } = lateLockList;
  // The working lineup's hand-picked men (Adam, 5:34 PM ET 2026-10-29): held in every lineup of this build only, outside
  // late swap (which has its own pins). They come from the body as the working lineup's 8 slots (each a player id or null),
  // checked here against the slate; each man is in the lineup and may take any slot his positions allow (Adam, 2:58 PM ET
  // 2026-10-29), so only the ids go to optimize. A saved exclude on a hand-picked man is refused by optimize itself (a 400 below).
  const hand =
    body.handPicks == null
      ? { ok: true, slots: [] }
      : checkWorking({ slots: body.handPicks }, slateData, "Hand-picked");
  if (!hand.ok) return fail(res, 400, "BAD_SETTINGS", hand.message);
  const handIdList = hand.slots.filter((id) => id != null);
  // holdSlots (the Constellation tab, Adam 12-11): the hand-picked men are HELD in the slots they were picked in, as the optimizer's own pins (settings.pinned: every lineup seats each exactly there), instead of
  // seated wherever their positions allow, so every lineup the build returns can be applied to the lineup he is building.
  if (body.holdSlots != null && typeof body.holdSlots !== "boolean")
    return fail(res, 400, "BAD_SETTINGS", '"holdSlots" must be true or false.');
  const holdPins =
    body.holdSlots === true && !lateSwap && handIdList.length
      ? Object.fromEntries(hand.slots.map((id, i) => (id == null ? null : [id, SLOTS[i]])).filter(Boolean))
      : null;
  if (lateSwap && handIdList.length)
    return fail(res, 400, "BAD_SETTINGS", "Hand-picked men are not used in late swap mode; pin them instead.");
  if (body.seed != null && !isSeed(body.seed))
    return fail(res, 400, "BAD_SETTINGS", `"seed" must be a whole number from 0 to ${MAX_SEED}.`);
  // A build reads its own mode's locks and excludes only (Adam 11-14, 11-19, 11-20): a GPP lock never reaches a Cash build, nor the reverse.
  // Late swap in the optimizer panel is a build of one mode too, so it reads that mode's.
  if (!PICK_MODES.includes(body.mode)) return fail(res, 400, "BAD_SETTINGS", 'Mode must be "Cash" or "GPP".');
  const usage = Array.isArray(body.whatif) && body.whatif.length && opts.usageTable ? await opts.usageTable() : null; // the page's what-if layer (slate/whatif-temp.js) reads the Console's inputs: the last wait before the busy check
  if (opts.build) return fail(res, 409, "BUSY", "Lineups are already being made; try again when that finishes.");
  const picks = picksForBuild(res, slate, slateData, body.mode);
  if (!picks) return;
  // Adam's overrides (typed numbers and bumps) are what the build scores, late swap included: the shared numbers and the BUILD's mode's own
  // thumbs and stars (Adam 1:24 PM 11-20); a mode whose thumbs and stars cannot be read builds nothing (500, slate/mode-marks.js).
  const unknownMarks = hisProblem(slateData); // his In and Out calls unreadable: who is Out is unknown, so nothing is built (fail closed)
  if (unknownMarks) return fail(res, 409, "HIS_MARKS_UNREADABLE", unknownMarks);
  marks.engine = performance.now();
  const real = effectivePlayers(res, slate, slateData, opts, body.mode);
  marks.engineDone = performance.now();
  if (!real) return;
  // Adam 2:10 PM 12-07: a build under the page's temporary what-if layer scores the layered board and says so in one line; nothing of the layer is written or kept here
  const wi = layeredForBuild({ slate, slateData, players: real, list: body.whatif, usage, nowMs: opts.now() });
  if (wi.error)
    return fail(res, 400, "BAD_WHATIF", `The what-if layer could not be used: ${wi.error}. Nothing was built.`);
  const players = wi.players;
  let { locked, excluded } = picks,
    lateOut = null,
    exposure = body.settings?.exposure ?? null;
  if (lateSwap) {
    // Every man of a started game who is not pinned (so not in the working lineup) is left out, a saved lock among them too; Settings off reads none of his picks (late-fill.js).
    // Adam 12-14 (walkthrough fix 1): the mode's saved build locks never reach a Late Optimize run; only the men in its own slots (the pins and lateLocks) are held.
    const lf = lateFill({
      players,
      pinned: pinned ?? {},
      lateLocks,
      startedGames: late.startedGames,
      nowMs: opts.now(),
      refMs: slateRefMs(slate),
      locked: [],
      excluded,
      exposure,
      plain: late.plain,
    });
    if (lf.error) return fail(res, 400, "BAD_SETTINGS", lf.error);
    ({ locked, excluded, exposure, lateOut } = lf);
  }
  // His NO list (lineup/no-list.js noForBuild, Adam 11-19): a build reads its mode's list, late swap its own late swap list (never the
  // build's); out of every lineup of this run only. An unreadable list builds nothing (fail closed). Late swap names what it did in late_swap.no. Settings off reads no list.
  const nb = late.plain
    ? { excluded, exposure, noOut: null, late: null }
    : noForBuild({
        slate,
        slateData,
        players,
        mode: body.mode,
        lateSwap,
        locked,
        excluded,
        handPicked: handIdList,
        exposure,
        pinned: { ...pinned, ...Object.fromEntries(lateLocks.map((id) => [id, null])) },
        count: Number.isInteger(body.settings?.count) ? body.settings.count : DEFAULT_COUNT,
      });
  if (nb.error) {
    if (nb.error.status === 500) error("NO list unreadable", { slate, message: nb.error.message });
    return fail(res, nb.error.status, nb.error.code, nb.error.message);
  }
  // Late swap: a Min % or Max % on a man the NO list left out is set aside and named, never a refusal of the run (late-fill.js afterNoList, code review 12-08).
  const an = lateOut
    ? afterNoList({ players, exposure: nb.exposure, before: excluded, after: nb.excluded })
    : { exposure: nb.exposure, dropped: [] };
  excluded = nb.excluded;
  if (lateOut) {
    lateOut.no = nb.late;
    lateOut.limits_dropped = [...lateOut.limits_dropped, ...an.dropped];
  }
  const settings = {
    ...(late.plain ? plainSettings(body.settings, pinned) : body.settings),
    maxSteps: body.settings?.maxSteps ?? APP_MAX_STEPS,
  };
  if (holdPins) settings.pinned = holdPins;
  if (an.exposure != null) settings.exposure = an.exposure;
  else delete settings.exposure; // as the NO list and the late fill left them
  // Global rule (an empty or cold authoritative read is unknown, never zero; the lead 12-02): a GPP build whose cap or ownership rules read ownership, on a night where no man
  // playing has one above 0, refuses rather than count every man as 0%. Cash and GPP builds without them are unaffected.
  if (readsOwnership(body.mode, settings) && noOwnershipKnown(players))
    return fail(
      res,
      409,
      "NO_OWNERSHIP",
      "No ownership is known for tonight yet, so ownership rules cannot be applied. Build without the ownership cap and rules, or type a Comb% for the men you want counted.",
    );
  // A rerun names the seed it was given back; a new variance build (GPP, variancePct above 0: the only draw optimize makes) draws one, any other build needs none (null),
  // so a build without variance answers the same record every time (the site's build matches the app's digit for digit). No secret: Math.random, which the site has too.
  const varied = body.mode === "GPP" && typeof settings.variancePct === "number" && settings.variancePct > 0;
  const seed = body.seed ?? (varied ? Math.floor(Math.random() * (MAX_SEED + 1)) : null);
  const args = {
      players,
      mode: body.mode,
      settings,
      locked,
      excluded,
      handPicked: holdPins ? [] : handIdList,
      seed,
      ...(lateSwap ? { late: true } : {}),
    },
    rerun = rerunOf(args, lateSwap);
  info("build rerun record", { slate, ...rerun }); // once per build, so a build is reproducible from the server log until the saved build carries it
  const lost = late.plain ? null : droppedPicksNote(picks, { late: lateSwap }); // a saved lock or exclude on a man who has left the slate is named first in the note (landmine 6, 12-15)
  const noOut =
    wi.line || lost
      ? {
          ...(nb.noOut ?? {}),
          applied: nb.noOut?.applied ?? null,
          first: lost,
          note: [wi.line, nb.noOut?.note].filter(Boolean).join(" ") || null,
        }
      : nb.noOut; // the what-if line rides the build's note, so the build and its saved copy say it
  const used = usedBy({
    slate,
    slateData,
    mode: body.mode,
    players,
    picks,
    lateSwap,
    plain: late.plain,
    hand: handIdList.length > 0 && !holdPins,
    limits: settings.exposure != null,
    buildOn: settings.buildOn,
    nowMs: opts.now(),
  }); // the times and figures this build read, kept with it (landmines 3 and 4, 12-15)
  const gone = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) gone.abort();
  });
  const job = newJob(slate);
  opts.build = job;
  const endKeepalive = keepAnswerOpen({
    res,
    job,
    afterMs: opts.answerStartMs,
    everyMs: opts.answerKeepaliveMs,
    setTimer: opts.setTimer,
  });
  let out;
  const timed = (answered) => {
    info(
      "build timing",
      buildTiming({
        marks,
        job,
        body,
        engine: opts.ourProjection?.stats?.().last ?? "not wired",
        end: performance.now(),
      }),
    );
    return answered;
  }; // one line per build in the server log, on none of Adam's pages
  try {
    out = await runOptimize({
      url: opts.optimizeUrl,
      args,
      job,
      timeoutMs: opts.optimizeTimeoutMs,
      gone: gone.signal,
      setTimer: opts.setTimer,
      onEnd: () => {
        opts.build = null;
      },
      pool: opts.optimizer ?? null,
    });
  } catch (e) {
    error("optimizer failed", { slate, message: e.message, finished_lineups: job.lineups.length });
    // Lineups finished before the failure are whole and stay; only when there are none is the build a failure.
    if (job.lineups.length)
      return timed(
        answerBuild(
          res,
          slate,
          { result: partialResult("failed", job, settings.count ?? DEFAULT_COUNT, undefined, args) },
          lateOut,
          noOut,
          rerun,
          players.ownModel,
          used,
        ),
      );
    return timed(
      answerBuildFail(
        res,
        500,
        "OPTIMIZER_FAILED",
        "The optimizer failed on this slate and built nothing. The server log has the details.",
      ),
    );
  } finally {
    endKeepalive();
  }
  return timed(answerBuild(res, slate, out, lateOut, noOut, rerun, players.ownModel, used));
}

/** The page's wait before it sent the build (panel.js: its saves and the console's send landing first), in ms as the page measured it, or null when it sent none or not a whole number of ms from 0 to an hour. Pure. */
export const pageWaitOf = (body) =>
  Number.isInteger(body?.waitMs) && body.waitMs >= 0 && body.waitMs <= 3_600_000 ? body.waitMs : null;

/**
 * The build's timing line (the lead's optimizer speed job, 12-14), each phase in ms: wait (the page's, as it sent it; null when not sent), read (the request read up to the engine), engine (the
 * effective players: our minutes engine, kept or run, and the overrides; engine_cache says which), prep (what-if, NO list, settings), worker_start (until the worker had loaded the optimizer; null
 * when it never said), search (the worker's own time), server_wait (from the worker's answer until the server's thread, busy with other requests, took it), answer (the answer sent), total (the
 * server's part), and warm (the build ran on the kept worker). marks: performance.now() moments; job: its timing from runOptimize. Pure.
 */
export function buildTiming({ marks, job, body, engine, end }) {
  const ms = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? Math.round(b - a) : null),
    t = job?.timing ?? {};
  const searchFrom = t.ready_ms ?? t.posted_ms,
    across = (a, b) => {
      const v = ms(a, b);
      return v === null ? null : Math.max(0, v);
    }; // across: a span between two threads' clocks, never read below 0
  return {
    mode: body?.mode ?? null,
    count: body?.settings?.count ?? null,
    wait_ms: pageWaitOf(body),
    read_ms: ms(marks.start, marks.engine),
    engine_ms: ms(marks.engine, marks.engineDone),
    engine_cache: engine,
    prep_ms: ms(marks.engineDone, t.posted_ms),
    worker_start_ms: across(t.posted_ms, t.ready_ms),
    search_ms: ms(searchFrom, t.answered_ms),
    server_wait_ms: across(t.answered_ms, t.received_ms),
    answer_ms: ms(t.received_ms ?? t.answered_ms, end),
    total_ms: ms(marks.start, end),
    warm: t.warm ?? null,
  };
}

/** What a build needs to be made again (the 11-13 audit: a variance build could not be reproduced): its seed (null for a build with no variance, which draws
 *  nothing), mode and full settings as the search read them, the locks, excludes and hand-picked men it ran with, and the sha256 of the players it scored.
 *  A POST of this mode, settings and seed gives the same lineups only while the effective players, the saved picks, the NO list and late swap's started set
 *  are unchanged (optimize.js seed): players_sha256 confirms the players were the same, it cannot restore them. In a late swap record `locked` is the
 *  run's lateLocks and nothing else (no saved lock reaches one), so they go back as body.lateLocks, the pins with the settings. */
export function rerunOf(args, lateSwap) {
  return {
    seed: args.seed,
    mode: args.mode,
    settings: args.settings,
    locked: args.locked,
    excluded: args.excluded,
    hand_picked: args.handPicked,
    late_swap: lateSwap,
    players: args.players.length,
    players_sha256: crypto.createHash("sha256").update(JSON.stringify(args.players)).digest("hex"),
  };
}

/** The mode's saved picks, or null after a named 500: an unreadable file means who is locked or excluded is unknown, so nothing is built
 *  (review 11-20, money: fail closed, never "nobody"). */
function picksForBuild(res, slate, slateData, mode) {
  try {
    return modePicks(slate, slateData, mode);
  } catch (e) {
    error("picks unreadable; nothing built", { slate, mode, message: e.message });
    fail(
      res,
      500,
      "PICKS_UNREADABLE",
      `The saved locks and excludes (cache/picks/${slate}.json) could not be read, so nothing was built: ${e.message}. A lock or exclude change on the Player list replaces the file.`,
    );
    return null;
  }
}

/** A build's refusal. Once a long build's 200 has started the status cannot change, so the error goes in the body with its status. */
export function answerBuildFail(res, status, code, message) {
  if (!res.headersSent) return fail(res, status, code, message);
  res.end(JSON.stringify({ error: { code, message, status } }));
}

/** A build's answer from runOptimize's outcome. `noOut` ({ applied: { ids, names } | null, note }) is the NO list this build left
 *  out: the answer carries it as `no` (each lineup's heading line, stored with the build), and its note joins the build's note. `rerun` (rerunOf) goes on the
 *  answer as it is, so the build can be made again. own (the players' ownModel, board-own.js withMainOwnership; code review 12-02): the answer carries it as own_model { state,
 *  share_state }, and a build made on TwoGun's Own % or on AB-Own% without the share for these figures says so in its note (ownBuildNote).
 *  noOut.first goes before the search's own note (a lock or exclude it could not use); used (build-used.js usedBy) goes on the answer as it is. */
export function answerBuild(res, slate, out, lateOut, noOut = null, rerun = null, own = null, used = null) {
  if (out.cancelled) return res.destroy(); // nobody is waiting for this answer
  const err = out.result.error;
  if (err && optimizeErrorKind(err) === "slate") {
    error("optimizer refused the slate file", { slate, message: err });
    return answerBuildFail(
      res,
      500,
      "BAD_SLATE_FILE",
      `This slate's file or saved picks cannot be used for a build: ${err}`,
    );
  }
  if (err) return answerBuildFail(res, 400, "BAD_SETTINGS", err);
  if (out.result.partial) info("build ended early", { slate, ...out.result.partial });
  // In late swap the one-game case means the started games took the rest out: say so in those words.
  const searched =
    lateOut && out.result.note === ONE_GAME_NOTE ? { ...out.result, note: LATE_ONE_GAME_NOTE } : out.result;
  const result =
    !noOut?.applied && !noOut?.note && !noOut?.first
      ? searched
      : {
          ...searched,
          ...(noOut.applied ? { no: noOut.applied } : {}),
          note: [noOut.first, searched.note, noOut.note].filter(Boolean).join(" ") || null,
        };
  const answered = !lateOut ? result : { ...result, late_swap: lateOut };
  // the note only when the search read ownership (a GPP build with a total-ownership cap or ownership rules); a build that never read it is not changed by which ownership it was
  const ownNote = answered.lineups?.length && readsOwnership(rerun?.mode, rerun?.settings) ? ownBuildNote(own) : null;
  const owned = own
    ? {
        ...answered,
        own_model: { state: own.state, comb_basis: own.comb_basis, share_state: own.share_state },
        ...(ownNote ? { note: [answered.note, ownNote].filter(Boolean).join(" ") } : {}),
      }
    : answered;
  const body = { ...owned, ...(rerun ? { rerun } : {}), ...(used ? { used } : {}) };
  if (res.headersSent) return res.end(JSON.stringify(body)); // a long build's 200 has started (build-run.js)
  return send(res, 200, body);
}

/** GET: how far this slate's running build has come, { running, done, of } (of is null until the search has started). Polled
 *  by the page during a build. */
export function handleBuildProgress(req, res, slate, opts) {
  if (req.method !== "GET") return fail(res, 405, "METHOD", "GET only.");
  const refused = refuseCrossSiteRead(req.headers);
  if (refused) return fail(res, refused.status, refused.code, refused.message);
  if (!SLATE_NAME.test(slate)) return fail(res, 400, "BAD_SLATE", "Slate names look like 2026-10-29-main.");
  const job = opts.build?.slate === slate ? opts.build : null;
  return send(res, 200, job ? { running: true, done: job.done, of: job.of } : { running: false, done: null, of: null });
}

/** POST {}: stops this slate's running build; the build's own request then answers with the lineups finished so far. Answers
 *  { stopped: false } when no build is running on the slate (it had just finished). */
export async function handleBuildStop(req, res, slate, opts) {
  if (req.method !== "POST") return fail(res, 405, "METHOD", "POST only.");
  const refused = refuseNonJsonPost(req.headers, "A stop must be sent as application/json.");
  if (refused) return fail(res, refused.status, refused.code, refused.message);
  if (!SLATE_NAME.test(slate)) return fail(res, 400, "BAD_SLATE", "Slate names look like 2026-10-29-main.");
  if (!(await readJson(req, res))) return;
  const job = opts.build?.slate === slate ? opts.build : null;
  if (!job?.stop) return send(res, 200, { stopped: false });
  job.stop();
  return send(res, 200, { stopped: true });
}
