// His optimizer rules carried from one slate to another (Adam 11:45 PM 12-26: saved rule sets, and the rules of an earlier slate brought to this one). DraftKings gives a man a new id
// every slate, so a carried rule list (a "pack") holds, beside the rules, who each id was:
//   { rules: the list as logic-rules.js readLogic takes it, men: { dk_id: { name, team, pos, espn? } } }
// espn is his ESPN id, the lasting one (minutes/espn-ids.js espnIdsOf); a man without one is known by his name and team through the one identity resolver (lib/identity.js). A man who had
// already left his slate when the pack was made has a null name and matches nobody. fitPack puts a pack on another slate: the one matching both ways of carrying use. Pure.
import { nameKey } from "../lib/names.js?v=d35d037c5df1";
import { resolveIn } from "../lib/identity.js?v=d35d037c5df1";
import { readLogic } from "../../logic-rules.js?v=d35d037c5df1";

export const RULE_SETS_MAX = 40;
export const SET_NAME_MAX = 40;
/** A pack's rules, and its men, as JSON text at most. */
export const PACK_BYTES = 64_000;
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const TEAM = /^[A-Z]{2,4}$/;
const short = (v) => JSON.stringify(String(v).slice(0, 40));

/** Every set a condition names: its men, or its team, game or position. */
function condSets(c, out = []) {
  if (c.type === "has") out.push({ men: [c.man] });
  else if (c.type === "count") out.push(c.set);
  else if (c.type === "not") condSets(c.of, out);
  else c.of.forEach((x) => condSets(x, out));
  return out;
}
/** Every set a rule names, the men of a relative set ("his teammates") as the one man it is read from; a stack names none. */
function setsOf(rule) {
  if (rule.kind === "group" || rule.kind === "expo") return [rule.set];
  if (rule.kind !== "if") return [];
  return [...condSets(rule.when), ...rule.then.map((e) => e.set)].map((s) => (s.rel ? { men: [s.of] } : s));
}

/** The dk_ids a checked rule list names, each once, in the order met. */
export const menIn = (rules) => [...new Set(rules.flatMap((r) => setsOf(r).flatMap((s) => s.men ?? [])))];

/** A slate's men as the matching reads them: { men: [{ key: dk_id, name, team, pos, ids }], teams, games }. players: the slate's; idOf: a man's ESPN id from his dk_id, or null. */
export function slateMen(players, idOf = () => null) {
  const men = (players ?? [])
    .filter((p) => p?.dk_id && typeof p.name === "string")
    .map((p) => {
      const espn = idOf(String(p.dk_id));
      return {
        key: String(p.dk_id),
        name: p.name,
        team: p.team ?? null,
        pos: p.positions ?? null,
        ids: espn ? { espn: String(espn) } : {},
      };
    });
  const some = (k) => new Set((players ?? []).map((p) => p?.[k]).filter((v) => typeof v === "string"));
  return { men, teams: some("team"), games: some("game") };
}

/** A checked rule list with who its men are on their own slate (slateMen's answer). */
export function packRules(rules, slate) {
  const by = new Map(slate.men.map((m) => [m.key, m]));
  const men = Object.fromEntries(
    menIn(rules).map((id) => {
      const m = by.get(id);
      return [
        id,
        m
          ? { name: m.name, team: m.team, pos: m.pos, ...(m.ids.espn ? { espn: m.ids.espn } : {}) }
          : { name: null, team: null, pos: null },
      ];
    }),
  );
  return { rules, men };
}

/** Why a stored pack cannot be used, or null: the rules by the engine's own check, and exactly their men beside them. */
export function packProblem(p) {
  if (!Array.isArray(p?.rules) || !p.rules.length) return "it holds no rules";
  if (JSON.stringify(p.rules).length > PACK_BYTES) return "its rules are too long";
  const chk = readLogic(p.rules);
  if (chk.error) return chk.error;
  if (!plain(p.men)) return "it does not say who its players are";
  if (JSON.stringify(p.men).length > PACK_BYTES * 2) return "its list of players is too long";
  const want = menIn(p.rules);
  if (want.length !== Object.keys(p.men).length || want.some((id) => !Object.hasOwn(p.men, id)))
    return "its list of players is not the players its rules name";
  for (const [id, m] of Object.entries(p.men)) {
    const ok =
      plain(m) &&
      (m.name === null || (typeof m.name === "string" && m.name.trim() && m.name.length <= 80)) &&
      (m.team === null || (typeof m.team === "string" && TEAM.test(m.team))) &&
      (m.pos === null ||
        (Array.isArray(m.pos) && m.pos.length <= 8 && m.pos.every((x) => typeof x === "string" && x.length <= 4))) &&
      (m.espn === undefined || (typeof m.espn === "string" && /^\d{1,12}$/.test(m.espn)));
    if (!ok) return `the player under the id ${short(id)} cannot be read`;
  }
  return null;
}

/** A set's name as kept: its spaces tidied; null when it is empty, too long or no text. */
export function setName(v) {
  if (typeof v !== "string") return null;
  const name = v.trim().replace(/\s+/g, " ");
  return name && name.length <= SET_NAME_MAX ? name : null;
}
/** Two names are one set's whatever their capitals. */
export const nameOfSet = (name) => name.toLowerCase();

const isTime = (v) => typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v));
/**
 * The saved sets' file as parsed JSON, checked whole: { saved_at, sets: [{ name, rules, men, saved_at }], notes } or { unreadable: why }. notes: what a merge of the two computers' files
 * has to tell him (saved-merge.js), until his next save.
 */
