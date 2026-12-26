// POST /api/slate/<slate>/cash-share { leave: [dk_id], whatif?: [the men sitting in the page's what-if], locks?: [dk_id], excludes?: [dk_id], again?: true (his Re-run: past a kept answer), asker?: the page's own id (shareRun) }: the cash ranks' near-optimal lineups (Adam's question Q90,
// 10:45 AM 12-08; board/cash-rank.js) and, from the same run, the best lineup (Adam 1:47 PM 12-16, the live lineup beside the ranks): `locks` are the men that one lineup must hold and move no share,
// `excludes` are in no lineup at all. The answer carries the near-best lineups too (near_sets), and the page takes the one the ranks like most (board/cash-rank.js rankedLineup). Both are the screen's temporary changes: read from this ask, never from his saved picks, and never kept. The
// board's Cash players exactly as a Cash build scores them (slate/effective-players.js, mode Cash: his typed numbers and marks; the page's temporary what-if layer laid on as a build lays it,
// slate/whatif-temp.js), minus the men the page leaves out (Doubtful), go to lineup/near-optimal.js, always on their floors whatever the Cash optimizer is set to build on (question C-15, 12-18), in the optimizer's own worker (build-run.js runInWorker). His Cash locks,
// excludes and NO list are not read: the ranks are advice on whom to lock, so his own locks never feed them.
// Its own slot, never the Build's (opts.build): a share run never blocks or 409s a Build, and a Build never blocks it. Runs are by key (shareRun): the same board's asks share one run; a newer
// board's ask stops the page's older run (409 SUPERSEDED, the page asks again), never the lock-time read's. Answers are kept by the hash of what the search read (the last CACHE_KEEP), so an ask
// on an unchanged board answers at once without a search. body.at_lock: the lock-time read (cash-prelock.js), whose run nothing stops.
import crypto from "../../site/shim/crypto.js?v=c6d7db1d7f36";
import { info, error } from "../../site/shim/log.js?v=c6d7db1d7f36";
import { send, fail, readJson, openSlate } from "../slate/http-helpers.js?v=c6d7db1d7f36";
import { hisProblem } from "../slate/out-pool.js?v=c6d7db1d7f36";
import { effectivePlayers } from "../slate/effective-players.js?v=c6d7db1d7f36";
import { layeredForBuild, keptInputs } from "../slate/whatif-temp.js?v=c6d7db1d7f36";
import { runInWorker, createWarmWorker } from "./build-run.js?v=c6d7db1d7f36";
import { withLook } from "../lib/file-looks.js?v=c6d7db1d7f36";
import { refuseCrossSiteRead } from "../lib/origin.js?v=c6d7db1d7f36";
import { personIndex, personIds, serveHead, refreshPlayerList, HEAD_URL } from "./cash-heads.js?v=c6d7db1d7f36";
import { readAliasBook } from "../lib/aliases.js?v=c6d7db1d7f36";

/** The longest one share run may take before it is stopped and said (a main slate measured about 0.1 s; a safety net, not a target). */
export const SHARE_CEILING_MS = 60_000;
const MAX_LEAVE = 400;

/** One of the body's id lists ("leave", "locks" or "excludes", named in the refusal): { ids } (strings, deduplicated) or { error }. Pure. */
export function readIds(list, name = "leave") {
  if (list == null) return { ids: [] };
  if (
    !Array.isArray(list) ||
    list.length > MAX_LEAVE ||
    !list.every((id) => typeof id === "string" && id.length > 0 && id.length < 40)
  )
    return { error: `"${name}" must be a list of at most ${MAX_LEAVE} DraftKings ids.` };
  return { ids: [...new Set(list)].sort() };
}

const MAX_ASKER = 40;
/** The page's own id (body.asker): "" when the ask names none (the lock-time read, an older page), the id when it is a short plain one, null when it is anything else. Pure. */
export function readAsker(v) {
  if (v == null) return "";
  return typeof v === "string" && v.length > 0 && v.length <= MAX_ASKER && /^[A-Za-z0-9-]+$/.test(v) ? v : null;
}

const sha256 = (v) => crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
/** The hash of what a share run reads: the players whole (so no field the optimizer reads can change unseen), the men left out and the men locked. sig: the players' own hash, when already made. Pure. */
export const shareKey = (players, out, locks = [], sig = sha256(players)) => sha256([sig, out, locks]);

/** A kept answer, made the newest of those kept so the board he keeps coming back to is never the one dropped; null when it is not kept. */
function keptAnswer(slot, key) {
  const answer = slot.cache.get(key) ?? null;
  if (answer) {
    slot.cache.delete(key);
    slot.cache.set(key, answer);
  }
  return answer;
}

/** The module the worker loads (the public site's worker imports it itself: site-src/opt-worker.js). */
const NEAR_URL = new URL("./near-optimal.js?v=c6d7db1d7f36", import.meta.url).href;

