// The team notes on tiers.js step 5 (the fill to 240, the trim over it, the 36 cap and the lowest-starter check), moved out of tiers.js unchanged on 12-01 (its 600-line ceiling). Pure; runs in the
// browser too (the console page). Tests: the tiers tests through tierPlan.
import { MINUTES_CAP, GAME_MAX } from "./team-fill.js";
import { BLOWOUT_MARGIN, ROLE_MIN_GAMES } from "./role-figures.js";

const EPS = 1e-9;
const r1 = (v) => Math.round(v * 10) / 10;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The team note when the fill had to pass 36 (the lead's call, 11-17: only when the team cannot reach 240 under it): each man over 36 and why. */
export function overNotes(fill, known, T) {
  const name = new Map(known.map((x) => [x.m.id, x.m.name])), n = known.filter((x) => !x.limited).length, notes = [];
  if (fill.over?.length) notes.push(`Only ${n} men can take minutes, so ${T} cannot be reached with nobody over ${MINUTES_CAP}: ${fill.over.map((m) => `${name.get(m.id)} ${r1(m.total)}`).join(", ")} go past ${MINUTES_CAP} to reach it`);
  // Adam 3:03 PM 11-18: a man past his own ceiling (the mean of his top quarter of games) only when 240 cannot be reached under the ceilings, and named
  if (fill.pastCeiling?.length) notes.push(`${T} cannot be reached with every man at or under his own ceiling (the mean of his top quarter of games this season): ${fill.pastCeiling.map((m) => `${name.get(m.id)} ${r1(m.total)}`).join(", ")} go${fill.pastCeiling.length === 1 ? "es" : ""} past it to reach it`);
  // R15: a plain bench man passes the team's lowest starter only when 240 cannot be reached any other way, and is named (Bench+ men have no such ceiling, Adam 9:50 AM 11-18)
  // the lead's 12-02 afternoon round: still over with every starter and Bench+ man at his floor, the men moved up the bench gave from their new spot's figure (team-fill.js), named with what each gave
  if (fill.spotTrim?.length) notes.push(`Still over ${T} with every starter and Bench+ man at his floor, so the men moved up the bench gave from their new spot's figure in proportion to it (${fill.spotTrim.map(([id, v]) => `${name.get(id)} -${r1(v)}`).join(", ")})`);
  if (fill.passed?.length) notes.push(`${T} cannot be reached with every plain bench man at or under the team's lowest starter: ${fill.passed.map((m) => `${name.get(m.id)} ${r1(m.total)}`).join(", ")} go${fill.passed.length === 1 ? "es" : ""} past him to reach it`);
  return notes;
}

/** The check on the plan's output (R15, G62): each plain bench man above the team's lowest starter (Bench+ men may be, Adam 9:50 AM 11-18), and a team not at T, named in the team's note, never silent. out: Map id -> entry. */
export function benchOverNotes(known, out, T) {
  const notes = [];
  let low = null;
  for (const x of known) if (x.tier === "starter") { const a = out.get(x.m.id).auto; if (!low || a < low.auto) low = { auto: a, name: x.m.name }; }
  const over = low ? known.filter((x) => x.tier === "bench" && out.get(x.m.id).auto > low.auto + 0.05) : [];
  if (over.length) notes.push(`Plain bench men above the team's lowest starter (${low.name} ${r1(low.auto)}): ${over.map((x) => `${x.m.name} ${r1(out.get(x.m.id).auto)}`).join(", ")}; ${T} could not be reached otherwise, or his own figure was already above`);
  const sum = known.reduce((s, x) => s + out.get(x.m.id).auto, 0);
  if (Math.abs(sum - T) > 0.05) notes.push(`The team's minutes add to ${r1(sum)}, not ${T}`);
  return notes;
}

/** The team's notes on the men and the bench spots (G62: every man the plan could not read is named). Moved out of tiers.js 12-02 (its 600-line ceiling). c: tiers.js planOnce's context; xs: its men; known: those with a figure. */
export function planNotes(c, xs, known) {
  const notes = [], { noLast, chartMen, chartFall, unmatched, spots, noRatio } = c, many = (n) => (n === 1 ? "man" : "men");
  if (c.noLastStarts.length) notes.push(`${c.bpStd.last_starts_problem}, so ${c.noLastStarts.length} ${many(c.noLastStarts.length)} with under 5 starts this season ${c.noLastStarts.length === 1 ? "is" : "are"} not pooled with last season's starts: ${c.noLastStarts.join(", ")}`);
  if (c.noBbrStarts.length) notes.push(`${c.noBbrStarts.length} ${many(c.noBbrStarts.length)} with under 5 starts this season ${c.noBbrStarts.length === 1 ? "has" : "have"} no Basketball-Reference id, so last season's starts are not found for ${c.noBbrStarts.length === 1 ? "him" : "them"}: ${c.noBbrStarts.join(", ")}`);
  if (c.bpStd?.last_starts_skipped) notes.push(c.bpStd.last_starts_skipped); // code review 12-01, finding 5 (G62)
  if (noRatio.length) notes.push(`No league ratio between a starter's and a bench man's minutes on file (${c.ratio?.missing ?? "none was sent with this team"}), so ${noRatio.length} ${many(noRatio.length)} ${noRatio.length === 1 ? "uses his" : "use their"} own few games or the earlier stand-ins: ${noRatio.join(", ")}`);
  if (chartFall.length) notes.push(`${chartFall.length} ${many(chartFall.length)} with no figure of ours for ${chartFall.length === 1 ? "his" : "their"} role take${chartFall.length === 1 ? "s" : ""} the depth chart's usual (this season blended with last; Adam 1:44 PM 12-01): ${chartFall.join(", ")}`);
  // Adam 9:29 AM 12-02 (item 4): a chart usual from last season's other role is never his figure tonight; the Bench+ standard or his spot stands, named here (G62)
  if (c.chartRoleOff?.length) notes.push(`${c.chartRoleOff.length} ${many(c.chartRoleOff.length)} with no figure of ours for ${c.chartRoleOff.length === 1 ? "his" : "their"} role: the depth chart's usual is last season's other role, so it is not used (the Bench+ standard, the bench spot or the starters' stand-ins instead): ${c.chartRoleOff.join(", ")}`);
  // the lead's rulings (a) and (c), 12-02 (G62): figures that pin each other, and men put back In on last season's role mean or the lowest rotation spot, named
  if (c.meet?.length) notes.push(`Starter and bench figures that meet, so a role move between them leaves his minutes as they are (a starter never below his bench figure, a bench man never above his starter figure): ${c.meet.join("; ")}`);
  if (c.putIn?.length) notes.push(`Put back In with under 5 games this season, on last season's mean in his usual role (10+ games there), else the team's lowest rotation spot figure, never 0 (the lead's ruling (c), 12-02): ${c.putIn.join(", ")}`);
  // Adam 9:56 AM 12-02 ("Q19 yes", BLOWOUT_MARGIN in role-figures.js): blowouts kept for a man left under the role's minimum without them, and games whose final score is unreadable, named (G62)
  if (c.blowKept?.length) notes.push(`Blowouts (games decided by ${BLOWOUT_MARGIN} or more) kept in the role figures of ${c.blowKept.length} ${many(c.blowKept.length)}, since without them ${c.blowKept.length === 1 ? "he has" : "they have"} under ${ROLE_MIN_GAMES} games in the role: ${c.blowKept.join(", ")}`);
  if (c.blowUnknown?.length) notes.push(`Games with no readable final score are kept in the role figures (whether they were blowouts is not known), games per man: ${c.blowUnknown.join(", ")}`);
  if (noLast.length) notes.push(`${noLast.length} ${many(noLast.length)} Out for most of this season ha${noLast.length === 1 ? "s" : "ve"} no row in last season's totals, so cannot be recognized as returning: ${noLast.join(", ")}`);
  if (chartMen.length) notes.push(`${chartMen.length} ${many(chartMen.length)} with no game this season take${chartMen.length === 1 ? "s" : ""} their depth chart's usual instead of TwoGun's: ${chartMen.join(", ")}`);
  // Adam's yes of 11-12 (rotation-util.js ledgerIdOf): a traded man is matched by his id across the league, so only a man found in no team's box scores is named here (item 5, Adam 9:29 AM 12-02)
  if (unmatched.length) notes.push(`${unmatched.length} ${many(unmatched.length)} not matched to the box scores, so no games were read (found in no team's box scores this season by his Basketball-Reference id, nor on this team's by name; a bench man keeps his place on tonight's depth chart; a starter takes the Out starter's figure at his position, else the team's median, else his depth chart's usual): ${unmatched.join(", ")}`);
  const spotted = xs.filter((x) => x.spot).sort((a, b) => a.spot - b.spot), lost = spotted.filter((x) => x.order.group === 3);
  const typical = new Map(known.filter((x) => x.tier === "bench_plus" && x.source === "role").map((x) => [x.m.id, x.figure])), tw = (x) => (typical.has(x.m.id) ? `Bench+ ${r1(typical.get(x.m.id))} (his typical minutes)` : r1(x.spotFig));
  if (spotted.length) notes.push(`Bench by role (Adam 11-17; a Bench+ man takes his own mean off the bench, Adam 9:50 AM 11-18): the Nth man off the bench on tonight's depth chart takes the team's average for its Nth man off the bench this season (${plural(spots.games, "game")} before tonight, each scaled to 240): ${spotted.map((x) => `${x.spot}. ${x.m.name} ${tw(x)}`).join(", ")}`);
  else if (!c.boxNote && !spots && c.unflagged > 0 && xs.some((x) => x.tier !== "starter")) notes.push(`Every box-score game of the team's (${c.unflagged}) has a man who played with no start flag, so all are left out and the bench has no spot figures: each bench man keeps his own bench mean, else his depth chart's usual, else his minutes are missing`);
  else if (!c.boxNote && !spots && xs.some((x) => x.tier !== "starter")) notes.push("No game of the team's this season is on file, so the bench has no role figures: each bench man keeps his own bench mean, else his depth chart's usual, else his minutes are missing");
  if (lost.length) notes.push(`Not on tonight's depth chart and no game this season: placed last, check his role: ${lost.map((x) => x.m.name).join(", ")}`);
  if (spots && c.unflagged > 0) notes.push(`${plural(c.unflagged, "box-score game")} of the team's with a man who has no start flag ${c.unflagged === 1 ? "is" : "are"} left out of the bench-spot averages`);
  const noFlag = xs.filter((x) => x.bp?.unknown > 0); // the review of 11-18: a box game with no start flag is never read as a bench game (G62: counted)
  if (noFlag.length) notes.push(`Box-score games with no start flag, left out of the Bench+ rule: ${noFlag.map((x) => `${x.m.name} ${x.bp.unknown}`).join(", ")}`);
  const capped = known.filter((x) => x.capped > EPS);
  if (capped.length) notes.push(`Capped at ${MINUTES_CAP} (only a starter whose own starter mean is higher keeps it): ${capped.map((x) => `${x.m.name} -${r1(x.capped)}`).join(", ")}`);
  return notes;
}

/** The team's notes on step 5: the fill under 240 or the trim over it, and what nobody could take or give. */
export function fillNotes(fill, missing, outs, T, typed = new Map(), names = new Map()) {
  const notes = [], outWords = outs.length ? ` (Out: ${outs.map((o) => o.name).join(", ")})` : "", sumOf = (mp) => [...mp.values()].reduce((s, v) => s + v, 0), prop = sumOf(fill.prop), plus = sumOf(fill.plus);
  if (fill.gap > EPS && missing.length) {
    // review round 2, finding 6: a typed man the plan has no figure for holds the fill as any man does (ruling 5); said without blaming the typing
    const typedNone = missing.filter((x) => typeof typed.get(x.m.id) === "number" && Number.isFinite(typed.get(x.m.id))), plain = missing.filter((x) => !typedNone.includes(x));
    for (const x of typedNone) notes.push(`${x.m.name} has no figure of ours (your typed ${typed.get(x.m.id)} stands on his row only), so the team is not filled to ${T}`);
    if (plain.length) notes.push(`The team's figures add to ${r1(fill.sum)}, ${r1(fill.gap)} short of ${T}${outWords}: nothing is handed out while ${plain.map((x) => x.m.name).join(", ")} ha${plain.length === 1 ? "s" : "ve"} no figure`);
  }
  else if (fill.gap > EPS) {
    notes.push(`The team's figures add to ${r1(fill.sum)}, ${r1(fill.gap)} short of ${T}${outWords}: ${prop > EPS ? `${r1(prop)} given to the Bench+ men first, then the plain bench, then the starters, in proportion to their figures and none above his own ceiling (the mean of his top quarter of games this season, at most ${MINUTES_CAP}; limited men left out)` : "every man is at or above his own ceiling (the mean of his top quarter of games this season, at most "+MINUTES_CAP+") or limited"}${plus > EPS ? `; ${r1(plus)} more in ${plural(fill.rounds, "round")} of +1, starters then bench, the last pro-rated` : ""}`);
    if (fill.unassigned > 0.005) notes.push(`${r1(fill.unassigned)} minutes are not given to anyone: every man is limited, at his cap override or at ${GAME_MAX}, so the team adds to ${r1(T - fill.unassigned)}`);
  } else if (fill.gap < -EPS) {
    // Adam 9:50 AM 11-18: the plain bench first, then Bench+ men down toward their typical minutes, then starters above their floors; each man trimmed is named
    const who = (kind) => [...fill.cut].filter(([id, v]) => fill.how.get(id) === kind && v >= 0.05).map(([id, v]) => `${names.get(id)} -${r1(v)}`).join(", "), say = (kind) => (who(kind) ? ` (${who(kind)})` : "");
    notes.push(`The team's figures add to ${r1(fill.sum)}, ${r1(-fill.gap)} over ${T}${outWords}: ${fill.trimmed.bench > EPS || !(fill.trimmed.spot > EPS) ? `the plain bench trimmed by ${r1(fill.trimmed.bench)} in proportion to their figures${say("bench")}` : "the plain bench had nothing to give above their floors"}${fill.trimmed.spot > EPS ? `; the men moved up the bench gave ${r1(fill.trimmed.spot)} from their new spot's figure (named below)` : ""}${fill.trimmed.bench_plus > EPS ? `; the plain bench could not absorb it all, so Bench+ men were trimmed by ${r1(fill.trimmed.bench_plus)} toward their typical minutes${say("bench_plus")}` : ""}${fill.trimmed.starter > EPS ? `; then starters were trimmed by ${r1(fill.trimmed.starter)} above their floors${say("starter")}` : ""}${fill.trimmed.forced > EPS ? `; still over with every starter and Bench+ man at his season mean, so all of them were trimmed in proportion to their figures by ${r1(fill.trimmed.forced)}${say("forced")}` : ""}`);
    if (fill.untrimmed > 0.005) notes.push(`${r1(fill.untrimmed)} minutes over ${T} could not be trimmed: the starters and Bench+ men at their floors and the men no trim may touch add to ${r1(T + fill.untrimmed)}`);
  }
  return notes;
}
