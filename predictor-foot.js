// The minutes predictor's words (renamed from minutes-blend-words.js on 12-04, when the blend was deleted): what the predictor ran short of for a team (G62, the team's notes; minutes-plan.js) and the
// slate's summary for the board's foot (G64: notes at the foot, never the main view). Pure strings; the page loads this file too.

const TEAM = 240;
/** What the board's minutes are since 12-04 (minutes-plan.js): the predictor's figure with the five rules; the scoreboard stamps it on each night it grades (board_members). */
export const BOARD_MEMBERS = Object.freeze(["predictor", "rules"]);
const LACK_PREDICTOR = "no box-score games for the predictor";
const listWords = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const menWord = (n) => `${n} m${n === 1 ? "an" : "en"}`;
const has = (n) => (n === 1 ? "has" : "have");
/** What the predictor ran short of, as the team's notes (G62). gaps: predictorInput's gaps with the run's pos_missing. Pure. */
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
      `the predictor has no position for ${listWords(g.pos_none)} (no position source or depth chart places ${g.pos_none.length === 1 ? "him" : "them"}; never taken from DraftKings), so every spot is alike to ${g.pos_none.length === 1 ? "him" : "them"}`,
    );
  else if (g.pos_missing > 0)
    out.push(`the predictor has no listed position for ${menWord(g.pos_missing)}, so every spot is alike to them`);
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
  // the comeback bar's last season (return-ramp.js comebackBar; Adam 8:50 AM 12-24, question M-109): a file that could not be read, and the men held to the bar only for want of data
  if (g.past_problem) out.push(`for the comeback ramp, ${g.past_problem}`);
  if (g.ramp_no_data?.length)
    out.push(
      `${listWords(g.ramp_no_data)} ${g.ramp_no_data.length === 1 ? "is" : "are"} back from injury with under 3 games of ${g.ramp_no_data.length === 1 ? "his" : "their"} own this season and no last season to judge by, so ${g.ramp_no_data.length === 1 ? "he gets" : "they get"} no comeback ramp or shield (only a man who plays 15+ minutes does)`,
    );
  // what the predictor reads of the slate's depth file (Adam 10:06 AM 11-25): the men Adam himself put out of the rotation, and each starter's backup
  if (g.chart_problem)
    out.push(
      `the predictor has no depth chart for this team (${g.chart_problem}), so a man you put out of the rotation there may be in it here`,
    );
  if (g.chart_no_id?.length)
    out.push(
      `${menWord(g.chart_no_id.length)} you put out of the rotation ${has(g.chart_no_id.length)} no box-score id, so the predictor cannot keep ${g.chart_no_id.length === 1 ? "him" : "them"} out: ${g.chart_no_id.join(", ")}`,
    );
  if (g.five === "not the confirmed five")
    out.push(
      "the predictor ran on tonight's starters, which are not the lineup pages' confirmed five (a Starter mark or our engine's call)",
    );
  return out.map((n) => `Minutes predictor: ${n}`);
}

/**
 * The slate's minutes summary in one object for the board's foot (G62, G64): { members, teams, predictor_missing: [{ team, why }], lacking: { predictor: count, second: [{ team, name, why }], the men whose minutes are the main model's alone }, predictor_gaps, second_used (how many teams' minutes are half the second model's), second_missing: [{ team, why }] } from each team's
 * view.blend (minutes-plan.js; [[team, blend or null]]); null when no team has one. The old blend's other members, its moved and none counts and its ignored models went 12-04 (Adam 2:42 PM 12-04). Pure.
 */
