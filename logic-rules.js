// The check of Adam's optimizer logic rules (settings.logic), one copy for the engine (lineup/optimize.js imports and re-exports it), the app's kept
// settings (slate/opt-settings.js) and the optimizer panel's Rules section (logic-screen.js), which refuses a rule with the same sentence before
// anything is sent. It lives beside the page's files because the page can load only files from server/board. Pure: no DOM, no storage.
import { SLOTS } from "./slots.js?v=77fb791ca073";

const N = SLOTS.length;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isPlain = (v) => v != null && typeof v === "object" && !Array.isArray(v);

/*
 * settings.logic: Adam's optimizer rules, stage 1 of the shared design (claude-rules handoff/optimizer-rules-spec-2026-12-24.md; his order of 2:13 PM 12-24).
 * A list, in his order, of at most LOGIC_MAX_RULES rules:
 *   { id, name, on, kind: "group", set: SET, min?, max? }
 *       at least min and at most max men of SET in every lineup; min equal to max is "exactly".
 *   { id, name, on, kind: "if", when: COND, then: [EFFECT, ...] }
 *       in every lineup where COND holds, every EFFECT holds.
 * id: text of 1 to 40 characters, unique in the list. name: text of at most 80 characters. on: true or false; an off rule is kept and never read by a search.
 * SET: { men: [dk_id, ...] } (1 to 30 named men), or one or more of { team: "BOS", game: "BOS@NYK", position: "PG" }, the men matching every one given.
 *   A man is at a position when it is among his DraftKings roster positions (PG, SG, SF, PF, C, G, F, UTIL), so { team, position } is a position on a team.
 * COND: { type: "has", man: dk_id }                    he is in the lineup;
 *     | { type: "count", set: SET, min?, max? }        at least min and at most max men of SET are in it (a team's or a game's set: that team or game has so many men in it);
 *     | { type: "and", of: [COND, ...] } | { type: "or", of: [COND, ...] }   1 to 10 parts;
 *     | { type: "not", of: COND }.
 *   A rule's condition is at most LOGIC_MAX_DEPTH levels deep and has at most LOGIC_MAX_TESTS parts in all.
 * EFFECT (1 to 10 a rule): { type: "atLeast", set: SET, n: 1-8 } | { type: "atMost", set: SET, n: 0-8 } | { type: "forbid", set: SET }
 *     | { type: "boost", set: SET | REL, pct }   stage 2: in a lineup where the condition holds, the men of the set who are in it score their projection
 *       raised (pct above 0) or cut (below 0) by pct percent, pct a number from BOOST_MIN_PCT to BOOST_MAX_PCT and not 0. Only the optimizer's scoring of that
 *       lineup changes: published projections, ranks and the player list never do. Raises and cuts on one man multiply; his adjusted projection is never below 0.
 * REL (boost effects only): { rel: "teammates" | "opponents", of: dk_id, position? }, the named man's teammates (never himself) or the men of the other team in his
 *   game, at that position when one is given.
 * Every count is a whole number from 0 to 8, a min and a max at least one of them given, never a min above its max. A field not named here is refused, and every
 * refusal is one plain sentence naming the rule.
 * In a build (optimize.js logicPlan): a man who is Out, excluded, cannot be scored or is not on the slate is dropped from a rule's sets, which stays on for the rest
 * with a note, and the rule is switched off with a note when a set is left with none or its condition needs him in the lineup (optimize.js trimRule); a rule
 * naming a team or game not on the slate is switched off by itself with a note; a rule his locked, hand-picked or pinned men already break is set aside, since they win, with a note; when no lineup can meet the rules in force,
 * the note names the rules that collide. result.logic then says, per rule, its state and how many lineups it touched (logicReport).
 */
export const LOGIC_MAX_RULES = 40;
export const LOGIC_MAX_DEPTH = 6;
export const LOGIC_MAX_TESTS = 60;
export const LOGIC_MAX_EFFECTS = 10,
  LOGIC_MAX_PARTS = 10,
  LOGIC_MAX_MEN = 30;
