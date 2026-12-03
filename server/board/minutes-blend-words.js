// The minutes blend's words (server/board/minutes-blend.js; Adam 9:49 AM 11-25): each man's blend line, the team's notes (G62: who lacks a model, what the predictor ran short of, every man a
// rule moved, a team not at 240 and why) and the slate's summary for the board's foot (G64: notes at the foot, never the main view). Pure strings; the page loads this file too.
import { isNum } from "./figures.js";
import { MINUTES_CAP } from "./team-fill.js";

const TEAM = 240;
export const LABEL = { engine: "our engine", twogun: "TwoGun", predictor: "the predictor" };
const LACK = { engine: "no figure from our engine", twogun: "no TwoGun minutes (0 or blank there, or you put him back In)", predictor: "no box-score games for the predictor" };
const r1 = (v) => Math.round(v * 10) / 10;
const listWords = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const menWord = (n) => `${n} m${n === 1 ? "an" : "en"}`;
const has = (n) => (n === 1 ? "has" : "have");
/** What a man or team lacking `gone` takes instead: "<the one other model>'s figure" with two members (engine and predictor since Adam 1:36 PM 12-01), else "the average of the other models". Pure. */
export function restWords(members, gone) {
  const rest = members.filter((m) => m !== gone);
  return rest.length === 1 ? `${LABEL[rest[0]] ?? rest[0]}'s figure` : "the average of the other models";
}
const MOVE_WORDS = {
  lift: "the starter line lifted him: a starter is not left below a plain bench man (up to his own highest model figure)",
  hold: "rule R15 held him: a plain bench man is not above the lowest starter past his own role figure (Adam 11:41 AM 12-02), unless our engine's own figure for him is", // the review of 692ea0ba: R15 a hold in the fit
  // Adam's yes to Q26 (8:53 PM 12-02): the starter floor and the Bench+ average are no floors in the blend any more; a man Adam put back In is still held at his bar (the review of 12-02)
  "put-back bar": "kept at his put-back bar (the review of 12-02: a man you put back In plays, never below it)",
  "new role's figure": "kept at his new role's figure or what he shows with no mark, the higher: a man moved up a role is never worse off for it (Adam 9:30 AM 12-03; the lead's ruling of 12-02)",
};

/** One man's why line with the blend: the engine's words, then the members used with their figures, the average, his figure after the fit, and any rule that moved him (review item 2). Pure. */
export function manWords(r, v, move) {
  if (r.kept) return `${r.e.why}; ${r.kept}`;
  if (!isNum(r.b.value)) return `${r.e.why}; no model of the minutes blend has a figure for him, so his minutes are missing`;
  const lack = r.b.lacking.length ? ` (${r.b.lacking.length === 1 ? "one model has" : `${r.b.lacking.length} models have`} none for him)` : "";
  const fitted = isNum(v) && Math.abs(v - r.b.value) >= 0.05 ? `, fitted to ${TEAM} = ${r1(v)}` : "";
  const moved = move ? `; ${r1(move.from)} to ${r1(move.to)}: ${MOVE_WORDS[move.kind]}` : "";
  return `${r.e.why}; Blend: ${r.b.used.map((m) => `${LABEL[m]} ${r1(r.figs[m])}`).join(", ")}${lack}; average ${r1(r.b.value)}${fitted}${moved}`;
}

/** Why the team does not add to 240 after the fit (review item 5), from what the fit had to work with. Pure. */
function shortWhy(total, rows, fit, clamped) {
  const free = rows.filter((r) => !isNum(r.fixed) && fit.has(r.id));
  if (total > TEAM) return clamped > 0.05 ? `the figures kept as set (standing overrides, cap limits, minutes restrictions) and the men the starter line or rule R15 held add to ${r1(TEAM + clamped)} by themselves, so the others take only their floors`
    : "the floors of the men left to fit (a moved bench man's spot figure, a put-back man's bar) add to more than what the kept figures leave"; // Q26 (12-02): no starter floor or Bench+ average
  if (!free.length) return "every man's figure is kept as set (standing overrides, cap limits, minutes restrictions)";
  return free.every((r) => fit.get(r.id) >= r.cap - 0.05) ? "every man left to fit is at his cap" : "the men left to fit have no more to take (at their caps or held by the starter line or rule R15)";
}

