// The one list of board names that Basketball-Reference spells differently, and the key a man is looked up under (used by the slate file, server/boxes/slate_file.js, and the
// missed-games count, server/boxes/absence.js). Confirmed pairs only, never fuzzy: <board name's key>|<team> -> the box's spelling.
import { nameKey, nearName } from "../lib/names.js";

/** "gregoryjackson|MEM": a man as the board names him, on his DraftKings team. */
export const manKey = (name, team) => `${nameKey(name)}|${team}`;

export const BOX_NAME_ALIASES = Object.freeze({
  [manKey("Gregory Jackson", "MEM")]: "GG Jackson II",
  [manKey("Ronald Holland II", "DET")]: "Ron Holland",
  [manKey("Alexandre Sarr", "WAS")]: "Alex Sarr",
  [manKey("EJ Harkless", "DET")]: "Elijah Harkless",
});

/** The box's spelling of a board man's name, or null when the box spells him as the board does (or he has no confirmed pair). */
export const boxSpelling = (name, team) => BOX_NAME_ALIASES[manKey(name, team)] ?? null;

/**
 * His row in a side's rows (anything with a .name): { row } | { ambiguous: true } | null. Exact name key, else the shared box spelling, else one near name (names.js nearName) that is not
 * exactly another man in `others` (the name keys of his DK teammates on the slate; a near hit that is one of them is the teammate's); two near men settle nothing.
 * needGuard: a near name is tried only with a guard that holds at least one teammate (none or an empty set: no near match, as espn.js matchRoster); absence.js leaves it off.
 */
export function findBoxMan(pool, name, team, others = null, { needGuard = false } = {}) {
  const key = nameKey(name);
  const exact = pool.find((r) => nameKey(r.name) === key);
  if (exact) return { row: exact };
  const spelled = boxSpelling(name, team);
  const pair = spelled ? pool.find((r) => nameKey(r.name) === nameKey(spelled)) : null;
  if (pair) return { row: pair };
  if (needGuard && !(others && others.size > 0)) return null;
  const near = pool.filter((r) => nearName(r.name, name) && !others?.has(nameKey(r.name)));
  if (new Set(near.map((r) => nameKey(r.name))).size > 1) return { ambiguous: true };
  return near.length ? { row: near[0] } : null;
}
