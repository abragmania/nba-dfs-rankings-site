// Our ownership model's fit as saved (Adam 9:58 AM 12-02, "Q17 ok": our own projected ownership on the board beside TwoGun's Own %): data/cache/ownership/fit.json, written by
// tools/ownership_fit.mjs from every night's largest GPP contest (data/slates/<night>/standings/*-ownership.json; R29, issue O-3 12-08: contests typed gpp in
// data/slates/contest_types.json only, a cash contest never read), read by the board on each build (server/ownership/board-own.js).
// The file is checked here at the boundary: a fit that fails its check is a named problem, never a guess. The public site carries the same fit (site-src/bake.mjs publicFitFile),
// without the machine's file list, so both read one model and show one number.
import fs from "../../site/shim/fs.js?v=bdf89cf1c0b9";
import path from "../../site/shim/path.js?v=bdf89cf1c0b9";
import { dataDir } from "../../site/shim/log.js?v=bdf89cf1c0b9";
import { SOLO_MODELS, SOLO_OLD, soloModelOf } from "./model-core.js?v=bdf89cf1c0b9";
import { readPast } from "./past.js?v=bdf89cf1c0b9";
import { ceilingUsable } from "./guards.js?v=bdf89cf1c0b9";
import { PAST_OWN_FEATURES, checkPastOwn, pastOwnFor } from "./past-own.js?v=bdf89cf1c0b9";

// 2: the model reads the optimal-lineup share and carries a fallback without it (the lead 12-02); 3: the field's average lineup spend (Adam 3:37 PM 12-02); 4: AB%'s part alone, Comb%
// being the average of AB% and TG% with no model of its own (Adam 3:11 PM 12-05)
export const FIT_FORMAT = 4;
export const SHARE_FORMAT = 1;
/** The fit's file under a data folder. */
export const fitPath = (root = dataDir()) => path.join(root, "cache", "ownership", "fit.json");
/** One night's saved model input, so a refit computes only the nights it has not seen (tools/ownership_fit.mjs). */
export const nightPath = (slate, root = dataDir()) => path.join(root, "cache", "ownership", "nights", `${slate}.json`);
/** A board's optimal-lineup share as last worked out (server/ownership/refit.js writes it; the public site carries it baked inside the slate's fit file). */
/** kind: "" for AB-Own%'s share (on TwoGun's projection), "solo" for AB-Own-Solo%'s (on ours, Adam 1:10 PM 12-03). */
export const sharePath = (slate, root = dataDir(), kind = "") =>
  path.join(root, "cache", "ownership", "shares", `${slate}${kind ? `.${kind}` : ""}.json`);
/** The last failed share run's key and why, beside the share (never over it): code review 12-02. */
export const failedPath = (slate, root = dataDir(), kind = "") =>
  path.join(root, "cache", "ownership", "shares", `${slate}${kind ? `.${kind}` : ""}.failed.json`);

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
/** Why a saved fit is not read: made for other inputs than the code's (checkFit stale, checkSolo stale); board-own.js says the refit it starts beside it. */
export const STALE_WORDS = "the saved fit was made for other inputs than the model reads now";
const numList = (v, n) => Array.isArray(v) && v.length === n && v.every(isNum);
const usableModel = (m, n) => m && numList(m.w, n) && numList(m.mu, n) && numList(m.sd, n) && m.sd.every((s) => s > 0);
/** A model's guard parts (question O-7, guards.js), each usable or absent: zlo and zhi together, one per input, low at or under high; the ceiling as ceilingOf gives it. Pure. */
const guardPartsOk = (m, n) =>
  (m.zlo === undefined && m.zhi === undefined
    ? true
    : numList(m.zlo, n) && numList(m.zhi, n) && m.zlo.every((v, j) => v <= m.zhi[j])) &&
  (m.ceiling === undefined || ceilingUsable(m.ceiling));

/**
 * A parsed fit file checked: { fit } or { problem } in words with no file path. A stub the public site carries for a fit the app could not read ({ problem }) gives that same problem,
 * so the site says what the app says. Pure.
 */
export function checkFit(d) {
  if (!d || typeof d !== "object") return { problem: "the fit file is not a JSON object" };
  if (typeof d.problem === "string") return { problem: d.problem };
  // stale (G62, the lead 3:08 PM 12-05): a fit made for other inputs than the code's (an older format: the old Comb% model's fit) starts the app's refit at once (refit.js
  // refitOwnership), said where Adam looks until it lands
  if (d.format !== FIT_FORMAT) return { problem: STALE_WORDS, stale: true };
  if (
    !Array.isArray(d.nights) ||
    !d.nights.length ||
    !d.nights.every((x) => typeof x?.slate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x?.date ?? ""))
  )
    return { problem: "the fit file lists no nights it was fit on" };
  if (!Number.isInteger(d.failed_count) || d.failed_count < 0)
    return { problem: "the fit file has no count of the nights it could not read" };
  // the field's average lineup spend over the fit's nights (constrain.js), or null when no contest export could be read (then only 800% and the position bounds are applied).
  // code review 12-02: a spend part that cannot be used never refuses the fit; the fit is read with no spend and the reason (spend_problem), which the foot shows
  const why = spendProblem(d.spend),
    solo = checkSolo(d.solo);
  return {
    fit: {
      ...d,
      ...(why ? { spend: null, spend_problem: why } : {}),
      solo: solo.solo,
      ...(solo.problem ? { solo_problem: solo.problem } : {}),
      ...(solo.stale ? { solo_stale: true } : {}),
    },
  };
}

