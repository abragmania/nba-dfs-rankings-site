// The optimizer panel's Rules section (Adam's if-then order, 2:13 PM 12-24; stage 1 of claude-rules handoff/optimizer-rules-spec-2026-12-24.md): his rules
// as plain sentences, the editor that builds one as a sentence of choices, and what the last build did with each. The rule shape and its check are
// logic-rules.js (the engine's own copy). An editor draft holds what he has picked so far, incomplete parts included:
//   rule:  { id, name, on, kind: "group" | "if" | "stack", share, was, dir, n, n2, pct, set (group), when, then (if), n, back, team (stack) }
//            share: the percent of the lineups it must hold in as typed, or null for all of them. was: the saved rule the draft was opened from.
//            A group's max exposure (the saved kind "expo") is a group draft whose dir is "expo": at most pct percent of the lineups have n or more of the set.
//   set:   { by: "men" | "team" | "game" | "position" | "teampos" | "gamepos" | "price" | "saved" | "mates" | "opps" | "matespos" | "oppspos", men: [dk_id], team, game,
//            position, of (the man "his teammates" are read from), saved (a kept set no picker makes), and beside a team, game or position, or alone ("price"):
//            pdir ("" any price | "max" | "min" | "range"), p1, p2, odir ("" any ownership | "under" | "over" | "range"), o1, o2 }
//   cond:  { t: "has", not, man } | { t: "count", not, dir, n, n2, set } | { t: "all" | "any", not, of: [cond] }
//   effect:{ t: "atLeast" | "atMost" | "forbid" | "raise" | "cut", n, set }   (a raise or cut's n is its percent; stage 2, Adam 2:13 PM 12-24)
// dir is "atLeast", "atMost", "exactly" or "between" (n to n2); counts, prices and percents are kept as typed text until the rule is saved. The relative sets (his
// teammates, his opponents, a position on his team or the other team) are offered to the THEN part, and only once the IF part names a man. Ownership is offered in
// GPP only (V.gpp). Pure but for the HTML strings.
import { esc, logo } from "./board-util.js?v=2b29854e8487";
import { SLOTS, SALARY_CAP } from "./slots.js?v=2b29854e8487";
import { blockHead } from "./settings-panel.js?v=2b29854e8487";
import {
  readLogic,
  LOGIC_MAX_RULES,
  LOGIC_MAX_EFFECTS,
  LOGIC_MAX_PARTS,
  LOGIC_MAX_MEN,
  BOOST_MIN_PCT,
  BOOST_MAX_PCT,
  STACK_MIN_N,
  STACK_MAX_N,
  STACK_MIN_BACK,
  STACK_MAX_BACK,
  SHARE_MIN_PCT,
  SHARE_MAX_PCT,
  EXPO_MAX_PCT,
} from "./logic-rules.js?v=2b29854e8487";

const N = SLOTS.length;
/** How deep the editor lets groups of conditions nest (the root group is level 1); the engine's own cap (LOGIC_MAX_DEPTH) is checked at Save. */
export const UI_MAX_LEVEL = 3;
const DIRS = [
  ["atLeast", "at least"],
  ["atMost", "at most"],
  ["exactly", "exactly"],
  ["between", "between"],
];
/** A group's max exposure, the one more choice where a limit picks its direction: "[30] % of lineups at most have [1] or more of ...". */
const EXPO_DIR = ["expo", "% of lineups at most"];
const BYS = [
  ["men", "these players"],
  ["team", "a team"],
  ["game", "a game"],
  ["position", "a position"],
  ["teampos", "a position on a team"],
  ["gamepos", "a position in a game"],
];
const PRICES = [
  ["max", "at $X or less"],
  ["min", "at $X or more"],
  ["range", "from $X to $Y"],
];
const OWNS = [
  ["under", "under X% owned"],
  ["over", "over X% owned"],
  ["range", "over X% and under Y%"],
];
/** The sets read from a man named in the IF part: [by, words in the picker, rel, with a position]. */
const REL_BYS = [
  ["mates", "his teammates", "teammates", false],
  ["opps", "his opponents", "opponents", false],
  ["matespos", "a position on his team", "teammates", true],
  ["oppspos", "a position on the other team", "opponents", true],
];
const relBy = (by) => REL_BYS.find((r) => r[0] === by) ?? null;
const EFFECTS = [
  ["atLeast", "require at least"],
  ["atMost", "allow at most"],
  ["forbid", "leave out"],
  ["raise", "raise"],
  ["cut", "cut"],
];
const isBoost = (t) => t === "raise" || t === "cut";

const listWords = (names, last = "and") =>
  names.length < 3 ? names.join(` ${last} `) : `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plainName = (nameOf) => (id) => nameOf?.(id) ?? `player ${id}`;

// ---------- sentences (from the saved rule) ----------

/** A percent as typed: whole numbers bare, others to at most two places ("12.5"). */
const pctWords = (v) => String(Math.round(Math.abs(v) * 100) / 100);
const money = (v) => `$${v.toLocaleString("en-US")}`;

/** A set's price in words: "at $4,000 or less", "from $4,000 to $6,000"; "" with none. */
function priceWords({ salaryMin: lo = null, salaryMax: hi = null }) {
  if (lo == null) return hi == null ? "" : `at ${money(hi)} or less`;
  if (hi == null) return `at ${money(lo)} or more`;
  return lo === hi ? `at ${money(lo)}` : `from ${money(lo)} to ${money(hi)}`;
}

/** A set's ownership in words: "under 5% owned", "over 5% and under 30% owned"; "" with none. */
function ownWords({ ownUnder: under = null, ownOver: over = null }) {
  const parts = [
    over == null ? "" : `over ${pctWords(over)}%`,
    under == null ? "" : `under ${pctWords(under)}%`,
  ].filter(Boolean);
  return parts.length ? `${parts.join(" and ")} owned` : "";
}

/**
 * A set in words: named men, or "DEN PG players", "BOS@NYK players", "men at $4,000 or less", "BOS players under 5% owned"; a relative set as "his teammates",
 * "Jaylen Brown's C opponents" (him: the one man the IF part names, who is "his").
 */
export function setWords(set, nameOf, one = false, him = null) {
  if (set.men) return listWords(set.men.map(plainName(nameOf)));
  if (set.rel) {
    const whose = set.of === him ? "his" : `${plainName(nameOf)(set.of)}'s`;
    return `${whose} ${set.position ? `${set.position} ` : ""}${set.rel}`;
  }
  const where = [set.game, set.team, set.position].filter(Boolean).join(" ");
  const who = where ? `${where} player${one ? "" : "s"}` : one ? "man" : "men";
  const figures = [priceWords(set), ownWords(set)].filter(Boolean).join(" and ");
  return figures ? `${who} ${figures}` : who;
}

/** A { min, max } count in words: "at least 2", "exactly 1", "between 1 and 3". */
export function rangeWords({ min = null, max = null }) {
  if (min != null && max == null) return `at least ${min}`;
  if (min == null) return `at most ${max}`;
  return min === max ? `exactly ${min}` : `between ${min} and ${max}`;
}

/** "at most 2 of A and B", "at least 1 of his opponents", "at least 1 DEN player": a count of 1 names one player. */
const countPhrase = (range, set, nameOf, one = false, him = null) =>
  `${range} ${set.men || set.rel ? "of " : ""}${setWords(set, nameOf, one, him)}`;
const oneMan = (r) => (r.min ?? r.max) === 1 && (r.max ?? r.min) === 1;

/** A condition in words; a group inside another is put in brackets. */
export function condWords(c, nameOf, inner = false) {
  if (c.type === "has") return `${plainName(nameOf)(c.man)} is in the lineup`;
  if (c.type === "not" && c.of.type === "has") return `${plainName(nameOf)(c.of.man)} is not in the lineup`;
  if (c.type === "not") return `not (${condWords(c.of, nameOf)})`;
  if (c.type === "count")
    return `${countPhrase(rangeWords(c), c.set, nameOf, oneMan(c))} ${oneMan(c) && !c.set.men ? "is" : "are"} in the lineup`;
  const text = c.of.map((x) => condWords(x, nameOf, true)).join(c.type === "and" ? " and " : " or ");
  return inner && c.of.length > 1 ? `(${text})` : text;
}

/** An effect in words: "leave out Murray", "at least 2 DEN players", "cut LeBron James and Tyrese Maxey by 10%". him: as in setWords. */
export function effectWords(e, nameOf, him = null) {
  if (e.type === "forbid") return `leave out ${setWords(e.set, nameOf, false, him)}`;
  if (e.type === "boost")
    return `${e.pct > 0 ? "raise" : "cut"} ${setWords(e.set, nameOf, false, him)} by ${pctWords(e.pct)}%`;
  return countPhrase(e.type === "atLeast" ? `at least ${e.n}` : `at most ${e.n}`, e.set, nameOf, e.n === 1, him);
}

const condKnown = (c) =>
  c?.type === "has" || c?.type === "count"
    ? true
    : c?.type === "not"
      ? condKnown(c.of)
      : (c?.type === "and" || c?.type === "or") && Array.isArray(c.of) && c.of.every(condKnown);
