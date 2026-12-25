// Each man's past, an input of our ownership model (the lead 12-03, from what drives field ownership on DraftKings NBA: the field chases last game's big score, over-owns names it
// knows and a man whose projection jumped): his DraftKings points in his last game, his last three and his season so far (the stored box scores, data/boxes/<season>/), whether he
// started his last game, and his usual TwoGun projection over the earlier slates (data/slates/<slate>/slate.json). Only what is dated before the
// slate's day is read, so a night's past never holds its own results. Read from the committed files alone, so the app, the fit and the public site's publish see the same figures (the
// site carries the slate's table baked with its fit: fit-file.js bakedFit, site-src/static-api.js). A man found under a name two players share is left without a past, counted.
import fs from "../../site/shim/fs.js?v=a4effc2c9e01";
import path from "../../site/shim/path.js?v=a4effc2c9e01";
// The stored boxes are read here, not through server/boxes/box-index.js: that file's checks import Node modules a browser cannot load, and this file rides in the public site's copy
// (where it never reads a box: the site's table is baked).
import { nameKey } from "../lib/names.js?v=a4effc2c9e01";
import { indexPool, claimedOf, teamKeys } from "../lib/identity.js?v=a4effc2c9e01";
import { readAliasBook } from "../lib/aliases.js?v=a4effc2c9e01"; // its file reads go through the site's fs shim
import { readMoves, boxListings } from "../lib/moves.js?v=a4effc2c9e01";
import { dataDir } from "../../site/shim/log.js?v=a4effc2c9e01";

export const PAST_SLATES = 8; // the earlier slates read for his usual projection
export const USUAL_OF = 5; // his usual projection: the median of his last this-many earlier slates
// 2: the men with no game named, the likely name misses, and whether any box came before the day (code review 12-03); 3: his last five games' DraftKings points and his minutes in
// his team's newest game (AB-Own-Solo%'s injury inputs, Adam 1:10 PM 12-03)
// 4: each man of a team's newest game carries his usage per minute this season before the day (usg; Adam 1:23-1:38 PM 12-05, item 7: AB% weighs Out teammates by usage)
export const PAST_FORMAT = 4;
const FT_WEIGHT = 0.44; // a usage play: a shot, 0.44 of a free throw, a turnover (the usual usage-rate weights)
const SLATE_RE = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+)$/;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
/** The box man of a box row: his Basketball-Reference id, else his name on his team. Pure. */
export const boxManKey = (r) => r.bbr_id ?? `name:${r.team ?? ""}:${nameKey(r.name)}`;

/**
 * Each man's past from the games and slates before his slate's day. men: [{ dk_id, name, team }]; games: [{ date, teams: [code], rows: [{ name, bbr_id, dk, started, team, min, use (usage plays; null unknown) }] }]
 * (the games he played, each a row with his DraftKings points, team and minutes), all before the day; earlier: [{ slate, players: [{ name, projection }] }] in slate order, all before
 * the day. His box rows are found by the one identity resolver: among his team's men first, then the one man of his name elsewhere when moved (lib/moves.js) shows the trade. Returns
 * { byId: { dk_id: { avg_dk, last_dk, last3_dk, last5_dk, started_last, usual_proj (TwoGun's: AB-Own% only), box_key (his name key in the boxes; null when shared) } }, team_last:
 * { team: [{ name, key, min, usg }] } (who played the team's newest game, his minutes, and his usage plays per minute over his games before the day, null with none), no_game: [{ id, name }] (no game this season), name_miss: [{ id, name }] (of those, the men on an earlier slate: likely a name the boxes spell
 * differently), no_slate (count), shared_name: [names], no_box_before (no box at all before the day) }: a figure he has none for is null (the model reads null as no change). Pure.
 */
