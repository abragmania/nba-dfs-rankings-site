// The latest build of each mode (Adam, 2026-11-07: "the only lineups that should save are the ones I press Save on"; 11-12: "not keep any
// except the ones I saved"; 11-14, his yes 11-19 and 11-20: Cash and GPP keep separate lineups): a slate keeps only the last Cash build and
// the last GPP build, a new build replacing only its own mode's, so a reload or a restart still shows them. Per slate, in
// data/cache/builds/<slate>.json (beside the saved lineups and the spots; sent to GitHub with his saved work, as data/shared/builds/<slate>.json: saved-follow.js):
//   { slate, builds: [ { id, mode, built_at, lineups: [{ ids: [8 dk ids in slot order], boost? }], rows: { dk_id: row }, skipped, note,
//                        partial, stamps, minutes_file, rerun } ] }   (one build per mode at most; an older file may hold more, and only the newest of each mode is read)
// `rerun` (null on a build made before 11-21) is the build answer's seed, mode, full settings, picks and players' hash (checkRerun), so the build can be made again;
// a record that fails its check is dropped and the build keeps `rerun_dropped` with why (logged), never refused over it.
// `used` (12-15, landmines 3 and 4; board/build-stamps.js) is what the build was made with: the time of each thing it read, every man's projection and salary, and
// his lists at the click. One that fails its check is dropped and `used_dropped` says why (logged), never a refusal. `failed` { at, why } is set once a later build
// of the same mode made no lineups (landmine 1): it stays on that build, whatever a page that has not heard of it sends, until a new build replaces it.
// `stamps.pullAt` is the pull the build used and `minutes_file` the newest minutes snapshot (data/slates/<slate>/minutes-history/<stamp>-<reason>.json)
// at or before the time the server first kept the build, set by the server only (null when there is none); with those two, "what did that build see"
// is answerable, except minutes typed after the last snapshot, which are in no file.
// `rows` are the men the build answered with (one row per man however many lineups hold him), so a card keeps drawing the figures
// it was built with. Saved lineups are another file and are never touched here. Pure file access and checks; the route is in server.js.
import fs from "../../site/shim/fs.js?v=b799add9a32c";
import path from "../../site/shim/path.js?v=b799add9a32c";
import { dataRoot } from "./store.js?v=b799add9a32c";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=b799add9a32c";
import { SLOTS, MAX_COUNT } from "../../slots.js?v=b799add9a32c";
import { BUILD_ON } from "../../floor.js?v=b799add9a32c";
import * as log from "../../site/shim/log.js?v=b799add9a32c";

import { ROW_KEYS, KEEP_BUILDS, keepRecent, noNamesOk, noOf, NO_NAMES_RULE } from "../../recent-builds.js?v=b799add9a32c";

export { KEEP_BUILDS };
export const MAX_LINEUPS_PER_BUILD = MAX_COUNT;
const MODES = ["Cash", "GPP", "Late"]; // "Late": a Late Optimize run (Adam 7:17 PM 12-14), kept in its own slot with `late`

const buildsFile = (slate) => path.join(dataRoot(), "cache", "builds", `${slate}.json`);
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const idOk = (v) => typeof v === "string" && v.length > 0 && v.length <= 40;
const isIds = (v) => Array.isArray(v) && v.length === SLOTS.length && v.every(idOk);
const scalar = (v) => v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean";

/** One row as kept: only the figures a card draws, scalars and short lists of text. A row that is not one is { problem }. */
function cleanRow(id, r) {
  if (!plain(r) || String(r.dk_id) !== id) return { problem: `the row for ${id.slice(0, 40)} is not that man's` };
  const out = {};
  for (const k of ROW_KEYS) {
    if (!(k in r) || r[k] === undefined) continue;
    const v = r[k];
    if (
      Array.isArray(v)
        ? v.length > 12 || !v.every((x) => typeof x === "string" && x.length <= 20)
        : !scalar(v) || (typeof v === "string" && v.length > 200)
    )
      return { problem: `the row for ${id.slice(0, 40)} has a wrong ${k}` };
    out[k] = v;
  }
  return { row: out };
}

