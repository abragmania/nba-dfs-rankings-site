// Headshots on the cash cards (Adam 11:25 AM 12-08): the NBA's public headshot CDN by NBA person id. The ids come from the NBA's official daily lineups files the app already saves with each slate
// (data/slates/<slate>/news/lineups/pages/nba-*.json.gz, tools/lineups_nba.mjs: a confirmed team lists its whole roster with personId), joined to our men by the one identity resolver
// (server/lib/identity.js, 12-08): the identity key (accents, suffixes, nicknames) first, else resolveOne's near-name rule among the NBA men of his surname; a name two NBA men share is left
// out (G62: counted, the card shows its team logo instead). The app keeps the images under
// data/cache/headshots/ with a ceiling its filler prunes, oldest first (G93); a failed or missing image is remembered for an hour, so the CDN is asked at most once an hour per man.
// The page's card shows his team logo under the image, so a man with no id, or an image that does not load, shows the logo, never a broken image.
import fs from "../../site/shim/fs.js";
import path from "../../site/shim/path.js";
import { identityKey, lastKey } from "../lib/names.js"; // the identity resolver's own key (identity.js matches on it)
import { resolveOne } from "../lib/identity.js";
import { dataDir, warn } from "../../site/shim/log.js";
import { writeFileAtomic } from "../../site/shim/atomic.js";

export const HEAD_URL = (id) => `https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png`;
/** The most images kept (about 30 KB each, 18 MB in all: a season's rosters fit); past it the oldest go (G93). A working value. */
export const HEAD_CACHE_MAX = 600;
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

/** The active players in the NBA's stats_ptsd.js text: Map identity key -> person id ("Last, First" turned "First Last"; a name two active men share is dropped). Throws when the text is not that file. Pure. */
export function parsePlayerList(text) {
  const start = String(text ?? "").indexOf("{"), end = String(text ?? "").lastIndexOf("}");
  const doc = JSON.parse(String(text).slice(start, end + 1)), rows = doc?.data?.players;
  if (!Array.isArray(rows)) throw new Error("the NBA player list holds no players");
  const ids = new Map(), dup = new Set();
  for (const r of rows) {
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || typeof r[1] !== "string" || r[2] !== 1) continue; // active men only: a retired man of the same name never takes the id
    const [last, first] = r[1].split(",").map((x) => x.trim()), name = first ? `${first} ${last}` : last;
    addId(ids, dup, name, r[0]);
  }
  for (const k of dup) ids.delete(k);
  return ids;
}
/** One man into an index (Map identity key -> { id, name }), a second id under one key marked in `dup`. */
function addId(ids, dup, name, id) {
  const k = identityKey(name);
  if (!k) return;
  if (ids.has(k) && ids.get(k).id !== id) dup.add(k);
  ids.set(k, { id, name });
}

let listRead = { at: -Infinity, running: false };
/** Reads the NBA player list again when the kept copy is missing or a day old (at most one read at a time, a failure tried again after an hour). Never throws; returns whether a read started. */
export function refreshPlayerList({ root = dataDir(), fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  const file = path.join(root, "cache", "headshots", PLAYER_LIST_FILE);
  let age = Infinity;
  try { age = now() - fs.statSync(file).mtimeMs; } catch { age = Infinity; }
  if (age < PLAYER_LIST_MAX_AGE_MS || listRead.running || now() - listRead.at < LIST_RETRY_MS || typeof fetchImpl !== "function") return false;
  listRead = { at: now(), running: true };
  (async () => {
    try {
      const r = await fetchImpl(PLAYER_LIST_URL, { signal: AbortSignal.timeout(30_000) });
      const text = await r.text();
      if (!r.ok) throw new Error(`it answered ${r.status}`);
      parsePlayerList(text); // only a file that reads is kept
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeFileAtomic(file, text);
    } catch (e) { warn(`headshots: the NBA player list could not be read (${e.message}); the ids from the saved lineups files are used`); } finally { listRead.running = false; }
  })();
  return true;
}

// node:zlib is taken at run time, not imported: the public site runs this module in the browser, which has no zlib (site-src/shim); there the site reads the ids baked at publish (site-src/heads-bake.mjs)
const zlib = globalThis.process?.getBuiltinModule?.("node:zlib") ?? null;
let index = { sig: null, byKey: new Map() };
/**
 * The NBA person ids: the NBA's player list (active men), with the saved official lineups files over it (that night's roster is the surer word): Map nameKey -> personId; a name two ids share in
 * either source is dropped. Rebuilt only when the files change; any file that cannot be read is skipped and counted.
 */
export function personIndex(root = dataDir()) {
  let files = [];
  if (!zlib) return index;
  const listFile = path.join(root, "cache", "headshots", PLAYER_LIST_FILE);
  let listSig = "none";
  try { listSig = String(fs.statSync(listFile).mtimeMs); } catch { listSig = "none"; }
  try {
    const slates = path.join(root, "slates");
    for (const s of fs.readdirSync(slates)) {
      const dir = path.join(slates, s, "news", "lineups", "pages");
      if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (/^nba-.*\.json\.gz$/.test(f)) files.push(path.join(dir, f));
    }
  } catch { files = []; } // no slates folder to read (the public site): no ids, every card shows its logo
  const sig = `${files.length}|${files.at(-1) ?? ""}|${listSig}`;
  if (sig === index.sig) return index;
  let list = new Map();
  if (listSig !== "none") { try { list = parsePlayerList(fs.readFileSync(listFile, "utf8")); } catch (e) { warn(`headshots: the kept NBA player list could not be read (${e.message})`); } }
  const ids = new Map(), dup = new Set();
  let unread = 0;
  for (const f of files) {
    let doc;
    try { doc = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString("utf8")); } catch { unread++; continue; }
    for (const g of Array.isArray(doc?.games) ? doc.games : []) for (const side of [g?.homeTeam, g?.awayTeam]) for (const p of Array.isArray(side?.players) ? side.players : []) {
      const name = typeof p?.playerName === "string" && p.playerName.trim() ? p.playerName : [p?.firstName, p?.lastName].filter((x) => typeof x === "string").join(" ");
      if (!Number.isInteger(p?.personId) || !name.trim()) continue;
      addId(ids, dup, name, p.personId);
    }
  }
  for (const k of dup) ids.delete(k);
  if (unread) warn(`headshots: ${unread} saved NBA lineups file${unread === 1 ? "" : "s"} could not be read; their men may show a logo`);
  const all = new Map([...list, ...ids]); // the lineups files over the list
  index = { sig, byKey: new Map([...all].map(([k, v]) => [k, v.id])), rows: [...all.values()] };
  return index;
}

