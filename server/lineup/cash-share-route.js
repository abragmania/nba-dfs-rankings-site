// POST /api/slate/<slate>/cash-share { leave: [dk_id], whatif?: [the page's what-if changes] }: the cash ranks' near-optimal lineups (Adam's question Q90, 10:45 AM 12-08; board/cash-rank.js). The
// board's Cash players exactly as a Cash build scores them (slate/effective-players.js, mode Cash: his typed numbers and marks; the page's temporary what-if layer laid on as a build lays it,
// slate/whatif-temp.js), minus the men the page leaves out (Questionable and Doubtful), go to lineup/near-optimal.js in the optimizer's own worker (build-run.js runInWorker). His Cash locks,
// excludes and NO list are not read: the ranks are advice on whom to lock, so his own locks never feed them.
// Its own slot, never the Build's (opts.build): a share run never blocks or 409s a Build, and a Build never blocks it. Runs are by key (shareRun): the same board's asks share one run; a newer
// board's ask stops the page's older run (409 SUPERSEDED, the page asks again), never the lock-time read's. Answers are kept by the hash of what the search read (the last CACHE_KEEP), so an ask
// on an unchanged board answers at once without a search. body.at_lock: the lock-time read (cash-prelock.js), whose run nothing stops.
import crypto from "../../site/shim/crypto.js";
import { info, error } from "../../site/shim/log.js";
import { send, fail, readJson, openSlate } from "../slate/http-helpers.js";
import { hisProblem } from "../slate/out-pool.js";
import { effectivePlayers } from "../slate/effective-players.js";
import { layeredForBuild } from "../slate/whatif-temp.js";
import { runInWorker } from "./build-run.js";
import { refuseCrossSiteRead } from "../lib/origin.js";
import { personIndex, personIds, serveHead, refreshPlayerList, HEAD_URL } from "./cash-heads.js";
import { CASH_SCORE, CASH_SCORE_MODES } from "../../cash-score.js";

/** The cash score setting the answer carries (Adam 12-10, board/cash-score.js): CASH_SCORE, or the server's NBADFS_CASH_SCORE when it names a mode ("share", "new", "compare"). Pure of disk. */
export const cashScoreNow = (env = process.env) => (CASH_SCORE_MODES.includes(env.NBADFS_CASH_SCORE) ? env.NBADFS_CASH_SCORE : CASH_SCORE);

/** The longest one share run may take before it is stopped and said (a main slate measured about 0.1 s; a safety net, not a target). */
export const SHARE_CEILING_MS = 60_000;
const MAX_LEAVE = 400;

/** The body's leave list: { ids } (strings, deduplicated) or { error }. Pure. */
export function readLeave(leave) {
  if (leave == null) return { ids: [] };
  if (!Array.isArray(leave) || leave.length > MAX_LEAVE || !leave.every((id) => typeof id === "string" && id.length > 0 && id.length < 40)) return { error: `"leave" must be a list of at most ${MAX_LEAVE} DraftKings ids.` };
  return { ids: [...new Set(leave)].sort() };
}

/** The hash of what a share run reads: the players whole (so no field the optimizer reads can change unseen) and the leave list. Pure. */
export const shareKey = (players, leave) => crypto.createHash("sha256").update(JSON.stringify([players, leave])).digest("hex");

/** The module the worker loads (the public site's worker imports it itself: site-src/opt-worker.js). */
const NEAR_URL = new URL("./near-optimal.js", import.meta.url).href;