/** A Late Optimize run's record: { mode: "Cash" | "GPP" (the board mode it was built for), at (ms), plain, started: [ids], lock: [ids], started_games: [game names] }; null for any other build. { problem } when wrong. */
export function checkLate(l) {
  if (l == null) return { value: null };
  const no = (why) => ({ problem: `"late" ${why}.` });
  if (!plain(l)) return no("must be an object");
  if (l.mode !== "Cash" && l.mode !== "GPP") return no('mode must be "Cash" or "GPP"');
  if (!Number.isFinite(l.at)) return no("at must be a time in milliseconds");
  for (const k of ["started", "lock"])
    if (!isIdList(l[k]) || l[k].length > SLOTS.length)
      return no(`${k} must be a list of at most ${SLOTS.length} player ids`);
  if (
    !Array.isArray(l.started_games) ||
    l.started_games.length > 40 ||
    !l.started_games.every((g) => typeof g === "string" && g.length <= 40)
  )
    return no("started_games must be a list of game names");
  return {
    value: {
      mode: l.mode,
      at: l.at,
      plain: l.plain === true,
      started: [...l.started],
      lock: [...l.lock],
      started_games: [...l.started_games],
    },
  };
}

/** A build checked and cleaned: { ok: true, build } or { ok: false, message }. The server never keeps more than the shape below. */
export function checkBuild(b, fromDisk = false) {
  const bad = (message) => ({ ok: false, message });
  if (!plain(b)) return bad("A build must be an object.");
  if (!idOk(b.id)) return bad('"id" must be text of 1 to 40 characters.');
  if (!MODES.includes(b.mode)) return bad('"mode" must be "Cash", "GPP" or "Late".');
  const late = checkLate(b.late);
  if (late.problem) return bad(late.problem);
  if ((b.mode === "Late") !== (late.value != null))
    return bad('Only a "Late" build carries "late", and every "Late" build must.');
  if (!Number.isFinite(b.built_at)) return bad('"built_at" must be a time in milliseconds.');
  if (!Array.isArray(b.lineups) || b.lineups.length < 1 || b.lineups.length > MAX_LINEUPS_PER_BUILD)
    return bad(`A build holds 1 to ${MAX_LINEUPS_PER_BUILD} lineups.`);
  const lineups = [];
  for (const l of b.lineups) {
    if (!plain(l) || !isIds(l.ids)) return bad(`Each lineup is { "ids": ${SLOTS.length} player ids in slot order }.`);
    // His raises and cuts (logic rules, stage 2): the total the build chose the lineup on and the names of the rules that fired, kept so its card can say so.
    const boost = l.boost;
    if (
      boost != null &&
      !(
        plain(boost) &&
        Number.isFinite(boost.adjusted) &&
        Array.isArray(boost.rules) &&
        boost.rules.length <= 40 &&
        boost.rules.every((n) => typeof n === "string" && n.length <= 80) &&
        (boost.on == null || boost.on === "floor")
      )
    )
      return bad(
        'A lineup\'s "boost" is { "adjusted": a number, "rules": up to 40 rule names, "on": "floor" when it is a floor total }.',
      );
    lineups.push(
      boost != null
        ? {
            ids: [...l.ids],
            boost: {
              adjusted: boost.adjusted,
              rules: [...boost.rules],
              ...(boost.on === "floor" ? { on: "floor" } : {}),
            },
          }
        : { ids: [...l.ids] },
    );
  }
  if (!plain(b.rows)) return bad('"rows" must be the men the build answered with.');
  const rows = {};
  for (const id of new Set(lineups.flatMap((l) => l.ids))) {
    if (!Object.hasOwn(b.rows, id)) continue; // a man with no row is drawn from the board when his lineup is shown
    const r = cleanRow(id, b.rows[id]);
    if (r.problem) return bad(r.problem);
    rows[id] = r.row;
  }
  const note = b.note == null ? null : typeof b.note === "string" && b.note.length <= 600 ? b.note : undefined;
  if (note === undefined) return bad('"note" must be text of at most 600 characters.');
  const skipped = b.skipped ?? [];
  if (
    !Array.isArray(skipped) ||
    skipped.length > 300 ||
    skipped.some(
      (s) => !plain(s) || Object.values(s).some((v) => !scalar(v) || (typeof v === "string" && v.length > 300)),
    )
  )
    return bad('"skipped" must be a list of short records.');
  if (b.partial != null && (!plain(b.partial) || Object.values(b.partial).some((v) => !scalar(v))))
    return bad('"partial" must be a short record.');
  if (b.stamps != null && (!plain(b.stamps) || JSON.stringify(b.stamps).length > 8000))
    return bad('"stamps" must be a short record.');
  if (!noNamesOk(b.no)) return bad(NO_NAMES_RULE); // the NO line of each lineup's heading (lineup/no-list.js, Adam 11-19)
  // G62, a mismatch degrades before refusing: a rerun record that fails its check never costs him the build; it is dropped (null) and the build says why in
  // rerun_dropped, which writeBuilds logs. A note from our own file on disk is kept as it was; a request body's is never read.
  const rerun = checkRerun(b.rerun, late.value?.mode ?? b.mode); // a Late run's rerun record names the board mode it ran in
  const keptNote = fromDisk && typeof b.rerun_dropped === "string" ? b.rerun_dropped.slice(0, 300) : null;
  const used = checkUsed(b.used),
    usedNote = used.message ?? (fromDisk && typeof b.used_dropped === "string" ? b.used_dropped.slice(0, 300) : null),
    failed = cleanFailed(b.failed, b.built_at);
  // minutes_file is the server's own stamp: only our file on disk carries it (fromDisk); a request body's is dropped, never read.
  if (fromDisk && b.minutes_file != null && (typeof b.minutes_file !== "string" || b.minutes_file.length > 200))
    return bad('"minutes_file" must be a file name.');
  return {
    ok: true,
    build: {
      id: b.id,
      mode: b.mode,
      built_at: b.built_at,
      lineups,
      rows,
      skipped,
      note,
      partial: b.partial ?? null,
      stamps: b.stamps ?? null,
      no: noOf(b.no),
      ...(late.value ? { late: late.value } : {}),
      minutes_file: fromDisk ? (b.minutes_file ?? null) : null,
      rerun: rerun.message ? null : rerun.value,
      ...(rerun.message || keptNote ? { rerun_dropped: rerun.message ?? keptNote } : {}),
      ...(used.value ? { used: used.value } : {}),
      ...(usedNote ? { used_dropped: usedNote } : {}),
      ...(failed ? { failed } : {}),
    },
  };
}

