// GM Mode's one or two sentences about a team tonight (Adam 1:15-3:17 PM 12-16), written from gm-model.js teamModel's facts: first what matters most (the big men out, the new ones first; a big man back or
// Questionable), then what follows from it (who runs the point, who starts in his place). Each is only ever a plain reading of a fact on the cards under it, and says less rather than guess; a team with its
// usual starters and nobody to name gets "The usual five." and nothing more. Pure.
import { gameOut, ordinal, runsPoint, ROLE_GONE, SEATS } from "./gm-model.js?v=1eb5455001cf";

/** The longest sentence that keeps to one line beside the team's name. */
export const LINE_MAX = 64;
/** The most names in one sentence: the biggest men; every one is on the cards. */
const NAMES_MAX = 3;
/** Bench minutes that are a starter's. */
const STARTER_MIN = 30;
/** A bench man's rise over his usual that a sentence names when an absence leaves nobody new in the five. */
const RISE_MIN = 6;
/** The biggest three sizes are big men; the smallest named size is a role player. */
const BIG = 3;
/** A man out is said in the sentences only when he is a star or a key player (sizes 1 and 2) or a starter who is missing (Adam 5:49 PM 12-18: nobody lesser). */
const KEY = 2;

const list = (words, join = "and") =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} ${join} ${words.at(-1)}`;
const names = (men) => men.slice(0, NAMES_MAX).map((m) => m.say);
const isNew = (m) => gameOut(m) === 1;
const isSettled = (m) => gameOut(m) >= ROLE_GONE;
const byWeight = (a, b) => b.weight - a.weight;

const areIs = (men) => (men.length > 1 ? "are" : "is");
/** The first `shown` of the men by name and the rest counted: "Curry, Melton and 1 more". */
const counted = (men, shown = NAMES_MAX) =>
  list([...men.slice(0, shown).map((m) => m.say), ...(men.length > shown ? [`${men.length - shown} more`] : [])]);
const stillOut = (men, shown) => `${counted(men, shown)} ${areIs(men)} still out`;

/** The men new out tonight, `shown` of them by name: "Gillespie is out, new tonight", "Wing and Forward are out, both new tonight". */
function freshClause(men, shown) {
  if (men.length === 1)
    return men[0].why.word === "Rest" ? `${men[0].say} is resting tonight` : `${men[0].say} is out, new tonight`;
  return `${counted(men, shown)} are out, ${men.length === 2 ? "both" : "all"} new tonight`;
}
/** The men out for longer, with nobody new: "No Banchero, no Wagner" (joined to another clause, "No Banchero or Wagner"), past `shown` names "No Banchero, Wagner or Suggs, and 1 more out". */
function goneClause(men, shown, joined) {
  const say = men.slice(0, shown).map((m) => m.say);
  if (men.length > shown) return `No ${list(say, "or")}, and ${men.length - shown} more out`;
  return say.length === 2 && !joined ? `No ${say[0]}, no ${say[1]}` : `No ${list(say, "or")}`;
}
/**
 * The men out: { words, later }. Every starter who is missing is named or counted, as many by name as the line has room for; a lesser man is named only where there is room. The new ones come first, and those
 * out longer follow in the same line ("Harris is out, new tonight. Fox is still out"); with no room left for any of them they are `later`, for the second sentence. men: new first, then the bigger.
 */
function outClause(men, joined = false) {
  const said = men.filter((m, i) => i < NAMES_MAX || m.missing),
    fresh = said.filter(isNew),
    old = said.filter((m) => !isNew(m));
  let best = { words: null, later: [] };
  if (!said.length) return best;
  for (let room = NAMES_MAX; room > 0; room--) {
    const left = room - Math.min(room, fresh.length);
    const words = !fresh.length
      ? goneClause(old, room, joined)
      : [freshClause(fresh, room), old.length && left ? stillOut(old, left) : null].filter(Boolean).join(". ");
    best = { words, later: fresh.length && !left ? men.filter((m) => !isNew(m)).slice(0, NAMES_MAX) : [] };
    if (words.length <= LINE_MAX) break;
  }
  return best;
}
const doubtfulClause = (men) => (men.length ? `${counted(men)} ${areIs(men)} Doubtful` : null);

/** The Questionable: "Duren is Questionable after 23 games out" (joined to another clause, "Duren is Questionable"), "Wembanyama and Harper are Questionable". Never that one of them is back: he may not play. */
function questionClause(men, joined = false) {
  if (!men.length) return null;
  const [m] = men;
  if (men.length === 1 && m.back?.game === 1 && !joined)
    return `${m.say} is Questionable after ${m.back.missed} games out`;
  return `${counted(men)} ${areIs(men)} Questionable`;
}
/** The big men just back: "LaVine is back after 6 games out", "Mobley is in his 4th game back". A rookie with no game before it is back from nothing, so nothing is said. */
function backClause(men) {
  if (!men.length) return null;
  if (men.length > 1) return `${list(names(men))} are just back`;
  const [{ say, back }] = men;
  if (back.game > 1) return `${say} is in his ${ordinal(back.game)} game back`;
  return back.first ? `${say} makes his season debut` : `${say} is back after ${back.missed} games out`;
}

/**
 * What follows from the men out (or from a change of the five with nobody out): who has the point when the usual point guard is out, who starts and in whose place, a bench man on a starter's minutes; with
 * nobody new in the five, whose minutes rise. A Questionable man is never the answer: he may not play. single: the one man the first sentence is about (then "in his place" can only mean him), or null.
 */
function follows(t, outs, single) {
  const starters = t.five.map((x) => x.man).filter(Boolean),
    sure = starters.filter((m) => !m.q),
    point = outs.find(runsPoint),
    pg = [t.five[0].man, ...starters].find((m) => m?.dk.includes(SEATS[0])); // a forward the chart had to seat at the point is not said to run it
  const bits = [];
  let fills = sure.filter((m) => m.state === "fill").sort(byWeight);
  if (point && pg && !pg.q && (point.size <= 2 || pg.weight < point.weight)) {
    bits.push(`${pg.say} ${isNew(point) ? "takes over at" : "runs"} the point`);
    fills = fills.filter((m) => m !== pg);
  }
  if (fills.length) {
    const who = list(names(fills)),
      gone = outs.filter((m) => m.missing);
    if (!outs.length) {
      // with nobody out, only a plain swap is said; anything else the cards show, and a sentence would only raise the question
      const down = [...t.benched].sort(byWeight);
      return down.length === fills.length && fills.length < NAMES_MAX
        ? `${who} start${fills.length > 1 ? "" : "s"} over ${list(names(down))}`
        : null;
    }
    const place =
      bits.length || fills.length > 1
        ? ""
        : gone.length === 1
          ? gone[0] === single
            ? " in his place"
            : ` in ${gone[0].say}'s place`
          : "";
    bits.push(`${who} start${fills.length > 1 ? "" : "s"}${place}`);
  }
  if (!outs.length) return null;
  const bench = Object.values(t.bench)
    .flat()
    .filter((m) => !m.q && !m.back);
  if (bits.length < 2) {
    const big = bench.filter((m) => m.min >= STARTER_MIN).sort((a, b) => b.min - a.min)[0];
    if (big) bits.push(`${big.say} plays starter minutes`);
  }
  if (!bits.length) {
    const up = bench
      .filter((m) => m.move >= RISE_MIN)
      .sort((a, b) => b.move - a.move)
      .slice(0, 2);
    if (up.length) bits.push(`${list(names(up))} get${up.length > 1 ? "" : "s"} more minutes`);
  }
  return bits.length ? list(bits) : null;
}

