// Headshots on the cash cards (Adam 11:25 AM 12-08): the NBA's public headshot CDN by NBA person id. The ids come from the NBA's official daily lineups files the app already saves with each slate
// (data/slates/<slate>/news/lineups/pages/nba-*.json.gz, tools/lineups_nba.mjs: a confirmed team lists its whole roster with personId), joined to our men by the one identity resolver
// (server/lib/identity.js resolveIn): his team first (each NBA man's team is the newest lineups file's word, else the NBA list's), then his position, then the one man of his exact name when he is
// traded; a near name counts only on his own team; two possible men, or two of one board with one face, leave him out (G62: counted, the card shows his team logo instead). The app keeps the images under
// data/cache/headshots/ with a ceiling its filler prunes, oldest first (G93); a failed or missing image is remembered for an hour, so the CDN is asked at most once an hour per man.
// The page's card shows his team logo under the image, so a man with no id, or an image that does not load, shows the logo, never a broken image.
import fs from "../../site/shim/fs.js?v=ca5eaaab3a6a";
import path from "../../site/shim/path.js?v=ca5eaaab3a6a";
import { identityKey, nameKey } from "../lib/names.js?v=ca5eaaab3a6a"; // the identity resolver's own keys (identity.js matches on them)
import { resolveIn, claimedOf } from "../lib/identity.js?v=ca5eaaab3a6a";
import { movesNow } from "../../site/shim/app-only.js?v=ca5eaaab3a6a";
import { dataDir, warn } from "../../site/shim/log.js?v=ca5eaaab3a6a";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=ca5eaaab3a6a";

export const HEAD_URL = (id) => `https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png`;
/** The same picture at four times the width, for GM Mode, which draws a man 700 pixels wide: the small one is a blur there. */
export const HEAD_BIG_URL = (id) => `https://cdn.nba.com/headshots/nba/latest/1040x760/${id}.png`;
/** The most images kept (about 30 KB each, 18 MB in all: a season's rosters fit); past it the oldest go (G93). A working value. */
export const HEAD_CACHE_MAX = 600;
/** The most big images kept (about 180 KB each, 54 MB in all: the starters and the men out of a full slate, with room), in their own folder. A working value. */
export const HEAD_BIG_CACHE_MAX = 300;
const MISS_MS = 60 * 60_000;
const ID = /^\d{1,10}$/;

// The NBA's own player list (code review of 4bc4d075, item 3; the lead's lean yes for Adam): stats.nba.com's public stats_ptsd.js, the file the NBA stats site itself loads, every player with his
// person id and whether he is active. The /stats API endpoints (playerindex, commonallplayers) did not answer from here (timed out, 12-08) and the CDN's player index answered 403, so this is the
// one read reliably, on the same host as the official lineups file the app already reads. Read at most once a day (PLAYER_LIST_MAX_AGE_MS), one try, never retried in a loop, kept as one file
// under data/cache/headshots/ (its own ceiling: one file, replaced).
export const PLAYER_LIST_URL = "https://stats.nba.com/js/data/ptsd/stats_ptsd.js";
export const PLAYER_LIST_FILE = "players-ptsd.js";
export const PLAYER_LIST_MAX_AGE_MS = 24 * 60 * 60_000;
const LIST_RETRY_MS = 60 * 60_000;