/**
 * AB-Own-Solo%'s part of the fit checked (Adam 1:10 PM 12-03): { solo } or { solo: null, problem }; a fit made before it has none (no problem: the column says it is not fitted yet).
 * A part that cannot be used blanks only AB-Own-Solo%, never AB-Own%. Pure.
 */
export function checkSolo(s) {
  if (s === undefined || s === null) return { solo: null };
  if (typeof s?.problem === "string") return { solo: null, problem: s.problem }; // the fit could not make it (tools/ownership_fit.mjs), said as the fit said it
  // either model is read as the fit carries it (model-core.js SOLO_MODELS); one that is not the setting's is fitted again by the app (board-own.js)
  // a fit on an input list of before the newest change (model-core.js SOLO_OLD) is read as it is and marked stale, so the app fits again while AB% still shows (code review 12-23)
  const old = soloModelOf(s?.features)
    ? null
    : (Object.values(SOLO_OLD).find(
        (m) => Array.isArray(s?.features) && m.features.join(",") === s.features.join(","),
      ) ?? null);
  const model = SOLO_MODELS[soloModelOf(s?.features)] ?? old;
  if (!model) return { solo: null, problem: `AB%'s ${STALE_WORDS.replace(/^the /, "")}`, stale: true };
  if (!usableModel(s, model.features.length)) return { solo: null, problem: "AB%'s fit has no usable weights" };
  // question O-7: an input range or ceiling that cannot be used is never read as none: AB% is blank, said, and the app fits again
  if (!guardPartsOk(s, model.features.length))
    return {
      solo: null,
      problem: "AB%'s fit has an input range or slate-size ceiling that is not usable",
      stale: true,
    };
  // question O-17: a model reading each man's last slate needs the fit's table of them; one missing or unreadable is never read as every man new: AB% is blank, said, and the app fits again
  if (model.features.some((f) => PAST_OWN_FEATURES.includes(f))) {
    const t = checkPastOwn(s.past_own);
    if (t.problem) return { solo: null, problem: t.problem, stale: true };
  }
  const fb = s.fallback,
    nf = model.fallback.length,
    fbOk =
      fb &&
      Array.isArray(fb.features) &&
      fb.features.join(",") === model.fallback.join(",") &&
      usableModel(fb, nf) &&
      guardPartsOk(fb, nf);
  return { solo: { ...s, fallback: fbOk ? fb : null }, ...(old ? { stale: true } : {}) }; // no spend range: AB%'s spend step runs every night (Adam 12-05, item 6)
}

/** Why a fit's spend part cannot be used, or null (null itself is fine: no export was read). AB%'s spend step has no range guard (Adam 12-05, item 6). Pure. */
export function spendProblem(sp) {
  if (sp === null || sp === undefined) return null;
  if (!(sp && isNum(sp.mean) && sp.mean >= 40000 && sp.mean <= 50000 && Number.isInteger(sp.nights) && sp.nights > 0))
    return "the fit file's field spend is not a usable figure";
  return null;
}

/** The fit as saved: { fit }, { none: true } when no fit has been made on this machine, or { problem }. */
export function readFit(root = dataDir()) {
  let text;
  try {
    text = fs.readFileSync(fitPath(root), "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return { none: true };
    return { problem: `the fit file could not be read (${e?.code ?? "unknown error"})` }; // the code only: the message carries this machine's path
  }
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return { problem: "the fit file is not readable JSON" };
  }
  return checkFit(d);
}

/** A parsed share file checked: { share } or { problem } in words. { format, slate, key, runs, share: { dk_id: 0..1 } }. Pure. */
export function checkShare(d, slate) {
  if (d && typeof d === "object" && typeof d.problem === "string") return { problem: d.problem }; // the public site's stub for a file the app could not read: the same words
  if (!d || typeof d !== "object" || d.format !== SHARE_FORMAT)
    return { problem: "the optimal-lineup share file is not in the format this app reads" };
  if (d.slate !== slate || typeof d.key !== "string" || !d.key)
    return { problem: "the optimal-lineup share file names another board" };
  if (!d.share || typeof d.share !== "object" || !Object.values(d.share).every((v) => isNum(v) && v >= 0 && v <= 1))
    return { problem: "the optimal-lineup share file has a share that is not 0 to 1" };
  return { share: d };
}

