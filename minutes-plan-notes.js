// The minutes plan's why-line and note words: the Out part wording, the five's part words, the plan notes, the close-game note and the Out keys, moved out of minutes-plan.js.
import { STARTER_OUT_SHARE } from "./predictor-core.js";
import { r1, signed } from "./minutes-plan.js";

/** One Out man's part of a man's figure for his why line (rule 3, G62): what the coach's split (or his column) gave him, and apart from it what he took of the five's given up minutes (Q76,
 *  Adam 12:18 PM 12-07; issue M-5, Adam 8:58 AM 12-09; code review 12-07: the five's part is never credited to the coach); a man in the five is told what share of his he keeps (cut: the cut
 *  ran; with STARTER_OUT_SHARE 0 he keeps none, so no line of his reaches here unless the five kept their share, which passes cut false). Pure. */
export function outPartWords(x, cut) {
  const own = x.v - x.five,
    how = x.coach ? "as his coach has split such minutes" : x.pos ? `the next down his ${x.pos} column` : "";
  const fivePart = x.five >= 0.05 ? `${signed(x.five)} ${FIVE_PART_WORDS}` : "";
  const ownPart = own >= 0.05 || !fivePart ? `${how}${cut ? `${how ? ", " : ""}${FIVE_OWN_WORDS}` : ""}` : "";
  if (!fivePart) return `${signed(x.v)} from ${x.from} Out, ${ownPart}`;
  return ownPart
    ? `${signed(own)} from ${x.from} Out, ${ownPart}, ${fivePart}`
    : `${signed(x.five)} from ${x.from} Out, ${FIVE_PART_WORDS}`;
}
// The five's cut in words (Q76 at 0.25; issue M-5, Adam 8:58 AM 12-09, at 0: the five get none of an Out man's minutes, the bench rotation all of them)
const FIVE_PART_WORDS =
  STARTER_OUT_SHARE > 0 ? "the five's part (Q76)" : "the five's share, all to the bench rotation (M-5)"; // a bench man's part that the five gave up
const FIVE_OWN_WORDS =
  STARTER_OUT_SHARE > 0
    ? `${STARTER_OUT_SHARE * 100}% of his share as one of the five (Q76)`
    : "none of it as one of the five (M-5)";
// the team's note when the five's cut moved anything (code review 12-07), after the list of who took the Out man's minutes
const FIVE_KEEP_WORDS =
  STARTER_OUT_SHARE > 0
    ? ` (the five keep ${STARTER_OUT_SHARE * 100}%, Q76; the rest to the bench rotation)`
    : " (none to the five: their share to the bench rotation, M-5)";