// The NBA list names a man's team by its nickname slug (row[6], "thunder"); the app's teams are DraftKings' codes. The 30 teams, once.
export const SLUG_TEAM = {
  hawks: "ATL",
  nets: "BKN",
  celtics: "BOS",
  hornets: "CHA",
  bulls: "CHI",
  cavaliers: "CLE",
  mavericks: "DAL",
  nuggets: "DEN",
  pistons: "DET",
  warriors: "GSW",
  rockets: "HOU",
  pacers: "IND",
  clippers: "LAC",
  lakers: "LAL",
  grizzlies: "MEM",
  heat: "MIA",
  bucks: "MIL",
  timberwolves: "MIN",
  pelicans: "NOP",
  knicks: "NYK",
  thunder: "OKC",
  magic: "ORL",
  sixers: "PHI",
  suns: "PHX",
  blazers: "POR",
  kings: "SAC",
  spurs: "SAS",
  raptors: "TOR",
  jazz: "UTA",
  wizards: "WAS",
};
const DK_CODES = new Set(Object.values(SLUG_TEAM));
// other abbreviations an NBA file may write for a team, turned into DraftKings' code (the saved lineups files write DraftKings' already)
const CODE_VARIANT = {
  GS: "GSW",
  NY: "NYK",
  SA: "SAS",
  NO: "NOP",
  PHO: "PHX",
  CHO: "CHA",
  BRK: "BKN",
  UTAH: "UTA",
  WSH: "WAS",
};
/** A team abbreviation as DraftKings' code, or null when it is none of the 30. Pure. */
export function dkTeam(code) {
  const c = String(code ?? "")
      .trim()
      .toUpperCase(),
    d = CODE_VARIANT[c] ?? c;
  return DK_CODES.has(d) ? d : null;
}
/** The season's start year a date falls in (the NBA list's first and last season columns): October on is that year's, before it the year before. Pure. */
export const seasonOf = (ms) => {
  const d = new Date(ms);
  return d.getUTCMonth() >= 9 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
};

/**
 * Every man of the NBA's stats_ptsd.js text, active or not: [{ id, name ("Last, First" turned "First Last"), active, first, last (season start years), team (DraftKings' code or null) }].
 * The team is the list's word, the nickname slug in row[6]; a retired man has none. Throws when the text is not that file. Pure.
 */
export function parsePlayerList(text) {
  const start = String(text ?? "").indexOf("{"),
    end = String(text ?? "").lastIndexOf("}");
  const doc = JSON.parse(String(text).slice(start, end + 1)),
    rows = doc?.data?.players;
  if (!Array.isArray(rows)) throw new Error("the NBA player list holds no players");
  const men = [];
  for (const r of rows) {
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || typeof r[1] !== "string") continue;
    const [last, first] = r[1].split(",").map((x) => x.trim()),
      name = first ? `${first} ${last}` : last;
    men.push({
      id: r[0],
      name,
      active: r[2] === 1,
      first: Number.isInteger(r[3]) ? r[3] : null,
      last: Number.isInteger(r[4]) ? r[4] : null,
      team: r[2] === 1 ? (SLUG_TEAM[r[6]] ?? null) : null,
    });
  }
  return men;
}