export function parseRuleSets(doc) {
  if (!plain(doc)) return { unreadable: "it is not an object" };
  if (!Array.isArray(doc.sets) || doc.sets.length > RULE_SETS_MAX)
    return { unreadable: `it has no list of at most ${RULE_SETS_MAX} sets` };
  if (!isTime(doc.saved_at)) return { unreadable: "it does not say when it was saved" };
  const seen = new Set();
  for (const s of doc.sets) {
    if (!plain(s) || setName(s.name) !== s.name) return { unreadable: "a set has no name that can be used" };
    if (seen.has(nameOfSet(s.name))) return { unreadable: `two sets are named ${short(s.name)}` };
    seen.add(nameOfSet(s.name));
    const why = isTime(s.saved_at) ? packProblem(s) : "it does not say when it was saved";
    if (why) return { unreadable: `the set ${short(s.name)}: ${why}` };
  }
  const notes = doc.notes ?? [];
  if (!Array.isArray(notes) || notes.some((n) => typeof n !== "string" || n.length > 300))
    return { unreadable: "its notes are not a list of texts" };
  return { saved_at: doc.saved_at, sets: doc.sets, notes };
}

const listWords = (xs) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Each man of a pack on this slate: Map old dk_id -> { key } or { why } (a sentence naming him). */
export function matchMen(men, slate, alias = null) {
  const out = new Map(),
    takenBy = new Map();
  for (const [id, m] of Object.entries(men)) {
    if (m.name === null) {
      out.set(id, { why: `a player who had left his slate before this was saved (DraftKings id ${id}) is not known` });
      continue;
    }
    const r = resolveIn(
      slate.men,
      { name: m.name, team: m.team, pos: m.pos, ids: m.espn ? { espn: m.espn } : {} },
      { alias },
    );
    if (r.key) {
      out.set(id, { key: r.key, how: r.how });
      takenBy.set(r.key, [...(takenBy.get(r.key) ?? []), id]);
      continue;
    }
    const other = slate.men.find((x) => x.team !== m.team && nameKey(x.name) === nameKey(m.name));
    out.set(id, {
      why: r.tie
        ? `${m.name} could be more than one player here`
        : other
          ? `${m.name} was on ${m.team} and the one here is on ${other.team}, maybe another man`
          : `${m.name} is not on this slate`,
    });
  }
  // Two men of the pack joined to one man here: the one joined by his lasting id is he; by name alone it could be either.
  for (const ids of takenBy.values()) {
    if (ids.length < 2) continue;
    for (const id of ids)
      if (out.get(id).how !== "id") out.set(id, { why: `${men[id].name} could be more than one player here` });
  }
  return out;
}

/**
 * One rule on this slate: { rule, dropped: [old ids] } or { why }. at: matchMen's answer. A max exposure ("expo") is matched as a group is; a stack goes as it is unless its team is not here; all
 * else a rule carries (its share of the lineups) goes with it.
 */
function fitRule(rule, at, slate) {
  const dropped = [];
  let why = null;
  const no = (text) => {
    why ??= text;
  };
  const one = (id) => {
    if (at.get(id).why) no(at.get(id).why);
    return at.get(id).key;
  };
  // need: the fewest of the set's men the rule asks for, which the men left must still be able to meet.
  const fitSet = (set, need = 0) => {
    if (set.rel) return { ...set, of: one(set.of) };
    if (!set.men) {
      if (set.team && !slate.teams.has(set.team)) no(`${set.team} is not on this slate`);
      if (set.game && !slate.games.has(set.game)) no(`${set.game} is not on this slate`);
      return set;
    }
    const gone = set.men.filter((id) => at.get(id).why),
      men = set.men.filter((id) => !at.get(id).why).map((id) => at.get(id).key);
    if (!men.length) no(listWords(gone.map((id) => at.get(id).why)));
    else if (gone.length && need > men.length)
      no(`${listWords(gone.map((id) => at.get(id).why))}, so it asks for more players than it has left`);
    dropped.push(...gone);
    return { men };
  };
  const cond = (c) => {
    if (c.type === "has") return { ...c, man: one(c.man) };
    if (c.type === "count") return { ...c, set: fitSet(c.set, c.min ?? 0) };
    return c.type === "not" ? { ...c, of: cond(c.of) } : { ...c, of: c.of.map(cond) };
  };
  let out = rule;
  if (rule.kind === "group" || rule.kind === "expo") out = { ...rule, set: fitSet(rule.set, rule.min ?? 0) };
  else if (rule.kind === "if")
    out = {
      ...rule,
      when: cond(rule.when),
      then: rule.then.map((e) => ({ ...e, set: fitSet(e.set, e.type === "atLeast" ? e.n : 0) })),
    };
  else if (rule.team && !slate.teams.has(rule.team)) no(`${rule.team} is not on this slate`);
  if (why) return { why };
  const chk = readLogic([out]);
  return chk.error ? { why: chk.error } : { rule: out, dropped };
}

/**
 * A pack put on a slate (slateMen's answer): { rules (the ones that can be used, under this slate's ids), said }. said: one plain note naming every player taken out of a set and every rule
 * not loaded with why, or null when all of it fits. alias: the stored player aliases' lookup (lib/aliases.js), or null.
 */
export function fitPack(pack, slate, alias = null) {
  const at = matchMen(pack.men, slate, alias),
    rules = [],
    out = [],
    not = [];
  for (const rule of pack.rules) {
    const r = fitRule(rule, at, slate);
    if (r.why) not.push(`"${rule.name || rule.id}" (${r.why})`);
    else {
      rules.push(r.rule);
      for (const id of r.dropped) if (!out.includes(at.get(id).why)) out.push(at.get(id).why);
    }
  }
  const said = [
    ...(out.length ? [`Taken out of a rule: ${out.join("; ")}.`] : []),
    ...(not.length ? [`Not loaded: ${not.join("; ")}.`] : []),
  ];
  return { rules, said: said.length ? said.join(" ") : null };
}
