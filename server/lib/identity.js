// The one player identity resolver (Adam 10:10 AM 12-08: a traded man, a suffix, an accent, a nickname or a source's own spelling must never drop a man out of one part of the app).
// Every source's man resolves to one man of a pool: tonight's DraftKings men (the master key is the DraftKings player id on the slate), or Basketball-Reference's rows when a board man is
// looked up in the season totals or the box scores. Match order (resolveIn): a stored confirmed alias (data/players/aliases.json, server/lib/aliases.js); the source's own id; the identity
// key (names.js identityKey: accents, punctuation, case, suffixes and the nickname table) on his team or a team he played for this season; the near-name rule (names.js soleNear) on those teams
// only; then the one man of that exact name in the whole pool when he is on another team (a trade the boxes have not caught up with), with the position as a check. Two candidates left
// after team and position: neither is taken (a tie, kept for the lead). Pure: no file or network access; tests/identity.test.mjs.
import { identityKey, nameKey, nearName, soleNear, NICKNAME_GROUPS } from "./names.js";

const POS_INDEX = { PG: [0], SG: [1], SF: [2], PF: [3], C: [4], G: [0, 1], F: [2, 3], GF: [1, 2], FC: [3, 4], W: [1, 2] };

/** The position slots (0 PG .. 4 C) a source's position names: "SG", "PG/SG", "SF-PF", ["PG", "SG"], "G", "F-C". An unknown position is an empty set. Pure. */
export function posSlots(pos) {
  const out = new Set();
  for (const p of Array.isArray(pos) ? pos : [pos]) {
    if (typeof p !== "string") continue;
    for (const part of p.toUpperCase().split(/[\s/,-]+/)) for (const i of POS_INDEX[part] ?? []) out.add(i);
  }
  return out;
}
/** Whether two positions can be one man's: either unknown, or some pair of their slots at most one apart (PG and SG, SF and PF; never PG and C). Pure. */
export function posNear(a, b) {
  const x = posSlots(a), y = posSlots(b);
  if (!x.size || !y.size) return true;
  for (const i of x) for (const j of y) if (Math.abs(i - j) <= 1) return true;
  return false;
}

/**
 * Each man's teams this season from the box scores: Map bbr id -> { teams: Set of team codes (DraftKings' when the box carries them), names: Set, last: { team, date } }. A man listed inactive
 * counts for his team too (he is on its roster). boxes: [{ date, teams: [{ code, dk_code?, players, inactive }] }]. Pure.
 */
export function teamHistory(boxes) {
  const out = new Map();
  for (const b of boxes ?? []) for (const t of b?.teams ?? []) {
    const team = t.dk_code ?? t.code;
    for (const p of [...(t.players ?? []), ...(t.inactive ?? [])]) {
      if (!p?.bbr_id || typeof p.name !== "string") continue;
      const h = out.get(p.bbr_id) ?? { teams: new Set(), names: new Set(), last: null };
      h.teams.add(team); h.names.add(p.name);
      const played = !p.did_not_play && p.seconds > 0;
      if (played && (!h.last || String(b.date) >= h.last.date)) h.last = { team, date: String(b.date) };
      out.set(p.bbr_id, h);
    }
  }
  return out;
}

const teamsOf = (m) => { const s = new Set(m?.teams ?? []); if (m?.team) s.add(m.team); return s; };
/** Whether a source man and a pool man can be on one team: the same team, a team in either one's history this season, or a side with no team at all. */
const teamFits = (man, c) => {
  if (!man.team || !c.team) return true;
  const a = teamsOf(man), b = teamsOf(c);
  for (const t of a) if (b.has(t)) return true;
  return false;
};
const isTot = (t) => t === "TOT" || /^\d+TM$/.test(String(t ?? "")); // Basketball-Reference's combined row of a traded man: his teams are in his history

/** Narrows two or more fitting men: the same team first, then position; one left is the man, else a tie. */
function narrow(cands, man) {
  if (cands.length < 2) return cands;
  const same = cands.filter((c) => c.team === man.team);
  if (same.length === 1) return same;
  const pool = same.length ? same : cands, byPos = pool.filter((c) => posSlots(c.pos).size && posSlots(man.pos).size && posNear(c.pos, man.pos));
  return byPos.length === 1 && pool.some((c) => !posNear(c.pos, man.pos)) ? byPos : pool;
}