const KNOWN_EFFECTS = ["atLeast", "atMost", "forbid", "boost"];
/** Whether this screen knows every part of a rule. One it does not know is shown by its name with On/Off and delete only. */
export function canEdit(rule) {
  if (rule.kind === "if")
    return condKnown(rule.when) && Array.isArray(rule.then) && rule.then.every((e) => KNOWN_EFFECTS.includes(e?.type));
  return ["group", "stack", "expo"].includes(rule.kind);
}

/** A rule's share of the lineups in words, "" when it holds in all of them. */
const shareWords = (rule) => (rule.share == null ? "" : `, in at least ${rule.share}% of lineups`);

/** A saved rule as one plain sentence, without its share of the lineups. */
function coreSentence(rule, nameOf) {
  if (!canEdit(rule)) return "This page cannot show or edit this rule";
  if (rule.kind === "group") return cap(countPhrase(rangeWords(rule), rule.set, nameOf, oneMan(rule)));
  if (rule.kind === "expo")
    return `At most ${rule.max}% of lineups have ${countPhrase(`${rule.n} or more`, rule.set, nameOf)}`;
  if (rule.kind === "stack")
    return `${rule.n} from ${rule.team ?? "one team"} needs ${rule.back} from ${rule.team ? "their opponent" : "the other"}`;
  const him = rule.when.type === "has" ? rule.when.man : null;
  return `If ${condWords(rule.when, nameOf)}, then ${listWords(rule.then.map((e) => effectWords(e, nameOf, him)))}`;
}

/** A saved rule as one plain sentence. nameOf: a man's name from his dk_id. */
export const ruleSentence = (rule, nameOf) => coreSentence(rule, nameOf) + shareWords(rule);

/** A raise or cut's percent as the quick sentence writes it: "+10%", "−12.5%" (a true minus sign). */
const signedPct = (pct) => `${pct > 0 ? "+" : "−"}${pctWords(pct)}%`;

/**
 * A rule of one of the two quick shapes as its short sentence (Adam 2:32 to 2:34 PM 12-26), else null: a group of named men reads as ruleSentence does
 * ("At most 1 of Devin Booker and Jamal Murray"); "if he is in, raise or cut named men" reads "If Cooper Flagg is in: Devin Booker −10%, Jalen Johnson +10%",
 * and with him not in, "If Cooper Flagg is NOT in: Devin Booker +10%". Its share of the lineups is not in it (listSentence).
 */
export function shortSentence(rule, nameOf) {
  if (rule.kind === "group") return rule.set?.men ? coreSentence(rule, nameOf) : null;
  if (rule.kind !== "if") return null;
  const not = rule.when?.type === "not",
    has = not ? rule.when.of : rule.when;
  if (has?.type !== "has" || !rule.then?.every((e) => e.type === "boost" && e.set?.men)) return null;
  const name = plainName(nameOf);
  return `If ${name(has.man)} is ${not ? "NOT in" : "in"}: ${rule.then.map((e) => `${listWords(e.set.men.map(name))} ${signedPct(e.pct)}`).join(", ")}`;
}

/** A rule as the list and the quick forms say it: its short sentence when it has one, else the long one. share false: its share is said beside it. */
const listSentence = (rule, nameOf, share = true) =>
  (shortSentence(rule, nameOf) ?? coreSentence(rule, nameOf)) + (share ? shareWords(rule) : "");

// ---------- drafts: the editor's state, to the rule and back ----------

/** Why a draft cannot be saved yet, thrown as a plain sentence. */
const refuse = (msg) => {
  throw Object.assign(new Error(msg), { draft: true });
};

export const blankSet = (by = "men", men = []) => ({
  by,
  men: [...men],
  team: "",
  game: "",
  position: "",
  of: "",
  pdir: "",
  p1: "",
  p2: "",
  odir: "",
  o1: "",
  o2: "",
});

/** The men the draft's IF part names ("is in" or "is not in"), each once in the order they appear: whom a raise's "his teammates" can be read from. */
export function draftMen(c) {
  const out = [];
  const walk = (x) => {
    if (x.t === "has") {
      if (x.man && !out.includes(x.man)) out.push(x.man);
    } else if (x.of) x.of.forEach(walk);
  };
  if (c) walk(c);
  return out;
}
export const blankCond = (t, not = false) =>
  t === "count"
    ? { t, not, dir: "atLeast", n: "", n2: "", set: blankSet() }
    : t === "all" || t === "any"
      ? { t, not, of: [blankCond("has")] }
      : { t: "has", not, man: "" };
export const blankEffect = () => ({ t: "forbid", n: "", set: blankSet() });

/** An id no rule in the list has. */
export function newRuleId(list, now = Date.now()) {
  const ids = new Set((list ?? []).map((r) => r.id));
  for (let k = 0; ; k++) {
    const id = `r${now.toString(36)}${k ? `-${k}` : ""}`;
    if (!ids.has(id)) return id;
  }
}

/** "Rule 3": the first such name the list does not use. */
export function nextRuleName(list) {
  const names = new Set((list ?? []).map((r) => r.name));
  for (let k = (list?.length ?? 0) + 1; ; k++) if (!names.has(`Rule ${k}`)) return `Rule ${k}`;
}

/** A game stack to start from: "3 from one team needs 1 from the other". */
const blankStack = () => ({ n: "3", back: "1", team: "" });

/** A new rule's draft; man (a dk_id) is picked in it already: the group's set, or the if-then rule's first condition. */
export function blankDraft(kind, list, man = null, now = Date.now()) {
  const base = { id: newRuleId(list, now), name: nextRuleName(list), on: true, kind, share: null };
  if (kind === "group")
    return { ...base, dir: "atMost", n: "", n2: "", pct: "", set: blankSet("men", man ? [man] : []) };
  if (kind === "stack") return { ...base, ...blankStack() };
  return {
    ...base,
    when: { t: "all", not: false, of: [{ t: "has", not: false, man: man ?? "" }] },
    then: [blankEffect()],
  };
}

/** A typed count: a whole number from lo to hi, or refused naming what it counts. */
function whole(text, what, lo = 0, hi = N) {
  const t = String(text ?? "").trim();
  if (!/^\d+$/.test(t) || +t < lo || +t > hi) refuse(`Type ${what} as a whole number from ${lo} to ${hi}.`);
  return +t;
}

/** A typed price ("4000", "$4,000") in dollars, or refused. */
function dollars(text) {
  const t = String(text ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+$/.test(t) || +t > SALARY_CAP)
    refuse(`Type each price as whole dollars up to ${money(SALARY_CAP)}, such as 4000.`);
  return +t;
}

/** A typed ownership percent, or refused. */
function ownPct(text) {
  const t = String(text ?? "").trim();
  if (!/^\d*\.?\d+$/.test(t) || +t > 100) refuse("Type each ownership as a percent from 0 to 100.");
  return +t;
}

/** A draft set's price and ownership as the rule's set carries them, {} with neither. */
function figuresOf(s) {
  const out = {};
  if (s.pdir === "max") out.salaryMax = dollars(s.p1);
  else if (s.pdir) out.salaryMin = dollars(s.p1);
  if (s.pdir === "range") out.salaryMax = dollars(s.p2);
  if (out.salaryMin > out.salaryMax)
    refuse(`The first price (${money(out.salaryMin)}) is above the second (${money(out.salaryMax)}).`);
  if (s.odir === "under") out.ownUnder = ownPct(s.o1);
  else if (s.odir) out.ownOver = ownPct(s.o1);
  if (s.odir === "range") out.ownUnder = ownPct(s.o2);
  if (out.ownOver >= out.ownUnder) refuse(`No player is both over ${out.ownOver}% and under ${out.ownUnder}% owned.`);
  return out;
}

/** A set's price and ownership as its draft holds them. */
function figuresDraft({ salaryMin: lo = null, salaryMax: hi = null, ownOver: over = null, ownUnder: under = null }) {
  const t = (v) => (v == null ? "" : String(v));
  return {
    pdir: lo != null && hi != null ? "range" : lo != null ? "min" : hi != null ? "max" : "",
    p1: t(lo ?? hi),
    p2: lo != null ? t(hi) : "",
    odir: over != null && under != null ? "range" : over != null ? "over" : under != null ? "under" : "",
    o1: t(over ?? under),
    o2: over != null ? t(under) : "",
  };
}

/** A typed share of the lineups: { share } (null: all of them, a blank box or 100) or { msg }. */
export function readShare(text) {
  const t = String(text ?? "").trim();
  if (t === "" || t === "100") return { share: null };
  return /^\d+$/.test(t) && +t >= SHARE_MIN_PCT && +t <= SHARE_MAX_PCT
    ? { share: +t }
    : {
        msg: `Not saved: type a whole number from ${SHARE_MIN_PCT} to ${SHARE_MAX_PCT}, or leave it blank for all lineups.`,
      };
}

/** A draft count as { min?, max? }. */
function rangeOf(d, what) {
  const n = whole(d.n, what);
  if (d.dir === "atLeast") return { min: n };
  if (d.dir === "atMost") return { max: n };
  if (d.dir === "exactly") return { min: n, max: n };
  const n2 = whole(d.n2, `the second number of ${what}`);
  if (n > n2) refuse(`In ${what}, the first number (${n}) is above the second (${n2}).`);
  return { min: n, max: n2 };
}

function rangeDraft({ min = null, max = null }) {
  if (min != null && max == null) return { dir: "atLeast", n: String(min), n2: "" };
  if (min == null) return { dir: "atMost", n: String(max), n2: "" };
  return min === max ? { dir: "exactly", n: String(min), n2: "" } : { dir: "between", n: String(min), n2: String(max) };
}