const LOGIC_RULE_KEYS = {
  group: ["id", "name", "on", "kind", "set", "min", "max"],
  if: ["id", "name", "on", "kind", "when", "then"],
};
const LOGIC_COND_KEYS = {
  has: ["type", "man"],
  count: ["type", "set", "min", "max"],
  and: ["type", "of"],
  or: ["type", "of"],
  not: ["type", "of"],
};
const LOGIC_EFFECT_KEYS = {
  atLeast: ["type", "set", "n"],
  atMost: ["type", "set", "n"],
  forbid: ["type", "set"],
  boost: ["type", "set", "pct"],
};
/** The range of a raise or cut, in percent: a cut can take a man to 0, a raise can treble him. */
export const BOOST_MIN_PCT = -100;
export const BOOST_MAX_PCT = 200;
/** The relative sets a raise or cut can name, read from the man it names. */
export const BOOST_REL = ["teammates", "opponents"];
const isDkId = (v) => typeof v === "string" && /^\d{1,12}$/.test(v);
const shortText = (v) => JSON.stringify(String(v).slice(0, 40));
const extraKey = (o, allowed) => Object.keys(o).find((k) => !allowed.includes(k));

/** Why a set cannot be used, or null. */
function logicSetProblem(set) {
  if (!isPlain(set)) return "a set must be an object of named men, or of a team, a game or a position.";
  if (Object.hasOwn(set, "men")) {
    if (Object.keys(set).length !== 1) return "a set of named men takes no team, game or position as well.";
    const men = set.men;
    if (!Array.isArray(men) || !men.length || men.length > LOGIC_MAX_MEN || !men.every(isDkId))
      return `a set of named men must list 1 to ${LOGIC_MAX_MEN} DraftKings ids.`;
    return new Set(men).size === men.length ? null : "a set names the same man twice.";
  }
  const extra = extraKey(set, ["team", "game", "position"]);
  if (extra) return `a set has a field it does not take: ${shortText(extra)}.`;
  if (!Object.keys(set).length) return "a set needs named men, or a team, a game or a position.";
  if (set.team != null && !(typeof set.team === "string" && /^[A-Z]{2,4}$/.test(set.team)))
    return `a set's team ${shortText(set.team)} is not a team code.`;
  if (set.game != null && !(typeof set.game === "string" && /^[A-Z]{2,4}@[A-Z]{2,4}$/.test(set.game)))
    return `a set's game ${shortText(set.game)} is not a game such as BOS@NYK.`;
  if (set.position != null && !SLOTS.includes(set.position))
    return `a set's position ${shortText(set.position)} is not one of ${SLOTS.join(", ")}.`;
  return null;
}

/** Why a { min?, max? } count cannot be used, or null. */
function logicRangeProblem(o) {
  if (o.min == null && o.max == null) return "a count needs a min, a max or both.";
  if ((o.min != null && !isInt(o.min, 0, N)) || (o.max != null && !isInt(o.max, 0, N)))
    return `a count's min and max must be whole numbers from 0 to ${N}.`;
  return o.min != null && o.max != null && o.min > o.max
    ? `a count's min (${o.min}) is above its max (${o.max}).`
    : null;
}

/** Why a condition cannot be used, or null; tests counts its parts across the whole rule. */
function logicCondProblem(c, depth, tests) {
  if (depth > LOGIC_MAX_DEPTH) return `its condition is nested more than ${LOGIC_MAX_DEPTH} levels deep.`;
  if (++tests.n > LOGIC_MAX_TESTS) return `its condition has more than ${LOGIC_MAX_TESTS} parts.`;
  if (!isPlain(c)) return "a condition must be an object.";
  if (!Object.hasOwn(LOGIC_COND_KEYS, c.type))
    return 'a condition\'s type must be "has", "count", "and", "or" or "not".';
  const extra = extraKey(c, LOGIC_COND_KEYS[c.type]);
  if (extra) return `a "${c.type}" condition has a field it does not take: ${shortText(extra)}.`;
  if (c.type === "has") return isDkId(c.man) ? null : 'a "has" condition needs a DraftKings id as its man.';
  if (c.type === "count") return logicSetProblem(c.set) ?? logicRangeProblem(c);
  if (c.type === "not") return logicCondProblem(c.of, depth + 1, tests);
  if (!Array.isArray(c.of) || !c.of.length || c.of.length > LOGIC_MAX_PARTS)
    return `an "${c.type}" condition needs a list of 1 to ${LOGIC_MAX_PARTS} conditions.`;
  for (const x of c.of) {
    const why = logicCondProblem(x, depth + 1, tests);
    if (why) return why;
  }
  return null;
}