const hit = (c, how) => ({ key: c.key, how, row: c });
/** The listed teammates (resolveIn's rivals: names) other than the man whose name is near the candidate's and who are no man of the pool themselves (soleNear's rival rule). */
const teammatesNear = (rivals, man, c, list) => {
  const own = new Set((list ?? []).map((x) => nameKey(x.name ?? "")));
  return (rivals ?? []).filter((n) => typeof n === "string" && nameKey(n) !== nameKey(man.name) && !own.has(nameKey(n)) && nearName(n, c.name));
};
const tie = (cands, why) => ({ key: null, how: null, why, tie: [...new Set(cands.map((c) => c.name))] });

/**
 * One source man against one pool. pool: [{ key, name, team, teams? (this season's teams), pos?, ids?: { <namespace>: id } }]; man: { name, team?, teams?, pos?, ids? }.
 * opts: alias (man -> { name?, ids? } | null | undefined: a stored confirmed alias, already checked for conflicts; null: "no man here" by hand), taken (name keys, names.js nameKey, of his teammates on
 * his own side: a near hit that is exactly one of them is theirs), rivals (names of his unjoined teammates: a near hit one of them is also near is refused), claimed (Set "<team>|<identity
 * key>": his side lists a man by that name on that team tonight, so that team's pool man is that man and never a traded match for him), crossTeam (default true: the traded step).
 * Returns { key, how, row } (how: alias, id, exact, team history, near, traded) or { key: null, how: null, why, tie? }. Pure.
 */
export function resolveIn(pool, man, { alias = null, taken = null, rivals = null, claimed = null, crossTeam = true } = {}) {
  if (!man || typeof man.name !== "string" || !man.name.trim()) return { key: null, how: null, why: "no name" };
  const key = identityKey(man.name), list = pool ?? [];
  // a man written another way (a nickname, a suffix, a stored alias) is never one whose very name is a teammate's (taken) or another listed man's (rivals): that man is theirs
  const own = nameKey(man.name), blocked = new Set([...(taken ?? []), ...(rivals ?? []).filter((n) => typeof n === "string").map(nameKey)]);
  const free = (c) => nameKey(c.name) === own || !blocked.has(nameKey(c.name));
  const a = alias ? alias(man) : undefined;
  if (a === null) return { key: null, how: null, why: "a stored alias says he is no man here" };
  if (a) {
    const byId = Object.entries(a.ids ?? {}).flatMap(([ns, id]) => list.filter((c) => c.ids?.[ns] === id));
    const names = new Set([a.name, ...(a.names ?? [])].filter(Boolean).map(identityKey));
    const cands = (byId.length ? byId : list.filter((c) => names.has(identityKey(c.name)) && teamFits(man, c))).filter(free);
    const one = narrow([...new Set(cands)], man), other = one.length === 1 && nameKey(one[0].name) !== own;
    // as against a near name: another man of his team near his own spelling, or a listed teammate near the same man, and neither joins, named
    const near = other ? list.filter((c) => c !== one[0] && free(c) && teamFits(man, c) && nameKey(c.name) !== nameKey(one[0].name) && nearName(c.name, man.name)) : [];
    if (near.length) return tie([one[0], ...near], `${near.length + 1} men on his team have a name near his`);
    const against = other ? teammatesNear(rivals, man, one[0], list) : [];
    if (against.length) return { ...tie(one, `his teammate ${against.join(" and ")} also has a name near ${one[0].name}`), rivals: against };
    if (one.length === 1) return hit(one[0], "alias");
  }
  for (const [ns, id] of Object.entries(man.ids ?? {})) {
    if (!id) continue;
    const byId = list.filter((c) => c.ids?.[ns] === id);
    if (byId.length === 1) return hit(byId[0], "id");
  }
  const exact = list.filter((c) => identityKey(c.name) === key && free(c)), fits = exact.filter((c) => teamFits(man, c) || (isTot(c.team) && teamsOf(c).size === 1));
  if (fits.length) {
    const plain = fits.filter((c) => nameKey(c.name) === nameKey(man.name)); // his very spelling first: a nickname never takes a man from the one written exactly as he is
    const one = narrow(plain.length ? plain : fits, man);
    // a nickname spelling (no man written exactly as he is) is his only while no other man of his team has a near name (Nic: Nicolas and Nico Claxton both fit, so neither)
    const others = plain.length || one.length !== 1 ? [] : list.filter((c) => c !== one[0] && teamFits(man, c) && identityKey(c.name) !== key && nearName(c.name, man.name));
    if (others.length) return tie([one[0], ...others], `${[one[0], ...others].length} men on his team have a name near his`);
    const mates = plain.length || one.length !== 1 ? [] : teammatesNear(rivals, man, one[0], list); // and a listed teammate near the same man stands against it, as against a near name
    if (mates.length) return { ...tie(one, `his teammate ${mates.join(" and ")} also has a name near ${one[0].name}`), rivals: mates };
    if (one.length === 1) return hit(one[0], !man.team || one[0].team === man.team ? "exact" : "team history");
    return tie(one, `${one.length} men named ${man.name} fit his team`);
  }
  if (man.team) {
    const onTeam = list.filter((c) => teamFits(man, c) && posNear(c.pos, man.pos));
    const near = soleNear(onTeam, man.name, { nameOf: (c) => c.name, idOf: (c) => c.key, taken, teammates: rivals });
    if (near?.hit) return hit(near.hit, "near");
    if (near?.ambiguous) return { ...tie(onTeam.filter((c) => near.ambiguous.includes(c.name)), near.rivals ? `his teammate ${near.rivals.join(" and ")} also has a name near ${near.ambiguous[0]}` : `${near.ambiguous.length} men on his team have a name near his`), ...(near.rivals ? { rivals: near.rivals } : {}) };
  }
  if (crossTeam && man.team && exact.length === 1) {
    const c = exact[0];
    if (claimed?.has(`${c.team}|${key}`)) return { key: null, how: null, why: `the one ${man.name} is ${c.team}'s, and ${c.team} lists a man by that name tonight` };
    if (!posNear(c.pos, man.pos)) return { key: null, how: null, why: `the one ${man.name} (${c.team}) plays another position` };
    return hit(c, "traded");
  }
  if (exact.length > 1) return tie(exact, `${exact.length} men named ${man.name}, none on his team`);
  return { key: null, how: null, why: "no man by this name, or a near one on his team" };
}

