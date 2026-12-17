// The minutes plan's why-line and note words: an Out man's part of a man's figure, the plan's notes and the close-game note (minutes-plan.js).
import { r1, signed } from "./minutes-plan.js";

const FIVE_PART_WORDS = "the five's share, all to the bench rotation"; // a bench man's part that the five gave up

/** One Out man's part of a man's figure for his why line (rule 3, G62): what the coach's split gave him, and apart from it what he took of the minutes the five gave up, never credited to the coach. Pure. */
export function outPartWords(x) {
  const own = x.v - x.five,
    coach = `${signed(own)} from ${x.from} as his coach has split such minutes`;
  if (!(x.five >= 0.05)) return `${signed(x.v)} from ${x.from} as his coach has split such minutes`;
  return own >= 0.05 ? `${coach}, ${signed(x.five)} ${FIVE_PART_WORDS}` : `${signed(x.five)} from ${x.from}, ${FIVE_PART_WORDS}`;
}

/** One Out man's note: his minutes and who took them. sp: minutes-plan.js runPredictor's split. */
function outNote(sp, nameOf) {
  const held = sp.held >= 0.05 ? `; ${r1(sp.held)} held back, already in the figures of the men he has been out with` : "",
    given = sp.total - sp.held - sp.covered,
    mins = sp.deep ? `outside the rotation if in, so only his ${r1(sp.total)} deep-bench minutes` : `his ${r1(sp.total)} minutes`,
    his = sp.covered >= 0.05 ? `${mins}, ${r1(given)} of them not already covered,` : mins;
  if (given < 0.05) return `${sp.out} Out: ${sp.deep ? `outside the rotation if in, and his ${r1(sp.total)} deep-bench minutes` : mins} are already covered by the men playing, so nobody is handed any${held} (rule 3)`;
  const got = [...sp.got]
    .filter(([, v]) => v >= 0.05)
    .sort((a, b) => b[1] - a[1])
    .map(([id, v]) => `${nameOf(id)} ${signed(v)}`);
  return `${sp.out} Out: ${his} split as his coach has split them (${got.join(", ")})${held}${[...sp.five.values()].some((v) => v >= 0.05) ? " (none to the five: their share to the bench rotation)" : ""} (rule 3)`;
}

/** The men whose figure is not from games for this team, or who have none, in the team's notes. */
function menNotes(men, byId) {
  const notes = [],
    entries = men.map((m) => ({ name: m.name, e: byId.get(m.id) })),
    noGames = entries.filter((x) => x.e.flag?.kind === "no_role_games"),
    thin = noGames.filter((x) => !x.e.flag.other_team).map((x) => `${x.name} ${r1(x.e.auto)}`),
    moved = noGames.filter((x) => x.e.flag.other_team).map((x) => `${x.name} ${r1(x.e.auto)} (${x.e.flag.other_team})`),
    none = entries.filter((x) => x.e.source === "none").map((x) => x.name);
  if (thin.length) notes.push(`No games for this team this season, so the predictor's figure stands (a starter's level in the five), to check: ${thin.join(", ")}`);
  if (moved.length) notes.push(`No games for this team yet, so the predictor's figure is from his games this season for his old team (R25), to check: ${moved.join(", ")}`);
  if (none.length) notes.push(`No figure of ours, so the team is fitted to 240 without ${none.length === 1 ? "him" : "them"} and its total is not worked: ${none.join(", ")}`);
  return notes;
}

/** The notes on the rules that moved a man in the run (n: predictor-core.js predictTeamMinutes' notes). */
function runNotes(n, nameOf) {
  const notes = [],
    named = (ids) => ids.map(nameOf).join(", ");
  if (n.fresh.size) notes.push(`New to the five, so projected for what such men play when they start: ${[...n.fresh].map(([k, v]) => `${nameOf(k)} ${r1(v)}`).join(", ")}`);
  if (n.lifted.size)
    notes.push(`Held to what bench men normally play, the rest to the other bench men, then the five: ${[...n.lifted].map(([k, v]) => `${nameOf(k)} (${r1(v.from)} to ${r1(v.to)})`).join(", ")}`);
  if (n.rested.length) notes.push(`Sat healthy or had a token night in most of their last games, so no minutes while the rotation is filled without them: ${named(n.rested)}`);
  if (n.no_report) notes.push("Tonight's injury report was not read for this team, so nobody is held at no minutes for sitting or token nights: a hurt man could not be told from a healthy one");
  if (n.unmoved.length) notes.push(`Out, but would not be in the rotation if in, so nobody's minutes move for ${n.unmoved.length === 1 ? "him" : "them"}: ${named(n.unmoved)}`);
  if (n.ramp.size)
    notes.push(
      `Return ramp (Adam 10:00 PM 12-10): ${[...n.ramp].map(([k, h]) => `${nameOf(k)} back from ${h.missed} games out, game ${h.k}, ${Math.round(h.share * 100)}% of his usual (${r1(h.from)} to ${r1(h.to)})`).join("; ")}; the minutes he gives up go to his teammates in the fit to 240`,
    );
  return notes;
}

/** The team's notes on the rules (G62). P: minutes-plan.js runPredictor's; byId: the entries; raised, short: the fit's; personal(id): a starter's close-game ceiling, or null. */
export function planNotes({ P, men, byId, raised, short, personal, nameOf }) {
  const notes = [];
  if (P.missing) notes.push(`The minutes predictor could not run for this team (${P.missing}): each man takes his depth chart's usual where it has one, else his minutes are missing`);
  else if (P.empty) notes.push("The minutes predictor has no box-score game of this team's yet: each man takes his depth chart's usual where it has one");
  const ran = !P.missing && !P.empty;
  if (ran) notes.push(...P.split.filter((sp) => sp.total >= 0.05).map((sp) => outNote(sp, nameOf)));
  notes.push(...menNotes(men, byId));
  if (raised) {
    const over = men.map((m) => ({ name: m.name, e: byId.get(m.id) })).filter((x) => x.e.auto > x.e.ceiling + 0.05);
    notes.push(`The caps could not hold 240, so they rose to 48 for this team: ${over.map((x) => `${x.name} ${r1(x.e.auto)}`).join(", ")}`);
  }
  if (short >= 0.05) notes.push(`This team is short of 240 by ${r1(short)}: nobody can take more under the caps`);
  if (ran && P.close) notes.push(closeNote(P.close.input, men, byId, personal));
  if (ran) notes.push(...runNotes(P.notes, nameOf));
  return notes;
}

/** The team's note on close-game minutes (close-minutes.js; G62): the odds and where they came from, each starter's ceiling by game closeness. i: closeInput's. */
function closeNote(i, men, byId, personal) {
  const pct = (v) => `${Math.round(v * 100)}%`,
    odds = `close ${pct(i.odds.close)}, blowout ${pct(i.odds.blow)}`,
    from = i.from === "line" ? `line ${i.line > 0 ? "+" : ""}${r1(i.line)}, spread ${r1(i.sd)}: ${odds}` : `no line for this game, so the season's share of games: ${odds}`,
    five = men.filter((m) => byId.get(m.id).tier === "starter"),
    caps = five.filter((m) => personal(m.id) !== null).map((m) => `${m.name} ${r1(byId.get(m.id).ceiling)}`),
    kept = five.filter((m) => personal(m.id) === null).map((m) => m.name);
  return `Close-game minutes (${from}): starters' ceilings ${caps.join(", ") || "none"}${kept.length ? `; too few close starts, so 36: ${kept.join(", ")}` : ""}${i.problem ? `; ${i.problem}` : ""}`;
}
