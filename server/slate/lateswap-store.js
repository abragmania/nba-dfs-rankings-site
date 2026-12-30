// The late swap screen's files, per slate under data/cache/ so they never travel through git (entries late swap): lateswap/<slate>.json (the
// engine's state through its own serializeState and restoreState, plus the upload's name and the spots stamps already applied; the salary
// table's men are in the state) and lateswap/<slate>.uploads/ (every uploaded entries file byte for byte, never overwritten). Which lineup a
// spot holds is the Lineups tab's own file and code (spots.js): this file does not read or write it. Pure file access; the route is
// lateswap-route.js.
import fs from "../../site/shim/fs.js?v=a88ab51aba71";
import path from "../../site/shim/path.js?v=a88ab51aba71";
import { dataRoot } from "./store.js?v=a88ab51aba71";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=a88ab51aba71";
import { serializeState, restoreState } from "../lateswap/maps.js?v=a88ab51aba71";
import { draftReadable } from "../lateswap/draft.js?v=a88ab51aba71";

const dir = () => path.join(dataRoot(), "cache", "lateswap");
const stateFile = (slate) => path.join(dir(), `${slate}.json`);
const uploadsDir = (slate) => path.join(dir(), `${slate}.uploads`);
const VERSION = 1;
const DRAFT_LOST =
  "The new lineups you had not confirmed could not be read, so they were dropped. Your entries hold the lineups they held before.";

/** The saved screen state: { ok: true, saved: null | { state, uploadName, uploadedAt, exportedAt, spotSync, draft } } or { ok: false, error }. An
 *  unreadable file is an error, never an empty state. */
export function readSaved(slate) {
  const file = stateFile(slate);
  if (!fs.existsSync(file)) return { ok: true, saved: null };
  let w;
  try {
    w = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return { ok: false, error: `The saved late swap state is not readable: ${e.message}` };
  }
  if (!w || w.version !== VERSION || typeof w.stateText !== "string")
    return { ok: false, error: "The saved late swap state is not in the form this app reads." };
  const r = restoreState(w.stateText);
  if (!r.ok) return { ok: false, error: r.error };
  if (r.state.slate !== slate)
    return { ok: false, error: `The saved late swap state is for ${r.state.slate}, not ${slate}.` };
  const choices = screenChoices(w);
  if (choices.error) return { ok: false, error: choices.error };
  // New lineups he had not confirmed (lateswap/draft.js). None in an older file; one that cannot be read is dropped and said, since it changed nothing yet.
  const draftLost = w.draft != null && !draftReadable(w.draft);
  const syncNotes = Array.isArray(w.syncNotes) ? w.syncNotes : [];
  return {
    ok: true,
    saved: {
      state: r.state,
      uploadName: w.uploadName ?? null,
      uploadedAt: w.uploadedAt ?? null,
      exportedAt: w.exportedAt ?? null,
      spotSync: w.spotSync ?? {},
      pendingSync: w.pendingSync ?? {},
      syncNotes: draftLost ? [...syncNotes, DRAFT_LOST] : syncNotes,
      draft: draftLost ? null : (w.draft ?? null),
      ...choices,
    },
  };
}

/** Adam's choices on the Entries screen: the games he excluded and the men he locked into each spot; { excludedGames, keptMen } or
 *  { error }. A part that cannot be read is an error, never quietly emptied: a lost lock could let a run take out a man he chose to keep. */