/**
 * What makes a press on the Cash ranks answer at once, in the app alone (opts.ourProjection is the engine's keeper there, opts.optimizer its warm build worker; the tests and the public site have neither):
 * { opts (effectivePlayers', whose kept board keeps the words of an age in minutes as it was made: nothing here prints one, and a kept answer is found by the players' own hash), inputsOf (the Console's inputs, kept: slate/whatif-temp.js keptInputs), pool
 * (this route's own warm worker, never the Build's) }. The lock-time read (atLock) uses none of it and runs as it always has.
 */
function pageSpeed(opts, atLock) {
  if (atLock || !opts.ourProjection?.stats) return { opts, inputsOf: null, pool: null };
  opts.keptInputs ??= keptInputs(); // one keeper with the Console's own routes (server.js)
  if (opts.optimizer) opts.cashWorker ??= createWarmWorker();
  return {
    opts: { ...opts, ourProjection: (s, data, read) => opts.ourProjection(s, data, { ...read, ages: false }) },
    inputsOf: opts.keptInputs,
    pool: opts.cashWorker ?? null,
  };
}

/** The route. opts: the server's (shareUrl: the module the worker loads, default near-optimal.js, a test names another; shareRun: the slot's state, made on first use; usageTable; now). */
export async function handleCashShare(req, res, slate, opts) {
  if (req.method === "GET") {
    // GET ?head=<NBA person id>: a cash card's headshot (cash-heads.js; Adam 11:25 AM 12-08), from this route so the server's route list grows by one line only
    const refused = refuseCrossSiteRead(req.headers);
    if (refused) return fail(res, refused.status, refused.code, refused.message);
    const asked = new URL(req.url, "http://127.0.0.1").searchParams; // &big=1: the large picture GM Mode draws
    return serveHead(res, asked.get("head"), { fail, big: asked.get("big") === "1" });
  }
  const slateData = openSlate(req, res, slate, "The cash ranks' ask", { getOk: false });
  if (!slateData) return;
  const read = await readJson(req, res);
  if (!read) return;
  const body = read.body;
  if (!body || typeof body !== "object" || Array.isArray(body))
    return fail(res, 400, "BAD_SHARE", "Body must be a JSON object.");
  const leave = readIds(body.leave),
    lock = readIds(body.locks, "locks"),
    excl = readIds(body.excludes, "excludes");
  const badList = leave.error ?? lock.error ?? excl.error;
  if (badList) return fail(res, 400, "BAD_SHARE", badList);
  const both = lock.ids.find((id) => leave.ids.includes(id) || excl.ids.includes(id));
  if (both) return fail(res, 400, "BAD_SHARE", `DraftKings id ${both} is both locked and left out.`);
  const asker = readAsker(body.asker);
  if (asker == null)
    return fail(
      res,
      400,
      "BAD_SHARE",
      `"asker" must be a short page id (letters, digits and dashes, at most ${MAX_ASKER} characters).`,
    );
  if (res.destroyed || res.closed || !res.socket || res.socket.destroyed) return;
  const usage = Array.isArray(body.whatif) && body.whatif.length && opts.usageTable ? await opts.usageTable() : null;
  const unknownMarks = hisProblem(slateData); // his In and Out calls unreadable: who is Out is unknown, so no lineup is made (fail closed, as a build)
  if (unknownMarks) return fail(res, 409, "HIS_MARKS_UNREADABLE", unknownMarks);
  const app = pageSpeed(opts, body.at_lock === true);
  const work = () => {
    const real = effectivePlayers(res, slate, slateData, app.opts, "Cash");
    return (
      real &&
      layeredForBuild({
        slate,
        slateData,
        players: real,
        list: body.whatif,
        usage,
        nowMs: opts.now(),
        ...(app.inputsOf ? { inputsOf: app.inputsOf } : {}),
      })
    );
  };
  const wi = withLook(null, work); // each file looked at once for both reads (lib/file-looks.js)
  if (!wi) return;
  if (wi.error) return fail(res, 400, "BAD_WHATIF", `The what-if layer could not be used: ${wi.error}.`);
  const players = wi.players,
    onBoard = new Set(players.map((p) => String(p.dk_id)));
  // a man the page names who is no longer on the board: counted, never an error (the page drops him, with a word, when its own board moves)
  const left = leave.ids.filter((id) => onBoard.has(id)),
    ids = [...new Set([...left, ...excl.ids.filter((id) => onBoard.has(id))])].sort(),
    locks = lock.ids.filter((id) => onBoard.has(id));
  const changesGone = lock.ids.length - locks.length + excl.ids.filter((id) => !onBoard.has(id)).length;
  refreshPlayerList(); // the NBA's player list for the headshot ids, read again at most once a day, never waited on (cash-heads.js)
  const sig = sha256(players),
    keyOf = (held) => `${slate}|${shareKey(players, ids, held, sig)}`,
    key = keyOf(locks),
    slot = (opts.shareRun ??= { cache: new Map(), runs: new Map() });
  // this ask's own counts: a man gone from the board changes no key, so a kept answer may have been made for an ask that named nobody missing
  const extra = {
    left_out: left.length,
    left_not_on_board: leave.ids.length - left.length,
    changes_not_on_board: changesGone,
  };
  const kept = body.again === true ? null : keptAnswer(slot, key); // again: his Re-run, searched for afresh
  if (kept) return send(res, 200, { ...kept, ...extra, cached: true });
  const known = locks.length ? keptAnswer(slot, keyOf([])) : null; // the same board with nobody locked, when just answered: only the lineup is left to find
  const out = await shareRun(
    slot,
    key,
    { players, ids, locks, known, prio: body.at_lock === true, slate, extra, pool: app.pool, asker },
    opts,
  );
  if (out.cancelled)
    return res.writableFinished || res.destroyed
      ? undefined
      : fail(res, 409, "SUPERSEDED", "A newer board's near-optimal lineups are being worked out.");
  if (out.error)
    return fail(res, 500, "SHARE_FAILED", `The near-optimal lineups could not be worked out: ${out.error}.`);
  send(res, 200, { ...out.answer, ...extra });
  // the untouched board has been asked for, so the screen is open on it: the Console's inputs are read now, after the answer, and his first Out on this board waits on no read
  if (app.inputsOf && !body.whatif?.length && !lock.ids.length && !excl.ids.length)
    setImmediate(() => readAhead(app.inputsOf, slate, slateData, opts));
  return undefined;
}