let listRead = { at: -Infinity, running: false };
/** Reads the NBA player list again when the kept copy is missing or a day old (at most one read at a time, a failure tried again after an hour). Never throws; returns whether a read started. */
export function refreshPlayerList({ root = dataDir(), fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  const file = path.join(root, "cache", "headshots", PLAYER_LIST_FILE);
  let age = Infinity;
  try {
    age = now() - fs.statSync(file).mtimeMs;
  } catch {
    age = Infinity;
  }
  if (
    age < PLAYER_LIST_MAX_AGE_MS ||
    listRead.running ||
    now() - listRead.at < LIST_RETRY_MS ||
    typeof fetchImpl !== "function"
  )
    return false;
  listRead = { at: now(), running: true };
  (async () => {
    try {
      const r = await fetchImpl(PLAYER_LIST_URL, { signal: AbortSignal.timeout(30_000) });
      const text = await r.text();
      if (!r.ok) throw new Error(`it answered ${r.status}`);
      parsePlayerList(text); // only a file that reads is kept
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeFileAtomic(file, text);
    } catch (e) {
      warn(
        `headshots: the NBA player list could not be read (${e.message}); the ids from the saved lineups files are used`,
      );
    } finally {
      listRead.running = false;
    }
  })();
  return true;
}

// node:zlib is taken at run time, not imported: the public site runs this module in the browser, which has no zlib (site-src/shim); there the site reads the ids baked at publish (site-src/heads-bake.mjs)
const zlib = globalThis.process?.getBuiltinModule?.("node:zlib") ?? null;
let index = { sig: null, men: [], recent: [] };
/**
 * The NBA men with their teams, for the resolver: { men, recent }, each [{ key (person id), name, team (DraftKings' code), pos, active }]. men: the active men of the NBA's player list (team from
 * its slug) with the saved official lineups files over them: the newest file that holds a man is the surest word on his team and position. recent: men the list marks not active whose last season
 * is this one or the one before (they take a face only when no active man fits, personIds). Rebuilt only when the files change; any file that cannot be read is skipped and counted.
 */
export function personIndex(root = dataDir(), now = Date.now()) {
  let files = [];
  if (!zlib) return index;
  const listFile = path.join(root, "cache", "headshots", PLAYER_LIST_FILE),
    season = seasonOf(now);
  let listSig = "none";
  try {
    listSig = String(fs.statSync(listFile).mtimeMs);
  } catch {
    listSig = "none";
  }
  try {
    const slates = path.join(root, "slates");
    for (const s of fs.readdirSync(slates)) {
      const dir = path.join(slates, s, "news", "lineups", "pages");
      if (fs.existsSync(dir))
        for (const f of fs.readdirSync(dir)) if (/^nba-.*\.json\.gz$/.test(f)) files.push(path.join(dir, f));
    }
  } catch {
    files = [];
  } // no slates folder to read (the public site): no ids, every card shows its logo
  files.sort((a, b) => path.basename(a).localeCompare(path.basename(b))); // by the pull's stamp: the last file read is the newest word
  const sig = `${files.length}|${files.at(-1) ?? ""}|${listSig}|${season}`;
  if (sig === index.sig) return index;
  let list = [];
  if (listSig !== "none") {
    try {
      list = parsePlayerList(fs.readFileSync(listFile, "utf8"));
    } catch (e) {
      warn(`headshots: the kept NBA player list could not be read (${e.message})`);
    }
  }
  const said = new Map(); // person id -> the newest lineups file's word: { name, team, pos }
  let unread = 0;
  for (const f of files) {
    let doc;
    try {
      doc = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString("utf8"));
    } catch {
      unread++;
      continue;
    }
    for (const g of Array.isArray(doc?.games) ? doc.games : [])
      for (const side of [g?.homeTeam, g?.awayTeam]) {
        const team = dkTeam(side?.teamAbbreviation ?? side?.teamTricode);
        for (const p of Array.isArray(side?.players) ? side.players : []) {
          const name =
            typeof p?.playerName === "string" && p.playerName.trim()
              ? p.playerName
              : [p?.firstName, p?.lastName].filter((x) => typeof x === "string").join(" ");
          if (!Number.isInteger(p?.personId) || !name.trim()) continue;
          const before = said.get(p.personId);
          said.set(p.personId, {
            name,
            team: team ?? before?.team ?? null,
            pos: typeof p.position === "string" && p.position ? p.position : before?.pos,
          });
        }
      }
  }
  if (unread)
    warn(
      `headshots: ${unread} saved NBA lineups file${unread === 1 ? "" : "s"} could not be read; their men may show a logo`,
    );
  const men = new Map(),
    recent = [];
  for (const m of list) {
    // years: from his first season on; no end, as the list's last season runs behind (a man back after a year away). An older man of the name is out by the last season itself
    if (m.active)
      men.set(m.id, { key: m.id, name: m.name, team: m.team, pos: undefined, active: true, years: [m.first, null] });
    else if (m.last !== null && m.last >= season - 1)
      recent.push({ key: m.id, name: m.name, team: null, pos: undefined, active: false, years: [m.first, null] });
  }
  for (const [id, w] of said)
    men.set(id, { key: id, name: w.name, team: w.team ?? men.get(id)?.team ?? null, pos: w.pos, active: true }); // the lineups files over the list
  index = { sig, season, men: [...men.values()], recent: recent.filter((m) => !men.has(m.key)) };
  return index;
}

/**
 * Each board man's NBA person id: { ids: { dk_id: personId }, missing: [names] } (men with no id: their card shows the team logo). Every man goes through the one resolver
 * (identity.js resolveIn: team first, then position, then the one man of his exact name when he is traded), asked with his teammates' names (taken, rivals) and the alias book's lookup (opts.alias).
 * A man whose first NBA season, on the list, comes after this one is never his (years). moved: what shows a trade (by default boxes/moves-read.js: this season's
 * boxes and ESPN's rosters, so a man keeps his face on the slates from before his trade too). A man the list marks not active (ix.recent) is used only when no active man fits, by his exact name and alone. Two men of one board who would share a face get none. Pure over the index.
 */
