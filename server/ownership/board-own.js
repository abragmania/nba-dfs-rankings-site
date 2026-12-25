// The board's ownership (Adam 9:58 AM 12-02, "Q17 ok"; Comb% the main ownership since Adam 2:23 PM 12-02). Each build of the slate's players (server/slate/effective-players.js, which
// the board, the optimizer, late swap and the console all read) reads the saved fit (fit-file.js), lays AB% on every man (solo-live.js: our model alone, nothing of TwoGun's) as
// solo_own and solo_own_note, then Comb% (live.js combOwn; Adam 3:11 PM 12-05: the plain average of AB% and TG% per man) as our_own with its hover our_own_note, and proj_own
// becomes Comb% (his typed number still wins; never TwoGun's alone), TwoGun's own kept as tg_own (the TG% column). The board's build (server/server.js builtSlate) adds the foot
// lines as own_model { line, warn, state, solo_line, solo_warn, solo_state }. The public site runs these same steps on the fit baked with the slate, so both show one number. refit
// (the app only, server/ownership/refit.js) starts a fit in the background when a contest-results file has landed that the fit has not seen or the saved fit was made for other
// inputs, and works out AB%'s optimal-lineup share in the background when the saved one is not for this board's figures (the lead 12-02: never block a board build on it).
import { readFit, readShare, shareRetryDue } from "./fit-file.js?v=05ee5b6cc8c2";
import { combOwn, combFoot, refitWords, pickShare, asMainOwn, NEEDS_PAST, AB_ALONE_WORDS } from "./live.js?v=05ee5b6cc8c2";
import { readPast, checkPast } from "./past.js?v=05ee5b6cc8c2";
import { applySolo, soloFoot, soloPool } from "./solo-live.js?v=05ee5b6cc8c2";
import { soloModelOf } from "./model-core.js?v=05ee5b6cc8c2";
import { inputsSetting } from "./inputs.js?v=05ee5b6cc8c2";
import { guardSettings, guardsDiffer } from "./guards.js?v=05ee5b6cc8c2";
import { error } from "../../site/shim/log.js?v=05ee5b6cc8c2";
import { throwIfCodeFault } from "../lib/bad-input.js?v=05ee5b6cc8c2"; // the share read names a file it cannot use; a fault in our code is thrown, never a share not read

/** A board's saved share for a pool: { share (pickShare's), want (the run to start, or null) }. kind "solo": AB%'s, on our projection. */
function shareFor(slate, pool, kind) {
  try {
    const share = pickShare(readShare(slate, undefined, kind), pool);
    // a run that failed for these figures is not run again (its note stands), unless it was a time limit, a stopped thread or a failed save and the note is 10 minutes old (round 2)
    const want =
      share.state !== "fresh" && (share.state !== "failed" || shareRetryDue(share.note, Date.now())) && pool.men.length
        ? { slate, key: pool.key, men: pool.men, kind }
        : null;
    return { share, want };
  } catch (e) {
    throwIfCodeFault(e);
    error("the optimal-lineup share could not be read", { slate, kind, message: e.message });
    return {
      share: {
        state: "problem",
        byId: null,
        why: `the optimal-lineup share could not be read (${e.message.slice(0, 120)})`,
      },
      want: null,
    };
  }
}

/** His past (past.js; the lead 12-03): the public site's baked table rides in its fit (fit-file.js bakedFit), else it is read here from the committed box scores and slates. */
function pastOf(fit, slate) {
  if (!NEEDS_PAST || !fit) return null;
  try {
    const c = fit.past?.slate === slate ? checkPast(fit.past, slate) : null;
    return c ? (c.past ?? { problem: c.problem }) : readPast(slate);
  } catch (e) {
    error("the ownership model's past inputs could not be read", { slate, message: e.message });
    return { problem: `his past could not be read (${e.message.slice(0, 120)})` };
  }
}

