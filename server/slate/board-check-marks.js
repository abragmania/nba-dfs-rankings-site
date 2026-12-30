// The Console's team figure for the board self-check's team_240 (board-check.js; Adam 10:16 AM 12-04): a team whose shown minutes are off 240 only by his own typed minutes, role marks, Out marks and
// scenario sends is not an alert. This is the same figure the Console's Team total box shows as "Without your marks" (console-depth.js teamBody: calc(T, { ...S, pins: {} }, T.tonight).totals.min), worked
// out here from the same model (buildInputs + buildModel over the slate's saved scenarios); one copy of the maths, console-model.js calc. It is built only when a team is off 240, never on a clean read.
// The usage table is not needed for minutes, so it is passed as not loaded (the table is async; the check is not).
// In the app the inputs come from the server's one keeper (whatif-temp.js keptInputs, under USAGE_MINUTES_ONLY): reading them was about 1 s of every board load with a team off 240, and they are
// read again as soon as any file they were made from changes; the scenarios file is read here on every check, so his latest marks always count.
import { throwIfCodeFault } from "../lib/bad-input.js?v=1e7ce2e426d5";
import { readScenarios } from "./scenarios.js?v=1e7ce2e426d5";
import { readSlate } from "./store.js?v=1e7ce2e426d5";
import { buildInputs } from "../../site/shim/app-only.js?v=1e7ce2e426d5";
import { USAGE_MINUTES_ONLY } from "./whatif-temp.js?v=1e7ce2e426d5";
import { buildModel, calc } from "../../console-model.js?v=1e7ce2e426d5";
import { keyOf, teamFor } from "../../console-engine.js?v=1e7ce2e426d5";
import { tierScenario, tierUse } from "../../console-tier.js?v=1e7ce2e426d5";
import { offFit } from "../../minutes-blend.js?v=1e7ce2e426d5";

/** What the men of the run without his marks stand off the team's fit to 240 (minutes-blend.js offFit: the starters at their own highs, then the second model's half): that run's own, as his marks can put other men in the five on
 *  show. The same calculation calc's minutes come from (console-ours.js oursFor), asked for its plan. 0 for a team our minutes cannot be worked for. Pure. */
function roseOf(T, S) {
  const team = { ...teamFor(T, S), scenario_key: keyOf(T.tonight) };
  if (!tierUse(team).ok) return 0;
  const { plan } = tierScenario(team, new Set(T.tonight), {}, {}, false, null, { full: true });
  return [...plan.byId.values()].map((e) => offFit(e.moves)).reduce((sum, o) => sum + o.rose + o.half, 0);
}

/** Returns marksOf(team) for checkBoard: { without (the Console's total without his marks), rose (what that run's own men stand off the fit to 240, part of it: roseOf) }, or { problem } saying why it could not be worked out (G62). Reads once, on the first team asked.
 *  inp: the minutes engine's full read of this slate at nowMs a caller already made, used in place of a second one; null reads here. inputsOf: buildInputs, or the app's kept
 *  inputs (keptInputs), called as buildInputs is. On the public site buildInputs is the baked inputs with the visitor's own typed minutes, In and role marks laid on (site-src/shim/app-only.js),
 *  and this runs in the browser (site-src/shim/site-data.js). */
export function consoleMarksOf(slate, nowMs, { inp = null, inputsOf = buildInputs } = {}) {
  let model = null,
    problem = null,
    tried = false;
  const load = () => {
    tried = true;
    try {
      const slateData = readSlate(slate);
      if (!slateData) {
        problem = `${slate} has no slate file`;
        return;
      }
      const file = readScenarios(slate),
        inputs = inputsOf(slate, slateData, { usage: USAGE_MINUTES_ONLY, nowMs, inp });
      model = buildModel(inputs, file.teams, file.applied?.keys);
    } catch (e) {
      throwIfCodeFault(e);
      problem = `the Console's model could not be built (${e.message})`;
    }
  };
  return (team) => {
    if (!tried) load();
    if (!model) return { problem };
    const T = model.TEAMS[team],
      S = model.ST[team];
    if (!T || !S) return { problem: `${team} is not on the Console` };
    try {
      const bare = { ...S, pins: {} },
        without = calc(T, bare, T.tonight).totals?.min;
      return Number.isFinite(without)
        ? { without, rose: roseOf(T, bare) }
        : { problem: "the Console has no minutes total for the team" };
    } catch (e) {
      throwIfCodeFault(e);
      return { problem: `the Console's total could not be worked out (${e.message})` };
    }
  };
}