/** The team's notes on the rules (G62): each Out man's minutes and where they went, men the predictor lacks, the caps raised, a man with no figure. */
export function planNotes(P, F, starts, nameOf) {
  const notes = [];
  if (P.missing)
    notes.push(
      `The minutes predictor could not run for this team (${P.missing}): each man takes his depth chart's usual where it has one, else his minutes are missing`,
    );
  else if (P.empty)
    notes.push(
      "The minutes predictor has no box-score game of this team's yet: each man takes his depth chart's usual where it has one",
    );
  for (const sp of P.split ?? []) {
    if (sp.total < 0.05) continue;
    const keep = sp.five?.size ? FIVE_KEEP_WORDS : ""; // the five's cut moved minutes (Q76)
    // M-16 (Adam 4:29 PM 12-14; code review 12-14): the minutes held back from men whose figures already hold his absence, said apart (minutes-plan.js afterFiveCut)
    const held = sp.held >= 0.05 ? `; ${r1(sp.held)} held back, already in the figures of the men he has been out with (M-16)` : "";
    // the part of his minutes the men playing do not already have by their own figures is all that is handed out (predictor-alloc.js gapShare)
    const given = sp.total - (sp.held ?? 0) - (sp.covered ?? 0),
      his = sp.covered >= 0.05 ? `his ${r1(sp.total)} minutes, ${r1(given)} of them not already covered,` : `his ${r1(sp.total)} minutes`;
    if (sp.covered >= 0.05 && given < 0.05) {
      notes.push(
        `${sp.out} Out: his ${r1(sp.total)} minutes are already covered by the men playing, so nobody is handed any${held} (rule 3)`,
      );
      continue;
    }
    if (sp.coach) {
      notes.push(
        `${sp.out} Out: ${his} split as his coach has split them (${[...sp.coach]
          .sort((a, b) => b[1] - a[1])
          .map(([id, v]) => `${nameOf(id)} ${signed(v)}`)
          .join(", ")})${held}${keep} (rule 3)`,
      );
      continue;
    }
    const col = [...sp.col].filter(([, v]) => v >= 0.05).map(([id, v]) => `${nameOf(id)} ${signed(v)}`),
      fiveTo = [...(sp.fiveTo ?? [])].map(([id, v]) => `${nameOf(id)} ${signed(v)}`),
      colSeen = [...sp.col.keys()].some((k) => sp.seen?.has(k));
    const where = col.length
      ? `go down his ${sp.pos} column (${col.join(", ")})`
      : !sp.pos
        ? "have no column on our chart"
        : colSeen
          ? `go to nobody new in his ${sp.pos} column: its men already have him out in their figures`
          : `find nobody healthy under 36 in his ${sp.pos} column`;
    notes.push(
      `${sp.out} Out: ${his} ${where}${sp.wide >= 0.05 ? `; ${r1(sp.wide)} spread team-wide by the predictor's shares` : ""}${held}${fiveTo.length ? `; the five's part to the bench rotation outside the column (${fiveTo.join(", ")})` : ""}${keep} (rule 3)`,
    );
  }
  if (P.unplaced?.length)
    notes.push(
      `${P.unplaced.length} Out ${P.unplaced.length === 1 ? "man has" : "men have"} no place on our depth chart, so ${P.unplaced.length === 1 ? "his minutes go" : "their minutes go"} team-wide by the predictor's shares: ${P.unplaced.join(", ")}`,
    );
  const noGames = [...starts.values()].filter((x) => x.s.flag?.kind === "no_role_games"),
    awayOf = (x) => x.s.flag.other_team ?? null;
  const thin = noGames.filter((x) => !awayOf(x)).map((x) => `${x.m.name} ${r1(x.s.v)}`),
    moved = noGames.filter(awayOf).map((x) => `${x.m.name} ${r1(x.s.v)} (${awayOf(x)})`);
  if (thin.length)
    notes.push(
      `No games for this team this season, so the predictor's figure stands (a starter's level in the five), to check: ${thin.join(", ")}`,
    );
  if (moved.length)
    notes.push(
      `No games for this team yet, so the predictor's figure is from his games this season for his old team (R25), to check: ${moved.join(", ")}`,
    );
  const none = [...starts.values()].filter((x) => x.s.source === "none").map((x) => x.m.name);
  if (none.length)
    notes.push(
      `No figure of ours, so the team is fitted to 240 without ${none.length === 1 ? "him" : "them"} and its total is not worked: ${none.join(", ")}`,
    );
  if (F.raised)
    notes.push(
      `The caps could not hold 240, so they rose to 48 for this team: ${[...starts.values()]
        .filter((x) => (F.fit.get(x.m.id) ?? 0) > x.cap + 0.05)
        .map((x) => `${x.m.name} ${r1(F.fit.get(x.m.id))}`)
        .join(", ")}`,
    );
  if (F.short >= 0.05) notes.push(`This team is short of 240 by ${r1(F.short)}: nobody can take more under the caps`);
  if (P.close) notes.push(closeNote(P.close, starts, nameOf));
  if (P.normal) notes.push(...normalNotes(P.normal, F, nameOf));
  if (P.rested?.length)
    notes.push(`Sat healthy or had a token night in most of their last games, so no minutes while the rotation is filled without them: ${P.rested.map(nameOf).join(", ")}`);
  if (P.restedNoReport)
    notes.push("Tonight's injury report was not read for this team, so nobody is held at no minutes for sitting or token nights: a hurt man could not be told from a healthy one");
  if (P.zeroOuts?.length)
    notes.push(`Out, but would play no minutes if in, so nobody's minutes move for ${P.zeroOuts.length === 1 ? "him" : "them"}: ${P.zeroOuts.map(nameOf).join(", ")}`);
  if (P.ramp?.size)
    notes.push(
      `Return ramp (Adam 10:00 PM 12-10): ${[...P.ramp].map(([k, h]) => `${nameOf(k)} back from ${h.missed} games out, game ${h.k}, ${Math.round(h.share * 100)}% of his usual (${r1(h.from)} to ${r1(h.to)})`).join("; ")}; the minutes he gives up go to his teammates in the fit to 240`,
    );
  if (P.starter)
    notes.push(
      `Starter figure (setting ${P.starter.parts.join(", ")}; question M-15): ${P.starter.full ? "a full-strength night" : "a regular is Out"}; figure moved for ${P.starter.moved.map(nameOf).join(", ") || "nobody"}${P.starter.held >= 0.05 ? `; ${r1(P.starter.held)} minutes the fit would have added to the five went to the bench rotation` : ""}`,
    );
  return notes;
}