/**
 * Whether AB%'s saved fit predates its ESPN-only game lines (question O-16, Adam 5:14 PM 12-22): a fit with no ESPN game count was trained with TwoGun's line on past nights, so it
 * starts the refit by itself; the board reads it as it is until the new one lands. solo: the fit's solo part (null: no fit, nothing to refit for this). Pure.
 */
export const linesStale = (solo) => Boolean(solo) && !Number.isInteger(solo.game_lines?.espn_games);

/** Our ownership for these players: { read, fit, state (the refit's), solo (solo-live.js applySolo's), comb (live.js combOwn's), sf (AB%'s foot) }. refit as withOurOwnership takes it. */
function ownershipOf(players, games, slate, refit) {
  const read = readFit(),
    fit = read.fit ?? null;
  let soloShare = null,
    want = null;
  if (fit?.solo?.features.includes("opt_share"))
    ({ share: soloShare, want } = shareFor(slate, soloPool(players), "solo"));
  const past = pastOf(fit, slate);
  let state = null;
  const guards = guardSettings(),
    set = inputsSetting();
  if (refit) {
    // stale (G62, the lead 3:08 PM 12-05): a saved fit made for other inputs than the code's starts the refit now, never waiting for new contest results; also a fit whose guards
    // (question O-7, guards.js) differ from the settings: the board reads the saved fit as it is until the new one lands
    const guardStale = Boolean(fit?.solo) && guardsDiffer(fit.solo, guards);
    // likewise a fit on the other model's inputs than NBADFS_OWN_INPUTS asks for (inputs.js)
    const inputsStale = Boolean(fit?.solo) && soloModelOf(fit.solo.features) !== set.inputs;
    try {
      state = refit(fit, {
        share: want,
        stale: Boolean(read.stale || fit?.solo_stale || guardStale || inputsStale || linesStale(fit?.solo)),
      });
    } catch (e) {
      state = { failed: `it could not be started (${e.message.slice(0, 120)})` };
      error("the ownership refit could not be started", { message: e.message });
    }
  }
  let solo;
  try {
    solo = applySolo(players, games, fit?.solo ?? null, {
      share: soloShare,
      past,
      spend: fit?.spend?.mean ?? null,
      slate,
    });
  } catch (e) {
    error("AB% could not be worked out", { slate, message: e.message });
    solo = { state: "error", byId: new Map(), why: e.message.slice(0, 160) };
  }
  // AB%'s blank reason: its own part's problem, or the whole fit's, with the refit for new inputs said after it (G62, the lead 3:08 PM 12-05)
  const soloWhy = fit?.solo_problem ?? read.problem ?? null,
    stale = Boolean(read.stale || fit?.solo_stale);
  // a fit on the inputs before the newest change (fit-file.js checkSolo, model-core.js SOLO_OLD) is read as it is, said, while the refit runs: AB% is never blank for a change of inputs
  const oldNote =
    fit?.solo && fit.solo_stale
      ? `read from the saved fit made on the earlier inputs until the refit lands${refitWords(state)}`
      : null;
  const sf = soloFoot(
    solo,
    fit?.solo ?? null,
    soloWhy ? `${soloWhy}${stale ? refitWords(state) : ""}` : null,
    [...guards.problems, ...set.problems],
    oldNote,
  );
  const abWhy = solo.state === "ok" ? null : sf.line.replace(/^AB%: (blank(?: tonight)?: )?/, "");
  return { read, fit, state, solo, sf, comb: combOwn(players, solo, abWhy) };
}

