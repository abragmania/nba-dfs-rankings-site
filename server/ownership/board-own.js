// The board's ownership (Adam 9:58 AM 12-02, "Q17 ok"; named AB-Own% by Adam 10:24 AM 12-02; made the main ownership by Adam 2:23 PM 12-02: "let's use AB-Own% and put Twogun next to
// it (so, reversing current setup)"). Each build of the slate's players (server/slate/effective-players.js, which the board, the optimizer, late swap and the console all read) reads the
// saved fit (fit-file.js) and lays our ownership on every man (live.js): our_own with its hover our_own_note, and proj_own becomes it (his typed number still wins; TwoGun's when ours is
// blank for him, counted at the foot), TwoGun's own kept as tg_own (the TG Own% column). The board's build (server/server.js builtSlate) adds the foot line as own_model { line, warn,
// state }. The public site runs these same steps on the fit baked with the slate, so both show one number. refit (the app only, server/ownership/refit.js) starts a fit in the background
// when a contest-results file has landed that the fit has not seen, and works out the board's optimal-lineup share in the background when the saved one is not for this board's
// figures (the lead 12-02: never block a board build on it). Beside it, AB-Own-Solo% (Adam 1:10 PM 12-03, solo-live.js): our model alone, nothing of TwoGun's, as solo_own and
// solo_own_note, its foot line as own_model.solo_line; the optimizer keeps reading AB-Own% until the drop rule makes AB-Own% AB-Own-Solo% (solo-core.js soloDrop).
import { readFit, readShare, shareRetryDue } from "./fit-file.js";
import { applyOwnership, ownFoot, sharePool, pickShare, asMainOwn, tgOwnOf, tgWeightOf, NEEDS_PAST } from "./live.js";
import { readPast, checkPast } from "./past.js";
import { applySolo, soloFoot, soloPool, soloGradeWords } from "./solo-live.js";
import { FEATURES, SOLO_FEATURES } from "./model-core.js";
import { error } from "../../site/shim/log.js";
import { throwIfCodeFault } from "../lib/bad-input.js"; // the share read names a file it cannot use; a fault in our code is thrown, never a share not read

const NEEDS_OPT = FEATURES.includes("opt_share");
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** A board's saved share for a pool: { share (pickShare's), want (the run to start, or null) }. kind: "" AB-Own%'s, "solo" AB-Own-Solo%'s. */
function shareFor(slate, pool, kind) {
  try {
    const share = pickShare(readShare(slate, undefined, kind), pool);
    // a run that failed for these figures is not run again (its note stands), unless it was a time limit, a stopped thread or a failed save and the note is 10 minutes old (round 2)
    const want = share.state !== "fresh" && (share.state !== "failed" || shareRetryDue(share.note, Date.now())) && pool.men.length ? { slate, key: pool.key, men: pool.men, kind } : null;
    return { share, want };
  } catch (e) { throwIfCodeFault(e); error("the optimal-lineup share could not be read", { slate, kind, message: e.message }); return { share: { state: "problem", byId: null, why: `the optimal-lineup share could not be read (${e.message.slice(0, 120)})` }, want: null }; }
}

/** Our ownership for these players: { read, fit, state (the refit's), result (live.js applyOwnership's), solo (solo-live.js applySolo's) }. refit as withOurOwnership takes it. */
function ownershipOf(players, games, slate, refit) {
  const read = readFit();
  const fit = read.fit ?? null;
  let share = null, want = null, soloShare = null;
  if (NEEDS_OPT && fit) ({ share, want } = shareFor(slate, sharePool(players), ""));
  // AB-Own-Solo%'s share on our projection (Adam 1:10 PM 12-03), worked out once AB-Own%'s is (one run at a time: refit.js startShare)
  if (fit?.solo && SOLO_FEATURES.includes("opt_share")) { const s = shareFor(slate, soloPool(players), "solo"); soloShare = s.share; want = want ?? s.want; }
  // his past (past.js; the lead 12-03): the public site's baked table rides in its fit (fit-file.js bakedFit), else it is read here from the committed box scores and slates
  let past = null;
  if (NEEDS_PAST && fit) {
    try {
      const c = fit.past?.slate === slate ? checkPast(fit.past, slate) : null;
      past = c ? c.past ?? { problem: c.problem } : readPast(slate);
    } catch (e) { past = { problem: `his past could not be read (${e.message.slice(0, 120)})` }; error("the ownership model's past inputs could not be read", { slate, message: e.message }); }
  }
  let state = null;
  if (refit) {
    try { state = refit(fit, { share: want }); } catch (e) { state = { failed: `it could not be started (${e.message.slice(0, 120)})` }; error("the ownership refit could not be started", { message: e.message }); }
  }
  let result, solo;
  try { result = applyOwnership(players, games, fit?.model ?? null, { fallback: fit?.fallback ?? null, share, past, spend: fit?.spend?.mean ?? null, spendRange: fit?.spend ? [fit.spend.blend_min, fit.spend.blend_max] : null, blendTg: tgWeightOf(fit).weight, fallbackBlendTg: tgWeightOf(fit, { fallback: true }).weight }); } catch (e) {
    error("our ownership could not be worked out", { slate, message: e.message });
    result = { state: "error", byId: new Map(), why: e.message.slice(0, 160) };
  }
  try { solo = applySolo(players, games, fit?.solo ?? null, { share: soloShare, past, spend: fit?.spend?.mean ?? null }); } catch (e) {
    error("AB-Own-Solo% could not be worked out", { slate, message: e.message });
    solo = { state: "error", byId: new Map(), why: e.message.slice(0, 160) };
  }
  // the drop rule (Adam 1:10 PM 12-03): once AB-Own-Solo% beats TwoGun by 1% on both errors over 19+ held-out nights, AB-Own%'s TwoGun weight is 0 and AB-Own% is AB-Own-Solo%
  if (fit?.solo?.grade?.drop?.dropped === true && solo.state === "ok") result = { ...result, state: "ok", byId: new Map([...solo.byId].map(([id, o]) => [id, { ...o, note: `AB% (TwoGun dropped by the daily grade): ${o.note}` }])), dropped_to_solo: true };
  return { read, fit, state, result, solo };
}