/** A draft set as the rule's set. named: the men the IF part names; a relative set with no man picked reads from the first of them. */
export function setOf(s, named = []) {
  const need = (v, word) => v || refuse(`Pick ${word} for each set.`);
  if (s.by === "saved") return s.saved;
  const rel = relBy(s.by);
  if (rel) {
    const of = s.of || named[0] || refuse("Name a player in the IF part to read his teammates or opponents from.");
    return rel[3] ? { rel: rel[2], of, position: need(s.position, "a position") } : { rel: rel[2], of };
  }
  if (s.by === "men") {
    if (!s.men.length) refuse("Pick at least one player for each set of players.");
    if (s.men.length > LOGIC_MAX_MEN) refuse(`A set holds at most ${LOGIC_MAX_MEN} players.`);
    return { men: [...s.men] };
  }
  if (s.by === "price") {
    const figures = figuresOf(s);
    return Object.keys(figures).length ? figures : refuse("Pick a price or an ownership for each set made by one.");
  }
  if (s.by === "team") return { team: need(s.team, "a team"), ...figuresOf(s) };
  if (s.by === "game") return { game: need(s.game, "a game"), ...figuresOf(s) };
  if (s.by === "position") return { position: need(s.position, "a position"), ...figuresOf(s) };
  if (s.by === "teampos")
    return { team: need(s.team, "a team"), position: need(s.position, "a position"), ...figuresOf(s) };
  if (s.by === "gamepos")
    return { game: need(s.game, "a game"), position: need(s.position, "a position"), ...figuresOf(s) };
  return refuse("Choose what each set is made of.");
}

/** A rule's set as a draft; a set no picker makes (a team and a game together) is kept whole as it is, shown in words. */
export function setDraft(set) {
  if (set.men) return blankSet("men", set.men);
  if (set.rel) {
    const by = REL_BYS.find((r) => r[2] === set.rel && r[3] === (set.position != null))[0];
    return { ...blankSet(by), of: set.of, position: set.position ?? "" };
  }
  const has = (k) => set[k] != null;
  if (has("team") && has("game")) return { ...blankSet("saved"), saved: { ...set } };
  const place = has("team") ? "team" : has("game") ? "game" : "";
  const by = has("position") ? (place ? `${place}pos` : "position") : place || "price";
  return {
    ...blankSet(by),
    team: set.team ?? "",
    game: set.game ?? "",
    position: set.position ?? "",
    ...figuresDraft(set),
  };
}

/** A draft condition as the rule's condition: a group of one is that one; "not" wraps it (and two cancel). */
export function condOf(c) {
  let base;
  if (c.t === "has")
    base = { type: "has", man: c.man || refuse('Pick the player for each "is in the lineup" condition.') };
  else if (c.t === "count") base = { type: "count", set: setOf(c.set), ...rangeOf(c, "each count") };
  else {
    if (!c.of.length) refuse("Each group of conditions needs at least one condition.");
    if (c.of.length > LOGIC_MAX_PARTS) refuse(`A group holds at most ${LOGIC_MAX_PARTS} conditions.`);
    base = c.of.length === 1 ? condOf(c.of[0]) : { type: c.t === "all" ? "and" : "or", of: c.of.map(condOf) };
  }
  if (!c.not) return base;
  return base.type === "not" ? base.of : { type: "not", of: base };
}

/** A rule's condition as a draft. */
export function condDraft(c, not = false) {
  if (c.type === "not") return condDraft(c.of, !not);
  if (c.type === "has") return { t: "has", not, man: c.man };
  if (c.type === "count") return { t: "count", not, ...rangeDraft(c), set: setDraft(c.set) };
  return { t: c.type === "and" ? "all" : "any", not, of: c.of.map((x) => condDraft(x)) };
}

/** The if-then rule's condition as the editor's root group. */
const whenDraft = (c) => {
  const d = condDraft(c);
  return d.t === "all" || d.t === "any" ? d : { t: "all", not: false, of: [d] };
};

/** A draft effect as the rule's effect. named: as in setOf. */
export function effectOf(e, named = []) {
  if (isBoost(e.t)) {
    const t = String(e.n ?? "").trim(),
      most = e.t === "raise" ? BOOST_MAX_PCT : -BOOST_MIN_PCT;
    if (!/^\d+(\.\d+)?$/.test(t) || +t <= 0 || +t > most)
      refuse(`Type each ${e.t} as a percent above 0 and at most ${most}.`);
    return { type: "boost", set: setOf(e.set, named), pct: e.t === "raise" ? +t : -t };
  }
  if (e.t === "forbid") return { type: "forbid", set: setOf(e.set, named) };
  return {
    type: e.t,
    n: whole(e.n, e.t === "atLeast" ? "each required count" : "each allowed count", e.t === "atLeast" ? 1 : 0),
    set: setOf(e.set, named),
  };
}

const effectDraft = (e) =>
  e.type === "boost"
    ? { t: e.pct > 0 ? "raise" : "cut", n: String(Math.abs(e.pct)), set: setDraft(e.set) }
    : { t: e.type, n: e.n != null ? String(e.n) : "", set: setDraft(e.set) };

/** What a draft's kind holds beside its id, name, on and kind. */
function partsOf(d) {
  if (d.kind === "group") {
    if (d.dir !== "expo") return { set: setOf(d.set), ...rangeOf(d, "the count") };
    return {
      kind: "expo",
      set: setOf(d.set),
      n: whole(d.n, "the number of players", 1),
      max: whole(d.pct, "the percent of lineups", 0, EXPO_MAX_PCT),
    };
  }
  if (d.kind === "stack") {
    const n = whole(d.n, "the players from one team", STACK_MIN_N, STACK_MAX_N),
      back = whole(d.back, "the players from the other team", STACK_MIN_BACK, STACK_MAX_BACK);
    if (n + back > N) refuse(`${n} and ${back} make ${n + back} players; a lineup holds ${N}.`);
    return { n, back, ...(d.team ? { team: d.team } : {}) };
  }
  if (!d.then.length) refuse("An if-then rule needs at least one THEN part.");
  if (d.then.length > LOGIC_MAX_EFFECTS) refuse(`An if-then rule holds at most ${LOGIC_MAX_EFFECTS} THEN parts.`);
  const named = draftMen(d.when);
  return { when: condOf(d.when), then: d.then.map((e) => effectOf(e, named)) };
}

/**
 * A draft as the rule it makes, before the engine's own check: { rule } or { msg }, a plain sentence. A draft left as it was opened is its saved rule itself,
 * whatever shape that has (a group of one condition stays one).
 */
function draftShape(d) {
  if (d.was && JSON.stringify(d) === JSON.stringify(ruleToDraft(d.was))) return { rule: d.was };
  try {
    const name = String(d.name ?? "").trim();
    if (name.length > 80) refuse("A rule's name is at most 80 characters.");
    const share = readShare(d.share);
    if (share.msg) refuse(share.msg);
    const base = { id: d.id, name, on: d.on !== false, kind: d.kind };
    return { rule: { ...base, ...partsOf(d), ...(share.share == null ? {} : { share: share.share }) } };
  } catch (e) {
    if (e.draft) return { msg: e.message };
    throw e;
  }
}

/** A draft as the rule it saves: { rule } or { msg }, a plain sentence. The rule passes the engine's own check (readLogic) before it is offered. */
export function draftToRule(d) {
  const out = draftShape(d);
  if (out.msg) return out;
  const chk = readLogic([out.rule]);
  return chk.error ? { msg: chk.error } : out;
}

/** A saved rule (canEdit) as an editor draft. */
export function ruleToDraft(rule) {
  const base = {
    id: rule.id,
    name: rule.name,
    on: rule.on,
    kind: rule.kind,
    share: rule.share == null ? null : String(rule.share),
    was: rule,
  };
  if (rule.kind === "group") return { ...base, ...rangeDraft(rule), pct: "", set: setDraft(rule.set) };
  if (rule.kind === "expo")
    return {
      ...base,
      kind: "group",
      dir: "expo",
      n: String(rule.n),
      n2: "",
      pct: String(rule.max),
      set: setDraft(rule.set),
    };
  if (rule.kind === "stack") return { ...base, n: String(rule.n), back: String(rule.back), team: rule.team ?? "" };
  return { ...base, when: whenDraft(rule.when), then: rule.then.map(effectDraft) };
}

/** A rule with its name, on or share changed; a share of null takes it off. */
export function ruleWith(rule, patch) {
  const out = { ...rule, ...patch };
  if (out.share == null) delete out.share;
  return out;
}

/** The open draft of a rule whose name, on or share was changed in the list meanwhile, so saving the draft keeps that change. */
export function draftWith(d, patch) {
  const out = { ...d, ...patch };
  if ("share" in patch) out.share = patch.share == null ? null : String(patch.share);
  return d.was ? { ...out, was: ruleWith(d.was, patch) } : out;
}

/**
 * A rule list with one rule put in or replaced, found by its id (never its place: another screen may have moved the list since): editId null adds it at the
 * end, else the rule with that id is replaced. { list } or { msg }: the rule is gone from the list, or the whole list would not pass the engine's check.
 */