export function pastFigures(men, games, earlier, { moved = null } = {}) {
  const lines = new Map(),
    boxMen = new Map(),
    teamLast = new Map(); // teamLast: team -> its newest game's rows (the lead 12-03: the minutes a man Out tonight played in it are the minutes he frees)
  const usage = new Map(); // his id -> { use, min }: his usage plays and minutes over the games with all three counts (item 7)
  const idOf = boxManKey;
  for (const g of [...games].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const t of new Set([...(g.teams ?? []), ...g.rows.map((r) => r.team)].filter(Boolean)))
      teamLast.set(
        t,
        g.rows.filter((r) => r.team === t),
      );
    for (const r of g.rows) {
      const k = idOf(r),
        was = boxMen.get(k);
      boxMen.set(k, {
        key: k,
        name: r.name,
        team: r.team,
        teams: new Set([...(was?.teams ?? []), ...(r.team ? [r.team] : [])]),
        ids: { bbr: r.bbr_id ?? null },
      });
      lines.set(k, [...(lines.get(k) ?? []), r]);
      if (isNum(r.use) && isNum(r.min) && r.min > 0) {
        const u = usage.get(k) ?? { use: 0, min: 0 };
        u.use += r.use;
        u.min += r.min;
        usage.set(k, u);
      }
    }
  }
  // each man joined to his box man by the one identity resolver (server/lib/identity.js): his team's men first, then a trade, never a namesake's games on another team
  const resolve = indexPool([...boxMen.values()]),
    alias = readAliasBook().lookup.alias,
    claimed = claimedOf(men),
    keys = teamKeys(men);
  const usgOf = (r) => {
    const u = usage.get(idOf(r));
    return u && u.min > 0 ? Math.round((u.use / u.min) * 10000) / 10000 : null;
  };
  const slates = earlier.slice(-PAST_SLATES).map((s) => {
    const by = new Map();
    for (const p of s.players ?? []) {
      const k = nameKey(p.name);
      by.set(k, by.has(k) ? null : p);
    } // two men of one name on a slate: neither is read
    return by;
  });
  const byId = {},
    shared = [],
    noGame = [],
    nameMiss = [];
  let noSlate = 0;
  for (const m of men) {
    const k = nameKey(m.name),
      hit = resolve({ name: m.name, team: m.team }, { alias, claimed, taken: keys.get(m.team), moved }),
      bk = hit.key ? nameKey(hit.row.name) : k,
      isShared = Boolean(hit.tie);
    if (isShared) shared.push(m.name);
    const g = (lines.get(hit.key) ?? []).filter((r) => isNum(r.dk)),
      last3 = g.slice(-3),
      last5 = g.slice(-5);
    const seen = slates.map((s) => s.get(k)).filter(Boolean),
      projs = seen
        .slice(-USUAL_OF)
        .map((p) => p.projection)
        .filter(isNum)
        .sort((a, b) => a - b);
    if (!g.length && !isShared) {
      noGame.push({ id: String(m.dk_id), name: m.name });
      if (seen.length) nameMiss.push({ id: String(m.dk_id), name: m.name });
    }
    if (!seen.length) noSlate++;
    byId[String(m.dk_id)] = {
      avg_dk: g.length ? g.reduce((a, r) => a + r.dk, 0) / g.length : null,
      last_dk: g.length ? g.at(-1).dk : null,
      last3_dk: last3.length ? last3.reduce((a, r) => a + r.dk, 0) / last3.length : null,
      started_last: g.length && typeof g.at(-1).started === "boolean" ? g.at(-1).started : null,
      usual_proj: projs.length ? projs[Math.floor(projs.length / 2)] : null,
      last5_dk: last5.length ? last5.reduce((a, r) => a + r.dk, 0) / last5.length : null,
      box_key: isShared ? null : bk,
      // his box man as the identity resolver found him: his Basketball-Reference id, else his name on his team (AB%'s last-slate inputs key him by it: past-own.js manKey)
      box_id: isShared ? null : (hit.key ?? null),
    };
  }
  // each team's newest game before the day: who played it and for how long (by the boxes' name key), so the men of it not playing tonight are the minutes freed (AB-Own-Solo%)
  const teamLastOut = Object.fromEntries(
    [...teamLast].map(([t, rows]) => [
      t,
      rows
        .filter((r) => isNum(r.min))
        .map((r) => ({ name: r.name, key: nameKey(r.name), min: Math.round(r.min * 100) / 100, usg: usgOf(r) })),
    ]),
  );
  return {
    byId,
    team_last: teamLastOut,
    no_game: noGame,
    name_miss: nameMiss,
    no_slate: noSlate,
    shared_name: shared,
    no_box_before: !games.length,
  };
}

const slateSeen = new Map(); // file -> { sig, players }: an earlier slate's file is read again only when it changes
/** A slate file's men ({ dk_id, name, team, projection }), or null when it cannot be read (counted by the caller). */
function slatePlayers(file) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return null;
  }
  const sig = `${st.mtimeMs}:${st.size}`,
    hit = slateSeen.get(file);
  if (hit?.sig === sig) return hit.players;
  let players = null;
  try {
    const d = JSON.parse(fs.readFileSync(file, "utf8"));
    players = Array.isArray(d?.players)
      ? d.players
          .filter((p) => typeof p?.name === "string")
          .map((p) => ({
            dk_id: String(p.dk_id ?? ""),
            name: p.name,
            team: typeof p.team === "string" ? p.team : null,
            projection: p.projection,
          }))
      : null;
  } catch {
    players = null;
  }
  slateSeen.set(file, { sig, players });
  return players;
}