/** The most of a build's `used` record the server keeps, as JSON characters (about 25 a man, and his lists). */
export const USED_MAX = 60_000;
/** A build's `used` record checked (board/build-stamps.js): { value } (null when it has none) or { message } naming what is wrong. Pure. */
export function checkUsed(u) {
  if (u == null) return { value: null };
  const no = (why) => ({ message: `"used" ${why}.` });
  if (!plain(u)) return no("must be an object");
  if (JSON.stringify(u).length > USED_MAX) return no(`must be at most ${USED_MAX} characters`);
  const { times = null, keys = null, figures = null } = u;
  if (times !== null && (!plain(times) || !Object.values(times).every(scalar)))
    return no("times must be a short record");
  if (keys !== null && (!plain(keys) || !Object.values(keys).every((k) => k === null || typeof k === "string")))
    return no("keys must be texts");
  const figure = (v) => v === null || Number.isFinite(v);
  if (
    figures !== null &&
    (!plain(figures) || !Object.values(figures).every((f) => Array.isArray(f) && f.length === 2 && f.every(figure)))
  )
    return no("figures must be a projection and a salary for each man");
  if (u.build_on != null && !BUILD_ON.includes(u.build_on))
    return no(`build_on must be one of: ${BUILD_ON.join(", ")}`); // none on a GPP build, or a Cash one from before 12-18
  return {
    value: {
      ...(u.build_on != null ? { build_on: u.build_on } : {}),
      times: times && { ...times },
      keys: keys && { ...keys },
      figures,
    },
  };
}

/** The mark of a build whose mode was built again with no lineups, made whole: { at, why } or null. A mark that is there but damaged still counts (fails closed). Pure. */
export const cleanFailed = (f, builtAt) =>
  f == null || f === false
    ? null
    : {
        at: Number.isFinite(f.at) ? f.at : builtAt,
        why: typeof f.why === "string" && f.why ? f.why.slice(0, 300) : null,
      };

/** The most of a build's rerun record the server keeps, as JSON characters (its settings hold the Min % and Max % map, so it is not in the 8000-character stamps). */
export const RERUN_MAX = 60_000;
const isIdList = (v) => Array.isArray(v) && v.length <= 1000 && v.every(idOk);
/** A build's rerun record (lineup/build-route.js rerunOf; the 11-13 audit), checked: { value } (null when the build has none: an older build still loads) or
 *  { message } naming what is wrong; checkBuild then keeps the build without it and names the message in rerun_dropped, never a refusal. */