export function putRule(list, editId, rule) {
  if (editId == null && list.length >= LOGIC_MAX_RULES) return { msg: `At most ${LOGIC_MAX_RULES} rules can be kept.` };
  if (editId != null && !list.some((r) => r.id === editId))
    return { msg: "That rule is no longer in your list (it was deleted, maybe on another screen); not saved." };
  const next = editId == null ? [...list, rule] : list.map((r) => (r.id === editId ? rule : r));
  const chk = readLogic(next);
  return chk.error ? { msg: chk.error } : { list: next };
}

// ---------- editing a draft by path ("when.of.0.set.by") ----------

const steps = (path) => (path === "" ? [] : path.split(".").map((k) => (/^\d+$/.test(k) ? +k : k)));
export function draftAt(d, path) {
  return steps(path).reduce((o, k) => o?.[k], d);
}

/** The draft with one choice made at path (a copy; the old draft is left as it was). A condition's kind replaced starts that condition afresh. */
export function editDraft(d, path, value) {
  const out = structuredClone(d),
    ks = steps(path),
    key = ks.pop();
  const node = ks.reduce((o, k) => o[k], out);
  if (key === "t" && (value === "has" || value === "count") && "not" in node) {
    const fresh = blankCond(value, node.not);
    const parent = ks.slice(0, -1).reduce((o, k) => o[k], out);
    parent[ks.at(-1)] = fresh;
  } else if (key === "not") node.not = value === true || value === "1";
  else node[key] = value;
  if (key === "by" && value === "price" && !node.pdir && !node.odir) node.pdir = "max"; // a price group opens on "at $X or less"
  if (path === "dir" && value === "expo") node.share = null; // a max exposure is a share of the lineups already
  return out;
}

/** The draft with a condition added to the group at path: kind "has" or a nested group. */
export function addCond(d, path, kind = "has") {
  const out = structuredClone(d);
  draftAt(out, path).of.push(kind === "group" ? blankCond("all") : blankCond("has"));
  return out;
}

/** The draft without the item at path (a condition in a group, or an effect). */
export function dropAt(d, path) {
  const out = structuredClone(d),
    ks = steps(path),
    at = ks.pop();
  ks.reduce((o, k) => o[k], out).splice(at, 1);
  return out;
}

export function addEffect(d) {
  const out = structuredClone(d);
  out.then.push(blankEffect());
  return out;
}

/** The draft with a man picked at path: a set of players gains him, an "is in" condition takes him. */
export function addMan(d, path, id) {
  const out = structuredClone(d),
    node = draftAt(out, path);
  if (node.t === "has") node.man = id;
  else if (!node.men.includes(id)) node.men.push(id);
  return out;
}

export function dropMan(d, path, id) {
  const out = structuredClone(d),
    node = draftAt(out, path);
  if (node.t === "has") node.man = "";
  else node.men = node.men.filter((x) => x !== id);
  return out;
}

/** The men whose names hold the typed text, best first (the name's start before its middle), without those picked: at most `max`. */
export function manMatches(players, text, picked = [], max = 8) {
  const q = String(text ?? "")
    .trim()
    .toLowerCase();
  if (!q) return [];
  const taken = new Set(picked);
  return (players ?? [])
    .filter((p) => p.dk_id && p.name && !taken.has(p.dk_id))
    .map((p) => ({ p, at: p.name.toLowerCase().indexOf(q) }))
    .filter((x) => x.at >= 0)
    .sort(
      (a, b) =>
        (b.at === 0) - (a.at === 0) || (b.p.salary ?? 0) - (a.p.salary ?? 0) || a.p.name.localeCompare(b.p.name),
    )
    .slice(0, max)
    .map((x) => x.p);
}

// ---------- the quick forms (Adam 2:32 to 2:34 PM 12-26) ----------
// Rules said in a few quick steps, each saved as the very rule the long editor would make (through its own draft and draftToRule), one form on show at a time:
//   group: "At most / at least / exactly [N] of [these men, or men at a price or an ownership]", N 1 to start, or "[pct]% of lineups at most have [N] or more of" them;
//   if: "If [man] is in (or is NOT in): [cut or raise] [man] by [pct]%", one line or more;  stack: "[N] from [one team] needs [N] from the other".
// The state (P.qr, kept for the visit): { last: "group" | "if" | "stack" (the form on show), group: { dir, n, pct, what: "men" | "max" | "min" | "under" | "over", amt (the price or
// ownership), men }, iff: { man, not, fx: [{ t, n, man }] }, stack: { n, back, team }, q: { path, text } (a name being typed), msg and msgKind (why that form's Add was refused),
// done: { kind, rule } (the rule just added, read back) }. Counts, prices and percents are kept as typed text until Add.

/** How far one press of a percent's − or + moves it. */
export const QUICK_PCT_STEP = 5;
const QUICK_DIRS = [...DIRS.slice(0, 3), EXPO_DIR];
/** What a quick limit counts; the last two in GPP only. */
const QUICK_WHAT = [
  ["men", "of these players"],
  ["max", "men at $X or less"],
  ["min", "men at $X or more"],
  ["under", "men under X% owned"],
  ["over", "men over X% owned"],
];
const isOwn = (what) => what === "under" || what === "over";
const QUICK_FORMS = [
  ["group", "Limit"],
  ["if", "If"],
  ["stack", "Stack"],
];
const blankQuickGroup = () => ({ dir: "atMost", n: "1", pct: "", what: "men", amt: "", men: [] });
const blankQuickLine = () => ({ t: "cut", n: "", man: "" });
const blankQuickIf = () => ({ man: "", not: false, fx: [blankQuickLine()] });
export const blankQuick = () => ({
  last: "group",
  group: blankQuickGroup(),
  iff: blankQuickIf(),
  stack: blankStack(),
  q: null,
  msg: null,
  msgKind: null,
  done: null,
});
/** The form a path of the quick forms is in: "group", "if" or "stack". */
export const quickKind = (path) =>
  String(path).startsWith("iff") ? "if" : String(path).startsWith("stack") ? "stack" : "group";

/** Another quick form put on show; what the one left behind said goes. */
export function quickShow(qr, kind) {
  if (!QUICK_FORMS.some((x) => x[0] === kind)) return qr;
  return { ...qr, last: kind, q: null, msg: null, done: null };
}

/** The quick group form as the long editor's group draft. */
export function quickGroupDraft(g, list, now = Date.now()) {
  const set =
    g.what === "men"
      ? blankSet("men", g.men)
      : { ...blankSet("price"), ...(isOwn(g.what) ? { odir: g.what, o1: g.amt } : { pdir: g.what, p1: g.amt }) };
  return { ...blankDraft("group", list, null, now), dir: g.dir, n: g.n, pct: g.pct, set };
}

/** The quick stack form as the long editor's stack draft. */
export const quickStackDraft = (s, list, now = Date.now()) => ({ ...blankDraft("stack", list, null, now), ...s });

/** The quick IF form as the long editor's if-then draft: "he is in" or "is not in" as its one condition, each line a raise or cut of that one man. */
export function quickIfDraft(f, list, now = Date.now()) {
  return {
    ...editDraft(blankDraft("if", list, f.man || null, now), "when.of.0.not", f.not === true),
    then: f.fx.map((x) => ({
      t: x.t === "raise" ? "raise" : "cut",
      n: x.n,
      set: blankSet("men", x.man ? [x.man] : []),
    })),
  };
}

/** A quick form as the rule it adds: { rule } or { msg }, a plain sentence. kind: "group", "if" or "stack"; mode: a Cash rule reads no ownership. */
export function quickRule(kind, qr, list, now = Date.now(), mode = "GPP") {
  if (kind === "group") {
    if (qr.group.what === "men" && !qr.group.men.length)
      return { msg: "Pick the players first: type a name, or + Rule on a player's card." };
    if (isOwn(qr.group.what) && mode === "Cash")
      return { msg: "Ownership rules are for GPP: pick players or a price here." };
    return draftToRule(quickGroupDraft(qr.group, list, now));
  }
  if (kind === "stack") return draftToRule(quickStackDraft(qr.stack, list, now));
  const f = qr.iff;
  if (!f.man) return { msg: "Pick the player the rule starts from: type his name after IF." };
  if (!f.fx.length) return { msg: "Add a cut or a raise." };
  if (f.fx.some((x) => !x.man)) return { msg: "Pick the player on each cut or raise line, or take the line out." };
  return draftToRule(quickIfDraft(f, list, now));
}

/** A typed percent as the sentence shows it: what Add would save when it reads, else "" (left out). */
const typedPct = (t) => {
  const s = String(t ?? "").trim();
  return /^\d+(\.\d+)?$/.test(s) ? pctWords(+s) : "";
};

/**
 * The form read back as it stands, never with a placeholder: the group and stack forms show nothing until every part reads; the IF form nothing until it
 * names its IF man, and a cut or raise line with no man or no percent that reads is left out. A form Add would take reads exactly as its saved rule does.
 */
export function quickSay(kind, qr, nameOf) {
  const name = plainName(nameOf);
  if (kind !== "if") {
    const { rule } = draftShape(kind === "stack" ? quickStackDraft(qr.stack, []) : quickGroupDraft(qr.group, []));
    return rule ? listSentence(rule, nameOf) : "";
  }
  const f = qr.iff;
  if (!f.man) return "";
  const lines = f.fx
    .filter((x) => x.man && typedPct(x.n))
    .map((x) => `${name(x.man)} ${x.t === "raise" ? "+" : "−"}${typedPct(x.n)}%`);
  return `If ${name(f.man)} is ${f.not ? "NOT in" : "in"}${lines.length ? `: ${lines.join(", ")}` : ""}`;
}