/**
 * Each board man's NBA person id: { ids: { dk_id: personId }, missing: [names] } (men with no id: their card shows the team logo). byKey: Map identity key -> id; rows: [{ id, name }] for the
 * resolver's near-name step (identity.js resolveOne), asked only among the NBA men of his surname, so a near name never crosses to another family. Pure over the index.
 */
export function personIds(players, byKey, rows = []) {
  const ids = {}, missing = [], bySurname = new Map();
  for (const r of rows) { const k = lastKey(r.name); if (!bySurname.has(k)) bySurname.set(k, []); bySurname.get(k).push(r); }
  for (const p of players ?? []) {
    let id = byKey.get(identityKey(p.name ?? ""));
    if (id === undefined) id = resolveOne(bySurname.get(lastKey(p.name ?? "")) ?? [], p.name ?? "", { idOf: (c) => c.id })?.hit?.id;
    if (id !== undefined) ids[String(p.dk_id)] = id; else missing.push(p.name);
  }
  return { ids, missing };
}

/** Keeps at most `max` images in `dir`, the oldest by last write going first. Returns how many were removed. */
export function pruneHeads(dir, max = HEAD_CACHE_MAX) {
  let files;
  try { files = fs.readdirSync(dir).filter((f) => /^\d+\.png$/.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })); } catch { return 0; }
  if (files.length <= max) return 0;
  const old = files.sort((a, b) => a.t - b.t).slice(0, files.length - max);
  for (const { f } of old) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { warn(`headshots: ${f} could not be pruned (${e.message})`); } }
  return old.length;
}

const misses = new Map(); // person id -> when the CDN last had no image or failed
/**
 * GET ?head=<personId>: his image from the cache, else fetched once from the CDN, kept and pruned. 404 (JSON) when there is none or the fetch failed (remembered an hour; the card then shows the
 * logo). deps: { send, fail, root, fetchImpl, now }.
 */
export async function serveHead(res, id, { fail, root = dataDir(), fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  if (!ID.test(String(id ?? ""))) return fail(res, 400, "BAD_HEAD", "A headshot is asked for by NBA person id.");
  const dir = path.join(root, "cache", "headshots"), file = path.join(dir, `${id}.png`);
  const sendFile = (buf) => { res.writeHead(200, { "content-type": "image/png", "x-content-type-options": "nosniff", "cache-control": "max-age=86400" }); res.end(buf); };
  if (fs.existsSync(file)) return sendFile(fs.readFileSync(file));
  if (now() - (misses.get(id) ?? -Infinity) < MISS_MS) return fail(res, 404, "NO_HEAD", "No headshot for him (asked within the hour).");
  try {
    const r = await fetchImpl(HEAD_URL(id), { signal: AbortSignal.timeout(15_000) });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok || buf.length < 100 || buf.length > 2_000_000) throw new Error(`the CDN answered ${r.status}, ${buf.length} bytes`); // one try, never retried (an image only)
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(file, buf);
    pruneHeads(dir);
    return sendFile(buf);
  } catch (e) {
    misses.set(id, now());
    return fail(res, 404, "NO_HEAD", `No headshot for him: ${e.message}.`);
  }
}