/** The team's notes on the two normal-minutes rules, only with one on (normal-minutes.js): the new starters, and the bench men held to what they normally play. n: runPredictor's `normal`. */
function normalNotes(n, F, nameOf) {
  const notes = [];
  if (n.fresh?.length)
    notes.push(`New to the five, so projected for what such men play when they start: ${n.fresh.map(([k, v]) => `${nameOf(k)} ${r1(v)}`).join(", ")}`);
  if (n.held?.length)
    notes.push(
      `Held to what bench men normally play, the rest to the other bench men, then the five: ${n.held.map(([k, v]) => `${nameOf(k)} (${r1(v)} to ${r1(F.fit.get(k) ?? 0)})`).join(", ")}`,
    );
  return notes;
}

/** The team's note on close-game minutes, only with its setting on (close-minutes.js; G62): the odds and where they came from, each starter's ceiling by game closeness, the men the pull moved. */
function closeNote(c, starts, nameOf) {
  const i = c.input,
    pct = (v) => `${Math.round(v * 100)}%`,
    odds = `close ${pct(i.odds.close)}, blowout ${pct(i.odds.blow)}`;
  const from =
    i.from === "line"
      ? `line ${i.line > 0 ? "+" : ""}${r1(i.line)}, spread ${r1(i.sd)}: ${odds}`
      : `no line for this game, so the season's share of games: ${odds}`;
  const caps = [...starts.values()]
    .filter((x) => x.personal !== null && x.personal !== undefined)
    .map((x) => `${x.m.name} ${r1(x.cap)}`); // the ceiling the fit holds him to (his starter mean the floor)
  const kept = [...starts.values()]
    .filter((x) => x.tier === "starter" && (x.personal === null || x.personal === undefined))
    .map((x) => x.m.name);
  return `Close-game minutes (setting ${i.mode}; ${from}): starters' ceilings ${caps.join(", ") || "none"}${kept.length ? `; too few close starts, so 36: ${kept.join(", ")}` : ""}${i.mode === "pull" ? (c.full ? `; pulled toward them at full strength: ${c.pulled.map(nameOf).join(", ") || "nobody"}` : "; a regular is Out, so no pull") : ""}${i.problem ? `; ${i.problem}` : ""}`;
}

/** A man's predictor key for an Out man's chart key (rule 3): board men by DraftKings id, off-board men ("out:<name key>") by name against the Out list. outs: [{ lid, name, name_key, key }];
 *  name_key is the server's (tier-core.js), as this module runs in the browser too and never loads server/lib (code review of 12-04). An Out man with none has no column: his minutes go team-wide, named. */
export function outKeys(outs, keyOfId) {
  const byName = new Map(outs.filter((o) => o.key && o.name_key).map((o) => [`out:${o.name_key}`, o.key]));
  return (k) => (String(k).startsWith("out:") ? (byName.get(k) ?? null) : keyOfId(k));
}