// The only places the page may write in the quick forms (the path comes from the markup): a field path, and a place a man is picked or taken off.
const QUICK_FIELD = /^(group\.(dir|n|pct|what|amt)|stack\.(n|back|team)|iff\.not|iff\.fx\.\d\.(t|n))$/;
const QUICK_MAN = /^(group|iff|iff\.fx\.\d)$/;
/** A line path's line, when it is one the form has. */
const quickLine = (qr, path) => {
  const m = /^iff\.fx\.(\d)/.exec(path);
  return m ? (qr.iff.fx[+m[1]] ?? null) : null;
};

/** The form with one typed or chosen value at path ("group.dir", "group.n", "iff.not": "1" for NOT in, "iff.fx.0.t", "iff.fx.0.n"): any other path, a line it
 *  lacks, or a direction or kind it does not offer leaves the form as it was. A copy. */
export function quickSet(qr, path, value) {
  if (!QUICK_FIELD.test(path)) return qr;
  if (path === "iff.not")
    return { ...qr, iff: { ...qr.iff, not: String(value ?? "") === "1" }, last: "if", msg: null, done: null };
  if (path.startsWith("iff") && !quickLine(qr, path)) return qr;
  const v = String(value ?? "");
  if (path === "group.dir" && !QUICK_DIRS.some((x) => x[0] === v)) return qr;
  if (path === "group.what" && !QUICK_WHAT.some((x) => x[0] === v)) return qr;
  if (path.endsWith(".t") && v !== "cut" && v !== "raise") return qr;
  const out = structuredClone(qr),
    ks = steps(path),
    key = ks.pop();
  if (path === "group.what" && isOwn(v) !== isOwn(qr.group.what)) out.group.amt = ""; // a price is no ownership
  ks.reduce((o, k) => o[k], out)[key] = v;
  return { ...out, last: quickKind(path), msg: null, done: null };
}

/** The least and most a quick form's count can be: a limit's 0 to 8 (a max exposure's from 1), a stack's two together at most a lineup. Null for any other path. */
function quickRange(qr, path) {
  if (path === "group.n") return [qr.group.dir === "expo" ? 1 : 0, N];
  const left = (t, lo) => (/^\d+$/.test(String(t).trim()) ? N - t : N - lo);
  if (path === "stack.n")
    return [STACK_MIN_N, Math.max(STACK_MIN_N, Math.min(STACK_MAX_N, left(qr.stack.back, STACK_MIN_BACK)))];
  if (path === "stack.back")
    return [STACK_MIN_BACK, Math.max(STACK_MIN_BACK, Math.min(STACK_MAX_BACK, left(qr.stack.n, STACK_MIN_N)))];
  return null;
}

/**
 * One press of − (delta -1) or + (delta 1) on the count or percent at path. A count goes by one inside what it can be (quickRange), a blank one to its least
 * (+: at least 1). A percent goes by QUICK_PCT_STEP to the next multiple of it, never under one step and never past what its cut (100) or raise (200) can be; a
 * blank one goes to one step.
 */
export function quickStep(qr, path, delta) {
  const range = quickRange(qr, path);
  if (!range && !/^iff\.fx\.\d\.n$/.test(path)) return qr;
  const t = String(draftAt(qr, path) ?? "").trim();
  if (range) {
    const [lo, hi] = range,
      v = /^\d+$/.test(t) ? +t : null;
    const next = v == null ? (delta > 0 ? Math.max(1, lo) : lo) : Math.min(hi, Math.max(lo, v + delta));
    return quickSet(qr, path, String(next));
  }
  const line = quickLine(qr, path);
  if (!line) return qr;
  const most = line.t === "raise" ? BOOST_MAX_PCT : -BOOST_MIN_PCT,
    s = QUICK_PCT_STEP,
    v = /^\d+(\.\d+)?$/.test(t) ? +t : null;
  let next;
  if (v == null) next = s;
  else if (delta > 0) next = Math.min(most, Math.floor(v / s) * s + s);
  else next = v <= s ? v : Math.ceil(v / s) * s - s;
  return quickSet(qr, path, pctWords(next));
}

/** The form with a man picked at path: "group" gains him, "iff" or "iff.fx.N" takes him. The typed name is cleared. */
export function quickPick(qr, path, id) {
  if (!QUICK_MAN.test(path) || (path !== "group" && path !== "iff" && !quickLine(qr, path))) return qr;
  const out = structuredClone(qr);
  if (path === "group") {
    if (!out.group.men.includes(id) && out.group.men.length < LOGIC_MAX_MEN) out.group.men.push(id);
  } else (path === "iff" ? out.iff : quickLine(out, path)).man = id;
  return { ...out, last: quickKind(path), q: null, msg: null, done: null };
}

/** The form with a picked man taken off at path. */
export function quickDrop(qr, path, id) {
  if (!QUICK_MAN.test(path) || (path !== "group" && path !== "iff" && !quickLine(qr, path))) return qr;
  const out = structuredClone(qr);
  if (path === "group") out.group.men = out.group.men.filter((x) => x !== id);
  else (path === "iff" ? out.iff : quickLine(out, path)).man = "";
  return { ...out, last: quickKind(path), msg: null, done: null };
}

/** The IF form with one more cut-or-raise line, or with line i taken out (never its last). */
export function quickAddLine(qr) {
  if (qr.iff.fx.length >= LOGIC_MAX_EFFECTS) return qr;
  const out = structuredClone(qr);
  out.iff.fx.push(blankQuickLine());
  return { ...out, last: "if", msg: null, done: null };
}
export function quickDropLine(qr, i) {
  if (qr.iff.fx.length < 2 || !qr.iff.fx[i]) return qr;
  const out = structuredClone(qr);
  out.iff.fx.splice(i, 1);
  return { ...out, last: "if", msg: null, done: null };
}

/**
 * A man sent from his card's + Rule: into the form on show. The group form gains him, counting players again when it stood on a price or an ownership, and it is
 * put on show in place of the stack form, which names no man; the IF form takes him as its IF man when it has none, else on the first line still empty, else on a
 * new cut line. A man already in that form is left where he is.
 */
export function quickCardMan(qr, id) {
  let base = qr ?? blankQuick();
  if (base.last !== "if") {
    if (base.group.what !== "men") base = quickSet(base, "group.what", "men");
    if (base.group.men.length >= LOGIC_MAX_MEN && !base.group.men.includes(id))
      return {
        ...base,
        last: "group",
        msg: `A rule holds at most ${LOGIC_MAX_MEN} players.`,
        msgKind: "group",
        done: null,
      };
    return quickPick(base, "group", id);
  }
  const f = base.iff;
  if (f.man === id || f.fx.some((x) => x.man === id)) return { ...base, msg: null, done: null };
  if (!f.man) return quickPick(base, "iff", id);
  let at = f.fx.findIndex((x) => !x.man);
  let next = base;
  if (at < 0) {
    if (f.fx.length >= LOGIC_MAX_EFFECTS)
      return { ...base, msg: `A rule holds at most ${LOGIC_MAX_EFFECTS} cuts and raises.`, msgKind: "if", done: null };
    next = quickAddLine(base);
    at = next.iff.fx.length - 1;
  }
  return quickPick(next, `iff.fx.${at}`, id);
}

/** What the player box at path of a quick form takes from a press on a row: { many: it goes on taking men, used: the men it cannot take }; null when it takes none, its
 *  form is not the one on show, or the group form counts a price or an ownership. */
export function quickBox(qr, path) {
  if (quickKind(path) !== qr.last) return null;
  if (path === "group")
    return qr.group.what === "men" && qr.group.men.length < LOGIC_MAX_MEN ? { many: true, used: [] } : null;
  const at = path === "iff" ? qr.iff : QUICK_MAN.test(path) ? quickLine(qr, path) : null;
  return at && !at.man ? { many: false, used: [qr.iff.man, ...qr.iff.fx.map((x) => x.man)].filter(Boolean) } : null;
}

/** The same for a player box of the long editor's draft: a set of players, or an "is in the lineup" condition with no man yet. */
export function draftBox(d, path) {
  const at = draftAt(d, path);
  if (at?.t === "has") return at.man ? null : { many: false, used: [] };
  return at?.by === "men" && at.men.length < LOGIC_MAX_MEN ? { many: true, used: [] } : null;
}

/** After Add: that form starts afresh (the group at "at most 1" again), the others are kept, and the rule just added is read back. */
export function quickAdded(qr, kind, rule) {
  return {
    ...qr,
    group: kind === "group" ? blankQuickGroup() : qr.group,
    iff: kind === "if" ? blankQuickIf() : qr.iff,
    stack: kind === "stack" ? blankStack() : qr.stack,
    q: null,
    msg: null,
    done: { kind, rule },
  };
}

// ---------- what the last build did ----------

/**
 * A rule's line after a build, from the engine's result.logic row for it ({ state, why, touched, collides }): { cls, text }, or null when there is nothing
 * to say (no build since, or the rule was off). rows: every row of that build; built: how many lineups it made.
 */
