// The minutes predictor's words (renamed from minutes-blend-words.js on 12-04, when the blend was deleted): what the predictor ran short of for a team (G62, the team's notes; minutes-plan.js) and the
// slate's summary for the board's foot (G64: notes at the foot, never the main view). Pure strings; the page loads this file too.
import { isNum } from "./figures.js";

const TEAM = 240;
/** What the board's minutes are since 12-04 (minutes-plan.js): the predictor's figure with the five rules; the scoreboard stamps it on each night it grades (board_members). */
export const BOARD_MEMBERS = Object.freeze(["predictor", "rules"]);
const LACK_PREDICTOR = "no box-score games for the predictor";
const listWords = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const menWord = (n) => `${n} m${n === 1 ? "an" : "en"}`;
const has = (n) => (n === 1 ? "has" : "have");
/** What the predictor ran short of, as the team's notes (G62). gaps: predictorInput's gaps with the run's pos_missing and cap_raised. Pure. */
export function gapNotes(gaps) {
  const g = gaps ?? {},
    out = [];
  if (g.set_aside?.count)
    out.push(
      `${g.set_aside.count} box score${g.set_aside.count === 1 ? " was" : "s were"} set aside for the predictor (first: ${g.set_aside.first})`,
    );
  if (g.pos_problem) out.push(`for the predictor, ${g.pos_problem}`);
  // the men no position source and no chart place, by name (predictor-inputs.js pos_none; never DraftKings' position, Adam 2:49-2:58 PM 11-17); an input made before 12-09 has only the count
  if (g.pos_none?.length)
    out.push(
      `the predictor has no position for ${listWords(g.pos_none)} (no position source or depth chart places ${g.pos_none.length === 1 ? "him" : "them"}; never taken from DraftKings), so an Out man's minutes reach ${g.pos_none.length === 1 ? "him" : "them"} by role only`,
    );
  else if (g.pos_missing > 0)
    out.push(
      `the predictor has no listed position for ${menWord(g.pos_missing)}, so an Out man's minutes reach them by role only`,
    );
  if (isNum(g.cap_raised))
    out.push(
      `the predictor's own ceilings could not hold ${TEAM} for this team, so its caps were raised to ${g.cap_raised}`,
    );
  if (g.off_healthy?.length)
    out.push(
      `${menWord(g.off_healthy.length)} off TwoGun's board whom no feed of ours has Out ${g.off_healthy.length === 1 ? "is" : "are"} counted as playing by the predictor${g.off_rule ? " (a lineup page of ours has him in its five, or he played lately in our box scores)" : ""}: ${g.off_healthy.join(", ")}`,
    );
  // the rule from our box scores (server/minutes/off-board.js, the lead's brief 11-25): the men it counts as not playing, each with why (G62)
  if (g.off_sitting?.length)
    out.push(
      `${menWord(g.off_sitting.length)} off TwoGun's board whom no feed of ours has Out ${g.off_sitting.length === 1 ? "is" : "are"} counted as not playing by the predictor, from our box scores (a man plays when he played ${g.off_rule ?? "in the team's recent games"}): ${g.off_sitting.join(", ")}`,
    );
  if (g.off_list_problem)
    out.push(
      `the men off TwoGun's board could not be read (${g.off_list_problem}), so the predictor counts none of them`,
    );
  if (g.past_problem) out.push(g.past_problem); // R25's last season (predictor-inputs.js pastSeason)
  // the depth-chart prior and the lock five (Adam 10:06 AM 11-25)
  if (g.chart_problem)
    out.push(`the predictor has no depth chart for this team (${g.chart_problem}), so its lean from the chart is off`);
  if (g.chart_no_id?.length)
    out.push(
      `${menWord(g.chart_no_id.length)} on the depth chart ${has(g.chart_no_id.length)} no box-score id, so the predictor's lean from the chart cannot reach ${g.chart_no_id.length === 1 ? "him" : "them"}: ${g.chart_no_id.join(", ")}`,
    );
  for (const u of g.unrotated ?? [])
    out.push(
      `no rotation man could take ${u}'s minutes; they were split as his coach has split them, deep bench included`,
    ); // R22's degrade (G62; predictor-core.js rotationOnly)
  // the five's cut's edge (Q76, Adam 12:18 PM 12-07; issue M-5, Adam 8:58 AM 12-09; predictor-core.js starterOutShare): with no healthy bench man in the rotation the five keep their whole share of the Out minutes, said (G62)
  if (g.five_kept)
    out.push(
      "no healthy bench man in the rotation could take the part of the Out minutes the five give up (M-5), so the five kept their whole share",
    );
  if (g.chart_moved?.length)
    out.push(
      `the predictor's figure for ${listWords(g.chart_moved)} lean${g.chart_moved.length === 1 ? "s" : ""} lower: the depth chart has ${g.chart_moved.length === 1 ? "him" : "them"} out of the rotation`,
    );
  // the role input (server/board/predictor-role.js; Adam's yes to Q20, 11:54 AM 12-02; code review of 12-02, items 1 and 5): off for a learning that stopped, a table with nothing
  // learned yet, teams whose games it could not read, and the men it moved (G62); a table learned whole is said once, in the foot
  if (g.roles_problem)
    out.push(
      `the predictor's role input is off (${g.roles_problem}), so its figures do not learn from tonight's roles`,
    );
  if (g.role_table && !g.role_table.groups)
    out.push(
      "the predictor's role input has learned nothing yet (no role group in the season's games before tonight), so it moves nobody",
    );
  if (g.role_table?.failed?.length)
    out.push(
      `the predictor's role input could not learn from ${g.role_table.failed.length} team${g.role_table.failed.length === 1 ? "'s" : "s'"} games (${g.role_table.failed.join(", ")}), so its table comes from the other ${g.role_table.teams} team${g.role_table.teams === 1 ? "" : "s"}`,
    );
  if (g.role_moved?.length)
    out.push(
      `the predictor's role input moved ${listWords(g.role_moved)}: what men in ${g.role_moved.length === 1 ? "his" : "their"} role tonight played against the predictor here (each why line says his role and by how much)`,
    );
  if (g.five === "not the confirmed five")
    out.push(
      "the predictor ran on tonight's starters, which are not the lineup pages' confirmed five (a Starter mark or our engine's call)",
    );
  return out.map((n) => `Minutes predictor: ${n}`);
}

