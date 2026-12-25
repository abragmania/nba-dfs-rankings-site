// Which of AB%'s two models is fitted (Adam 12-18), by the NBADFS_OWN_INPUTS setting:
//   "today": the inputs in use 12-08 to 12-18, salary among them.
//   "rising" (the default since Adam's go, 3:51 PM 12-18, question O-11): no salary input (value, points per $1K, already holds it), his recent games read against his own average
//     in place of tonight's projection, and the fit held to one condition: raising a man's projection with everything
//     else equal never lowers his AB% (rises.js). Since Adam's 10:49 AM 12-23 (question O-17) it also reads his last slate's real ownership against what AB% said then, and
//     whether he boomed there as chalk (past-own.js).
// The setting is read where the fit is made (tools/ownership_fit.mjs) and the fit names its own inputs, so the board and
// the public site read whichever model the fit carries; the app fits again when the setting and the saved fit differ
// (board-own.js). Pure.

/** The "today" model's inputs the rising model does not read: { input: why }. */
export const LEFT_OUT = Object.freeze({
  salary: "salary itself",
  sal_h4: "a bend in salary",
  sal_h6: "a bend in salary",
  sal_h8: "a bend in salary",
  sal_h10: "a bend in salary",
  punt_value: "value counted again only under $4.5K: salary picks whom it is for",
  star_x_punt: "salary above $8K times the night's punts",
  avg_vs_proj:
    "his average less tonight's projection: more projection lowers it, and star_avg with proj already say it",
  recent_last: "measured against tonight's projection; last_vs_avg reads the same game against his own average",
  recent_3: "measured against tonight's projection; last3_vs_avg reads the same games against his own average",
  inj_gain: "tonight's projection less his last five games; last5_vs_avg reads those games against his own average",
});

export const INPUTS_DEFAULT = "rising";
const WORDS = Object.freeze(["today", "rising"]);
/** Which model AB% is fitted on, from the environment: { inputs, problems } (another word keeps the default, named). */
export function inputsSetting(env = process.env) {
  const v = env?.NBADFS_OWN_INPUTS;
  if (v === undefined || v === "") return { inputs: INPUTS_DEFAULT, problems: [] };
  if (WORDS.includes(v)) return { inputs: v, problems: [] };
  const why = `NBADFS_OWN_INPUTS is "${String(v).slice(0, 20)}", not ${WORDS.join(" or ")}, so AB% is fitted on the ${INPUTS_DEFAULT} inputs`;
  return { inputs: INPUTS_DEFAULT, problems: [why] };
}
