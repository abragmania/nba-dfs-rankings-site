// The scenario console's routes, called from server.js with its shared helpers:
//   GET  /api/slate/<slate>/console          the inputs and his saved work
//   POST /api/slate/<slate>/scenarios        { team, record, base?, seen?, ask? } saves one team's work (ask: the page's preview, answered with the save; planAfterSave); a base (his_at) or seen (the record's sig) that no longer matches the disk is refused
//   POST /api/slate/<slate>/console/apply    { scenarios, teams?, preview: true } what Apply would change, nothing written (teams: only those are planned);
//                                            { scenarios, basis, file_base?, seen? } sends each team's on-screen scenario; a basis, file_base or seen that no longer matches is refused
//   POST /api/slate/<slate>/console/reverse  { preview: true } what a reverse would restore; {} restores only what Apply set
// Writes go through openSlate (origin and content type, as the overrides route) and read the files only after the body has arrived,
// so overlapping POSTs each apply onto the other's saved result. Like the overrides route they carry no lock check: late swap builds
// read the overrides after the main lock.
import path from "../../site/shim/path.js?v=5f3ba2dfd3df";
import { refuseCrossSiteRead } from "../lib/origin.js?v=5f3ba2dfd3df";
import { dataDir, error, info, warn } from "../../site/shim/log.js?v=5f3ba2dfd3df";
import { forgetUnder, openLook, sharedLook, withSharedLook } from "../lib/file-looks.js?v=5f3ba2dfd3df";
import { waitOutSync } from "./http-helpers.js?v=5f3ba2dfd3df";
import { badBase } from "./mode-file.js?v=5f3ba2dfd3df";
import { throwIfCodeFault } from "../lib/bad-input.js?v=5f3ba2dfd3df";
import { resendHeld } from "./resend.js?v=5f3ba2dfd3df";
import { SLATE_NAME, readSlate } from "./store.js?v=5f3ba2dfd3df";
import { buildInputs } from "../../site/shim/app-only.js?v=5f3ba2dfd3df";
import { readScenarios, writeScenarios, checkTeamBody } from "./scenarios.js?v=5f3ba2dfd3df";
import { migrateTypedMinutes, typedKeptLine } from "./min-adjust.js?v=5f3ba2dfd3df";
import { planApply, applyRecord, reverseChanges, checkKeys, checkTeams, sourceRefusal } from "./console-apply.js?v=5f3ba2dfd3df";
import { readOverrides, writeOverrides, applyChanges, mergeOverrides } from "./overrides.js?v=5f3ba2dfd3df";
import { basePlayers } from "./base-players.js?v=5f3ba2dfd3df";
import { recordSig } from "../../console-model.js?v=5f3ba2dfd3df";

export const USAGE_OFF = { state: "off", message: "The usage table is not connected on this server." };

const FILE_ERROR = /^(SCENARIOS_|OVERRIDES_)/;
const answerFileError = (res, ctx, slate, e) => {
  if (!FILE_ERROR.test(e?.code ?? "")) return false;
  error("console files unreadable", { slate, message: e.message });
  ctx.fail(res, 500, e.code, e.message);
  return true;
};

/** Whether his write must wait: GitHub's data is coming down (ctx.syncBusy, the app's pullnow/sync-flag.js; the public site has none), so it never lands between the set-aside and the put-back. True after answering 409. */
const syncRefusal = async (res, ctx) => {
  const busy = (await ctx.syncBusy?.()) ?? null;
  if (!busy) return false;
  ctx.fail(res, 409, "SYNC_RUNNING", busy);
  return true;
};
const hisNow = (ctx) => new Date(ctx.now()).toISOString(); // the time of his click: it becomes his_at on what he writes (scenarios.js, overrides.js)

const usageState = async (ctx) => (ctx.usageTable ? ctx.usageTable() : USAGE_OFF);

/**
 * After his own click has been written (never an `auto` save or send): each of `teams` whose game has started gets its figures made again at this edit (ctx.hisEdited, the app's minutes/snapshot.js
 * markHisEdits; Adam 7:08 PM 12-17), so his work on a started team reaches the board. Answers { marked: [teams made again], said: { edit_notes } naming any team that could not be, else {} }.
 * The site has no engine: nothing there.
 */
function hisEdit(ctx, slate, teams) {
  if (!ctx.hisEdited || !teams.length) return { marked: [], said: {} };
  try {
    const r = ctx.hisEdited(slate, teams);
    return { marked: r.marked, said: r.notes.length ? { edit_notes: r.notes } : {} };
  } catch (e) {
    throwIfCodeFault(e); // his save stands either way; a file that cannot be read is said, a fault in our code stops the step (lib/bad-input.js)
    error("console: his edit on a started team could not be made into its figures", {
      slate,
      teams,
      message: e.message,
    });
    return {
      marked: [],
      said: { edit_notes: [`The figures of ${teams.join(", ")} could not be re-made at your edit (${e.message})`] },
    };
  }
}