export function resultWords(row, rows, built) {
  if (!row || row.state === "off") return null;
  if (row.state === "switched_off") return { cls: "warn", text: `Switched off for the last build: ${row.why}` };
  if (row.state === "held_won")
    return { cls: "warn", text: `Set aside in the last build, your held men won: ${row.why}` };
  if (row.collides) {
    // The other rules, and the limits as the build's note words them (collisions.js); collides_maybe: the check ran out before it was certain.
    const others = [
      ...rows.filter((r) => r.collides && r.id !== row.id).map((r) => `"${r.name || r.id}"`),
      ...(row.collides_with ?? []),
    ];
    const none = row.collides_maybe ? "no lineup was found that meets" : "no lineup could meet";
    return {
      cls: "err",
      text: others.length
        ? `${row.collides_maybe ? "May collide" : "Collides"} with ${listWords(others)}: ${none} them together.`
        : `${cap(none)} it with these settings.`,
    };
  }
  if (!built) return { cls: "", text: "The last build made no lineups." };
  // A rule on a share of the lineups, or a max exposure: how many lineups against how many asked or allowed, in the engine's words.
  if (row.asked != null || row.most != null) return { cls: row.short ? "warn" : "ok", text: row.words };
  if (!row.touched) return { cls: "", text: "Touched no lineup in the last build." };
  return { cls: "ok", text: `Touched ${row.touched} of ${built} lineup${built === 1 ? "" : "s"} in the last build.` };
}

/**
 * A built lineup's line under its totals when his raises and cuts were in force (b: recent-builds.js boostOf, { adjusted, rules: [names] }): the total the build
 * chose it on beside the plain one on the card, and the rules that fired, two named and the rest counted; the hover says it all. "" when none fired in this
 * lineup: its total is then the plain one already on the card. A Cash build on floors chose on the raised floor total (b.on "floor"): the line names it as a floor,
 * and plain (a projection total) is not set beside it.
 */
export function boostLineHtml(b, plain = null) {
  if (!b || typeof b.adjusted !== "number" || !b.rules?.length) return "";
  const floor = b.on === "floor",
    names = b.rules,
    quoted = names.map((n) => `"${n}"`);
  const shown = quoted.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "");
  const title =
    `${floor ? "Floor" : "Projected"} ${b.adjusted.toFixed(2)} with your rules' raises and cuts` +
    (typeof plain === "number" && !floor ? `, ${plain.toFixed(2)} without them` : "") +
    `; fired here: ${listWords(quoted)}.` +
    ` The build chose its lineups on this ${floor ? "floor " : ""}total; the players' own figures are unchanged.`;
  return `<div class="lgadj" title="${esc(title)}">With rules${floor ? ", floor" : ""} <b>${b.adjusted.toFixed(1)}</b><span>${esc(shown)}</span></div>`;
}

// ---------- HTML ----------