function screenChoices(w) {
  const strings = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");
  const games = w.excludedGames ?? [],
    kept = w.keptMen ?? {};
  if (!strings(games)) return { error: "The saved late swap state's excluded games are not readable." };
  if (typeof kept !== "object" || kept === null || Array.isArray(kept) || !Object.values(kept).every(strings))
    return { error: "The saved late swap state's locked men are not readable." };
  const lateLocks = w.lateLocks ?? {}; // which of them a saved Late lineup brought (lateswap/late-locks.js); none in a state saved before 12-15
  if (typeof lateLocks !== "object" || Array.isArray(lateLocks) || !Object.values(lateLocks).every(strings))
    return { error: "The saved late swap state's locks from a Late lineup are not readable." };
  const takeOut = w.takeOut ?? [],
    atLeast = w.atLeast ?? {};
  if (!strings(takeOut)) return { error: "The saved late swap state's take-out list is not readable." };
  if (
    typeof atLeast !== "object" ||
    atLeast === null ||
    Array.isArray(atLeast) ||
    !Object.values(atLeast).every((p) => Number.isFinite(p))
  )
    return { error: "The saved late swap state's at-least list is not readable." };
  return { excludedGames: games, keptMen: kept, lateLocks, takeOut, atLeast };
}

/** Writes the screen state atomically. */
export function writeSaved(slate, saved) {
  const w = {
    version: VERSION,
    slate,
    savedAt: new Date().toISOString(),
    uploadName: saved.uploadName ?? null,
    uploadedAt: saved.uploadedAt ?? null,
    exportedAt: saved.exportedAt ?? null,
    spotSync: saved.spotSync ?? {},
    pendingSync: saved.pendingSync ?? {},
    syncNotes: saved.syncNotes ?? [],
    excludedGames: saved.excludedGames ?? [],
    keptMen: saved.keptMen ?? {},
    lateLocks: saved.lateLocks ?? {},
    takeOut: saved.takeOut ?? [],
    atLeast: saved.atLeast ?? {},
    draft: saved.draft ?? null,
    stateText: serializeState(saved.state),
  };
  writeFileAtomic(stateFile(slate), JSON.stringify(w) + "\n");
}

const safeName = (s, not = /[^A-Za-z0-9._-]+/g) =>
  String(s ?? "upload")
    .replace(not, "_")
    .slice(0, 60) || "upload";

/** Keeps an uploaded file byte for byte under a stamp that is never reused; returns { file, at }. */
export function saveUpload(slate, text, name, nowMs = Date.now()) {
  fs.mkdirSync(uploadsDir(slate), { recursive: true });
  let at = nowMs,
    file;
  for (;;) {
    file = `${new Date(at)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z$/, "Z")}__${safeName(name)}`;
    if (fs.existsSync(path.join(uploadsDir(slate), file))) {
      at += 1000;
      continue;
    } // a kept file is never overwritten
    writeFileAtomic(path.join(uploadsDir(slate), file), text);
    break;
  }
  return { file, at: new Date(at).toISOString() };
}

/** Keeps an exported upload file on this machine (data/cache/lateswap/<slate>.exports/, never overwritten: a clash gets a number) and returns its
 *  full path, so the screen can say exactly where it is. The browser's own download goes wherever its downloads folder is, which the app cannot see. */
export function saveExport(slate, text, fileName) {
  const dirPath = path.resolve(dir(), `${slate}.exports`);
  fs.mkdirSync(dirPath, { recursive: true });
  const base = safeName(fileName, /[^A-Za-z0-9 ,._-]+/g).replace(/\.csv$/i, ""); // "UPLOAD Dec 29 7-23pm - 3 lineups, 6 entries" keeps its spaces and comma
  let file = path.join(dirPath, `${base}.csv`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dirPath, `${base}_${n}.csv`);
  writeFileAtomic(file, text);
  return file;
}

/** The slate's kept uploads, newest first: [{ file, name, at }]. */
export function listUploads(slate) {
  if (!fs.existsSync(uploadsDir(slate))) return [];
  return fs
    .readdirSync(uploadsDir(slate))
    .filter((f) => /^\d{8}T\d{6}Z__/.test(f))
    .sort()
    .reverse()
    .map((file) => {
      const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z__(.*)$/.exec(file);
      return { file, name: m[7], at: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` };
    });
}

/** One kept upload's text; null when the name is not one of the listed files. */
export function readUpload(slate, file) {
  if (!listUploads(slate).some((u) => u.file === file)) return null;
  return fs.readFileSync(path.join(uploadsDir(slate), file), "utf8");
}