const SIG = /^[0-9a-f]{1,32}$/;
/** A body's `seen` ({ TEAM: sig } on a send, one sig on a save; console-model.js recordSig): null when absent or well formed, else why. Outside input, checked before any file is read. */
export function badSeen(seen, one) {
  if (seen === undefined) return null;
  if (one)
    return typeof seen === "string" && SIG.test(seen)
      ? null
      : '"seen" must be the record\'s sig as the page last saw it.';
  const ok =
    seen &&
    typeof seen === "object" &&
    !Array.isArray(seen) &&
    Object.keys(seen).length <= 60 &&
    Object.entries(seen).every(([t, s]) => /^[A-Z]{2,4}$/.test(t) && typeof s === "string" && SIG.test(s));
  return ok ? null : '"seen" must name each team\'s record sig as the page last saw it.';
}
/** The teams whose record on disk is not the one the page last saw (11-13 audit, state 1): any write since its read, the server's own (news, what-if, resend) included. */
const movedTeams = (seen, file) =>
  Object.entries(seen ?? {})
    .filter(([t, s]) => s !== recordSig(file.teams[t]))
    .map(([t]) => t)
    .sort();
/** A closing page's `leaving` ({ seen: [sigs], base? }, console-moves.js leavingConsole): null when absent or well formed, else why; it comes alone, with no `base`, `seen` or `more` of its own. Outside input. */
export function badLeaving(body) {
  if (body.leaving === undefined) return null;
  const l = body.leaving,
    words =
      '"leaving" must be { seen: [the records\' sigs the page may have left], base? } and come without "base", "seen" or "more".';
  if (!l || typeof l !== "object" || Array.isArray(l) || ["base", "seen", "more"].some((k) => Object.hasOwn(body, k)))
    return words;
  if (Object.keys(l).some((k) => k !== "seen" && k !== "base")) return words;
  if (!Array.isArray(l.seen) || l.seen.length > 200 || !l.seen.every((s) => typeof s === "string" && SIG.test(s)))
    return words;
  return badBase(l) ? words : null;
}

/** Whether a closing page's save may go over the team's record now: it is one the page named (the one it last saw, or one of its own saves that may have landed), or, for a team the page never
 *  read, its his_at is the one the page knew. Pure. */
export const leavingTakes = (leaving, now) =>
  leaving.seen.includes(recordSig(now)) ||
  (Object.hasOwn(leaving, "base") && (leaving.base ?? null) === (now?.his_at ?? null));

const movedWords = (teams, did) =>
  `${teams.join(", ")}'s saved work changed since this page read it (the lineup news, a pull or another page wrote it), so nothing was ${did} over it.`;

/** The inputs as this server reads them: the app's kept ones (whatif-temp.js keptInputs, wired by server.js), read again only when something they were made from has moved; else read every time. */
const inputsOf = (ctx) => ctx.keptInputs ?? buildInputs;
/** Inputs for a request, or null after answering 500 for a row that cannot be read (never older figures in its place). keep: given the engine read the inputs were made on (console-inputs.js buildInputs). */
async function inputsFor(res, ctx, slate, slateData, { nowMs = null, keep = null } = {}) {
  const usage = await usageState(ctx);
  try {
    return inputsOf(ctx)(slate, slateData, { usage, nowMs: nowMs ?? ctx.now(), keep });
  } catch (e) {
    error("console inputs unreadable", { slate, message: e.message });
    ctx.fail(res, 500, "CONSOLE_INPUTS", `The console's inputs could not be read: ${e.message}`);
    return null;
  }
}

/** The board's projections (withOurs' answer) on the engine read the request's inputs were made on (keep, nowMs), so a Console request runs the engine once (Adam 12-02: a send took about 5 s); the
 *  engine reads by itself, or answers from its own kept figures (minutes/engine-cache.js), when the inputs made none (kept ones, the site's stand-in). Null when the server wires no engine door (ctx.ourPlayers). */
const oursOn = (ctx, slate, slateData, keep, nowMs) =>
  ctx.ourPlayers ? ctx.ourPlayers(slate, slateData, keep?.inp ? { nowMs, inp: keep.inp } : { nowMs }) : null;
/** The board's rows on `ours` (the overrides merged, as effectivePlayers builds them; server.js effectiveRows), or null, a failure logged: for an answer that stands without them (an idle preview, the
 *  console read, his save), whose page then keeps the rows it has, as before. */
function rowsOn(ctx, slate, ours, what) {
  if (!ours || !ctx.effectiveRows) return null;
  try {
    return ctx.effectiveRows(slate, ours);
  } catch (e) {
    error(`console: the board's rows could not be built for ${what}`, { slate, message: e.message });
    return null;
  }
}

