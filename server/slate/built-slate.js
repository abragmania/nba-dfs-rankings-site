// The slate as the board shows it, built from the saved files. Moved out of server/server.js unchanged (12-30), so the board check's own thread (board-check-worker.js) can build it without
// loading the server: loaded in a worker, server.js would take itself for the app and start a second one.
import { readSlate } from "./store.js?v=6b33e77a20ac";
import { fail } from "./http-helpers.js?v=6b33e77a20ac";
import { effectivePlayers, withOurs, marksFoot } from "./effective-players.js?v=6b33e77a20ac";
import { withUsualMinutes } from "../../site/shim/app-only.js?v=6b33e77a20ac";
import { withOurMinutes } from "./our-minutes.js?v=6b33e77a20ac";
import { withPullMoves } from "../../site/shim/pull-moves.js?v=6b33e77a20ac";
import { withRest } from "../../site/shim/back-to-back.js?v=6b33e77a20ac";
import { withQFacts } from "../../site/shim/q-facts.js?v=6b33e77a20ac";
import { withAbsence } from "../../site/shim/absence.js?v=6b33e77a20ac";
import { withBoxFreshness } from "../../site/shim/site-data.js?v=6b33e77a20ac";
import { withOurOwnership } from "../ownership/board-own.js?v=6b33e77a20ac";

/** The slate as the board shows it (before the season figures): our projections or TwoGun's, Adam's overrides on top, usual minutes, pull moves, rest, status and box freshness. Returns null after sending a 404 or 500. */
export function builtSlate(res, slate, opts) {
  const data = readSlate(slate);
  if (!data) {
    fail(res, 404, "NO_SLATE", "No such slate.");
    return null;
  }
  const ours = withOurs(slate, data, opts); // our projections, or TwoGun's, per the minutes setting
  const players = effectivePlayers(res, slate, ours); // the board shows the effective figures, each with its base
  if (!players) return null;
  const usual = withUsualMinutes(slate, { ...ours, players, marks: marksFoot(slate) }, { nowMs: opts.now() }); // each man's usual minutes, the console's figure; marks: each mode's thumbs and stars carried, unreadable or replaced, for the page foot (slate/mode-marks.js)
  const shown = withBoxFreshness(
    withAbsence(slate, withRest(slate, withPullMoves(slate, withOurMinutes(slate, usual), { nowMs: opts.now() })), {
      nowMs: opts.now(),
    }),
    { nowMs: opts.now() },
  ); /* TwoGun status-change times are never stamped (Adam 11-19) */ // who the newest pull moved against the one before it; absence: how many games each injured man has missed (server/boxes/absence.js); box_freshness: whether the stored box scores are behind the schedule
  const tagged = withQFacts(slate, shown, { nowMs: opts.now() }); // what a Questionable man's odds of playing are worked from, made at every answer so a new report edition moves them (slate/q-facts.js)
  return withOurOwnership(tagged, { refit: opts.ownershipRefit }); // AB-Own% as each man's Own %, TwoGun's beside it, and the foot line (Adam 9:58 AM 12-02, "Q17 ok"; the ownership the optimizer reads since Adam 2:23 PM 12-02, through effectivePlayers)
}