/** The Console's inputs read into what is kept (keptInputs). A read that fails is logged: the ask that needs them reads again and says why itself. */
async function readAhead(inputsOf, slate, slateData, opts) {
  try {
    const usage = (await opts.usageTable?.()) ?? null;
    if (usage?.state === "ready") inputsOf(slate, slateData, { usage, nowMs: opts.now() });
  } catch (e) {
    error("cash share: the Console's inputs could not be read ahead", { slate, message: e.message, stack: e.stack });
  }
}

/** How many answers the slot keeps, by key (the page's board and the lock-time read never push each other out, and taking back the last few changes on the Cash ranks answers without a search). */
const CACHE_KEEP = 12;
/**
 * One share run per key (code review of 4bc4d075, item 1): an ask for a key already running waits for that run; an ask for another key stops the same page's older runs, never the lock-time read's
 * (prio: cash-prelock.js readOwnBoard sends at_lock), and a prio ask stops nothing, so neither can starve the other. No run is stopped because one asker left: others may be waiting on it.
 * asker: the page's own id (cash-share.js; "" for an ask that names none). A run stops only once every page that asked for it has moved on, so two pages open on different boards no longer
 * stop each other's search over and over (tracker TO DO 6).
 * Resolves { answer } | { cancelled: true } | { error }.
 */
export function shareRun(
  slot,
  key,
  { players, ids, locks = [], known = null, prio, slate, extra, pool = null, asker = "" },
  opts,
) {
  const have = slot.runs.get(key);
  if (have) {
    if (prio)
      have.prio = true; // the record at lock waits on this search now, so no later page ask may stop it
    else have.askers.add(asker);
    return have.done;
  }
  if (!prio) {
    for (const [k, r] of slot.runs) {
      if (r.prio || !r.askers.delete(asker)) continue; // another page's run, or the record at lock's, goes on
      if (r.askers.size) continue; // another page still waits on it
      r.stop(); // this page's older board: its askers answer 409 SUPERSEDED and the page asks again
      slot.runs.delete(k);
    }
  }
  const started = Date.now();
  const run = runInWorker({
    url: opts.shareUrl ?? NEAR_URL,
    fn: "nearOptimal",
    args: { players, on: "floor", excluded: ids, locks, known },
    timeoutMs: opts.shareTimeoutMs ?? SHARE_CEILING_MS,
    setTimer: opts.setTimer,
    pool,
  });
  const done = run.done
    .then(
      (out) => {
        if (out.cancelled) return { cancelled: true };
        const heads = personIds(players, personIndex(), { alias: readAliasBook().lookup.alias }); // each man's NBA person id for his card's headshot; a man with none shows his team logo (counted)
        const answer = {
          ...out.result,
          key,
          ms: Date.now() - started,
          ...extra,
          heads: heads.ids,
          heads_missing: heads.missing.length,
          heads_cdn: HEAD_URL("{id}"),
        }; // heads_cdn: the public site loads the CDN itself
        slot.cache.set(key, answer);
        while (slot.cache.size > CACHE_KEEP) slot.cache.delete(slot.cache.keys().next().value);
        info("cash share", {
          slate,
          lineups: answer.lineups,
          ms: answer.ms,
          capped: answer.capped,
          proven: answer.proven,
          at_lock: prio,
        });
        return { answer };
      },
      (e) => {
        error("cash share failed", { slate, message: e.message });
        return { error: e.message };
      },
    )
    .finally(() => {
      if (slot.runs.get(key)?.done === done) slot.runs.delete(key);
    });
  slot.runs.set(key, { done, stop: run.stop, prio, askers: new Set(prio ? [] : [asker]) });
  return done;
}
