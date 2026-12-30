// The minutes plan's note words: the plan's notes and the close-game note (minutes-plan.js).
import { r1 } from "./minutes-plan.js?v=024758a55451";

/** One Out man's note: the minutes he plays in his usual role, open tonight at his spots (rule 3). sp: minutes-plan.js runPredictor's split. */
const outNote = (sp) =>
  `${sp.out} Out: his ${r1(sp.total)} minutes are open tonight to the men who play his spots (rule 3)`;

/** The men whose figure is not from games for this team, or who have none, in the team's notes. */
function menNotes(men, byId) {
  const notes = [],
    entries = men.map((m) => ({ name: m.name, e: byId.get(m.id) })),
    noGames = entries.filter((x) => x.e.flag?.kind === "no_role_games"),
    thin = noGames.filter((x) => !x.e.flag.other_team).map((x) => `${x.name} ${r1(x.e.auto)}`),
    moved = noGames.filter((x) => x.e.flag.other_team).map((x) => `${x.name} ${r1(x.e.auto)} (${x.e.flag.other_team})`),
    none = entries.filter((x) => x.e.source === "none").map((x) => x.name);
  if (thin.length)
    notes.push(
      `No games for this team this season, so the predictor's figure stands (a starter's level in the five), to check: ${thin.join(", ")}`,
    );
  if (moved.length)
    notes.push(
      `No games for this team yet, so the predictor's figure is from his games this season for his old team (R25), to check: ${moved.join(", ")}`,
    );
  if (none.length)
    notes.push(
      `No figure of ours, so the team's minutes are worked without ${none.length === 1 ? "him" : "them"} and its total is not worked: ${none.join(", ")}`,
    );
  return notes;
}

/** The notes on the rules that moved a man in the run (n: predictor-core.js predictTeamMinutes' notes). */
function runNotes(n, nameOf) {
  const notes = [],
    named = (ids) => ids.map(nameOf).join(", ");
  if (n.fresh.size)
    notes.push(
      `Not usual starters, so they go up as far as this team's starters at the spot play: ${[...n.fresh].map(([k, v]) => `${nameOf(k)} (${v.spot}, ${r1(v.upper)})`).join(", ")}`,
    );
  if (n.zeroed.length)
    notes.push(`More minutes claimed than the game has, so the last men in the order get none: ${named(n.zeroed)}`);
  if (n.rested.length)
    notes.push(
      `Sat healthy or had a token night in most of their last games, so no minutes while the rotation is filled without them: ${named(n.rested)}`,
    );
  if (n.unneeded?.length)
    notes.push(`Out of tonight's rotation, as the men ahead of them already fill the game: ${named(n.unneeded)}`);
  if (n.no_report)
    notes.push(
      "Tonight's injury report was not read for this team, so nobody is held at no minutes for sitting or token nights: a hurt man could not be told from a healthy one",
    );
  if (n.unmoved.length)
    notes.push(
      `Out, but would not be in the rotation if in, so nobody's minutes move for ${n.unmoved.length === 1 ? "him" : "them"}: ${named(n.unmoved)}`,
    );
  if (n.ramp.size)
    notes.push(
      `Return ramp (Adam 10:00 PM 12-10): ${[...n.ramp].map(([k, h]) => `${nameOf(k)} back from ${h.missed} games out, game ${h.k}, ${Math.round(h.share * 100)}% of ${h.own ? "his own high" : "his usual"} (${r1(h.from)} to ${r1(h.to)})`).join("; ")}; the minutes he gives up are open to his teammates`,
    );
  return notes;
}

/** The team's notes on the rules (G62). P: minutes-plan.js runPredictor's; byId: the entries; short: the minutes nobody could take. */
export function planNotes({ P, men, byId, short, nameOf }) {
  const notes = [];
  if (P.missing)
    notes.push(
      `The minutes predictor could not run for this team (${P.missing}): each man takes his depth chart's usual where it has one, else his minutes are missing`,
    );
  else if (P.empty)
    notes.push(
      "The minutes predictor has no box-score game of this team's yet: each man takes his depth chart's usual where it has one",
    );
  const ran = !P.missing && !P.empty;
  if (ran) notes.push(...P.split.filter((sp) => sp.total >= 0.05).map(outNote));
  notes.push(...menNotes(men, byId));
  if (short >= 0.05) notes.push(`This team is short of 240 by ${r1(short)}: nobody on the bench can take more`);
  if (ran) notes.push(...runNotes(P.notes, nameOf));
  return notes;
}