export function blendSummary(teamBlends) {
  const on = teamBlends.filter(([, b]) => b && Array.isArray(b.members));
  if (!on.length) return null;
  const lacking = {
    predictor: on.reduce((s, [, b]) => s + (b.predictor_missing ? 0 : (b.lacking?.predictor?.length ?? 0)), 0),
    second: on.flatMap(([team, b]) => (b.lacking?.second ?? []).map((m) => ({ team, ...m }))),
  };
  const ran = on.filter(([, b]) => !b.predictor_missing && b.predictor_gaps),
    g = (f) => ran.map(([t, b]) => [t, b.predictor_gaps[f]]);
  const predictor_gaps = {
    set_aside: Math.max(0, ...g("set_aside").map(([, v]) => v?.count ?? 0)),
    pos_problem: g("pos_problem").find(([, v]) => v)?.[1] ?? null,
    pos_missing: g("pos_missing").reduce((s, [, v]) => s + (v ?? 0), 0),
    off_healthy: g("off_healthy").reduce((s, [, v]) => s + (v?.length ?? 0), 0),
    off_list_problem: g("off_list_problem").find(([, v]) => v)?.[1] ?? null,
    past_problem: g("past_problem").find(([, v]) => v)?.[1] ?? null, // last season's minutes file, for the comeback bar (M-109)
    ramp_no_data: g("ramp_no_data").reduce((s, [, v]) => s + (v?.length ?? 0), 0),
    off_sitting: g("off_sitting").reduce((s, [, v]) => s + (v?.length ?? 0), 0), // the rule from our box scores (off-board.js)
    // the lock five and the depth-chart prior (11-25): how many teams ran on a confirmed five (of those whose input says), and the teams with no chart
    five_said: g("five").filter(([, v]) => v).length,
    five_confirmed: g("five").filter(([, v]) => v === "confirmed").length,
    chart_missing: g("chart_problem")
      .filter(([, v]) => v)
      .map(([t]) => t),
    chart_no_id: g("chart_no_id").reduce((s, [, v]) => s + (v?.length ?? 0), 0), // code review 11-25, item 3
  };
  return {
    members: on[0][1].members,
    teams: on.length,
    predictor_missing: on
      .filter(([, b]) => b.predictor_missing)
      .map(([team, b]) => ({ team, why: b.predictor_missing })),
    lacking,
    predictor_gaps,
    second_used: on.filter(([, b]) => b.second_used).length,
    second_missing: on.filter(([, b]) => b.second_missing).map(([team, b]) => ({ team, why: b.second_missing })),
  };
}

/** The teams whose minutes are the main model's alone because the second model could not be used, one line for each reason; [] with none. Pure. */
function secondWords({ second_missing: none = [], teams }) {
  return [...new Set(none.map((n) => n.why))].map((why) => {
    const of = none.filter((n) => n.why === why).map((n) => n.team);
    return of.length === teams
      ? `the second model could not be used (${why}), so every man's minutes are our main model's alone`
      : `the second model could not be used for ${of.join(", ")} (${why}), so those teams' minutes are our main model's alone`;
  });
}

/** The men the second model has no figure for, by name with the reason, on the teams it is used for; [] with none (and for a summary published before they were kept). Pure. */
function aloneWords(men = []) {
  if (!men.length) return [];
  const named = men.map((m) => `${m.name} of ${m.team} (${m.why})`);
  return [
    `the second model has no figure for ${menWord(men.length)}, so ${men.length === 1 ? "his" : "their"} minutes are our main model's alone: ${listWords(named)}`,
  ];
}

/** The foot's words for the summary: what the minutes are, then who lacks a model, what the predictor ran short of and how many men a rule moved (the teams' notes name the men); "" with none. Pure. */
export function blendFootText(s) {
  if (!s) return "";
  const pg = s.predictor_gaps ?? {};
  const gaps = [
    ...secondWords(s),
    ...aloneWords(s.lacking.second),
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
    ...(pg.off_healthy > 0
      ? [
          `${menWord(pg.off_healthy)} off TwoGun's board ${pg.off_healthy === 1 ? "is" : "are"} counted as playing by the predictor`,
        ]
      : []),
    ...(pg.off_list_problem ? [`the men off TwoGun's board could not be read for the predictor`] : []),
    ...(pg.past_problem ? [`for the comeback ramp, ${pg.past_problem}`] : []),
    ...(pg.ramp_no_data > 0
      ? [
          `${menWord(pg.ramp_no_data)} back from injury ${has(pg.ramp_no_data)} under 3 games of their own this season and no last season, so no comeback ramp or shield (each team's notes name them)`,
        ]
      : []),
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
    ...(pg.chart_no_id > 0
      ? [
          `${menWord(pg.chart_no_id)} you put out of the rotation ${has(pg.chart_no_id)} no box-score id, so the predictor cannot keep ${pg.chart_no_id === 1 ? "him" : "them"} out`,
        ]
      : []),
  ];
  // the team first, then each man inside it (Adam 1:16 to 1:36 PM 12-21)
  return `Our minutes: ${TEAM} a team, 48 at each spot; each man claims his own normal and the open minutes go to the men who play the spot, the bench there before the usual starters; the starters then stand near their own high, so a team may show over ${TEAM}${s.second_used ? "; then half of each man's minutes is the second model's" : ""}${gaps.length ? `; ${gaps.join("; ")}` : ""}`;
}