const publicPlan = ({
  changes,
  rows,
  min_moves,
  flag_moves,
  holds,
  teams,
  refused,
  kept,
  missing,
  clamped,
  back_on_zero,
  not_on_board,
  back_in,
  orphaned_pins,
  unchanged,
  basis,
}) => ({
  changes,
  rows,
  min_moves,
  flag_moves,
  holds,
  teams,
  refused,
  kept,
  missing,
  clamped,
  back_on_zero,
  not_on_board,
  back_in,
  orphaned_pins,
  unchanged,
  basis,
});
/** count: men whose projection an Apply set. min_count: men holding applied minutes, read from the overrides, the only place they are kept. */
const appliedView = (applied, overrides) =>
  applied
    ? {
        at: applied.at,
        count: Object.keys(applied.set).length,
        min_count: Object.keys(overrides.min ?? {}).length,
        keys: applied.keys ?? {},
        set: Object.fromEntries(Object.entries(applied.set).map(([id, e]) => [id, e.to])),
      }
    : null; // set: { id: the number the Apply wrote }, so the page does not call it his

/**
 * The slate's turn of his typed minutes into adjustments (min-adjust.js), before the page reads his work: the line naming any still typed, or null. Only in the app (server.js adjustTyped): the public
 * site never converts, it takes the app's converted file from the next publish (the review of 12-23, finding 3). Its failure is logged and the read goes on: his typed numbers are still read as typed,
 * so nothing on screen is wrong meanwhile. Only on the newest slate (inputs.newest, the same test the resend uses): opening an old slate's Console is a read and never rewrites his saved work there, where
 * his typed numbers simply stay typed and are read as typed.
 */
export function adjustOnce(ctx, slate, inputs, nowMs) {
  if (ctx?.adjustTyped !== true) return null;
  if (inputs?.newest !== true) return null;
  try {
    const r = migrateTypedMinutes(slate, inputs, nowMs);
    return typedKeptLine(
      r?.kept,
      (id) =>
        Object.values(inputs?.teams ?? {})
          .flatMap((t) => t.men ?? [])
          .find((p) => p.id === id)?.name ?? id,
    );
  } catch (e) {
    throwIfCodeFault(e);
    error("the typed minutes could not be turned into adjustments; they are still read as typed", {
      slate,
      error: e.message,
    });
    return `Your typed minutes could not be turned into adjustments (${e.message}); they are still read as typed`;
  }
}

async function handleRead(req, res, slate, ctx) {
  if (req.method !== "GET") return ctx.fail(res, 405, "METHOD", "GET only.");
  if (!SLATE_NAME.test(slate)) return ctx.fail(res, 400, "BAD_SLATE", "Slate names look like 2026-10-29-main.");
  const refused = refuseCrossSiteRead(req.headers);
  if (refused) return ctx.fail(res, refused.status, refused.code, refused.message);
  const slateData = ctx.openSlate(req, res, slate, "The console's data");
  if (!slateData) return;
  const nowMs = ctx.now(),
    keep = {};
  const inputs = await inputsFor(res, ctx, slate, slateData, { nowMs, keep });
  if (!inputs) return;
  ctx.benchPlus?.(slate, inputs); // each charted team's Bench+ suggestions (minutes/route.js consoleBenchPlus; app only, never throws)
  // ?players=1: the page's read right after its own depth-chart or role-mark save (console-auto.js sendWith) takes the board's rows too, made on the same engine read, so the board shows the move
  // without waiting for a send (a chart move changes the engine's figures, which no send carries)
  const players =
    new URL(req.url ?? "/", "http://console").searchParams.get("players") === "1"
      ? rowsOn(ctx, slate, oursOn(ctx, slate, slateData, keep, nowMs), "the console read")
      : null;
  try {
    const typedKept = adjustOnce(ctx, slate, inputs, nowMs);
    const file = readScenarios(slate);
    ctx.send(res, 200, {
      inputs,
      scenarios: {
        teams: file.teams,
        applied: appliedView(file.applied, readOverrides(slate)),
        his_at: file.his_at ?? null,
      },
      ...(players ? { players } : {}),
      ...(typedKept ? { typed_kept: typedKept } : {}),
    }); // his_at: the stamp the page sends back as `base`, so a stale page cannot write over a brought-down record
  } catch (e) {
    if (!answerFileError(res, ctx, slate, e)) throw e;
  }
}