/** The most men a "who gains" line names. */
const GAIN_NAMES = 3;
/**
 * The small line under a Questionable man: who gains if he sits, "McLaughlin starts +20, Bryant +9" (his minutes more), a starter at another position than his named with it ("starts at PG": the five moves over, he does not take his place). gains: gm-model.js gainsIf's, already in the order to say them; say(id) -> his name as said, or null for
 * a man who is not the team's (then he is not named). null with nobody to name. Pure.
 */
export function gainWords(gains, say) {
  const named = gains.map((g) => ({ ...g, name: say(g.id) })).filter((g) => g.name);
  if (!named.length) return null;
  return named
    .slice(0, GAIN_NAMES)
    .map(
      (g) =>
        `${g.name}${g.starts ? ` starts${g.at ? ` at ${g.at}` : ""}` : ""}${g.starts && !(g.more > 0) ? "" : ` +${g.more}`}`,
    )
    .join(", ");
}

/**
 * A gainWords line taken apart, for the card that shows the fill-in on his own line: { fills: [{ name, at, more }] (the men who start, as said; more: his minutes more, 0 when not said), rest: what is left of the line, or null }. A line this file did not write has no fills. Pure.
 */
export function splitGains(words) {
  const fills = [],
    rest = [];
  for (const piece of words ? words.split(", ") : []) {
    const hit = /^(.+) starts(?: at (\S+))?(?: \+(\d+))?$/.exec(piece);
    if (hit) fills.push({ name: hit[1], at: hit[2] ?? null, more: Number(hit[3] ?? 0) });
    else rest.push(piece);
  }
  return { fills, rest: rest.length ? rest.join(", ") : null };
}