/** A parsed failed-run file checked: { failed: { key, why, retry, at } } or { problem }. retry: whether the run may be tried again once the note is SHARE_RETRY_MS old. Pure. */
export function checkFailed(d, slate) {
  if (
    !d ||
    typeof d !== "object" ||
    d.format !== SHARE_FORMAT ||
    d.slate !== slate ||
    typeof d.key !== "string" ||
    !d.key ||
    typeof d.why !== "string"
  )
    return { problem: "the optimal-lineup share's failure note is not in the format this app reads" };
  return { failed: { key: d.key, why: d.why, retry: d.retry === true, at: typeof d.at === "string" ? d.at : null } };
}

/** code review 12-02 round 2: a time limit, a stopped thread or a failed save may be tried again after this; the optimizer refusing the night never is. */
export const SHARE_RETRY_MS = 10 * 60_000;
/** Whether a failed run's figures may be run again now: a retryable failure whose note is at least SHARE_RETRY_MS old (a note with no readable time: yes). Pure. */
export const shareRetryDue = (f, nowMs) => Boolean(f?.retry) && !(Date.parse(f.at ?? "") > nowMs - SHARE_RETRY_MS);

/** One JSON file read and checked: null with no file, else check(parsed) or { problem }. */
function readChecked(file, what, check) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return null;
    return { problem: `the optimal-lineup share ${what} could not be read (${e?.code ?? "unknown error"})` };
  }
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return { problem: `the optimal-lineup share ${what} is not readable JSON` };
  }
  return check(d);
}

/**
 * The board's optimal-lineup share as saved, and the last failed run's key and why (code review 12-02: a failed run is said where Adam looks): { share, failed } (either null), { none:
 * true } with neither file, or { problem } when the share file cannot be used. A failure note that cannot be read counts as none: the next run for those figures writes it again.
 */
export function readShare(slate, root = dataDir(), kind = "") {
  const s = readChecked(sharePath(slate, root, kind), "file", (d) => checkShare(d, slate));
  if (s?.problem) return { problem: s.problem };
  const f = readChecked(failedPath(slate, root, kind), "failure note", (d) => checkFailed(d, slate));
  const failed = f?.failed ?? null;
  return !s && !failed ? { none: true } : { share: s?.share ?? null, failed };
}

/** What the public site carries: the fit without this machine's file list (seen) or the unread nights' reasons (failed; their count stays), or the problem alone. null with no fit. Pure. */
export function publicFit(read) {
  if (read?.none) return null;
  if (read?.problem) return { problem: read.problem };
  const { seen: _seen, failed: _failed, ...rest } = read.fit;
  return rest;
}

/**
 * The slate's fit file as the public site carries it (site-src/bake.mjs): publicFit, with the board's optimal-lineup share as this machine has it under `share` (its problem alone when
 * it could not be read; nothing with none), so the site's board reads the share the app's board reads. null with no fit. Pure but for the reads.
 */
export function bakedFit(slate, root = dataDir()) {
  const fit0 = publicFit(readFit(root));
  if (!fit0 || fit0.problem) return fit0;
  // his past (past.js), read here from the committed files as the app's board reads them, so the site reads the same table (server/ownership/board-own.js); a problem rides as itself
  // AB%'s share on our projection as the app's board reads it: solo_share / solo_share_failed
  const shareOf = (kind, at) => {
    const s = readShare(slate, root, kind);
    if (s.none) return {};
    if (s.problem) return { [at]: { problem: s.problem } };
    return {
      ...(s.share ? { [at]: s.share } : {}),
      ...(s.failed
        ? {
            [`${at}_failed`]: {
              format: SHARE_FORMAT,
              slate,
              key: s.failed.key,
              why: s.failed.why,
              retry: s.failed.retry,
              ...(s.failed.at ? { at: s.failed.at } : {}),
            },
          }
        : {}),
    };
  };
  // each man's last slate (question O-17) cut to the one entry this slate reads, so the site's copy stays small and reads what the app's board reads
  const solo = fit0.solo?.past_own ? { solo: { ...fit0.solo, past_own: pastOwnFor(fit0.solo.past_own, slate) } } : {};
  return { ...fit0, ...solo, past: readPast(slate, root), ...shareOf("solo", "solo_share") }; // AB%'s share alone: the old Comb% model's share on TwoGun's projection is gone (Adam 3:11 PM 12-05)
}

/** The contest-results files the fit has not seen as they are now (new, or changed since), sorted; sigs and seen as refit.js standingsSigs gives them. A file gone since the fit is no reason to refit. Pure. */
export const unseenFiles = (sigs, seen) =>
  Object.keys(sigs ?? {})
    .filter((k) => seen?.[k] !== sigs[k])
    .sort();