async function handleSave(req, res, slate, ctx) {
  if (req.method !== "POST") return ctx.fail(res, 405, "METHOD", "POST only.");
  const slateData = ctx.openSlate(req, res, slate, "Scenarios");
  if (!slateData) return;
  const read = await ctx.readJson(req, res);
  if (!read) return;
  const checked = checkTeamBody(read.body, slateData);
  if (!checked.ok) return ctx.fail(res, 400, "BAD_SCENARIOS", checked.message);
  const seenWhy = badSeen(read.body.seen, true) ?? badLeaving(read.body);
  if (seenWhy) return ctx.fail(res, 400, "BAD_SCENARIOS", seenWhy);
  const leaving = read.body.leaving;
  if (leaving) {
    const busy = await waitOutSync(async () => (await ctx.syncBusy?.()) ?? null, ctx.setTimer); // the page that would have saved it again is gone
    if (busy) {
      warn("a Console save sent as a page closed was not saved", { slate, team: checked.team, why: busy });
      return ctx.fail(res, 409, "SYNC_RUNNING", busy);
    }
  } else if (await syncRefusal(res, ctx)) return;
  try {
    const file = readScenarios(slate); // only after the body has arrived: nothing awaits from here to the write
    // A closing page's save (console-moves.js leavingConsole) goes over the record it last saw or any it wrote since, never over another page's; refused, it is logged, as nobody is left to tell.
    if (leaving && !leavingTakes(leaving, file.teams[checked.team])) {
      warn(
        "a Console save sent as a page closed was not saved: another page or the other computer wrote the team since",
        { slate, team: checked.team },
      );
      return ctx.fail(res, 409, "CHANGED_ELSEWHERE", movedWords([checked.team], "written"));
    }
    // A page that saw an older record than the disk holds (GitHub's data came down since, or another page wrote) must not write over it: it is told, takes the disk's work and says so.
    if (Object.hasOwn(read.body, "base") && (read.body.base ?? null) !== (file.teams[checked.team]?.his_at ?? null))
      return ctx.fail(
        res,
        409,
        "CHANGED_ELSEWHERE",
        `${checked.team}'s saved work changed since this page read it (another page, or the other computer's work came down), so nothing was written over it.`,
      );
    // `seen`: the record as the page last read or wrote it, so a write that carried his_at (the news pass, a what-if, a resend) is seen too (11-13 audit, state 1).
    if (read.body.seen !== undefined && movedTeams({ [checked.team]: read.body.seen }, file).length)
      return ctx.fail(res, 409, "CHANGED_ELSEWHERE", movedWords([checked.team], "written"));
    // `auto`: no click of his started this save (a load, a pull, the lineup bar's news), so his_at is carried and only a click moves it.
    if (read.body.auto !== true) ctx.keepTips?.(slate, [checked.team]); // a started team's tip record, when none was saved, is made from the inputs before his change (minutes/snapshot.js)
    const written = writeScenarios(
      slate,
      { ...file, teams: { ...file.teams, [checked.team]: checked.record } },
      { his: read.body.auto === true ? null : hisNow(ctx), team: checked.team },
    );
    const answer = {
      saved: checked.team,
      his_at: written.teams[checked.team]?.his_at ?? null,
      file_his_at: written.his_at ?? null,
      seen: recordSig(readScenarios(slate).teams[checked.team]),
    }; // seen: as read back, the stamps block rejoined
    // R19 (12-02): his save reaches the board even when he reloads before the page's own send ends. Adam 12-02 (a send took about 5 s): the server's send is made before this answer, which carries
    // the board's rows it left, so the board shows his change as the save lands; the page's own preview that follows finds it sent. The save itself is written above whatever the send does.
    const his = read.body.auto === true ? [] : [checked.team]; // the teams his own click changed: a started one gets its figures made again (hisEdit)
    if (!sendsAfterSave(read.body, ctx)) return ctx.send(res, 200, { ...answer, ...hisEdit(ctx, slate, his).said });
    // the review of 86bfc02d: a burst of saves runs one server send, not one per save. `latest`: no newer save of the team has landed since this one (the record on disk is still this one), checked
    // before the send's build and again at its write. `more`: the page has a newer save of the team queued behind this one (console-moves.js saveDirty), so this one is answered at once and its send
    // waits in the background, going only if that newer save never lands (R19: a reload before it still sends this one); the last save of the burst sends before its answer, rows and all.
    const latest = () => recordSig(readScenarios(slate).teams[checked.team]) === answer.seen;
    if (read.body.more === true) {
      ctx.send(res, 200, answer);
      await new Promise((next) => setImmediate(next));
      if (await sendSaved(slate, checked.team, ctx, { latest })) hisEdit(ctx, slate, his); // the handler ends with it, so a planned restart waits for what it writes (lib/open-saves.js); a failure is logged there
      return;
    }
    // A started team is made again before the send, which then goes on its new figures, as the page's own send did after this answer; that send of his click alone may move a started team (resend.js
    // sendHeld his), and only the team he changed is made again: another started team stands as at its tip. One that could not be made again is not sent here, and the page's own send follows.
    let edited = hisEdit(ctx, slate, his); // the last one made: a second that fails is said in the answer
    const started = edited.marked.includes(checked.team);
    const sent = await sendSaved(slate, checked.team, ctx, {
      latest,
      ask: read.body.ask,
      ...(started ? { his: answer.his_at, remake: () => (edited = hisEdit(ctx, slate, his)) } : {}),
    });
    ctx.send(res, 200, { ...answer, ...(sent ?? {}), ...edited.said });
  } catch (e) {
    if (!answerFileError(res, ctx, slate, e)) throw e;
  }
}