/**
 * The slate's minutes summary in one object for the board's foot (G62, G64): { members, teams, predictor_missing: [{ team, why }], lacking: { predictor: count }, predictor_gaps } from each team's
 * view.blend (minutes-plan.js; [[team, blend or null]]); null when no team has one. The old blend's other members, its moved and none counts and its ignored models went 12-04 (Adam 2:42 PM 12-04). Pure.
 */
export function blendSummary(teamBlends) {
  const on = teamBlends.filter(([, b]) => b && Array.isArray(b.members));
  if (!on.length) return null;
  const lacking = {
    predictor: on.reduce((s, [, b]) => s + (b.predictor_missing ? 0 : (b.lacking?.predictor?.length ?? 0)), 0),
  };
  const ran = on.filter(([, b]) => !b.predictor_missing && b.predictor_gaps),
    g = (f) => ran.map(([t, b]) => [t, b.predictor_gaps[f]]);
  const predictor_gaps = {
    set_aside: Math.max(0, ...g("set_aside").map(([, v]) => v?.count ?? 0)),
    pos_problem: g("pos_problem").find(([, v]) => v)?.[1] ?? null,
    pos_missing: g("pos_missing").reduce((s, [, v]) => s + (v ?? 0), 0),
    cap_raised: g("cap_raised")
      .filter(([, v]) => isNum(v))
      .map(([t]) => t),
    off_healthy: g("off_healthy").reduce((s, [, v]) => s + (v?.length ?? 0), 0),
    off_list_problem: g("off_list_problem").find(([, v]) => v)?.[1] ?? null,
    off_sitting: g("off_sitting").reduce((s, [, v]) => s + (v?.length ?? 0), 0), // the rule from our box scores (off-board.js)
    // the lock five and the depth-chart prior (11-25): how many teams ran on a confirmed five (of those whose input says), and the teams with no chart
    five_said: g("five").filter(([, v]) => v).length,
    five_confirmed: g("five").filter(([, v]) => v === "confirmed").length,
    chart_missing: g("chart_problem")
      .filter(([, v]) => v)
      .map(([t]) => t),
    chart_moved: g("chart_moved").reduce((s, [, v]) => s + (v?.length ?? 0), 0),
    chart_no_id: g("chart_no_id").reduce((s, [, v]) => s + (v?.length ?? 0), 0), // code review 11-25, item 3
    // the role input (code review of 12-02, item 1): its problem (one for the slate), its league table (one for the slate), the men it moved, each only when any
    ...(g("roles_problem").some(([, v]) => v) ? { roles_problem: g("roles_problem").find(([, v]) => v)[1] } : {}),
    ...(g("role_table").some(([, v]) => v) ? { role_table: g("role_table").find(([, v]) => v)[1] } : {}),
    ...(g("role_moved").some(([, v]) => v?.length)
      ? { role_moved: g("role_moved").reduce((s, [, v]) => s + (v?.length ?? 0), 0) }
      : {}),
  };
  return {
    members: on[0][1].members,
    teams: on.length,
    predictor_missing: on
      .filter(([, b]) => b.predictor_missing)
      .map(([team, b]) => ({ team, why: b.predictor_missing })),
    lacking,
    predictor_gaps,
  };
}

