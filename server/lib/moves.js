// The proof that a man changed teams. The resolver (identity.js) may find the one man of a name on another team; the name alone says nothing, as he may be a namesake (a rookie, a father and his son),
// so that step asks here. Two things show a move: the box scores list the man of that id for both teams; or ESPN's roster of his new team lists him, and the roster of the team he came from has the same
// ESPN id (it was read before the trade) or no longer a man of his name. With neither he is not matched, and the reason is said.
// Pure but for readMoves, which reads the committed ESPN rosters (data/shared/espn); the box scores come from the caller (server/boxes/moves-read.js), as this folder also runs in the browser.
import fs from "../../site/shim/fs.js?v=40cc1932d440";
import path from "../../site/shim/path.js?v=40cc1932d440";
import { nameKey, identityKey, suffixOf, sameSuffix } from "./names.js?v=40cc1932d440";
import { listNames, statOnce } from "./file-looks.js?v=40cc1932d440";
import { dataDir } from "../../site/shim/log.js?v=40cc1932d440";
import { espnToDk } from "./espn-codes.js?v=40cc1932d440";

const spelt = (name) => `${nameKey(name)}|${suffixOf(name) ?? ""}`;

/**
 * Who the box scores list where: { men: Map bbr id -> { teams: Set, team (his newest) }, bySpelling: Map spelling -> Set of ids }. boxes: [{ date, teams: [{ dk_code or code, players, inactive }] }], in any
 * order; a man listed inactive is listed. Pure.
 */
export function boxListings(boxes) {
  const men = new Map(),
    bySpelling = new Map();
  for (const b of [...(boxes ?? [])].sort((x, y) => String(x.date).localeCompare(String(y.date)))) {
    for (const t of b.teams ?? []) {
      const team = t.dk_code ?? t.code;
      for (const p of [...(t.players ?? []), ...(t.inactive ?? [])]) {
        if (typeof p?.name !== "string" || !p.bbr_id) continue;
        const m = men.get(p.bbr_id) ?? { teams: new Set() };
        m.teams.add(team);
        m.team = team;
        men.set(p.bbr_id, m);
        const k = spelt(p.name);
        bySpelling.set(k, (bySpelling.get(k) ?? new Set()).add(p.bbr_id));
      }
    }
  }
  return { men, bySpelling };
}

/**
 * The asker resolveIn's trade step takes (opts.moved): (man { name, team, ids? }, c { name, team, ids? }) -> { ok, why }. Either may hold the newer word on his team. listings: boxListings' answer or null;
 * rosters: Map team -> [{ id, name }] or null. Pure.
 */
export function movedBy({ listings = null, rosters = null }) {
  // false: no man of his name on that roster; null: not known (not read, or two men it could be). A nickname counts, as it does in the resolver: ESPN's Herbert Jones, still on his old team, is the Herb
  // Jones asked for, and has not left it
  const onRoster = (team, name) => {
    const list = rosters?.get(team);
    if (!list) return null;
    const fit = list.filter((a) => identityKey(a.name) === identityKey(name) && sameSuffix(a.name, name)),
      same = fit.filter((a) => nameKey(a.name) === nameKey(name)),
      one = same.length ? same : fit;
    if (!one.length) return false;
    return one.length === 1 ? one[0] : null;
  };
  return (man, c) => {
    const ids = listings?.bySpelling.get(spelt(c.name)),
      id = c.ids?.bbr ?? (ids?.size === 1 ? [...ids][0] : null),
      box = id ? (listings?.men.get(id) ?? null) : null,
      listed = (team) => Boolean(box?.teams.has(team)),
      theirs = c.ids?.bbr && box && !listed(c.team) ? box.team : c.team; // a combined row ("TOT") names no team: the box man's newest
    if (listed(man.team) && (c.ids?.bbr || listed(theirs)))
      return { ok: true, why: `the box scores list him for ${[...box.teams].join(" and ")}` };
    // the side the boxes do not list him for is the one in question: ESPN must have him there, as a man missing from a roster read before he signed is no proof that he is the other team's man
    const [asked, from] = listed(man.team) ? [theirs, man.team] : [man.team, theirs],
      here = asked === man.team && man.ids?.espn ? { id: String(man.ids.espn) } : onRoster(asked, man.name),
      there = onRoster(from, man.name);
    if (here && there)
      return here.id === there.id
        ? { ok: true, why: `ESPN's rosters have the same man on ${from} and on ${asked}` }
        : { ok: false, why: `ESPN has two men of this name, on ${from} and on ${asked}` };
    if (here && there === false)
      return { ok: true, why: `ESPN's rosters have him on ${asked} and no longer on ${from}` };
    return { ok: false, why: `nothing shows he moved between ${theirs} and ${man.team}` };
  };
}

const kept = new Map(); // data folder -> { sig, rosters }
const ROSTER = /^roster-[a-z]+\.json$/;
/** ESPN's committed team rosters: Map team -> [{ id, name }]. A file that cannot be read leaves its team out, so nothing is proved by it. */
export function sharedRosters(root = dataDir()) {
  const dir = path.join(root, "shared", "espn");
  let files;
  try {
    files = listNames(dir, ROSTER).map((f) => ({ f, s: statOnce(path.join(dir, f)) }));
  } catch {
    return new Map(); // no rosters on this machine (the public site): no proof from them
  }
  const sig = files.map(({ f, s }) => `${f}:${s.mtimeMs}:${s.size}`).join(","),
    had = kept.get(root);
  if (had?.sig === sig) return had.rosters;
  const rosters = new Map();
  for (const { f } of files) {
    let d;
    try {
      d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    } catch {
      continue; // the look-back's own read of these files names a damaged one
    }
    const men = (Array.isArray(d?.athletes) ? d.athletes : []).filter((a) => typeof a?.name === "string" && a.id);
    if (men.length)
      rosters.set(
        espnToDk(f.slice(7, -5).toUpperCase()),
        men.map((a) => ({ id: String(a.id), name: a.name })),
      );
  }
  kept.set(root, { sig, rosters });
  return rosters;
}

/** movedBy over this data folder's rosters, read when a move is in question. listings: a function giving boxListings' answer (null: no box scores at hand). */
export const readMoves =
  ({ root = dataDir(), listings = null } = {}) =>
  (man, c) =>
    movedBy({ listings: listings?.() ?? null, rosters: sharedRosters(root) })(man, c);