/**
 * R19 (12-02, his typed minutes always win): right after his own save, the server sends that team's on-screen scenario itself (resend.js resendHeld, `only`), synchronous from its read to its
 * write, so a reload that outruns the page's own preview-and-send never leaves the board on the old figure. Waits while GitHub's data comes down and when the usage table is not ready (the page's
 * own send stays the path then); a failure is logged, never thrown (the page's send follows). Each outcome is logged with its elapsed ms.
 * Returns { players, applied } after a send that went (Adam 12-02, a send took about 5 s: the save's answer carries the board's rows as this send left them, built synchronously after its write on the
 * same engine read), else null. ask: the preview the page would post next (console-auto.js sendAsk); when it finds nothing left to send, `preview` is its answer and the page posts none (planAfterSave). The inputs and the board's base share one engine read (console-inputs.js buildInputs keep), so the send runs the engine once.
 * his: the time of his click on a team whose game has started, its figures just made again (handleSave alone gives it); remake() makes them again after a send that moved something they were made from
 * (his Out counts only from the record the send writes), and the answer is then null, so the page reads the board afresh with its own preview.
 */
export const sendsAfterSave = (body, ctx) => body?.auto !== true && ctx?.sendAfterSave === true; // his own click only, and only in the app (server.js sendAfterSave)
export async function sendSaved(
  slate,
  team,
  ctx,
  {
    send = resendHeld,
    build = inputsOf(ctx),
    base = basePlayers,
    read = readSlate,
    held = heldView,
    latest = () => true,
    ask = null,
    after = planAfterSave,
    his = null,
    remake = () => {},
    log = { info, error },
  } = {},
) {
  // the injected steps and log are for its test; latest: false once a newer save of the team has landed (handleSave)
  const t0 = Date.now(),
    tick = () => new Promise((r) => setImmediate(r));
  let r;
  let ours = null,
    preview = null;
  try {
    if ((await ctx.syncBusy?.()) ?? null) {
      log.info("his save: the server's send skipped while GitHub's data comes down; the page's own send follows", {
        slate,
        team,
      });
      return null;
    }
    const usage = await usageState(ctx);
    // each of the season's files behind the figures is looked at once for the whole send, off this thread: the inputs, the base and the plan after the write each asked for all of them again
    const look = sharedLook(await openLook());
    const nowMs = ctx.now(),
      slateData = read(slate);
    if (!slateData || usage?.state !== "ready") {
      log.info("his save: the server's send waits for the page's", {
        slate,
        team,
        why: !slateData ? "no slate file" : `the usage table is ${usage?.state ?? "missing"}`,
      });
      return null;
    }
    const newer = () => {
      if (latest()) return false;
      log.info("his save: a newer save of the team has landed, which sends instead", {
        slate,
        team,
        ms: Date.now() - t0,
      });
      return true;
    };
    if (newer()) return null;
    // code review 12-02 (measured 3.9 to 6.9 s on 2026-12-02-main): the two big builds run with a yield before and after each, so a reload's requests are answered between them, never behind the
    // whole send; scenarios and overrides are read only in the last step (resendHeld), synchronous from that read to its write as before
    await tick();
    const keep = {},
      inputs = withSharedLook(look, () => build(slate, slateData, { usage, nowMs, keep }));
    await tick();
    const ourPlayers = ctx.ourPlayers
      ? (s, d, o) => (ours = ctx.ourPlayers(s, d, keep.inp ? { nowMs, inp: keep.inp } : o))
      : undefined; // the base on the inputs' engine read, kept for the answer's rows
    const prepared = { inputs, base: withSharedLook(look, () => base(slate, slateData, nowMs, ourPlayers)) };
    await tick();
    if (newer()) return null; // nothing awaits from this check to the send's write
    r = send(slate, { usage, nowMs, ourPlayers: ctx.ourPlayers, only: [team], prepared, his });
    log.info(r.status === "ok" ? "his save: sent by the server" : "his save: the server's send waits for the page's", {
      slate,
      team,
      why: r.note,
      ms: Date.now() - t0,
    });
    if (r.status === "ok" && (ask || his)) {
      const handedOut = look.memo.get("answers handed out"); // before the look lets go of what was worked out in it
      forgetUnder(look, path.join(dataDir(), "slates", slate)); // the send wrote in the slate's folder: those files are looked at again
      const stands = () => answersStand(handedOut, inputs, Boolean(ctx.ourPlayers), nowMs);
      if (his && !withSharedLook(look, stands)) {
        remake();
        return null;
      }
      if (ask)
        preview = () =>
          withSharedLook(look, () =>
            after(slate, ask, ctx, {
              slateData,
              usage,
              nowMs,
              build,
              made: his || stands() ? { inputs, ours } : null, // his: asked just above, and nothing awaits between
            }),
          );
    }
  } catch (e) {
    log.error("his save: the server's send failed; the page's own send follows", {
      slate,
      team,
      message: e.message,
      ms: Date.now() - t0,
    });
    return null;
  }
  if (r?.status !== "ok") return null;
  // nothing awaits between the send's write and these reads, so the rows are the ones it left
  let asked = null;
  try {
    asked = preview && latest() ? preview() : null; // latest: the record on disk is still the one saved, not one the send rebased on a new Tonight
  } catch (e) {
    log.error("his save: sent, but what is left to send could not be told; the page's own preview follows", {
      slate,
      team,
      message: e.message,
    });
  }
  const players = rowsOn(ctx, slate, asked?.ours ?? ours, "his save's answer");
  if (!players) return null;
  try {
    return { players, applied: held(slate), ...(asked ? { preview: asked.plan } : {}) };
  } catch (e) {
    log.error("his save: sent, but the Apply record could not be read for the answer", {
      slate,
      team,
      message: e.message,
    });
    return null;
  }
}
/**
 * Whether the inputs and the board's figures the send was made on still stand after its write: each answer the keepers handed out for them (minutes/engine-cache.js answerFor) is asked whether anything
 * it was made from has moved, in one go. False when the inputs, or the figures (withFigures: an engine is wired), did not come from a keeper: then nothing is known of them, and they are asked for
 * again. Run in the send's own look, its slate folder let go of.
 */