/** The role input's league table in the foot's words (code review of 12-02, item 1): what it learned from, or that it has learned nothing yet, and the teams it could not read. Pure. */
function roleTableWords(t) {
  const failed = t.failed?.length
    ? `; it could not learn from ${t.failed.length} team${t.failed.length === 1 ? "'s" : "s'"} games (${t.failed.join(", ")})`
    : "";
  if (!t.groups) return `the predictor's role input has learned nothing yet, so it moves nobody${failed}`;
  return `the predictor's role input learned from ${t.men.toLocaleString("en-US")} man-games of ${t.teams} team${t.teams === 1 ? "" : "s"} in ${t.groups} role group${t.groups === 1 ? "" : "s"}${failed}`;
}

/** The foot's words for the summary: what the minutes are, then who lacks a model, what the predictor ran short of and how many men a rule moved (the teams' notes name the men); "" with none. Pure. */
export function blendFootText(s) {
  if (!s) return "";
  const pg = s.predictor_gaps ?? {};
  const gaps = [
    ...(s.predictor_missing.length
      ? [
          `the predictor could not run for ${s.predictor_missing.map((p) => p.team).join(", ")}, so those teams' men take their depth chart's usual where it has one`,
        ]
      : []),
    ...(s.lacking.predictor > 0
      ? [
          `${menWord(s.lacking.predictor)} ${has(s.lacking.predictor)} ${LACK_PREDICTOR}, so the predictor's own figure stands for ${s.lacking.predictor === 1 ? "him" : "them"} (a starter's level in the five; each team's notes name them)`,
        ]
      : []),
    ...(pg.set_aside > 0
      ? [`${pg.set_aside} box score${pg.set_aside === 1 ? " was" : "s were"} set aside for the predictor`]
      : []),
    ...(pg.pos_problem ? [`for the predictor, ${pg.pos_problem}`] : []),
    ...(pg.pos_missing > 0 ? [`the predictor has no listed position for ${menWord(pg.pos_missing)}`] : []),
    ...(pg.cap_raised?.length ? [`the predictor raised its caps for ${pg.cap_raised.join(", ")}`] : []),
    ...(pg.off_healthy > 0
      ? [
          `${menWord(pg.off_healthy)} off TwoGun's board ${pg.off_healthy === 1 ? "is" : "are"} counted as playing by the predictor`,
        ]
      : []),
    ...(pg.off_list_problem ? [`the men off TwoGun's board could not be read for the predictor`] : []),
    ...(pg.off_sitting > 0
      ? [
          `${menWord(pg.off_sitting)} off TwoGun's board ${pg.off_sitting === 1 ? "is" : "are"} counted as not playing by the predictor: too few recent games in our box scores (each team's notes name them)`,
        ]
      : []),
    ...(pg.five_said > 0
      ? [
          `the predictor ran on the lineup pages' confirmed five for ${pg.five_confirmed} of ${pg.five_said} teams, the rest on our engine's five`,
        ]
      : []),
    ...(pg.chart_missing?.length ? [`the predictor has no depth chart for ${pg.chart_missing.join(", ")}`] : []),
    ...(pg.chart_moved > 0
      ? [
          `the depth chart lowered the predictor's figure for ${menWord(pg.chart_moved)} out of the rotation (each team's notes name them)`,
        ]
      : []),
    ...(pg.roles_problem ? [`the predictor's role input is off (${pg.roles_problem})`] : []),
    ...(pg.role_table ? [roleTableWords(pg.role_table)] : []),
    ...(pg.role_moved > 0
      ? [`the predictor's role input moved ${menWord(pg.role_moved)} (each team's notes name them)`]
      : []),
    ...(pg.chart_no_id > 0
      ? [
          `${menWord(pg.chart_no_id)} on the depth charts ${has(pg.chart_no_id)} no box-score id, so the predictor's lean from the chart cannot reach ${pg.chart_no_id === 1 ? "him" : "them"}`,
        ]
      : []),
  ];
  return `Our minutes: the predictor's figure, an Out man's minutes split the way his coach has split them, fitted to ${TEAM}${gaps.length ? `; ${gaps.join("; ")}` : ""}`; // R22 (Adam 11:26 AM 12-04)
}