/** The NBA season (its end year) of a "YYYY-MM-DD" day: August on is the next year's season (the rule of server/slate/schedule.js seasonFor). Pure. */
export const seasonOf = (day) => {
  const [y, mo] = day.split("-").map(Number);
  return mo >= 8 ? y + 1 : y;
};

const boxSeen = new Map(); // file -> { sig, game } or { sig, bad }
/**
 * The season's stored boxes (data/boxes/<season>/<game id>.json) as games: { games: [{ date, rows: [{ name, bbr_id, dk, started }] }] (the men who played), unread (files that are not a
 * box: counted), problem (the folder cannot be listed) }. A second box for one day and two teams is left out (the first file by name stays), as the box index does. Each file is read
 * once while its time and size stand.
 */
function seasonBoxes(root, season) {
  const dir = path.join(root, "boxes", String(season));
  let names;
  try {
    names = fs.existsSync(dir)
      ? fs
          .readdirSync(dir)
          .filter((f) => f.endsWith(".json"))
          .sort()
      : [];
  } catch (e) {
    return { games: [], unread: 0, problem: `the box scores could not be listed (${e.code ?? "unknown error"})` };
  }
  const games = [],
    kept = new Set();
  let unread = 0;
  for (const f of names) {
    const file = path.join(dir, f);
    let sig;
    try {
      const st = fs.statSync(file);
      sig = `${st.mtimeMs}:${st.size}`;
    } catch {
      unread++;
      continue;
    }
    let hit = boxSeen.get(file);
    if (hit?.sig !== sig) {
      hit = { sig, ...boxGame(file) };
      boxSeen.set(file, hit);
    }
    if (!hit.game) {
      unread++;
      continue;
    }
    if (kept.has(hit.game.key)) continue;
    kept.add(hit.game.key);
    games.push(hit.game);
  }
  return { games, unread };
}

/** One box file as { game: { key, date, rows } } or { bad: true }. */
function boxGame(file) {
  try {
    const b = JSON.parse(fs.readFileSync(file, "utf8"));
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(String(b?.date ?? "")) ||
      !Array.isArray(b?.teams) ||
      b.teams.length !== 2 ||
      !b.teams.every((t) => Array.isArray(t?.players))
    )
      return { bad: true };
    const teamOf = (t) => (typeof (t.dk_code ?? t.code) === "string" ? (t.dk_code ?? t.code) : null);
    const rows = b.teams.flatMap((t) =>
      t.players
        .filter((r) => r && typeof r.name === "string" && r.did_not_play !== true && isNum(r.seconds) && r.seconds > 0)
        .map((r) => ({
          name: r.name,
          bbr_id: r.bbr_id ?? null,
          dk: isNum(r.dk_points) ? r.dk_points : null,
          started: typeof r.starter === "boolean" ? r.starter : null,
          team: teamOf(t),
          min: r.seconds / 60,
          use: isNum(r.fga) && isNum(r.fta) && isNum(r.tov) ? r.fga + FT_WEIGHT * r.fta + r.tov : null,
        })),
    );
    return {
      game: {
        key: `${b.date}|${b.teams.map(teamOf).sort().join("-")}`,
        date: b.date,
        teams: b.teams.map(teamOf).filter(Boolean),
        rows,
      },
    };
  } catch {
    return { bad: true };
  }
}

/**
 * The DraftKings points each man scored on one day, from the season's stored boxes (AB%'s chalky boom, past-own.js; the fit reads it, never the site): { byKey: Map box man key (his
 * Basketball-Reference id, else "name:<team>:<name key>", as pastFigures keys him: box_id) -> points (null when the box has none), shared: count of keys met twice (left out), unread:
 * [why] }. A man with no box minutes that day is not in it.
 */
export function dayPoints(day, root = dataDir()) {
  const boxes = seasonBoxes(root, seasonOf(day)),
    byKey = new Map(),
    twice = new Set(),
    unread = [];
  if (boxes.problem) unread.push(boxes.problem);
  if (boxes.unread) unread.push(`${boxes.unread} box score file${boxes.unread === 1 ? "" : "s"} could not be read`);
  for (const g of boxes.games.filter((x) => x.date === day))
    for (const r of g.rows) {
      const k = boxManKey(r);
      if (byKey.has(k)) twice.add(k);
      else byKey.set(k, isNum(r.dk) ? r.dk : null);
    }
  for (const k of twice) byKey.delete(k);
  return { byKey, shared: twice.size, unread };
}