export function answersStand(handedOut, inputs, withFigures, nowMs) {
  const seen = new Map(),
    ofInputs = (handedOut ?? []).findIndex((h) => h.answer === inputs);
  if (ofInputs < 0 || (withFigures && ofInputs === handedOut.length - 1)) return false; // the figures are asked for after the inputs
  return handedOut.every((h) => h.stands(nowMs, seen));
}
/**
 * The page's own preview, worked right after the server's send on what it left on disk: { plan (publicPlan), ours (the board's figures it was worked on) } when the page's inputs are this server's and
 * nothing is left to send for any team it asks about; null otherwise (a newer pull, another setting, a team still to go, an `ask` not well formed), and the page previews and sends itself.
 * made: { inputs, ours } the send was made on, when they still stand (answersStand); null when something they were made from has moved, because the send can move what the engine reads (his Out on a
 * team the board was not held for): the inputs and figures are then asked for again as a preview's are.
 */
export function planAfterSave(slate, ask, ctx, { slateData, usage, nowMs, build, made = null }) {
  const keep = {},
    inputs = made?.inputs ?? build(slate, slateData, { usage, nowMs, keep });
  if (sourceRefusal(inputs)) return null;
  if (
    ask.source_default !== (inputs.source_default ?? null) ||
    ask.pull !== inputs.basis.pull ||
    ask.tier !== (inputs.basis.tier ?? null)
  )
    return null;
  const checked = checkKeys(ask.scenarios, inputs),
    teams = checkTeams(ask.teams, inputs);
  if (!checked.ok || !teams.ok || !teams.only) return null;
  const ours = made ? made.ours : oursOn(ctx, slate, slateData, keep, nowMs),
    { players } = basePlayers(slate, slateData, nowMs, ctx.ourPlayers ? () => ours : undefined);
  const plan = planApply(inputs, readScenarios(slate), readOverrides(slate), players, checked.keys, teams.only);
  return idlePlan(plan) ? { plan: publicPlan(plan), ours } : null;
}
/** Whether a plan leaves nothing to send. Pure. */
const idlePlan = (plan) => !plan.changes.length && !plan.min_moves && !plan.flag_moves && !plan.holds;

/** The slate's Apply record as the page reads it (appliedView), from the files now. */
const heldView = (slate) => appliedView(readScenarios(slate).applied, readOverrides(slate));

/** The record first, so a failed overrides write has nothing of its own to reverse; on that failure the record goes back as it was. The one path that writes a send, a press's or the server's news (news-apply.js). */
export function writeApply(slate, file, overrides, rec, players, his = null) {
  writeScenarios(slate, { ...file, applied: rec.applied }, { his }); // his: the time of his own click, null for the server's resend and news (they carry his_at unchanged)
  try {
    return writeOverrides(slate, applyChanges(overrides, rec.changes, players), { his });
  } catch (e) {
    writeScenarios(slate, file);
    throw e;
  }
}