export function checkRerun(r, mode) {
  if (r == null) return { value: null };
  const no = (why) => ({ message: `"rerun" ${why}.` });
  if (!plain(r)) return no("must be an object");
  if (JSON.stringify(r).length > RERUN_MAX) return no(`must be at most ${RERUN_MAX} characters`);
  if (r.seed !== null && !(Number.isInteger(r.seed) && r.seed >= 0 && r.seed <= 2 ** 32 - 1))
    return no("seed must be null or a whole number from 0 to 4294967295");
  if (r.mode !== mode) return no("mode must be the build's mode");
  if (!plain(r.settings)) return no("settings must be an object");
  if (typeof r.players_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(r.players_sha256))
    return no("players_sha256 must be a sha256 in hex");
  for (const k of ["locked", "excluded", "hand_picked"])
    if (r[k] !== undefined && !isIdList(r[k])) return no(`${k} must be a list of player ids`);
  if (r.late_swap !== undefined && typeof r.late_swap !== "boolean") return no("late_swap must be true or false");
  if (r.players !== undefined && !(Number.isInteger(r.players) && r.players >= 0)) return no("players must be a count");
  const value = { seed: r.seed, mode: r.mode, settings: r.settings, players_sha256: r.players_sha256 };
  for (const k of ["locked", "excluded", "hand_picked", "late_swap", "players"])
    if (r[k] !== undefined) value[k] = Array.isArray(r[k]) ? [...r[k]] : r[k];
  return { value };
}

/** The slate's latest build of each mode (a list of at most two, newest first), or none when there is no file. An older file may hold
 *  more: only the newest of each mode is answered, and the next write leaves only those. An unreadable or wrongly shaped file throws
 *  (the request becomes a 500): a list that cannot be read is unknown, never empty. */
export function readBuilds(slate) {
  const file = buildsFile(slate);
  if (!fs.existsSync(file)) return { slate, builds: [] };
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!plain(saved) || !Array.isArray(saved.builds)) throw new Error(`cache/builds/${slate}.json has no builds list`);
  const builds = keepRecent(
    saved.builds.map((b) => {
      const c = checkBuild(b, true);
      if (!c.ok) throw new Error(`cache/builds/${slate}.json: ${c.message}`);
      return c.build;
    }),
  ); // every build checked before the newest of each mode is kept (a build of no known mode throws, never vanishes), so an old build answers minutes_file: null
  return { slate, builds };
}

/** Checks a POST body: { put: build } (a new build, which replaces the one held, or the held one again after a discard or a swap)
 *  or { remove: id }. */
export function checkBuildsBody(body) {
  if (!plain(body)) return { ok: false, message: "Body must be a JSON object." };
  if ("remove" in body)
    return idOk(body.remove)
      ? { ok: true, kind: "remove", id: body.remove }
      : { ok: false, message: '"remove" must be a build id.' };
  if (!("put" in body)) return { ok: false, message: 'Send { "put": build } or { "remove": id }.' };
  const c = checkBuild(body.put);
  return c.ok ? { ok: true, kind: "put", build: c.build } : c;
}

/** The builds after one change: the newest of each mode (recent-builds.js keepRecent; Adam 11-07, 11-12 and 11-14: a new build replaces
 *  only the last build of its own mode). A put whose id is held replaces that build where it stands (a discard or a swap on it). A put of
 *  a build older than the one held of its mode is refused, so a swap made on an old build in another window never brings it back over the
 *  newer one; a build of the other mode never blocks it. Returns { ok, builds } or { ok: false, status, code, message }. */
export function applyBuilds(current, checked) {
  if (checked.kind === "remove") {
    if (!current.some((b) => b.id === checked.id))
      return { ok: false, status: 404, code: "NO_BUILD", message: "No such build." };
    return { ok: true, builds: current.filter((b) => b.id !== checked.id) };
  }
  const held = current.find((b) => b.id === checked.build.id);
  if (!held && current.some((b) => b.mode === checked.build.mode && b.built_at > checked.build.built_at))
    return { ok: false, status: 409, code: "NEWER_BUILD", message: "A newer build has replaced this one." };
  // A swap or a discard sent by a page that has not heard of the failed build never takes its mark off (landmine 1, 12-15): only a new build does.
  const put = held?.failed && !checked.build.failed ? { ...checked.build, failed: held.failed } : checked.build;
  const next = held ? current.map((b) => (b.id === put.id ? put : b)) : [put, ...current];
  return { ok: true, builds: keepRecent(next) };
}