export function personIds(players, ix, { alias = null, moved = movesNow() } = {}) {
  const list = (players ?? []).filter((p) => typeof p?.name === "string"),
    claimed = claimedOf(list),
    byTeam = new Map(),
    found = new Map();
  for (const p of list) {
    if (!byTeam.has(p.team)) byTeam.set(p.team, []);
    byTeam.get(p.team).push(p.name);
  }
  for (const p of list) {
    const mates = (byTeam.get(p.team) ?? []).filter((n) => n !== p.name),
      opts = { alias, taken: new Set(mates.map(nameKey)), rivals: mates, claimed, moved };
    const man = { name: p.name, team: p.team, pos: p.positions, years: ix?.season ? [ix.season, ix.season] : null };
    let r = resolveIn(ix?.men ?? [], man, opts);
    if (!r.how && !r.tie) {
      // no active man fits: a man not active this or last season, by his very name, only when he is the one
      const same = (ix?.recent ?? []).filter((c) => identityKey(c.name) === identityKey(p.name));
      if (same.length === 1) r = resolveIn(same, man, { ...opts, crossTeam: true });
    }
    if (r.how) found.set(p.dk_id, r.row.key);
  }
  const sharers = Object.groupBy([...found], ([, id]) => id),
    ids = {},
    missing = [];
  for (const p of list) {
    const id = found.get(p.dk_id);
    if (id !== undefined && sharers[id].length === 1) ids[String(p.dk_id)] = id;
    else missing.push(p.name);
  }
  return { ids, missing };
}

/** Keeps at most `max` images in `dir`, the oldest by last write going first. Returns how many were removed. */
export function pruneHeads(dir, max = HEAD_CACHE_MAX) {
  let files;
  try {
    files = fs
      .readdirSync(dir)
      .filter((f) => /^\d+\.png$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }));
  } catch {
    return 0;
  }
  if (files.length <= max) return 0;
  const old = files.sort((a, b) => a.t - b.t).slice(0, files.length - max);
  for (const { f } of old) {
    try {
      fs.unlinkSync(path.join(dir, f));
    } catch (e) {
      warn(`headshots: ${f} could not be pruned (${e.message})`);
    }
  }
  return old.length;
}

const misses = new Map(); // person id -> when the CDN last had no image or failed
/**
 * GET ?head=<personId>: his image from the cache, else fetched once from the CDN, kept and pruned. 404 (JSON) when there is none or the fetch failed (remembered an hour; the card then shows the
 * logo). big: the large picture, kept in its own folder under its own ceiling. deps: { send, fail, root, fetchImpl, now }.
 */
export async function serveHead(
  res,
  id,
  { fail, big = false, root = dataDir(), fetchImpl = globalThis.fetch, now = Date.now } = {},
) {
  if (!ID.test(String(id ?? ""))) return fail(res, 400, "BAD_HEAD", "A headshot is asked for by NBA person id.");
  const dir = path.join(root, "cache", big ? "headshots-big" : "headshots"),
    file = path.join(dir, `${id}.png`),
    missKey = big ? `big ${id}` : id;
  const sendFile = (buf) => {
    res.writeHead(200, {
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
      "cache-control": "max-age=86400",
    });
    res.end(buf);
  };
  if (fs.existsSync(file)) return sendFile(fs.readFileSync(file));
  if (now() - (misses.get(missKey) ?? -Infinity) < MISS_MS)
    return fail(res, 404, "NO_HEAD", "No headshot for him (asked within the hour).");
  try {
    const r = await fetchImpl((big ? HEAD_BIG_URL : HEAD_URL)(id), { signal: AbortSignal.timeout(15_000) });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok || buf.length < 100 || buf.length > 2_000_000)
      throw new Error(`the CDN answered ${r.status}, ${buf.length} bytes`); // one try, never retried (an image only)
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(file, buf);
    pruneHeads(dir, big ? HEAD_BIG_CACHE_MAX : HEAD_CACHE_MAX);
    return sendFile(buf);
  } catch (e) {
    misses.set(missKey, now());
    return fail(res, 404, "NO_HEAD", `No headshot for him: ${e.message}.`);
  }
}