/** What the predictor ran short of, as notes (review item 3; G62). gaps: blendInput's predictor gaps with the run's pos_missing and cap_raised. Pure. */
function gapNotes(gaps) {
  const g = gaps ?? {}, out = [];
  if (g.set_aside?.count) out.push(`${g.set_aside.count} box score${g.set_aside.count === 1 ? " was" : "s were"} set aside for the predictor (first: ${g.set_aside.first})`);
  if (g.pos_problem) out.push(`for the predictor, ${g.pos_problem}`);
  if (g.pos_missing > 0) out.push(`the predictor has no listed position for ${menWord(g.pos_missing)}, so an Out man's minutes reach them by role only`);
  if (isNum(g.cap_raised)) out.push(`the predictor's own ceilings could not hold ${TEAM} for this team, so its caps were raised to ${g.cap_raised}`);
  if (g.off_healthy?.length) out.push(`${menWord(g.off_healthy.length)} off TwoGun's board whom no feed of ours has Out ${g.off_healthy.length === 1 ? "is" : "are"} counted as playing by the predictor${g.off_rule ? " (a lineup page of ours has him in its five, or he played lately in our box scores)" : ""}: ${g.off_healthy.join(", ")}`);
  // the rule from our box scores (server/minutes/off-board.js, the lead's brief 11-25): the men it counts as not playing, each with why (G62)
  if (g.off_sitting?.length) out.push(`${menWord(g.off_sitting.length)} off TwoGun's board whom no feed of ours has Out ${g.off_sitting.length === 1 ? "is" : "are"} counted as not playing by the predictor, from our box scores (a man plays when he played ${g.off_rule ?? "in the team's recent games"}): ${g.off_sitting.join(", ")}`);
  if (g.off_rule_problem) out.push(`the predictor's rule for the men off TwoGun's board is off (${g.off_rule_problem}), so they count as playing`);
  if (g.off_list_problem) out.push(`the men off TwoGun's board could not be read (${g.off_list_problem}), so the predictor counts none of them`);
  // the depth-chart prior and the lock five (Adam 10:06 AM 11-25)
  if (g.chart_problem) out.push(`the predictor has no depth chart for this team (${g.chart_problem}), so its lean from the chart is off`);
  if (g.chart_no_id?.length) out.push(`${menWord(g.chart_no_id.length)} on the depth chart ${has(g.chart_no_id.length)} no box-score id, so the predictor's lean from the chart cannot reach ${g.chart_no_id.length === 1 ? "him" : "them"}: ${g.chart_no_id.join(", ")}`);
  if (g.chart_moved?.length) out.push(`the predictor's figure for ${listWords(g.chart_moved)} lean${g.chart_moved.length === 1 ? "s" : ""} lower: the depth chart has ${g.chart_moved.length === 1 ? "him" : "them"} out of the rotation`);
  if (g.return_held?.length) out.push(`the predictor's figure for ${listWords(g.return_held)} ${g.return_held.length === 1 ? "is" : "are"} held lower: back from an absence, in the first games back`); // the return prior (code review 11-29, item 6)
  // the chance-to-play estimate (predictor-play.js; Adam's ok of 7:44 PM 11-29): the men it set to 0, and those under its cut it kept so the team keeps its usual count of men who play (G62)
  const call = (c) => `${c.name} (about ${Math.round(c.p * 100)}%, played ${c.played} of the ${c.avail} games he was available for here)`;
  const cut = (g.play_calls ?? []).filter((c) => c.cut), kept = (g.play_calls ?? []).filter((c) => !c.cut);
  if (cut.length) out.push(`the predictor has ${listWords(cut.map(call))} at 0: ${cut.length === 1 ? "his" : "their"} chance to play is under its cut, so ${cut.length === 1 ? "his minutes go" : "their minutes go"} to the men who play`);
  if (g.play_problem) out.push(`the predictor's chance-to-play estimate is off (${g.play_problem}), so its fringe men keep their hedged figures`); // code review 11-29, item 2
  // the learner's past-game roster (server/minutes/predictor-roster.js; Adam's yes of 8:26 PM 11-29): off for a mistyped switch, named (G62)
  if (g.roster_problem) out.push(`the predictor's learner has its past-game roster fix off (${g.roster_problem}), so it learns from past games with their inactive men left off the roster`);
  if (kept.length) out.push(`the predictor kept ${listWords(kept.map(call))} though under its chance-to-play cut: the team would have fewer healthy men with a figure than it usually plays`);
  // the last-season prior (server/minutes/last-prior.js, the feeding step "last season's boxes"): off for a bad setting or a missing or refused file, and the men its file could not use (G62)
  if (g.last_problem) out.push(`the predictor reads no last-season minutes (${g.last_problem}), so its figures rest on this season's games alone`);
  if (g.last_unused?.count) out.push(`${menWord(g.last_unused.count)} in last season's minutes file could not be used by the predictor (first: ${g.last_unused.first})`);
  // the role input (server/board/predictor-role.js; Adam's yes to Q20, 11:54 AM 12-02; code review of 12-02, items 1 and 5): off for a mistyped switch or a learning that stopped, a table with nothing
  // learned yet, teams whose games it could not read, and the men it moved (G62); a table learned whole is said once, in the foot
  if (g.roles_problem) out.push(`the predictor's role input is off (${g.roles_problem}), so its figures do not learn from tonight's roles`);
  if (g.role_table && !g.role_table.groups) out.push("the predictor's role input has learned nothing yet (no role group in the season's games before tonight), so it moves nobody");
  if (g.role_table?.failed?.length) out.push(`the predictor's role input could not learn from ${g.role_table.failed.length} team${g.role_table.failed.length === 1 ? "'s" : "s'"} games (${g.role_table.failed.join(", ")}), so its table comes from the other ${g.role_table.teams} team${g.role_table.teams === 1 ? "" : "s"}`);
  if (g.role_moved?.length) out.push(`the predictor's role input moved ${listWords(g.role_moved)}: what men in ${g.role_moved.length === 1 ? "his" : "their"} role tonight played against the predictor here (each why line says his role and by how much)`);
  if (g.five === "not the confirmed five") out.push("the predictor ran on tonight's starters, which are not the lineup pages' confirmed five (a Starter mark or our engine's call)");
  return out.map((n) => `Minutes blend: ${n}`);
}

