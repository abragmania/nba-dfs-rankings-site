// The one door to the resolver (identity.js) for a man a source names on a team: the team is always passed and the alias book always read, so no join can leave either out (Adam 3:11 PM 12-16: his
// team first, every source, every night).
import { resolveOne, resolveIn, indexPool } from "./identity.js?v=511d13a6e41b";
import { readAliasBook } from "./aliases.js?v=511d13a6e41b";
import { nameKey } from "./names.js?v=511d13a6e41b";
import { readMoves } from "./moves.js?v=511d13a6e41b";

/**
 * A team's man by name among its men: { hit, how } | { refused: { ambiguous, rivals? } } | null (identity.js resolveOne). men: the team's men in one source (anything; nameOf and idOf read a man's name
 * and key); team: the DraftKings code; opts: taken (name keys of his teammates on his own side) and rivals (their names), which keep a near name from a man who is theirs.
 */
export const manOnTeam = (men, name, team, opts = {}) =>
  resolveOne(men, name, { alias: readAliasBook().lookup.alias, ...opts, team });

/**
 * A source's man among the men of every team (a season's box men, the league's table): (man { name, team, pos?, ids? }, opts) -> resolveIn's answer, his own team's men always before the one man of his
 * exact name elsewhere (a trade; opts.claimed: the teams that list a man by his name themselves). pool: [{ key, name, team, teams?, pos?, ids? }]. A man a source names with no team is found by his
 * exact name alone, when one man has it: a stored spelling is confirmed for a man of a team. moved: what shows a trade (moves.js readMoves); by default ESPN's rosters alone, and a caller that holds box
 * scores gives them too (server/boxes/moves-read.js).
 */
export function manInLeague(pool, { moved = readMoves() } = {}) {
  const ask = indexPool(pool);
  return (man, opts = {}) => ask(man, { alias: man?.team ? readAliasBook().lookup.alias : null, moved, ...opts });
}

/**
 * A team's man in a list that names no teams (a rookies page): the one man of his stored id, his stored spelling or his exact name, never a near name, as any team's man could have it; null with none or
 * two. list: anything; idOf reads a man's Basketball-Reference id, nameOf his name; team: the DraftKings code of the man asked for.
 */
export function manNamed(list, name, team, { idOf = (c) => c?.id, nameOf = (c) => c?.name } = {}) {
  const pool = (list ?? []).map((c) => ({ key: idOf(c), name: nameOf(c), team: null, ids: { bbr: idOf(c) }, c }));
  const alias = readAliasBook().lookup.alias;
  return resolveIn(pool, { name }, { alias: (m) => alias({ ...m, team }) }).row?.c ?? null; // asked with no team, so the near-name step never runs
}

/**
 * The alias book's Basketball-Reference id for a team's man: an id; null when the book says he is no man there; undefined when it holds nothing for him, or one of its spellings is exactly a teammate's
 * (taken: the name keys of his teammates), whose man he then is.
 */
export function storedId(name, team, taken = null) {
  const stored = readAliasBook().lookup.alias({ name, team });
  if (!stored) return stored;
  return stored.names.some((n) => nameKey(n) !== nameKey(name) && taken?.has(nameKey(n))) ? undefined : stored.ids.bbr;
}