/**
 * resolveIn over one list with no teams (a team's own men, a chart, a roster): the man, a near-name refusal in soleNear's shape ({ ambiguous: [names], rivals? }, names.js nearRefusedWords), or
 * nothing. cands: anything; nameOf/idOf read a candidate's name and its key. opts: resolveIn's (alias, taken, rivals). Returns { hit, how } | { refused } | null. Pure.
 */
export function resolveOne(cands, name, { nameOf = (c) => c?.name, idOf = (c) => c?.key, ...opts } = {}) {
  // a candidate with no name is no one to match (a pool row that carries only team and salary): left out before its key is asked for, as the near rule always left it out
  const pool = (cands ?? []).filter((c) => { const n = nameOf(c); return typeof n === "string" && n; }).map((c) => ({ key: idOf(c), name: nameOf(c), team: ONE, c }));
  const r = resolveIn(pool, { name, team: ONE }, { ...opts, crossTeam: false });
  if (r.how) return { hit: r.row.c, how: r.how }; // a key may be 0 (an index): the step that took him says it is a hit
  return r.tie ? { refused: { ambiguous: r.tie, ...(r.rivals ? { rivals: r.rivals } : {}) } } : null;
}
const ONE = "one list"; // the single team resolveOne asks about

/**
 * A list of men with no teams to tell them apart (a contest export against a slate) as identity keys: each name's own, and every spelling the alias book stores for him (alias: aliasLookup's).
 * A source name is one of them when its identity key is in the set: resolveIn's exact and alias steps, never a near name across the league. Pure.
 */
export function knownKeys(names, alias = null) {
  const out = new Set();
  for (const n of names ?? []) {
    if (typeof n !== "string" || !n) continue;
    out.add(identityKey(n));
    const a = alias?.({ name: n });
    for (const s of a?.names ?? []) out.add(identityKey(s));
  }
  return out;
}

/**
 * Every other spelling the resolver's exact and alias steps take as this man (for a lookup keyed by names.js nameKey, such as a contest export against the slate): his first name in each
 * of its NICKNAME_GROUPS forms and every spelling the alias book stores for him. His own spelling is not in the list. Pure.
 */
export function spellingsOf(name, alias = null) {
  if (typeof name !== "string" || !name.trim()) return [];
  const [first, ...rest] = name.trim().split(/\s+/), f = first.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const group = NICKNAME_GROUPS.find((g) => g.includes(f)) ?? [], out = new Set();
  if (rest.length) for (const g of group) if (g !== f) out.add(`${g} ${rest.join(" ")}`);
  for (const s of alias?.({ name })?.names ?? []) out.add(s);
  return [...out].filter((s) => nameKey(s) !== nameKey(name));
}

/** The identity keys of each team's men in a list: Set "<team>|<identity key>" (resolveIn's claimed). Pure. */
export const claimedOf = (men) => new Set((men ?? []).filter((m) => m?.team && typeof m.name === "string").map((m) => `${m.team}|${identityKey(m.name)}`));