/** Each man with our_own, our_own_note, solo_own and solo_own_note (AB-Own-Solo%, Adam 1:10 PM 12-03), and AB-Own% as his ownership (live.js asMainOwn). blank: the hover for a man with none. */
const laidOn = (players, result, blank, solo, soloBlank) => players.map((p) => {
  const o = result.byId.get(String(p.dk_id)), s = solo?.byId?.get(String(p.dk_id));
  return asMainOwn({ ...p, our_own: o?.own ?? null, our_own_note: o?.note ?? blank, solo_own: s?.own ?? null, solo_own_note: s?.note ?? soloBlank }, o?.own);
});
/** The foot's two lines: AB-Own%'s (with what the drop rule did) and AB-Own-Solo%'s. */
function feet(result, read, state, solo) {
  const foot = ownFoot(result, read, state), sf = soloFoot(solo, read?.fit?.solo ?? null, read?.fit?.solo_problem ?? null);
  // the three columns' names: Comb% (AB-Own%), AB% (AB-Own-Solo%), TG% (Adam 12-05, item 1)
  const line = result.dropped_to_solo ? `Comb%: AB%, as the daily grade dropped TwoGun (${soloGradeWords(read.fit.solo)})` : foot.line;
  return { foot: { ...foot, line }, sf, soloBlank: solo?.state === "ok" ? "no AB% for him" : `AB% is blank: ${sf.line.replace(/^AB%: (blank(?: tonight)?: )?/, "")}` };
}

/**
 * The players with AB-Own% as their ownership, for every reader of the slate's players (server/slate/effective-players.js). No refit, no foot: the board's build adds those. The list
 * carries ownModel (not a field of any man, so never sent): { state, share_state, line }, the read it was made on, for a build's answer and foot (ownBuildNote; code review 12-02).
 */
export function withMainOwnership(players, games, slate) {
  if (!Array.isArray(players)) return players;
  const { read, result, state, solo } = ownershipOf(players, games, slate, null), { foot, soloBlank } = feet(result, read, state, solo);
  const out = laidOn(players, result, foot.blank, solo, soloBlank);
  Object.defineProperty(out, "ownModel", { value: { state: result.state, share_state: result.share_state ?? null, share_used: result.share_used ?? null, line: foot.line }, enumerable: false });
  return out;
}

/**
 * A build's own words on the ownership it was built on (code review 12-02), or null when it was AB-Own% with the share for these figures: TwoGun's Own % when AB-Own% was blank,
 * or AB-Own% without the share (or with an earlier board's share). own: withMainOwnership's ownModel. Pure.
 */
export function ownBuildNote(own) {
  if (!own) return null;
  if (own.state !== "ok") return `These lineups were built on TG% (and your typed numbers): Comb% was blank for this build (${own.line.replace(/^Comb%: /, "")}).`;
  if (own.share_state && own.share_state !== "fresh") return `These lineups were built on Comb% ${own.share_used ? "with the optimal-lineup share from this board's earlier figures" : "without the optimal-lineup share"} (${{ failed: "its run failed for these figures", problem: "its saved file could not be read", stale: "it was not yet worked out for these figures" }[own.share_state] ?? "it was not yet worked out for these figures"}).`;
  return null;
}

/** slateData with our_own and our_own_note on each player, AB-Own% as each one's ownership, and own_model on the slate. refit(fit, { share }) -> { running } | { failed } | null, or null (the tests and the site). */
export function withOurOwnership(slateData, { refit = null } = {}) {
  if (!Array.isArray(slateData?.players)) return slateData;
  const { read, state, result, solo } = ownershipOf(slateData.players, slateData.games, slateData.slate, refit);
  const { foot, sf, soloBlank } = feet(result, read, state, solo);
  const players = laidOn(slateData.players, result, foot.blank, solo, soloBlank);
  // Adam 2:23 PM 12-02: a man with no AB-Own% whose Own % is TwoGun's, counted at the foot (G62); his own typed number is his and not counted
  const tgOnly = players.filter((p) => p.our_own == null && p.ovr?.proj_own == null && isNum(tgOwnOf(p))).length;
  const line = tgOnly ? `${foot.line}; Comb% is TwoGun's for ${tgOnly} ${tgOnly === 1 ? "man" : "men"} with no figure of ours` : foot.line;
  return { ...slateData, players, own_model: { line, warn: foot.warn, state: result.state, solo_line: sf.line, solo_warn: sf.warn, solo_state: solo.state } };
}