/** The route. opts: the server's (shareUrl: the module the worker loads, default near-optimal.js, a test names another; shareRun: the slot's state, made on first use; usageTable; now). */
export async function handleCashShare(req, res, slate, opts) {
  if (req.method === "GET") { // GET ?head=<NBA person id>: a cash card's headshot (cash-heads.js; Adam 11:25 AM 12-08), from this route so the server's route list grows by one line only
    const refused = refuseCrossSiteRead(req.headers);
    if (refused) return fail(res, refused.status, refused.code, refused.message);
    return serveHead(res, new URL(req.url, "http://127.0.0.1").searchParams.get("head"), { fail });
  }
  const slateData = openSlate(req, res, slate, "The cash ranks' ask", { getOk: false });
  if (!slateData) return;
  const read = await readJson(req, res);
  if (!read) return;
  const body = read.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(res, 400, "BAD_SHARE", "Body must be a JSON object.");
  const leave = readLeave(body.leave);
  if (leave.error) return fail(res, 400, "BAD_SHARE", leave.error);
  if (res.destroyed || res.closed || !res.socket || res.socket.destroyed) return;
  const usage = Array.isArray(body.whatif) && body.whatif.length && opts.usageTable ? await opts.usageTable() : null;
  const unknownMarks = hisProblem(slateData); // his In and Out calls unreadable: who is Out is unknown, so no lineup is made (fail closed, as a build)
  if (unknownMarks) return fail(res, 409, "HIS_MARKS_UNREADABLE", unknownMarks);
  const real = effectivePlayers(res, slate, slateData, opts, "Cash");
  if (!real) return;
  const wi = layeredForBuild({ slate, slateData, players: real, list: body.whatif, usage, nowMs: opts.now() });
  if (wi.error) return fail(res, 400, "BAD_WHATIF", `The what-if layer could not be used: ${wi.error}.`);
  const players = wi.players, onBoard = new Set(players.map((p) => String(p.dk_id)));
  const ids = leave.ids.filter((id) => onBoard.has(id)), notOnBoard = leave.ids.length - ids.length; // a man the page left out who is no longer on the board: counted, never an error (G62)
  refreshPlayerList(); // the NBA's player list for the headshot ids, read again at most once a day, never waited on (cash-heads.js)
  const key = `${slate}|${shareKey(players, ids)}`, slot = (opts.shareRun ??= { cache: new Map(), runs: new Map() });
  if (slot.cache.has(key)) return send(res, 200, { ...slot.cache.get(key), cash_score: cashScoreNow(), cached: true });
  const extra = { left_out: ids.length, left_not_on_board: notOnBoard, whatif_line: wi.line ?? null };
  const out = await shareRun(slot, key, { players, ids, prio: body.at_lock === true, slate, extra }, opts);
  if (out.cancelled) return res.writableFinished || res.destroyed ? undefined : fail(res, 409, "SUPERSEDED", "A newer board's near-optimal lineups are being worked out.");
  if (out.error) return fail(res, 500, "SHARE_FAILED", `The near-optimal lineups could not be worked out: ${out.error}.`);
  return send(res, 200, { ...out.answer, cash_score: cashScoreNow() });
}

/** How many answers the slot keeps, by key (the page's board and the lock-time read never push each other out). */
const CACHE_KEEP = 4;
/**
 * One share run per key (code review of 4bc4d075, item 1): an ask for a key already running waits for that run; an ask for another key stops the page's older runs, never the lock-time read's
 * (prio: cash-prelock.js readOwnBoard sends at_lock), and a prio ask stops nothing, so neither can starve the other. No run is stopped because one asker left: others may be waiting on it.
 * Resolves { answer } | { cancelled: true } | { error }.
 */
export function shareRun(slot, key, { players, ids, prio, slate, extra }, opts) {
  const have = slot.runs.get(key);
  if (have) return have.done;
  if (!prio) for (const [k, r] of slot.runs) if (!r.prio) { r.stop(); slot.runs.delete(k); } // an older board's run: its askers answer 409 SUPERSEDED and the page asks again
  const started = Date.now();
  const run = runInWorker({ url: opts.shareUrl ?? NEAR_URL, fn: "nearOptimal", args: { players, excluded: ids }, timeoutMs: opts.shareTimeoutMs ?? SHARE_CEILING_MS, setTimer: opts.setTimer });
  const done = run.done.then((out) => {
    if (out.cancelled) return { cancelled: true };
    const ix = personIndex(), heads = personIds(players, ix.byKey, ix.rows); // each man's NBA person id for his card's headshot; a man with none shows his team logo (counted)
    const answer = { ...out.result, key, ms: Date.now() - started, ...extra, heads: heads.ids, heads_missing: heads.missing.length, heads_cdn: HEAD_URL("{id}") }; // heads_cdn: the public site loads the CDN itself
    slot.cache.set(key, answer);
    while (slot.cache.size > CACHE_KEEP) slot.cache.delete(slot.cache.keys().next().value);
    info("cash share", { slate, lineups: answer.lineups, ms: answer.ms, capped: answer.capped, proven: answer.proven, at_lock: prio });
    return { answer };
  }, (e) => { error("cash share failed", { slate, message: e.message }); return { error: e.message }; })
    .finally(() => { if (slot.runs.get(key)?.done === done) slot.runs.delete(key); });
  slot.runs.set(key, { done, stop: run.stop, prio });
  return done;
}