const MEMO_MS = 60_000;
const memo = new Map(); // `${root}|${slate}` -> { at, table }: a board build reads the files at most once a minute
/**
 * The slate's past table from the committed files, for every man of its slate file (data/slates/<slate>/slate.json, so the app and the site's bake key the same men): { format, slate,
 * ...pastFigures's, unread: [why] } or { problem } (no date in the name, or no slate file). Boxes dated before the slate's day and the PAST_SLATES slates of the same key
 * before it; a box or earlier slate that cannot be read is listed in unread, never guessed.
 */
export function readPast(slate, root = dataDir(), { nowMs = Date.now() } = {}) {
  const key = `${root}|${slate}`,
    hit = memo.get(key);
  if (hit && nowMs - hit.at >= 0 && nowMs - hit.at < MEMO_MS) return hit.table;
  const table = pastTable(slate, root);
  memo.set(key, { at: nowMs, table });
  return table;
}
/** Drops the minute-old tables; the boxes and slates read for them stay, by their time and size. For the app's warm-up (server/warm-start.js): what it made must not stand in for a file changed since. */
export const forgetPast = () => memo.clear();

function pastTable(slate, root) {
  const m = SLATE_RE.exec(String(slate ?? ""));
  if (!m) return { problem: `the slate "${slate}" has no date, so his past cannot be read` };
  const men = slatePlayers(path.join(root, "slates", slate, "slate.json"));
  if (!men) return { problem: "the slate's file could not be read, so his past is not known" };
  const day = m[1],
    unread = [],
    boxes = seasonBoxes(root, seasonOf(day));
  if (boxes.problem) unread.push(boxes.problem);
  if (boxes.unread) unread.push(`${boxes.unread} box score file${boxes.unread === 1 ? "" : "s"} could not be read`);
  const games = boxes.games.filter((g) => g.date < day);
  let names = [];
  // a night's folder with no slate file (no slate was captured that day) is no slate, not an unread one
  try {
    names = fs
      .readdirSync(path.join(root, "slates"))
      .filter(
        (n) => SLATE_RE.exec(n)?.[2] === m[2] && n < slate && fs.existsSync(path.join(root, "slates", n, "slate.json")),
      )
      .sort()
      .slice(-PAST_SLATES);
  } catch (e) {
    unread.push(`the earlier slates could not be listed (${e.code ?? "unknown error"})`);
  }
  const earlier = [];
  for (const n of names) {
    const players = slatePlayers(path.join(root, "slates", n, "slate.json"));
    if (players) earlier.push({ slate: n, players });
    else unread.push(`${n}: its slate file could not be read`);
  }
  const listings = () =>
    boxListings(
      games.map((g) => ({
        date: g.date,
        teams: g.teams.map((code) => ({ code, players: g.rows.filter((r) => r.team === code) })),
      })),
    );
  return {
    format: PAST_FORMAT,
    slate,
    ...pastFigures(men, games, earlier, { moved: readMoves({ root, listings }) }),
    unread,
  };
}

const NONE = Object.freeze({
  avg_dk: null,
  last_dk: null,
  last3_dk: null,
  started_last: null,
  usual_proj: null,
  last5_dk: null,
  box_key: null,
  box_id: null,
});
/** His past figures from a table (none known: every figure null, which the model reads as no change). Pure. */
export const pastRow = (table, id) => table?.byId?.[String(id)] ?? NONE;

/** The table's counts for a night's inputs: { men, no_game, name_miss: [names], no_slate, shared_name, no_box_before, unread } or { problem }. Pure. */
export const pastCounts = (table) =>
  table?.problem
    ? { problem: table.problem }
    : {
        men: Object.keys(table?.byId ?? {}).length,
        no_game: (table?.no_game ?? []).length,
        name_miss: (table?.name_miss ?? []).map((x) => x.name),
        no_slate: table?.no_slate ?? 0,
        shared_name: table?.shared_name ?? [],
        no_box_before: Boolean(table?.no_box_before),
        unread: table?.unread ?? [],
      };

/** A past table as baked or read, checked: { past } or { problem }. Pure. */
export function checkPast(d, slate) {
  if (
    !d ||
    typeof d !== "object" ||
    d.format !== PAST_FORMAT ||
    d.slate !== slate ||
    !d.byId ||
    typeof d.byId !== "object" ||
    !d.team_last ||
    typeof d.team_last !== "object" ||
    !Array.isArray(d.no_game) ||
    !Array.isArray(d.name_miss)
  )
    return { problem: "his past (last games, usual projection) is not in the format this app reads" };
  return { past: d };
}
