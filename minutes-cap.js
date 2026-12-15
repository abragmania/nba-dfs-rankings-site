// A man's minutes cap, the one function and the one set of constants (Adam 11-17 and 12-15; R23). Both fits to 240 call it: the predictor's (predictor-core.js projectTeam, the return ramp's hand-out with
// it) and the board's (minutes-plan.js minutesPlan, minutes-rules.js fitTeam), so a starter is never let up to one figure in the first and cut back to another in the second.
// Pure, no imports: the page loads it. tests/one_rule_each.test.mjs, tests/minutes_rules.test.mjs.

/** Nobody above this many projected minutes unless his own starter mean is (Adam 11-17). */
export const MINUTES_CAP = 36;
/** A regulation game: the caps rise to it only when 240 cannot be reached under them. */
export const GAME_MAX = 48;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * His cap. The inputs, each null when it says nothing of him:
 *  starterMean: in the five, his own mean as a starter, counted by how many starts it rests on (predictor-few.js startsHeld); above 36 it is his cap.
 *  personal: in the five, his own minutes by game closeness in place of the 36 (close-minutes.js personalCap, never under 36: Adam 2:11-2:30 PM and 5:35 PM 12-10).
 *  restriction, limit: a news restriction and Adam's cap override. Nothing passes them, the raised caps included.
 *  raised: 240 could not be reached under the caps, so they rise to 48.
 * His own past minutes are no cap on a bench man: men go past their usual when teammates are out (Adam 2:24 PM 12-15), and a ceiling there sent an Out man's minutes to the five, against R22.
 */
export function capOf({
  starterMean = null,
  personal = null,
  restriction = null,
  limit = null,
  raised = false,
} = {}) {
  const role = Math.max(isNum(personal) ? personal : MINUTES_CAP, isNum(starterMean) ? starterMean : 0);
  return Math.min(
    raised ? Math.max(role, GAME_MAX) : role,
    isNum(restriction) ? restriction : Infinity,
    isNum(limit) ? limit : Infinity,
  );
}
