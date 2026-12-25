// A board man's row in a box score (the missed-games count, absence.js; the started column, starts.js; an ESPN box's ids, espn_box.js): the one identity resolver (server/lib/on-team.js) over the rows of
// his own team's side of the box. The confirmed spellings are the one player alias book (data/players/aliases.json, server/lib/aliases.js).
import { identityKey, nameKey } from "../lib/names.js?v=1f6e7859c46b";
import { manOnTeam } from "../lib/on-team.js?v=1f6e7859c46b";

/** "gregoryjackson|MEM": a man as the board names him, on his DraftKings team. */
export const manKey = (name, team) => `${nameKey(name)}|${team}`;

/**
 * His row in a side's rows (anything with a .name): { row } | { ambiguous: true } | null. others: the name keys of his DK teammates on the slate, whose rows are never his. needGuard: a spelling the
 * alias book does not hold is taken only with a guard that holds at least one teammate (none or an empty set: no match, as espn.js matchRoster); absence.js leaves it off.
 */
export function findBoxMan(pool, name, team, others = null, { needGuard = false } = {}) {
  const key = nameKey(name),
    own = pool.filter((r) => nameKey(r.name) === key);
  if (own.length === 1) return { row: own[0] }; // his very spelling on his own side, once: the resolver's answer, without asking it for each of a night's 10,000 box lines
  const r = manOnTeam(pool, name, team, { idOf: (x) => x.bbr_id ?? nameKey(x.name), taken: others });
  if (needGuard && !(others && others.size > 0) && !(r?.hit && (r.how === "alias" || nameKey(r.hit.name) === key)))
    return null;
  return r?.refused ? { ambiguous: true } : r ? { row: r.hit } : null;
}

// The board's join of a man to his box-score id (the Cons column, our engine's season reads, the New min column). Here rather than in minutes/minutes-swing-read.js, which reads the stored
// boxes, so the public site's browser can run the New min column's own join (site-src/static-api.js); minutes-swing-read.js passes them on, so its callers are unchanged.

/** Every man of a season's games by each team he played for (before the night) and by identity key: { byTeam: Map team -> [{ name, bbr_id }], byKey: Map identity key -> Set of ids }. Pure. */
export function rosterOf(games, night = null) {
  const byTeam = new Map(),
    byKey = new Map();
  for (const [id, list] of games) {
    const seen = night ? list.filter((g) => g.date < night) : list;
    if (!seen.length) continue;
    const name = seen.at(-1).name ?? "",
      k = identityKey(name);
    for (const t of new Set(seen.map((g) => g.team))) {
      if (!byTeam.has(t)) byTeam.set(t, []);
      byTeam.get(t).push({ name, bbr_id: id });
    }
    if (!byKey.has(k)) byKey.set(k, new Set());
    byKey.get(k).add(id);
  }
  return { byTeam, byKey };
}

/** A board man's id: { id } or { why }. now, last: rosterOf this season (before the night) and last season; others: name keys of his slate teammates. Pure. */
export function joinMan(p, now, last, others) {
  const hit = findBoxMan(now.byTeam.get(p.team) ?? [], p.name, p.team, others);
  if (hit?.row) return { id: hit.row.bbr_id };
  if (hit?.ambiguous) return { why: `two men in ${p.team}'s box scores are near his name` };
  for (const [r, when] of [
    [now, "this season"],
    [last, "last season"],
  ]) {
    const ids = r.byKey.get(identityKey(p.name ?? ""));
    if (ids?.size === 1) return { id: [...ids][0] };
    if (ids?.size > 1) return { why: `${ids.size} men of his name in ${when}'s box scores` };
  }
  return { why: "no game in this season's or last season's box scores under his name" };
}