/** The team's notes on the blend (G62: the foot). ctx: blendPlan's members, lacking, missing, gaps, rows, fit, res, floors, none, engineHad, total. Pure. */
export function blendNotes({ members, lacking, missing, gaps, rows, fit, res, floors, none, engineHad, total, ignored = [] }) {
  const notes = [], nameOf = (id) => rows.find((r) => r.id === id).m.name, said = (xs) => listWords(xs.map((x) => `${nameOf(x.id)} ${r1(x.from)} to ${r1(x.to)}`));
  // a stale input naming a model no longer in the blend (code review 12-01): run without it, said once (G62)
  if (ignored.length) notes.push(`Minutes blend: this team's input named ${listWords(ignored.map((m) => LABEL[m] ?? m))}, no longer in the blend (Adam 1:36 PM 12-01), so ${ignored.length === 1 ? "it was" : "they were"} left out and its men's minutes ${members.length === 1 ? `are ${LABEL[members[0]] ?? members[0]}'s` : `average ${listWords(members.map((m) => LABEL[m] ?? m))}`}`);
  const others = (gone) => members.filter((m) => m !== gone).map((m) => LABEL[m]);
  if (missing && members.includes("predictor")) notes.push(`Minutes blend: the minutes predictor could not run for this team (${missing}), so its men's minutes ${others("predictor").length === 1 ? `are ${others("predictor")[0]}'s` : `average ${listWords(others("predictor"))}`}`);
  for (const m of members) if (lacking[m]?.length && !(m === "predictor" && missing)) notes.push(`Minutes blend: ${menWord(lacking[m].length)} ${has(lacking[m].length)} ${LACK[m]} and take${lacking[m].length === 1 ? "s" : ""} ${restWords(members, m)}: ${lacking[m].join(", ")}`);
  if (members.includes("predictor") && !missing) notes.push(...gapNotes(gaps));
  if (none.length) notes.push(`Minutes blend: ${listWords(none.map((r) => r.m.name))} ${has(none.length)} no figure from any model, so ${none.length === 1 ? "his minutes are" : "their minutes are"} missing; the others are fitted to ${TEAM} without ${none.length === 1 ? "him" : "them"}`);
  const filled = engineHad.filter((n) => !none.some((r) => r.m.name === n));
  if (filled.length) notes.push(`Minutes blend: our engine had no figure for ${listWords(filled)}; ${filled.length === 1 ? "his figure is" : "theirs are"} ${restWords(members, "engine")}, and the team is fitted to ${TEAM} with ${filled.length === 1 ? "him" : "them"}`);
  if (fit.size && Math.abs(total - TEAM) > 0.05) notes.push(`Minutes blend: this team adds to ${r1(total)}, not ${TEAM}: ${shortWhy(total, rows, fit, res.clamped ?? 0)}`);
  const low = rows.filter((r) => r.tier === "starter" && fit.has(r.id)).sort((a, b) => fit.get(a.id) - fit.get(b.id))[0];
  if (res.above.length && low) notes.push(`Minutes blend: ${listWords(res.above.map((id) => `${nameOf(id)} ${r1(fit.get(id))}`))} stay${res.above.length === 1 ? "s" : ""} above the lowest starter (${low.m.name} ${r1(fit.get(low.id))}): a bench man is held at the lowest starter or his own role figure, and one our engine itself had above its lowest starter keeps his blend`);
  if (res.past.length) notes.push(`Minutes blend: ${TEAM} cannot be reached with every man at ${MINUTES_CAP} or under: ${listWords(res.past.map((id) => `${nameOf(id)} ${r1(fit.get(id))}`))} go${res.past.length === 1 ? "es" : ""} past it, up to our engine's ceiling for him`);
  const lifts = res.moved.filter((x) => x.kind === "lift"), holds = res.moved.filter((x) => x.kind === "hold");
  if (lifts.length) notes.push(`Minutes blend: the starter line lifted ${said(lifts)}: a starter is not left below a plain bench man`);
  if (holds.length) notes.push(`Minutes blend: rule R15 held ${said(holds)}: a plain bench man is not above the lowest starter past his own role figure`);
  if (floors.length) notes.push(`Minutes blend: Adam's floors kept ${listWords(floors.map((x) => `${nameOf(x.id)} at his ${x.kind} ${r1(x.to)} (the fit had ${r1(x.from)})`))}; the others' minutes are fitted around them`);
  return notes;
}

/**
 * The slate's blend in one object for the board's foot (G62, G64): { members, teams, predictor_missing: [{ team, why }], lacking: { member: count }, none, moved, predictor_gaps } from each team's view.blend
 * ([[team, blend or null]]); null when no team ran the blend (it is off). Pure.
 */
export function blendSummary(teamBlends) {
  const on = teamBlends.filter(([, b]) => b && Array.isArray(b.members));
  if (!on.length) return null;
  const members = on[0][1].members, lacking = Object.fromEntries(members.map((m) => [m, 0]));
  for (const [, b] of on) for (const m of members) if (!(m === "predictor" && b.predictor_missing)) lacking[m] += b.lacking?.[m]?.length ?? 0;
  const ran = on.filter(([, b]) => !b.predictor_missing && b.predictor_gaps), g = (f) => ran.map(([t, b]) => [t, b.predictor_gaps[f]]);
  const predictor_gaps = { set_aside: Math.max(0, ...g("set_aside").map(([, v]) => v?.count ?? 0)), pos_problem: g("pos_problem").find(([, v]) => v)?.[1] ?? null,
    pos_missing: g("pos_missing").reduce((s, [, v]) => s + (v ?? 0), 0), cap_raised: g("cap_raised").filter(([, v]) => isNum(v)).map(([t]) => t),
    off_healthy: g("off_healthy").reduce((s, [, v]) => s + (v?.length ?? 0), 0), off_list_problem: g("off_list_problem").find(([, v]) => v)?.[1] ?? null,
    off_sitting: g("off_sitting").reduce((s, [, v]) => s + (v?.length ?? 0), 0), off_rule_problem: g("off_rule_problem").find(([, v]) => v)?.[1] ?? null, // the rule from our box scores (off-board.js)
    // the lock five and the depth-chart prior (11-25): how many teams ran on a confirmed five (of those whose input says), and the teams with no chart
    five_said: g("five").filter(([, v]) => v).length, five_confirmed: g("five").filter(([, v]) => v === "confirmed").length, chart_missing: g("chart_problem").filter(([, v]) => v).map(([t]) => t),
    chart_moved: g("chart_moved").reduce((s, [, v]) => s + (v?.length ?? 0), 0), chart_no_id: g("chart_no_id").reduce((s, [, v]) => s + (v?.length ?? 0), 0), // code review 11-25, item 3
    ...(g("return_held").some(([, v]) => v?.length) ? { return_held: g("return_held").reduce((s, [, v]) => s + (v?.length ?? 0), 0) } : {}), // the return prior's held men, only when any (11-29, item 6)
    ...(g("play_calls").some(([, v]) => v?.some((c) => c.cut)) ? { play_cut: g("play_calls").reduce((s, [, v]) => s + (v?.filter((c) => c.cut).length ?? 0), 0) } : {}), // the chance-to-play estimate's men set to 0, only when any
    ...(g("play_problem").some(([, v]) => v) ? { play_problem: g("play_problem").find(([, v]) => v)[1] } : {}), // its mistyped switch (one for the slate), only then
    ...(g("roster_problem").some(([, v]) => v) ? { roster_problem: g("roster_problem").find(([, v]) => v)[1], roster_problem_teams: g("roster_problem").filter(([, v]) => v).length } : {}), // the learner's past-game roster, as above
    // the last-season prior's problem and the men its file could not use (one file for the slate), only when any
    ...(g("last_problem").some(([, v]) => v) ? { last_problem: g("last_problem").find(([, v]) => v)[1] } : {}), ...(g("last_unused").some(([, v]) => v?.count) ? { last_unused: Math.max(...g("last_unused").map(([, v]) => v?.count ?? 0)) } : {}),
    // the role input (code review of 12-02, item 1): its problem (one for the slate), its league table (one for the slate), the men it moved, each only when any
    ...(g("roles_problem").some(([, v]) => v) ? { roles_problem: g("roles_problem").find(([, v]) => v)[1] } : {}), ...(g("role_table").some(([, v]) => v) ? { role_table: g("role_table").find(([, v]) => v)[1] } : {}),
    ...(g("role_moved").some(([, v]) => v?.length) ? { role_moved: g("role_moved").reduce((s, [, v]) => s + (v?.length ?? 0), 0) } : {}) };
  const ignoredTeams = on.filter(([, b]) => b.ignored?.length); // stale inputs naming a model no longer in the blend (code review 12-01), only when any
  return { members, teams: on.length, predictor_missing: on.filter(([, b]) => b.predictor_missing).map(([team, b]) => ({ team, why: b.predictor_missing })), lacking,
    none: on.reduce((s, [, b]) => s + (b.none?.length ?? 0), 0), moved: on.reduce((s, [, b]) => s + (b.moved?.length ?? 0), 0), predictor_gaps,
    ...(ignoredTeams.length ? { ignored: { models: [...new Set(ignoredTeams.flatMap(([, b]) => b.ignored))], teams: ignoredTeams.map(([t]) => t) } } : {}) };
}

/** The role input's league table in the foot's words (code review of 12-02, item 1): what it learned from, or that it has learned nothing yet, and the teams it could not read. Pure. */
function roleTableWords(t) {
  const failed = t.failed?.length ? `; it could not learn from ${t.failed.length} team${t.failed.length === 1 ? "'s" : "s'"} games (${t.failed.join(", ")})` : "";
  if (!t.groups) return `the predictor's role input has learned nothing yet, so it moves nobody${failed}`;
  return `the predictor's role input learned from ${t.men.toLocaleString("en-US")} man-games of ${t.teams} team${t.teams === 1 ? "" : "s"} in ${t.groups} role group${t.groups === 1 ? "" : "s"}${failed}`;
}

/** The foot's words for the summary: what the minutes are, then who lacks a model, what the predictor ran short of and how many men a rule moved (the teams' notes name the men); "" with none. Pure. */
export function blendFootText(s) {
  if (!s) return "";
  const pg = s.predictor_gaps ?? {};
  const one = (gone) => s.members.filter((m) => m !== gone).length === 1; // two members: "is <the other>'s figure", never "averages the other models" (Adam 1:36 PM 12-01)
  const gaps = [...(s.predictor_missing.length ? [`the predictor could not run for ${s.predictor_missing.map((p) => p.team).join(", ")}, so those teams ${one("predictor") ? `take ${restWords(s.members, "predictor")}` : "average the other models"}`] : []),
    ...s.members.filter((m) => s.lacking[m] > 0).map((m) => `${menWord(s.lacking[m])} ${has(s.lacking[m])} ${LACK[m]}, so ${one(m) ? `${s.lacking[m] === 1 ? "his figure is" : "theirs are"} ${restWords(s.members, m)}` : `${s.lacking[m] === 1 ? "his figure averages" : "theirs average"} the other models`}`),
    ...(s.none > 0 ? [`${menWord(s.none)} ${has(s.none)} no figure from any model`] : []),
    ...(pg.set_aside > 0 ? [`${pg.set_aside} box score${pg.set_aside === 1 ? " was" : "s were"} set aside for the predictor`] : []),
    ...(pg.pos_problem ? [`for the predictor, ${pg.pos_problem}`] : []),
    ...(pg.pos_missing > 0 ? [`the predictor has no listed position for ${menWord(pg.pos_missing)}`] : []),
    ...(pg.cap_raised?.length ? [`the predictor raised its caps for ${pg.cap_raised.join(", ")}`] : []),
    ...(pg.off_healthy > 0 ? [`${menWord(pg.off_healthy)} off TwoGun's board ${pg.off_healthy === 1 ? "is" : "are"} counted as playing by the predictor`] : []),
    ...(pg.off_list_problem ? [`the men off TwoGun's board could not be read for the predictor`] : []),
    ...(pg.off_sitting > 0 ? [`${menWord(pg.off_sitting)} off TwoGun's board ${pg.off_sitting === 1 ? "is" : "are"} counted as not playing by the predictor: too few recent games in our box scores (each team's notes name them)`] : []),
    ...(pg.off_rule_problem ? [`the predictor's rule for the men off TwoGun's board is off (${pg.off_rule_problem})`] : []),
    ...(pg.five_said > 0 ? [`the predictor ran on the lineup pages' confirmed five for ${pg.five_confirmed} of ${pg.five_said} teams, the rest on our engine's five`] : []),
    ...(pg.chart_missing?.length ? [`the predictor has no depth chart for ${pg.chart_missing.join(", ")}`] : []),
    ...(pg.chart_moved > 0 ? [`the depth chart lowered the predictor's figure for ${menWord(pg.chart_moved)} out of the rotation (each team's notes name them)`] : []),
    ...(pg.return_held > 0 ? [`the predictor held ${menWord(pg.return_held)} back from an absence lower (each team's notes name them)`] : []),
    ...(pg.play_problem ? [`the predictor's chance-to-play estimate is off (${pg.play_problem})`] : []),
    ...(pg.roster_problem ? [`the predictor's learner has its past-game roster fix off for ${pg.roster_problem_teams} team${pg.roster_problem_teams === 1 ? "" : "s"} (${pg.roster_problem})`] : []),
    ...(pg.play_cut > 0 ? [`the predictor set ${menWord(pg.play_cut)} under its chance-to-play cut to 0 (each team's notes name them)`] : []),
    ...(pg.last_problem ? [`the predictor reads no last-season minutes (${pg.last_problem})`] : []),
    ...(pg.last_unused > 0 ? [`${menWord(pg.last_unused)} in last season's minutes file could not be used by the predictor`] : []),
    ...(pg.roles_problem ? [`the predictor's role input is off (${pg.roles_problem})`] : []),
    ...(pg.role_table ? [roleTableWords(pg.role_table)] : []),
    ...(pg.role_moved > 0 ? [`the predictor's role input moved ${menWord(pg.role_moved)} (each team's notes name them)`] : []),
    ...(pg.chart_no_id > 0 ? [`${menWord(pg.chart_no_id)} on the depth charts ${has(pg.chart_no_id)} no box-score id, so the predictor's lean from the chart cannot reach ${pg.chart_no_id === 1 ? "him" : "them"}`] : []),
    ...(s.moved > 0 ? [`the starter line, rule R15 or a floor moved ${menWord(s.moved)} half a minute or more (each team's notes name them)`] : []),
    ...(s.ignored?.teams?.length ? [`the inputs of ${s.ignored.teams.length} team${s.ignored.teams.length === 1 ? "" : "s"} (${s.ignored.teams.join(", ")}) named ${listWords(s.ignored.models.map((m) => LABEL[m] ?? m))}, no longer in the blend, so it was left out`] : [])];
  return `Our minutes: ${listWords(s.members.map((m) => LABEL[m]))} averaged, fitted to ${TEAM}${gaps.length ? `; ${gaps.join("; ")}` : ""}`;
}
