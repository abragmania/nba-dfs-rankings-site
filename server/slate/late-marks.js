// Late Optimize's marks kept on the server, per slate (walkthrough 12-14, item 1), so they survive another browser and a cleared cache:
// the man in each of the 8 slots with his mark, and Adam's started marks per game. A slot's mark is "started" (his own Started mark),
// "lock" (his Lock) or "open" (in the slot with no mark of his: held only while his game has tipped, else free to swap). Per slate in
// data/cache/late-marks/<slate>.json, beside the saved builds; it travels with his other saved work (shared-inputs.js SHARED_FILES):
//   { slate, slots: [8 entries in SLOTS order, each null or { id, mark }], games: { game: true | false }, saved_at }
// The page (server/board/late-keep.js) reads it when Late Optimize opens and writes it on each change; the server copy wins over the
// browser's. On the public site this same code runs in the browser and the file lives in the visitor's storage (site-src/shim/fs.js).
// A body that cannot be used is refused whole with its reason (G62: nothing in it is dropped silently).
import fs from "../../site/shim/fs.js?v=1f6e7859c46b";
import path from "../../site/shim/path.js?v=1f6e7859c46b";
import { dataRoot } from "./store.js?v=1f6e7859c46b";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=1f6e7859c46b";
import { error } from "../../site/shim/log.js?v=1f6e7859c46b";
import { SLOTS } from "../../slots.js?v=1f6e7859c46b";
import { send, fail, readJson, openSlate } from "./http-helpers.js?v=1f6e7859c46b";

export const LATE_MARKS = Object.freeze(["started", "lock", "open"]);
const MAX_GAMES = 40;
const lateMarksFile = (slate) => path.join(dataRoot(), "cache", "late-marks", `${slate}.json`);
const rel = (slate) => `cache/late-marks/${slate}.json`;
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const idOk = (v) => typeof v === "string" && v.length > 0 && v.length <= 40;
const short = (v) => String(v).slice(0, 40);

/** The stored record's parts, or { unreadable: why } when the file says something else. Pure. */
export function parseLateMarks(saved) {
  if (!plain(saved)) return { unreadable: "it is not a JSON object" };
  const { slots, games } = saved;
  if (!Array.isArray(slots) || slots.length !== SLOTS.length) return { unreadable: "it has no 8-slot list" };
  if (slots.some((s) => s !== null && !(plain(s) && idOk(s.id) && LATE_MARKS.includes(s.mark))))
    return { unreadable: "a slot is not a player id with a Started, Lock or Open mark" };
  if (!plain(games ?? {}) || Object.values(games ?? {}).some((v) => typeof v !== "boolean"))
    return { unreadable: "its game marks are not true or false" };
  return {
    slots: slots.map((s) => (s ? { id: s.id, mark: s.mark } : null)),
    games: { ...(games ?? {}) },
    saved_at: typeof saved.saved_at === "string" ? saved.saved_at : null,
  };
}