/** What a what-if is called, in place of the team's sentences: "If Poeltl sits and Barnes plays". sits, plays: the names as said. Pure. */
export function whatIfWords(sits, plays) {
  const part = (men, one, more) => (men.length ? `${list(men)} ${men.length > 1 ? more : one}` : null);
  return `If ${[part(sits, "sits", "sit"), part(plays, "plays", "play")].filter(Boolean).join(" and ")}`;
}

const sentence = (words) => `${words[0].toUpperCase()}${words.slice(1)}.`;

/**
 * The team's sentences, at most two, none over LINE_MAX where it can be said shorter: [first, second?]. t: gm-model.js teamModel. [] when nothing is sure enough to say. Pure.
 */
export function teamSentences(t) {
  const outs = Object.values(t.outs).flat(),
    allBig = outs
      .filter((m) => !m.doubtful && !m.sat && (m.size <= KEY || m.missing))
      .sort((a, b) => Number(isNew(b)) - Number(isNew(a)) || byWeight(a, b)),
    current = allBig.filter((m) => m.size < BIG || m.missing || !isSettled(m)), // a lesser man long gone who is no starter is said only when nobody else of size is out
    big = current.length ? current : allBig,
    doubtful = outs.filter((m) => m.doubtful && (m.size <= KEY || m.missing)).sort(byWeight);
  const asked = [...t.men.filter((m) => m.q), ...outs.filter((m) => m.sat)].sort(byWeight), // one his odds sit is Questionable all the same, never ruled out
    askedBig = asked.filter((m) => m.starter || m.missing || m.size <= BIG),
    back = t.men.filter((m) => m.state === "back" && m.size <= BIG && !(m.back.first && m.rookie)).sort(byWeight);

  // the usual starters with only long-settled, lesser absences: nothing has changed
  const unchanged =
      t.usualFive === true &&
      big.length > 0 &&
      big.length < NAMES_MAX &&
      big.every((m) => m.size === BIG && isSettled(m)),
    { words, later } = outClause(big),
    lead = unchanged ? `The usual five, still without ${list(names(big))}` : words;
  const facts = [
    [doubtful, doubtfulClause],
    [askedBig, questionClause],
    [back, backClause],
  ].filter(([men]) => men.length);
  let first = lead,
    second = null,
    joined = null;
  if (!first && facts.length) {
    const [men, clause] = facts.shift();
    first = clause(men);
  }
  if (first) {
    // one more fact joins a plain "No Cunningham" when the line has room; else it is the second sentence, before what follows from the men out
    if (facts.length && lead && !unchanged && big.length < NAMES_MAX && !big.some(isNew) && facts[0][0].length === 1) {
      const [men, clause] = facts[0],
        more = clause(men, true);
      joined = `${outClause(big, true).words}, and ${more}`;
      if (joined.length < LINE_MAX) {
        first = joined;
        facts.shift();
      } else joined = null;
    }
    second = facts.length
      ? facts[0][1](facts[0][0])
      : unchanged
        ? null
        : follows(t, big, big.length === 1 && !joined ? big[0] : null);
  } else {
    const change = follows(t, [], null);
    if (change) first = change;
    else if (t.usualFive) first = "The usual five";
    else if (t.five.every((x) => x.man)) first = "Nobody of note is out";
  }
  if (!second && !askedBig.length) second = questionClause(asked);
  if (later.length) second = [stillOut(later), second].filter(Boolean).join(". ");
  if (!first) [first, second] = [second, null];
  return [first, second].filter(Boolean).map(sentence);
}