/** Why a relative set (a raise or cut's "his teammates" or "his opponents") cannot be used, or null. */
function logicRelProblem(set) {
  const extra = extraKey(set, ["rel", "of", "position"]);
  if (extra) return `a set of his teammates or opponents has a field it does not take: ${shortText(extra)}.`;
  if (!BOOST_REL.includes(set.rel)) return 'a relative set\'s rel must be "teammates" or "opponents".';
  if (!isDkId(set.of))
    return "a set of his teammates or opponents needs the DraftKings id of the man they are read from.";
  if (set.position != null && !SLOTS.includes(set.position))
    return `a set's position ${shortText(set.position)} is not one of ${SLOTS.join(", ")}.`;
  return null;
}

/** Why an effect cannot be used, or null. */
function logicEffectProblem(e) {
  if (!isPlain(e) || !Object.hasOwn(LOGIC_EFFECT_KEYS, e.type))
    return 'an effect must be an object of type "atLeast", "atMost", "forbid" or "boost".';
  const extra = extraKey(e, LOGIC_EFFECT_KEYS[e.type]);
  if (extra) return `an "${e.type}" effect has a field it does not take: ${shortText(extra)}.`;
  if (e.type === "atLeast" && !isInt(e.n, 1, N)) return `an "atLeast" effect needs n, a whole number from 1 to ${N}.`;
  if (e.type === "atMost" && !isInt(e.n, 0, N)) return `an "atMost" effect needs n, a whole number from 0 to ${N}.`;
  if (e.type === "boost") {
    if (typeof e.pct !== "number" || !Number.isFinite(e.pct) || e.pct < BOOST_MIN_PCT || e.pct > BOOST_MAX_PCT)
      return `a raise or cut needs a percent from ${BOOST_MIN_PCT} to ${BOOST_MAX_PCT}.`;
    if (e.pct === 0) return "a raise or cut of 0% changes nothing; give it a percent.";
    if (isPlain(e.set) && Object.hasOwn(e.set, "rel")) return logicRelProblem(e.set);
  }
  return logicSetProblem(e.set);
}

/** Why one rule cannot be used, or null; ids collects the ids seen so far. */
function logicRuleProblem(rule, x, ids) {
  const at = `Logic rule ${x + 1}`;
  if (!isPlain(rule)) return `${at} must be an object.`;
  if (typeof rule.id !== "string" || !rule.id.length || rule.id.length > 40)
    return `${at} needs an id of 1 to 40 characters.`;
  if (ids.has(rule.id)) return `${at} has the id ${shortText(rule.id)}, which another rule has too.`;
  ids.add(rule.id);
  if (typeof rule.name !== "string" || rule.name.length > 80) return `${at} needs a name of at most 80 characters.`;
  const label = `Logic rule ${x + 1} (${shortText(rule.name || rule.id)})`;
  if (typeof rule.on !== "boolean") return `${label} needs "on" set to true or false.`;
  if (!Object.hasOwn(LOGIC_RULE_KEYS, rule.kind)) return `${label} must be of kind "group" or "if".`;
  const extra = extraKey(rule, LOGIC_RULE_KEYS[rule.kind]);
  if (extra) return `${label} has a field a ${rule.kind} rule does not take: ${shortText(extra)}.`;
  const why =
    rule.kind === "group"
      ? (logicSetProblem(rule.set) ?? logicRangeProblem(rule))
      : (logicCondProblem(rule.when, 1, { n: 0 }) ??
        (!Array.isArray(rule.then) || !rule.then.length || rule.then.length > LOGIC_MAX_EFFECTS
          ? `it needs a list of 1 to ${LOGIC_MAX_EFFECTS} effects under "then".`
          : rule.then.map(logicEffectProblem).find(Boolean)));
  return why ? `${label}: ${why}` : null;
}

/** Checks settings.logic's shape, needing no slate (opt-settings.js keeps the list under the same check): { rules } (the list as given) or { error }. Pure. */
export function readLogic(list) {
  if (list == null) return { rules: [] };
  if (!Array.isArray(list)) return { error: "Logic rules must be a list." };
  if (list.length > LOGIC_MAX_RULES)
    return { error: `At most ${LOGIC_MAX_RULES} logic rules can be kept; this list has ${list.length}.` };
  const ids = new Set();
  for (let x = 0; x < list.length; x++) {
    const why = logicRuleProblem(list[x], x, ids);
    if (why) return { error: why };
  }
  return { rules: list };
}