/** The time of a pull stamp ("2026-11-11T184641-0500" or an ISO time), in milliseconds, or null when it is neither. */
export function stampMs(stamp) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):?(\d{2}):?(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.exec(String(stamp ?? ""));
  if (!m) return null;
  const off = m[5] === "Z" ? "Z" : `${m[5].slice(0, 3)}:${m[5].slice(-2)}`;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}${off}`);
  return Number.isFinite(t) ? t : null;
}

/** The minutes snapshot a build is stamped with: the newest file of the slate's minutes-history folder whose name starts with a stamp at or
 *  before `atMs` (the server time the build is first kept). The writer names a file at save time, after the pull key, and also saves a
 *  lineup-check snapshot every 5 minutes, so the pull time would pick a stale file. Same-second files: the higher -N suffix, then the later
 *  mtime. Minutes typed after the last snapshot are in no file. Also returns the file's own `pull` field (null when it has none). Pure reading.
 *  { file: null, why } when there is no folder or no file that early. */
export function minutesFileFor(slate, atMs) {
  if (!Number.isFinite(atMs)) return { file: null, why: "the build time is not a time" };
  const dir = path.join(dataRoot(), "slates", slate, "minutes-history");
  if (!fs.existsSync(dir)) return { file: null, why: "the slate has no minutes-history folder yet" };
  let best = null;
  for (const f of fs.readdirSync(dir)) {
    const t = f.endsWith(".json") ? stampMs(/^(\d{4}-\d{2}-\d{2}T\d{6}(?:[+-]\d{4}|Z))/.exec(f)?.[1]) : null;
    if (t == null || t > atMs) continue;
    const n = Number(/-(\d+)\.json$/.exec(f)?.[1] ?? 0),
      mtime = fs.statSync(path.join(dir, f)).mtimeMs;
    if (!best || t > best.t || (t === best.t && (n > best.n || (n === best.n && mtime > best.mtime))))
      best = { t, n, mtime, f };
  }
  if (!best) return { file: null, why: "no minutes snapshot is at or before the build" };
  let pull = null;
  try {
    pull = JSON.parse(fs.readFileSync(path.join(dir, best.f), "utf8"))?.pull ?? null;
  } catch (e) {
    return { file: best.f, pull: null, why: `the file could not be read: ${e.message}` };
  }
  return { file: best.f, pull };
}

/** Writes the slate's builds (atomically) and returns what a GET answers. A build kept for the first time gets its minutes_file from the
 *  server, from the time it is kept (min(built_at, now)); a held one keeps the one it had (null stays null); the body is never read for it.
 *  After the write succeeds, one server-log line per new build, and a warning when no file is stamped or the file's pull differs from the build's. */
export function writeBuilds(slate, builds, nowMs = Date.now()) {
  const held = new Map((fs.existsSync(buildsFile(slate)) ? readBuilds(slate).builds : []).map((b) => [b.id, b]));
  const notes = [];
  const out = builds.map((b) => {
    if (held.has(b.id)) return { ...b, minutes_file: held.get(b.id).minutes_file ?? null };
    const m = minutesFileFor(slate, Math.min(b.built_at, nowMs));
    notes.push({ b, m });
    return { ...b, minutes_file: m.file };
  });
  writeFileAtomic(buildsFile(slate), JSON.stringify({ slate, builds: out }) + "\n");
  for (const { b, m } of notes) {
    const key = b.stamps?.pullAt?.key ?? null,
      extra = { id: b.id, pull: b.stamps?.pullAt?.label ?? null, key };
    if (m.file == null) log.warn(`build ${slate} no minutes file stamped: ${m.why}`, extra);
    else if (m.why) log.warn(`build ${slate} minutes file ${m.file}: ${m.why}`, extra);
    else if (m.pull != null && key != null && m.pull !== key)
      log.warn(
        `build ${slate} minutes file ${m.file} is from pull ${JSON.stringify(m.pull).slice(0, 60)}, the build used another`,
        extra,
      );
    if (b.rerun_dropped) log.warn(`build ${slate} kept without its rerun record: ${b.rerun_dropped}`, extra);
    if (b.used_dropped) log.warn(`build ${slate} kept without what it was made with: ${b.used_dropped}`, extra);
    log.info(`build ${slate} mode=${b.mode} lineups=${b.lineups.length} minutes=${m.file ?? "none"}`, extra);
  }
  return { slate, builds: out };
}
