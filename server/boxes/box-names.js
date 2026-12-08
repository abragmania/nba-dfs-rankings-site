// The key a board man is looked up under in the box scores and the box's spelling of his name (used by the slate file, server/boxes/slate_file.js, and the missed-games count,
// server/boxes/absence.js). The confirmed spellings are the one player alias book (data/players/aliases.json, server/lib/aliases.js; the pairs this file held until 12-08 moved there).
import { nameKey, nearName, identityKey } from "../lib/names.js";
import { otherSpelling } from "../lib/aliases.js";

/** "gregoryjackson|MEM": a man as the board names him, on his DraftKings team. */
export const manKey = (name, team) => `${nameKey(name)}|${team}`;

/** The box's spelling of a board man's name, or null when the book holds no other spelling of him (server/lib/aliases.js otherSpelling; an entry held to named teams only on them). */
export const boxSpelling = (name, team) => otherSpelling(name, team);

/**
 * His row in a side's rows (anything with a .name): { row } | { ambiguous: true } | null. Exact name key, else the book's box spelling (never a teammate's own name), else the one row of his
 * identity key (names.js identityKey: a nickname such as Herb / Herbert, the resolver's exact step) while no other near man is in the box, else one near name (names.js nearName) that is not
 * exactly another man in `others` (the name keys of his DK teammates on the slate; a near hit that is one of them is the teammate's); two near men settle nothing.
 * needGuard: the identity key and a near name are tried only with a guard that holds at least one teammate (none or an empty set: no match, as espn.js matchRoster); absence.js leaves it off.
 */
export function findBoxMan(pool, name, team, others = null, { needGuard = false } = {}) {
  const key = nameKey(name), ikey = identityKey(name);
  const exact = pool.find((r) => nameKey(r.name) === key);
  if (exact) return { row: exact };
  const spelled = boxSpelling(name, team);
  const pair = spelled && !others?.has(nameKey(spelled)) ? pool.find((r) => nameKey(r.name) === nameKey(spelled)) : null;
  if (pair) return { row: pair };
  if (needGuard && !(others && others.size > 0)) return null;
  // the identity key, only while no other near man is in the box (Nicolas and Nico Claxton both near Nic: neither) and never a teammate's own name
  const free = (r) => !others?.has(nameKey(r.name)), sameKeys = new Set(pool.filter((r) => identityKey(r.name) === ikey && free(r)).map((r) => nameKey(r.name)));
  const rivals = pool.filter((r) => free(r) && nearName(r.name, name) && !sameKeys.has(nameKey(r.name)));
  if (sameKeys.size === 1 && !rivals.length) return { row: pool.find((r) => sameKeys.has(nameKey(r.name))) };
  const near = pool.filter((r) => nearName(r.name, name) && free(r));
  if (new Set(near.map((r) => nameKey(r.name))).size > 1) return { ambiguous: true };
  return near.length ? { row: near[0] } : null;
}