/** Each man with our_own and our_own_note (Comb%), solo_own and solo_own_note (AB%), and Comb% as his ownership (live.js asMainOwn). */
const laidOn = (players, comb, solo, soloBlank) =>
  players.map((p) => {
    const o = comb.byId.get(String(p.dk_id)),
      s = solo?.byId?.get(String(p.dk_id));
    // comb_basis ("ab": our AB% alone because TwoGun's ownership is not in yet; "avg": the plain average) rides on each row so a record made from the rows can tell the nights apart; never drawn per row
    return asMainOwn(
      {
        ...p,
        comb_basis: comb.basis,
        our_own: o?.own ?? null,
        our_own_note: o?.note ?? "no Comb% for him",
        solo_own: s?.own ?? null,
        solo_own_note: s?.note ?? soloBlank,
      },
      o?.own,
    );
  });
const soloBlankOf = (solo, sf) =>
  solo?.state === "ok" ? "no AB% for him" : `AB% is blank: ${sf.line.replace(/^AB%: (blank(?: tonight)?: )?/, "")}`;

/**
 * The players with Comb% as their ownership, for every reader of the slate's players (server/slate/effective-players.js). No refit, no foot: the board's build adds those. The list
 * carries ownModel (not a field of any man, so never sent): { state, share_state, line, comb, men }, the read it was made on, for a build's answer and foot (ownBuildNote).
 */
export function withMainOwnership(players, games, slate) {
  if (!Array.isArray(players)) return players;
  const { solo, sf, comb } = ownershipOf(players, games, slate, null),
    foot = combFoot(comb);
  const out = laidOn(players, comb, solo, soloBlankOf(solo, sf));
  Object.defineProperty(out, "ownModel", {
    value: {
      state: comb.comb ? "ok" : "blank",
      comb_basis: comb.basis,
      share_state: solo.share_state ?? null,
      share_used: solo.share_used ?? null,
      line: foot.line,
      comb: comb.comb,
      men: comb.men,
    },
    enumerable: false,
  });
  return out;
}

/**
 * A build's own words on the ownership it was built on (code review 12-02), or null when Comb% held a figure for every man: Comb% blank for the build, or blank for some men (their
 * ownership read as unknown, never TwoGun's alone; Adam 3:11 PM 12-05), or AB% without its optimal-lineup share for these figures. own: withMainOwnership's ownModel. Pure.
 */
export function ownBuildNote(own) {
  if (!own) return null;
  if (own.state !== "ok")
    return `These lineups were built with no Comb% (only your typed numbers count as ownership): ${own.line.replace(/^Comb%: [^;]*;? ?/, "") || "it was blank for this build"}.`;
  const aloneNote =
    own.comb_basis === "ab"
      ? "These lineups were built on our own ownership only: Comb% was our AB% alone, because TwoGun's ownership was not in yet."
      : null;
  if (own.share_state && own.share_state !== "fresh")
    return `${aloneNote ? `${aloneNote} ` : ""}These lineups were built on Comb% with AB% ${own.share_used ? "on the optimal-lineup share from this board's earlier figures" : "without the optimal-lineup share"} (${{ failed: "its run failed for these figures", problem: "its saved file could not be read", stale: "it was not yet worked out for these figures" }[own.share_state] ?? "it was not yet worked out for these figures"}).`;
  return aloneNote;
}

/** slateData with Comb% and AB% on each player, Comb% as each one's ownership, and own_model on the slate. refit(fit, { share, stale }) -> { running } | { failed } | null, or null (the tests and the site). */
export function withOurOwnership(slateData, { refit = null } = {}) {
  if (!Array.isArray(slateData?.players)) return slateData;
  const { state, solo, sf, comb } = ownershipOf(slateData.players, slateData.games, slateData.slate, refit),
    foot = combFoot(comb, state);
  const players = laidOn(slateData.players, comb, solo, soloBlankOf(solo, sf));
  return {
    ...slateData,
    players,
    own_model: {
      line: foot.line,
      warn: foot.warn,
      state: comb.comb ? "ok" : "blank",
      comb_basis: comb.basis,
      ...(comb.basis === "ab" ? { comb_words: AB_ALONE_WORDS } : {}),
      solo_line: sf.line,
      solo_warn: sf.warn,
      solo_state: solo.state,
    },
  };
}
