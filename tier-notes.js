// The team notes on tiers.js step 5 (the fill to 240, the trim over it, the 36 cap and the lowest-starter check), moved out of tiers.js unchanged on 12-01 (its 600-line ceiling). Pure; runs in the
// browser too (the console page). Tests: the tiers tests through tierPlan.
import { MINUTES_CAP, GAME_MAX } from "./team-fill.js";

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
    notes.push(`The team's figures add to ${r1(fill.sum)}, ${r1(-fill.gap)} over ${T}${outWords}: the plain bench trimmed by ${r1(fill.trimmed.bench)} in proportion to their figures${say("bench")}${fill.trimmed.bench_plus > EPS ? `; the plain bench could not absorb it all, so Bench+ men were trimmed by ${r1(fill.trimmed.bench_plus)} toward their typical minutes${say("bench_plus")}` : ""}${fill.trimmed.starter > EPS ? `; then starters were trimmed by ${r1(fill.trimmed.starter)} above their floors${say("starter")}` : ""}${fill.trimmed.forced > EPS ? `; still over with every starter and Bench+ man at his season mean, so all of them were trimmed in proportion to their figures by ${r1(fill.trimmed.forced)}${say("forced")}` : ""}`);
    if (fill.untrimmed > 0.005) notes.push(`${r1(fill.untrimmed)} minutes over ${T} could not be trimmed: the starters and Bench+ men at their floors and the men no trim may touch add to ${r1(T + fill.untrimmed)}`);
  }
  return notes;
}