async function handleApply(req, res, slate, ctx) {
  if (req.method !== "POST") return ctx.fail(res, 405, "METHOD", "POST only.");
  const slateData = ctx.openSlate(req, res, slate, "A send");
  if (!slateData) return;
  const read = await ctx.readJson(req, res);
  if (!read) return;
  const nowMs = ctx.now(),
    keep = {};
  const inputs = await inputsFor(res, ctx, slate, slateData, { nowMs, keep });
  if (!inputs) return;
  const unknown = sourceRefusal(inputs);
  if (unknown) return ctx.fail(res, 409, "CONSOLE_SOURCE_UNKNOWN", `Nothing was sent: ${unknown}.`);
  // A console left open across a setting change opens teams on another default: what it reads as TwoGun's or Ours' minutes would be sent as the other (the page reads its inputs again and sends once more).
  if (Object.hasOwn(read.body ?? {}, "source_default") && read.body.source_default !== (inputs.source_default ?? null))
    return ctx.fail(
      res,
      409,
      "CONSOLE_OLD_PULL",
      "The minutes setting changed since this console read its inputs, so nothing was sent. The console reads the new setting and sends again by itself.",
    );
  // A console left open across a pull holds an old Tonight: what it reads as a chosen scenario would be sent as one.
  if (
    (Object.hasOwn(read.body ?? {}, "pull") && read.body.pull !== inputs.basis.pull) ||
    (Object.hasOwn(read.body ?? {}, "tier") && read.body.tier !== (inputs.basis.tier ?? null))
  )
    return ctx.fail(
      res,
      409,
      "CONSOLE_OLD_PULL",
      "A new pull has landed since this console read its inputs, so nothing was sent. The console reads the new pull and sends again by itself.",
    );
  const checked = checkKeys(read.body?.scenarios, inputs),
    teams = checkTeams(read.body?.teams, inputs);
  if (!checked.ok) return ctx.fail(res, 400, "BAD_SCENARIO", checked.message);
  if (!teams.ok) return ctx.fail(res, 400, "BAD_SCENARIO", teams.message);
  const seenWhy = badSeen(read.body.seen, false);
  if (seenWhy) return ctx.fail(res, 400, "BAD_SCENARIO", seenWhy);
  // the board's own figures (the engine's on), the same base the server's resend plans against, on the engine read the inputs were made on (one engine run per request, Adam 12-02)
  let ours = oursOn(ctx, slate, slateData, keep, nowMs);
  const players = basePlayers(slate, slateData, nowMs, ctx.ourPlayers ? () => ours : undefined).players;
  // the answer's players are built as the board builds them (null after a 500): the overrides merged onto those same figures (server.js mergedPlayers), the engine not run again
  const shown = () =>
    ctx.mergedPlayers && ours
      ? ctx.mergedPlayers(res, slate, ours)
      : ctx.effectivePlayers
        ? ctx.effectivePlayers(res, slate, slateData)
        : mergeOverrides(players, readOverrides(slate));
  if (read.body?.preview !== true && (await syncRefusal(res, ctx))) return; // asked before the files are read: a send waits while GitHub's data comes down
  const his = read.body?.auto === true ? null : hisNow(ctx); // `auto`: no click of his started this send (a load, a pull, the lineup bar's news), so his_at is carried; only a click moves it
  try {
    const file = readScenarios(slate),
      overrides = readOverrides(slate);
    const plan = planApply(inputs, file, overrides, players, checked.keys, teams.only);
    if (read.body.preview === true) {
      // a preview with nothing to send is the page's last word on this send (console-auto.js previewAndSend): it carries the board's rows, so the board shows what the server's own send after his
      // save, or a chart move, already changed (Adam 12-02); a preview that leads to a send carries none (the send's answer does)
      const rows = idlePlan(plan) ? rowsOn(ctx, slate, ours, "an idle preview") : null;
      return ctx.send(res, 200, { ...publicPlan(plan), usage: inputs.usage, ...(rows ? { players: rows } : {}) });
    }
    if (inputs.usage.state === "loading")
      return ctx.fail(res, 409, "USAGE_LOADING", "The usage table is still loading; try again in a moment.");
    if (read.body.basis !== plan.basis)
      return ctx.fail(
        res,
        409,
        "CONSOLE_MOVED",
        "The numbers moved since the preview, so nothing was sent. Look again.",
      );
    // A page that read the scenarios file before GitHub's data came down (or another page wrote) must not send over what is there now.
    if (Object.hasOwn(read.body, "file_base") && (read.body.file_base ?? null) !== (file.his_at ?? null))
      return ctx.fail(
        res,
        409,
        "CHANGED_ELSEWHERE",
        "Your saved work changed since this page read it (another page, or the other computer's work came down), so nothing was sent.",
      );
    const moved = movedTeams(read.body.seen, file); // a team record the server wrote since the page's read (news, what-if, resend: his_at carried); the page reads again and sends once more (console-auto.js sendWith)
    if (moved.length) return ctx.fail(res, 409, "CHANGED_ELSEWHERE", movedWords(moved, "sent"));
    // his own send: a started team's tip record, when none was saved, is made from the inputs before the write (minutes/snapshot.js); after it the started teams it changed are made again with it, and the
    // board's figures read again, so the rows answered carry those teams as made now
    const keepHis = (codes) => {
      if (his) ctx.keepTips?.(slate, codes);
    };
    const editHis = (codes) => {
      const edited = his ? hisEdit(ctx, slate, codes) : { marked: [], said: {} };
      if (edited.marked.length) ours = oursOn(ctx, slate, slateData, null, ctx.now());
      return edited;
    };
    if (!plan.changes.length && !plan.min_moves && !plan.flag_moves && !plan.dropped) {
      // no number moved, but the mark is held: only the record is written. A started team's figures stand still, so his first Out on one lands here, and the board's engine counts it only from this record
      // on (slate/out-pool.js teamCalls): the team is made again now. The same send once more finds the hold recorded and makes nothing.
      let held = file.applied,
        edited = { said: {} };
      if (plan.holds) {
        const heldTeams = teams.only ? [...teams.only] : plan.teams.filter((t) => t.held).map((t) => t.team);
        keepHis(heldTeams);
        writeScenarios(
          slate,
          { ...file, applied: applyRecord(plan, overrides, file.applied, new Date(ctx.now()).toISOString()).applied },
          { his },
        );
        held = readScenarios(slate).applied;
        edited = editHis(heldTeams);
      }
      const now = shown();
      if (!now) return;
      return ctx.send(res, 200, {
        applied: appliedView(held, overrides),
        changed: 0,
        min_changed: 0,
        refused: plan.refused,
        missing: plan.missing,
        players: now,
        his_at: readScenarios(slate).his_at ?? null,
        ...edited.said,
      });
    }
    const rec = applyRecord(plan, overrides, file.applied, new Date(ctx.now()).toISOString());
    const hisTeams = teams.only ? [...teams.only] : [...new Set(plan.changes.map((c) => c.team))];
    keepHis(hisTeams);
    const written = writeApply(slate, file, overrides, rec, players, his);
    const edited = editHis(hisTeams);
    const now = shown();
    if (!now) return;
    ctx.send(res, 200, {
      applied: appliedView(rec.applied, written),
      changed: plan.changes.length,
      min_changed: plan.min_moves,
      refused: plan.refused,
      missing: plan.missing,
      players: now,
      his_at: his ?? file.his_at ?? null,
      ...edited.said,
    });
  } catch (e) {
    if (!answerFileError(res, ctx, slate, e)) throw e;
  }
}