const opt = (pairs, now) =>
  pairs.map(([v, w]) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(w)}</option>`).join("");
const pickOne = (path, list, now, word) =>
  `<select data-lge="${path}" aria-label="${esc(word)}">${now ? "" : `<option value="" selected>${esc(word)}</option>`}${opt(
    list.map((x) => [x, x]),
    now,
  )}</select>`;
/** A team picked by its logo: one button per team, the picked one lit with its code beside it; one tap sets it (data-op lgset). */
const teamPick = (path, teams, now) =>
  `<span class="lgtm" role="group" aria-label="team">${teams
    .map(
      (t) =>
        `<button class="lgt${t === now ? " on" : ""}" data-op="lgset" data-p="${path}" data-v="${esc(t)}" aria-pressed="${t === now}" title="${esc(t)}">${logo(t, "xs")}${t === now ? `<b>${esc(t)}</b>` : ""}</button>`,
    )
    .join("")}</span>`;
const numBox = (path, v, word, cls = "") =>
  `<input class="lgn${cls}" data-lge="${path}" value="${esc(v ?? "")}" inputmode="${cls ? "decimal" : "numeric"}" autocomplete="off" placeholder="#" aria-label="${esc(word)}">`;
/** A team for a stack, as a short list: "one team" is any. A saved team not on this slate stays in it. */
const stackTeam = (attr, V, now) =>
  `<select ${attr} aria-label="The team with the most players">${opt([["", "one team"], ...[...new Set([...(V.teams ?? []), ...(now ? [now] : [])])].map((t) => [t, t])], now)}</select>`;
const stackEnd = (team) => `<span>${team ? "from their opponent" : "from the other"}</span>`;
/**
 * In how many of the lineups a rule holds: "in all lineups", pressed to give it a share, or "in [60]% of lineups" with the box (blank is all). text: the box's
 * text, or null for all. btn and box: the attributes the press and the box go by.
 */
const shareHtml = (text, btn, box) =>
  text == null
    ? `<button class="lgsh" data-op="lgshare" ${btn} title="Make it hold in only a share of the lineups">in all lineups</button>`
    : `<span class="lgshb">in <input class="lgn" ${box} value="${esc(text)}" inputmode="numeric" autocomplete="off" placeholder="all" aria-label="percent of lineups" title="In at least this percent of the lineups; blank is all">% of lineups</span>`;
const draftShare = (d) => shareHtml(d.share, "", 'data-lge="share"');
const xBtn = (op, attrs, title) =>
  `<button class="lgx" data-op="${op}" ${attrs} title="${esc(title)}" aria-label="${esc(title)}">×</button>`;

/**
 * The search box adding men at path, with the men matching what is typed under it. ed: what holds the typed text (ed.q = { path, text }); the long editor's
 * box by default, the quick forms' with their own attribute and click (quickHtml). V.pick: the box now taking men from the Player list ({ q: its attribute, path },
 * panel-clicks.js pickSpot), outlined and saying so.
 */
function searchHtml(
  path,
  ed,
  V,
  picked,
  { qAttr = "data-lgq", op = "lgmanadd", ph = "Add a player", onPh = "tap a player or type" } = {},
) {
  const on = V.pick?.q === qAttr && V.pick.path === path;
  const q = ed.q?.path === path ? ed.q.text : "";
  const hits = q ? manMatches(V.players, q, picked) : [];
  const list = hits.length
    ? `<div class="lgpick">${hits.map((p) => `<button data-op="${op}" data-p="${path}" data-id="${esc(p.dk_id)}">${p.team ? logo(p.team, "xs") : ""}${esc(p.name)} <i>${esc(p.team ?? "")} ${esc((p.positions ?? []).join("/"))}</i></button>`).join("")}</div>`
    : q
      ? `<div class="lgpick"><span>No player on this slate by that name.</span></div>`
      : "";
  return `<span class="lgq${on ? " pick" : ""}"><input ${qAttr}="${path}" value="${esc(q)}" placeholder="${esc(on ? onPh : ph)}"${on ? ' title="Press a player in the list to add him. Esc, or press here again, to stop"' : ""} autocomplete="off" aria-label="Find a player">${list}</span>`;
}

const chip = (path, id, V, op = "lgmanx") =>
  `<span class="ovc">${V.teamOf?.(id) ? logo(V.teamOf(id), "xs") : ""}${esc(V.nameOf(id))}${xBtn(op, `data-p="${path}" data-id="${esc(id)}"`, `Take ${V.nameOf(id)} out`)}</span>`;

/** A set's price and, in GPP, its ownership, each a choice with its boxes. A set of its own (by "price") starts at a price, so "any price" is offered beside an ownership only. */
function figuresHtml(path, s, V) {
  const own = V.gpp || s.odir;
  const anyPrice = s.by !== "price" || own || !s.pdir;
  const box = (k, word) => numBox(`${path}.${k}`, s[k], word, " lgd");
  const price =
    `<select data-lge="${path}.pdir" aria-label="Price">${opt([...(anyPrice ? [["", "any price"]] : []), ...PRICES], s.pdir)}</select>` +
    (s.pdir ? `<span class="lgfig">$${box("p1", "price")}</span>` : "") +
    (s.pdir === "range" ? `<span class="lgfig">to $${box("p2", "highest price")}</span>` : "");
  if (!own) return price;
  return (
    price +
    `<select data-lge="${path}.odir" aria-label="Ownership">${opt([["", "any ownership"], ...OWNS], s.odir)}</select>` +
    (s.odir ? `<span class="lgfig">${box("o1", "ownership percent")}%</span>` : "") +
    (s.odir === "range" ? `<span class="lgfig">to ${box("o2", "highest ownership percent")}%</span>` : "")
  );
}

/** A set's picker at path. named (the THEN part's sets only): the men the IF part names, whose teammates and opponents it may offer. */
function setHtml(path, s, ed, V, named = null) {
  const own = [...BYS, ["price", V.gpp || s.odir ? "a price or ownership" : "a price"]];
  const bys = named?.length || relBy(s.by) ? [...own, ...REL_BYS.map((r) => [r[0], r[1]])] : own;
  const by =
    s.by === "saved"
      ? `<select data-lge="${path}.by" aria-label="Set made of"><option value="saved" selected>as saved</option>${opt(bys, null)}</select>`
      : `<select data-lge="${path}.by" aria-label="Set made of">${opt(bys, s.by)}</select>`;
  const rel = relBy(s.by);
  if (rel) {
    // Whose teammates: picked among the men the IF part names when it names more than one; else the one it names, said beside the set.
    const men = named ?? [],
      of = s.of || men[0] || "";
    const whose =
      men.length > 1 || (of && !men.includes(of))
        ? `<span>his:</span><select data-lge="${path}.of" aria-label="Whose">${opt(
            [...new Set([...men, ...(of ? [of] : [])])].map((id) => [id, V.nameOf(id)]),
            of,
          )}</select>`
        : of
          ? `<span class="lgof">(${esc(V.nameOf(of))})</span>`
          : `<span class="lgof">name a player in the IF part</span>`;
    return `${by}${rel[3] ? pickOne(`${path}.position`, SLOTS, s.position, "position") : ""}${whose}`;
  }
  const team = () => teamPick(`${path}.team`, V.teams, s.team);
  const game = () => pickOne(`${path}.game`, V.games, s.game, "game");
  const pos = () => pickOne(`${path}.position`, SLOTS, s.position, "position");
  const parts = {
    men: () =>
      `${s.men.map((id) => chip(path, id, V)).join("")}${s.men.length < LOGIC_MAX_MEN ? searchHtml(path, ed, V, s.men) : ""}`,
    team,
    game,
    position: pos,
    teampos: () => `${pos()}<span>on</span>${team()}`,
    gamepos: () => `${pos()}<span>in</span>${game()}`,
    saved: () => `<span>${esc(s.saved ? setWords(s.saved, V.nameOf) : "")}</span>`,
  };
  return `${by}${(parts[s.by] ?? (() => ""))()}${s.by === "men" || s.by === "saved" ? "" : figuresHtml(path, s, V)}`;
}

/** A field's path under path ("" is the draft itself, a group limit's own count). */
const under = (path, k) => (path ? `${path}.${k}` : k);
const countHtml = (path, c, word, dir = null) =>
  `${dir ?? `<select data-lge="${under(path, "dir")}" aria-label="${esc(word)}">${opt(DIRS, c.dir)}</select>`}${numBox(under(path, "n"), c.n, word)}${c.dir === "between" ? `<span>and</span>${numBox(under(path, "n2"), c.n2, `${word}, second number`)}` : ""}`;

const notBtn = (path, on) =>
  `<button class="lgnot${on ? " on" : ""}" data-op="lgnot" data-p="${path}" aria-pressed="${on}" title="Turn this into its opposite">not</button>`;

/** One condition at path; level: how deep its group sits (the root group is 1). */
function condHtml(path, c, ed, V, level, removable) {
  const del = removable ? xBtn("lgdrop", `data-p="${path}"`, "Remove this condition") : "";
  if (c.t === "all" || c.t === "any") {
    const kids = c.of.map((x, i) => condHtml(`${path}.of.${i}`, x, ed, V, level + 1, c.of.length > 1)).join("");
    const more =
      c.of.length < LOGIC_MAX_PARTS
        ? `<div class="lgadd"><button data-op="lgaddc" data-p="${path}">+ condition</button>${level < UI_MAX_LEVEL ? `<button data-op="lgaddg" data-p="${path}">+ group</button>` : ""}</div>`
        : "";
    return `<div class="lgg${level > 1 ? " sub" : ""}"><div class="lgline">${notBtn(path, c.not)}<select data-lge="${path}.t" aria-label="All or any">${opt(
      [
        ["all", "all of"],
        ["any", "any of"],
      ],
      c.t,
    )}</select><span>these hold:</span>${del}</div>${kids}${more}</div>`;
  }
  const kind = `<select data-lge="${path}.t" aria-label="Condition kind">${opt(
    [
      ["has", "a player"],
      ["count", "a count of"],
    ],
    c.t,
  )}</select>`;
  if (c.t === "has") {
    const man = c.man ? chip(path, c.man, V) : searchHtml(path, ed, V, []);
    return `<div class="lgline">${kind}${man}<select data-lge="${path}.not" aria-label="In or not in">${opt(
      [
        ["", "is in"],
        ["1", "is not in"],
      ],
      c.not ? "1" : "",
    )}</select><span>the lineup</span>${del}</div>`;
  }
  return `<div class="lgline">${notBtn(path, c.not)}${kind}${countHtml(path, c, "count")}<span>of</span>${setHtml(`${path}.set`, c.set, ed, V)}<span>in the lineup</span>${del}</div>`;
}

/** The open editor: a sentence of choices for the draft, Save and Cancel, and why it could not be saved. */
export function editorHtml(ed, V) {
  const d = ed.draft;
  // A new rule picks its kind in the head (the full editor opens on an if-then rule; a group limit of a team, game, position or price, or a stack, is one tap away).
  const kindBtn = (k, word) =>
    `<button class="lgk${d.kind === k ? " on" : ""}" data-op="lgnew" data-k="${k}" aria-pressed="${d.kind === k}">${word}</button>`;
  const head = `<div class="lgeh">${ed.editId == null ? `New ${kindBtn("if", "if-then rule")}${kindBtn("group", "group limit")}${kindBtn("stack", "stack")}` : `Edit "${esc(d.name || d.id)}"`}</div>`;
  let body;
  if (d.kind === "group") {
    const dir = `<select data-lge="dir" aria-label="count">${opt([...DIRS, EXPO_DIR], d.dir)}</select>`;
    const set = setHtml("set", d.set, ed, V);
    body =
      d.dir === "expo"
        ? `<div class="lgline">${numBox("pct", d.pct, "percent of lineups")}${dir}<span>have</span>${numBox("n", d.n, "count")}<span>or more of</span>${set}</div>`
        : `<div class="lgline">${countHtml("", d, "count", dir)}<span>of</span>${set}${draftShare(d)}</div>`;
  } else if (d.kind === "stack")
    body = `<div class="lgline">${numBox("n", d.n, "players from one team")}<span>from</span>${stackTeam('data-lge="team"', V, d.team)}<span>needs</span>${numBox("back", d.back, "players from the other team")}${stackEnd(d.team)}${draftShare(d)}</div>`;
  else {
    const named = draftMen(d.when);
    const effects = d.then
      .map((e, i) => {
        const kind = `<select data-lge="then.${i}.t" aria-label="Effect">${opt(EFFECTS, e.t)}</select>`,
          drop = d.then.length > 1 ? xBtn("lgdrop", `data-p="then.${i}"`, "Remove this part") : "";
        // A raise or cut: "raise [set] by [N] %", scoring only the lineups the IF part holds for.
        if (isBoost(e.t))
          return `<div class="lgline">${kind}${setHtml(`then.${i}.set`, e.set, ed, V, named)}<span>by</span>${numBox(`then.${i}.n`, e.n, "percent")}<span>%</span>${drop}</div>`;
        return `<div class="lgline">${kind}${e.t === "forbid" ? "" : numBox(`then.${i}.n`, e.n, "count")}${e.t === "forbid" ? "" : "<span>of</span>"}${setHtml(`then.${i}.set`, e.set, ed, V, named)}${drop}</div>`;
      })
      .join("");
    const moreEff =
      d.then.length < LOGIC_MAX_EFFECTS ? `<div class="lgadd"><button data-op="lgadde">+ effect</button></div>` : "";
    body = `<div class="lgkw">IF</div>${condHtml("when", d.when, ed, V, 1, false)}<div class="lgkw">THEN</div><div class="lgg">${effects}${moreEff}</div><div class="lgline">${draftShare(d)}</div>`;
  }
  return `<div class="lge">${head}${body}<div class="lgeb"><button class="lgsave" data-op="lgsave">Save rule</button><button data-op="lgcancel">Cancel</button>${ed.msg ? `<span class="lgmsg">${esc(ed.msg)}</span>` : ""}</div></div>`;
}

/**
 * The Rules section, under the Team and game limits. V: { open (the block stands open), list (the mode's rules), bad (the saved list could not be read: the sentence, or null),
 * ed (the open editor, or null), msg (why a change was not saved, or null), rows (the last build's result.logic, or null), built (its lineup count),
 * nameOf, players, teams, games, gpp (the mode is GPP: ownership is offered), sh (the share box he pressed open on a rule, { id, text }, or null), pick (the player box taking men
 * from the Player list, or null: searchHtml), sets (the saved sets' lines, HTML) }.
 */
export function rulesHtml(V) {
  const byId = new Map((V.rows ?? []).map((r) => [r.id, r]));
  const rows = V.list
    .map((r) => {
      const said = resultWords(byId.get(r.id), V.rows ?? [], V.built ?? 0);
      const id = esc(r.id), // every control names its rule by id, never its place in the list
        known = canEdit(r),
        shares = known && r.kind !== "expo"; // a max exposure is a share of the lineups already
      const text = listSentence(r, V.nameOf, !shares),
        typed = V.sh?.id === r.id ? V.sh.text : r.share == null ? null : String(r.share),
        wrong = typed == null ? null : readShare(typed).msg;
      return (
        `<div class="lgr${r.on ? "" : " off"}"><button class="lgsw${r.on ? " on" : ""}" data-op="lgon" data-id="${id}" aria-pressed="${r.on}" title="${r.on ? "On: builds obey it. Click to turn it off" : "Off: builds ignore it. Click to turn it on"}">${r.on ? "On" : "Off"}</button>` +
        `<input class="lgnm" data-lgname="${id}" value="${esc(r.name)}" maxlength="80" placeholder="${id}" autocomplete="off" aria-label="Rule name">` +
        `<span class="lgtw"><span class="lgtx" title="${esc(text)}">${esc(text)}</span>${shares ? ` ${shareHtml(typed, `data-id="${id}"`, `data-lgshare="${id}"`)}` : ""}</span>` +
        `${known ? `<button class="lged" data-op="lgedit" data-id="${id}">Edit</button>` : ""}${xBtn("lgdel", `data-id="${id}"`, `Delete ${r.name || r.id}`)}</div>` +
        (wrong ? `<div class="lgres err">${esc(wrong)}</div>` : "") +
        (said ? `<div class="lgres ${said.cls}">${esc(said.text)}</div>` : "")
      );
    })
    .join("");
  const full = V.list.length >= LOGIC_MAX_RULES ? ` disabled title="At most ${LOGIC_MAX_RULES} rules"` : "";
  // One block (the look pass of 12-26): the quick forms at its top, the saved rules under them, the full editor from a small link and each rule's Edit.
  // Closed to one line until he opens it (V.open); everything stays in the markup, hidden.
  const sum = rulesSummary(V.list, V.bad);
  return (
    `<div class="tlim lgs blk${V.open ? " open" : ""}">${blockHead("lg", "Rules", sum.text, V.open === true, sum.bad)}<div class="blkb"${V.open ? "" : " hidden"}>` +
    (V.bad
      ? `<div class="tlmsg">${esc(V.bad)}</div><div class="lgadd"><button data-op="lgreset" title="Save an empty rule list in place of the one that could not be read">Start a new list</button></div>`
      : "") +
    quickHtml(V) +
    rows +
    (V.sets ?? "") + // his saved sets and the earlier slate's rules (rule-sets-ui.js setsHtml)
    (V.msg ? `<div class="tlmsg">${esc(V.msg)}</div>` : "") +
    (V.ed
      ? editorHtml(V.ed, V)
      : `<div class="lgfl"><button class="lgfull" data-op="lgnew" data-k="if"${full}>full editor</button></div>`) +
    `</div></div>`
  );
}

/** A count or percent box between its − and + (data-op qrstep). */
const stepHtml = (path, v, word, pct) =>
  `<span class="qrst"><button class="qrb" data-op="qrstep" data-p="${path}" data-v="-1" aria-label="${esc(word)} down" title="${esc(word)} down">−</button>` +
  `<input class="lgn" data-qr="${path}" value="${esc(v ?? "")}" inputmode="${pct ? "decimal" : "numeric"}" autocomplete="off" placeholder="#" aria-label="${esc(word)}">` +
  `<button class="qrb" data-op="qrstep" data-p="${path}" data-v="1" aria-label="${esc(word)} up" title="${esc(word)} up">+</button></span>`;

/**
 * The quick forms at the top of the Rules block (rulesHtml), one on show behind a row of choices (Limit, If, Stack): its line of choices, its sentence read back
 * as it is filled and its Add rule. V: rulesView's view, with qr (P.qr, or null).
 */
export function quickHtml(V) {
  const qr = V.qr ?? blankQuick(),
    g = qr.group,
    f = qr.iff,
    s = qr.stack;
  const full = (V.list?.length ?? 0) >= LOGIC_MAX_RULES ? ` disabled title="At most ${LOGIC_MAX_RULES} rules"` : "";
  const quick = { qAttr: "data-qrq", op: "qrman" };
  // Under each form's Add: why it was refused, else the rule it just added, read back as saved.
  const said = (k) => {
    if (qr.msg && qr.msgKind === k) return `<span class="lgmsg">${esc(qr.msg)}</span>`;
    if (qr.done?.kind !== k) return "";
    return `<span class="qrdone">Added: ${esc(listSentence(qr.done.rule, V.nameOf))}</span>`;
  };
  const end = (k) =>
    `<div class="lgeb"><span class="qrsay" data-qrsay="${k}">${esc(quickSay(k, qr, V.nameOf))}</span><button class="lgsave" data-op="qradd" data-k="${k}"${full}>Add rule</button>${said(k)}</div>`;
  const box = (path, v, word, cls = "") =>
    `<input class="lgn${cls}" data-qr="${path}" value="${esc(v ?? "")}" inputmode="decimal" autocomplete="off" placeholder="#" aria-label="${esc(word)}">`;
  const groupForm = () => {
    const dir = `<select data-qr="group.dir" aria-label="At most, at least, exactly or a percent of lineups">${opt(QUICK_DIRS, g.dir)}</select>`,
      count = stepHtml("group.n", g.n, "count", false);
    // Ownership is a GPP choice; one already made there stays readable in Cash, where Add refuses it.
    const what = `<select data-qr="group.what" aria-label="Which players">${opt(
      QUICK_WHAT.filter(([v]) => V.gpp || !isOwn(v) || v === g.what),
      g.what,
    )}</select>`;
    const amt = isOwn(g.what)
      ? `<span class="lgfig">${box("group.amt", g.amt, "ownership percent", " lgd")}%</span>`
      : `<span class="lgfig">$${box("group.amt", g.amt, "price", " lgd")}</span>`;
    const men = () =>
      `${g.men.map((id) => chip("group", id, V, "qrmanx")).join("")}${g.men.length < LOGIC_MAX_MEN ? searchHtml("group", qr, V, g.men, { ...quick, ph: "Add a player" }) : ""}`;
    const head =
      g.dir === "expo"
        ? `${box("group.pct", g.pct, "percent of lineups")}${dir}<span>have</span>${count}<span>or more</span>`
        : `${dir}${count}`;
    return `<div class="qrf"><div class="lgline">${head}${g.what === "men" ? what + men() : `<span class="qrwh">${what}${amt}</span>`}</div>${end("group")}</div>`;
  };
  const stackForm = () =>
    `<div class="qrf"><div class="lgline qrstk">${stepHtml("stack.n", s.n, "players from one team", false)}<span>from</span>${stackTeam('data-qr="stack.team"', V, s.team)}<span>needs</span>` +
    `${stepHtml("stack.back", s.back, "players from the other team", false)}${stackEnd(s.team)}</div>${end("stack")}</div>`;
  const taken = [f.man, ...f.fx.map((x) => x.man)].filter(Boolean);
  const pickMan = (path, man, ph) =>
    man ? chip(path, man, V, "qrmanx") : searchHtml(path, qr, V, taken, { ...quick, ph });
  // On a cut or raise line the picked man is one tap target (tap to pick another) and his name is fitted to the room left (panel.js fitList: whole on
  // every line, else "N. Last" on every line); the line's × shows once its man is taken off, so a filled line keeps to one row on a phone and an iPad.
  const lineMan = (path, man) =>
    man
      ? `<button class="ovc qrpk" data-op="qrmanx" data-p="${path}" data-id="${esc(man)}" title="${esc(`Tap to pick another player in place of ${V.nameOf(man)}, or to take the line out with its ×`)}">${V.teamOf?.(man) ? logo(V.teamOf(man), "xs") : ""}<span class="qrnm" data-fit="${esc(V.nameOf(man))}">${esc(V.nameOf(man))}</span></button>`
      : searchHtml(path, qr, V, taken, { ...quick, ph: "Player", onPh: "tap or type" }); // short: the line keeps to one row
  const lines = f.fx
    .map(
      (x, i) =>
        `<div class="lgline qrln"><select data-qr="iff.fx.${i}.t" aria-label="Cut or raise">${opt(
          [
            ["cut", "cut"],
            ["raise", "raise"],
          ],
          x.t,
        )}</select>${lineMan(`iff.fx.${i}`, x.man)}<span>by</span>${stepHtml(`iff.fx.${i}.n`, x.n, "percent", true)}<span>%</span>${f.fx.length > 1 && !x.man ? xBtn("qrlinex", `data-p="${i}"`, "Take this line out") : ""}</div>`,
    )
    .join("");
  const more =
    f.fx.length < LOGIC_MAX_EFFECTS ? `<div class="lgadd"><button data-op="qrline">+ cut or raise</button></div>` : "";
  const ifForm = () =>
    `<div class="qrf"><div class="lgline"><span class="lgkw">IF</span>${pickMan("iff", f.man, "Player")}<select data-qr="iff.not" aria-label="In or not in the lineup">${opt(
      [
        ["", "is in:"],
        ["1", "is NOT in:"],
      ],
      f.not ? "1" : "",
    )}</select></div><div class="qrlns">${lines}</div>${more}${end("if")}</div>`;
  const tabs = QUICK_FORMS.map(
    ([k, word]) =>
      `<button class="lgk${k === qr.last ? " on" : ""}" data-op="qrtab" data-k="${k}" aria-pressed="${k === qr.last}">${word}</button>`,
  ).join("");
  const form = { group: groupForm, if: ifForm, stack: stackForm }[qr.last];
  return `<div class="qrs"><div class="qrtabs" role="group" aria-label="Kind of rule">${tabs}</div>${form()}</div>`;
}

/** The closed Rules line: "none", "2 on", "2 on, 1 off", or that the saved list could not be read. { text, bad }. Pure. */
export function rulesSummary(list = [], bad = null) {
  if (bad) return { text: "could not be read", bad: true };
  const on = list.filter((r) => r.on).length,
    off = list.length - on;
  if (!list.length) return { text: "none", bad: false };
  return { text: [on ? `${on} on` : "", off ? `${off} off` : ""].filter(Boolean).join(", "), bad: false };
}