/** The file as stored: null with no file, the parts, or { unreadable }. A file that cannot be read at all (a lock) throws: unknown, never empty. */
function readFile(slate) {
  let text;
  try {
    text = fs.readFileSync(lateMarksFile(slate), "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return null;
    throw e;
  }
  try {
    return parseLateMarks(JSON.parse(text));
  } catch (e) {
    return { unreadable: `it is not JSON (${e.message})` };
  }
}

/**
 * The slate's kept marks as the page reads them: { slate, slots (null when none are kept), games, saved_at, gone, unreadable }. gone: the
 * kept men no longer in the slate's players, counted for the page to say (they stay in the file until the next save replaces them).
 */
export function readLateMarks(slate, slateData) {
  const stored = readFile(slate);
  if (stored?.unreadable)
    return {
      slate,
      slots: null,
      games: {},
      saved_at: null,
      gone: [],
      unreadable: `The saved Late Optimize marks (${rel(slate)}) could not be read: ${stored.unreadable}.`,
    };
  if (!stored) return { slate, slots: null, games: {}, saved_at: null, gone: [], unreadable: null };
  const known = new Set((slateData?.players ?? []).map((p) => String(p.dk_id)));
  const gone = stored.slots.filter((s) => s && !known.has(s.id)).map((s) => s.id);
  return { slate, slots: stored.slots, games: stored.games, saved_at: stored.saved_at, gone, unreadable: null };
}

/** One slot entry checked: { value } or { problem }. byId: the slate's men; kept: ids the stored file holds (a man a new pull dropped stays his). */
function checkSlot(s, i, byId, kept) {
  const at = `Slot ${SLOTS[i]}`;
  if (s === null) return { value: null };
  if (!plain(s)) return { problem: `${at} must be null or { "id", "mark" }.` };
  const extra = Object.keys(s).filter((k) => k !== "id" && k !== "mark");
  if (extra.length) return { problem: `${at} has a field the marks do not keep: ${short(extra[0])}.` };
  if (!idOk(s.id)) return { problem: `${at} must hold a player id.` };
  if (!LATE_MARKS.includes(s.mark))
    return {
      problem: `${at}: the mark must be "started", "lock" or "open", not ${short(JSON.stringify(s.mark ?? null))}.`,
    };
  const p = byId.get(s.id);
  if (!p && !kept.has(s.id)) return { problem: `${at}: player ${short(s.id)} is not on this slate.` };
  if (p && !(p.roster_positions ?? []).includes(SLOTS[i]))
    return { problem: `${at}: ${p.name} cannot play ${SLOTS[i]}.` };
  return { value: { id: s.id, mark: s.mark } };
}

/** The game marks checked: { value } or { problem }. games: the slate's game names; kept: the stored file's. */
function checkGames(g, games, kept) {
  if (g === undefined) return { value: {} };
  if (!plain(g)) return { problem: '"games" must map each game to true (started) or false.' };
  const entries = Object.entries(g);
  if (entries.length > MAX_GAMES) return { problem: `"games" holds more than ${MAX_GAMES} games.` };
  for (const [k, v] of entries) {
    if (!games.has(k) && !kept.has(k)) return { problem: `Game ${short(k)} is not on this slate.` };
    if (typeof v !== "boolean") return { problem: `Game ${short(k)} must be marked true (started) or false.` };
  }
  return { value: Object.fromEntries(entries) };
}

/**
 * Checks a marks body { slots: 8 entries, each null or { id, mark }, games: { game: boolean } } against the slate. Returns
 * { ok: true, slots, games } or { ok: false, message }. Rules: the slate's own men (or men the kept file already holds, whom a later pull
 * dropped), each once, each legal in his slot; a mark is "started", "lock" or "open"; a game is the slate's (or the kept file's); nothing
 * else in the body. stored: readLateMarks' answer (its slots and games are the kept ones).
 */
export function checkLateMarksBody(body, slateData, stored = null) {
  const bad = (message) => ({ ok: false, message });
  if (!plain(body)) return bad("Body must be a JSON object.");
  const extra = Object.keys(body).filter((k) => k !== "slots" && k !== "games");
  if (extra.length) return bad(`The marks keep only "slots" and "games", not ${short(extra[0])}.`);
  if (!Array.isArray(body.slots) || body.slots.length !== SLOTS.length)
    return bad(`"slots" must be ${SLOTS.length} entries in the order ${SLOTS.join(", ")}.`);
  const byId = new Map((slateData?.players ?? []).map((p) => [String(p.dk_id), p]));
  const keptIds = new Set((stored?.slots ?? []).filter(Boolean).map((s) => s.id));
  const slots = [];
  for (const [i, s] of body.slots.entries()) {
    const c = checkSlot(s, i, byId, keptIds);
    if (c.problem) return bad(c.problem);
    slots.push(c.value);
  }
  const ids = slots.filter(Boolean).map((s) => s.id);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) return bad(`Player ${short(twice)} is in two slots.`);
  const games = new Set((slateData?.players ?? []).map((p) => p?.game).filter((g) => typeof g === "string"));
  const g = checkGames(body.games, games, new Set(Object.keys(stored?.games ?? {})));
  if (g.problem) return bad(g.problem);
  return { ok: true, slots, games: g.value };
}

/** Copies an unreadable file aside (never lost) before it is replaced; returns where, or throws code COPY_ASIDE_FAILED (nothing written). */
function copyAside(slate, at) {
  const name = `${slate}.unreadable-${at.replace(/[:.]/g, "-")}.json`;
  try {
    fs.copyFileSync(
      lateMarksFile(slate),
      path.join(path.dirname(lateMarksFile(slate)), name),
      fs.constants.COPYFILE_EXCL,
    );
  } catch (e) {
    throw Object.assign(
      new Error(`Nothing was written: the old file ${rel(slate)} could not be copied aside (${e.message}).`),
      { code: "COPY_ASIDE_FAILED" },
    );
  }
  return `cache/late-marks/${name}`;
}

/** Writes checked marks (one atomic write) and returns { replaced: null | copy path } (an unreadable file is copied aside first). */
export function writeLateMarks(slate, { slots, games }) {
  const at = new Date().toISOString();
  const replaced = readFile(slate)?.unreadable ? copyAside(slate, at) : null;
  writeFileAtomic(lateMarksFile(slate), JSON.stringify({ slate, slots, games, saved_at: at }, null, 1) + "\n");
  return { replaced };
}

/** GET the slate's kept Late Optimize marks; POST { slots, games } replaces them (checked whole, refused with its reason). The answer to
 *  both is readLateMarks' shape; a POST that replaced an unreadable file adds `replaced_unreadable` (where the old file is kept). */
export async function handleLateMarks(req, res, slate) {
  const slateData = openSlate(req, res, slate, "Late Optimize marks");
  if (!slateData) return;
  if (req.method === "GET") return send(res, 200, readLateMarks(slate, slateData));
  if (req.method !== "POST") return fail(res, 405, "METHOD", "GET or POST only."); // openSlate refuses these first; kept here so this handler never writes on another method
  const read = await readJson(req, res);
  if (!read) return;
  const checked = checkLateMarksBody(read.body, slateData, readLateMarks(slate, slateData));
  if (!checked.ok) return fail(res, 400, "BAD_LATE_MARKS", checked.message);
  let out;
  try {
    out = writeLateMarks(slate, checked);
  } catch (e) {
    error("Late Optimize marks could not be saved", { slate, message: e.message });
    return fail(
      res,
      500,
      "LATE_MARKS_SAVE_FAILED",
      `Your Late Optimize marks could not be saved on the server: ${e.message}`,
    );
  }
  if (out.replaced)
    error("Late Optimize marks file was unreadable; copied aside and replaced by a save", {
      slate,
      copy: out.replaced,
    });
  send(res, 200, {
    ...readLateMarks(slate, slateData),
    ...(out.replaced
      ? { replaced_unreadable: `The saved marks could not be read; the old file is kept at ${out.replaced}.` }
      : {}),
  });
}