async function handleReverse(req, res, slate, ctx) {
  if (req.method !== "POST") return ctx.fail(res, 405, "METHOD", "POST only.");
  const slateData = ctx.openSlate(req, res, slate, "A reverse");
  if (!slateData) return;
  const read = await ctx.readJson(req, res);
  if (!read) return;
  const players = basePlayers(slate, slateData, ctx.now(), ctx.ourPlayers).players;
  if (read.body?.preview !== true && (await syncRefusal(res, ctx))) return; // asked before the files are read
  try {
    const file = readScenarios(slate),
      overrides = readOverrides(slate);
    if (!file.applied) return ctx.fail(res, 409, "NOTHING_APPLIED", "Nothing has been applied on this slate.");
    const rev = reverseChanges(file.applied, overrides, players);
    if (read.body?.preview === true)
      return ctx.send(res, 200, {
        restored: rev.restored,
        restored_min: rev.restored_min,
        kept: rev.kept,
        at: file.applied.at,
      });
    writeOverrides(slate, applyChanges(overrides, rev.changes, players), { his: hisNow(ctx) });
    writeScenarios(slate, { ...file, applied: null }, { his: hisNow(ctx) });
    const now = ctx.effectivePlayers
      ? ctx.effectivePlayers(res, slate, slateData)
      : mergeOverrides(players, readOverrides(slate));
    if (!now) return;
    ctx.send(res, 200, {
      applied: null,
      restored: rev.restored,
      restored_min: rev.restored_min,
      kept: rev.kept,
      players: now,
    });
  } catch (e) {
    if (!answerFileError(res, ctx, slate, e)) throw e;
  }
}

/** The console's routes for a path, or null when the path is not one of them. */
export function consoleHandler(pathname) {
  const m = /^\/api\/slate\/([^/]+)\/(console|scenarios|console\/apply|console\/reverse)$/.exec(pathname);
  if (!m) return null;
  const handler = {
    console: handleRead,
    scenarios: handleSave,
    "console/apply": handleApply,
    "console/reverse": handleReverse,
  }[m[2]];
  return { encodedSlate: m[1], handler };
}
