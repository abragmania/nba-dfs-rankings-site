// Reads slates and reads/writes picks (locked and excluded players, per mode), the working lineup and saved lineups. Pure file access under the data root; no HTTP here.
// Data root: NBADFS_DATA_DIR when set, else the repo's data/ folder (read on every call, as server/lib/log.js does).
import fs from "../../site/shim/fs.js?v=fd37940e37b0";
import path from "../../site/shim/path.js?v=fd37940e37b0";
import { dataDir } from "../../site/shim/log.js?v=fd37940e37b0";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=fd37940e37b0";
import { BadInputError, asBadInput } from "../lib/bad-input.js?v=fd37940e37b0";
import { SLOTS, checkLineup, setKey, arrangeForLateSwap } from "../../slots.js?v=fd37940e37b0";
import { BUILD_ON } from "../../floor.js?v=fd37940e37b0";
import { slateRefMs } from "../../board-util.js?v=fd37940e37b0";
import { noNamesOk, noOf, NO_NAMES_RULE } from "../../recent-builds.js?v=fd37940e37b0";
import { TAG_MAX } from "../../saved-panel.js?v=fd37940e37b0";
import { applyHis, joinRowMen, statusFree, outNames } from "./out-pool.js?v=fd37940e37b0";
import { MODES as SPLIT_MODES, readModeFile, saveModeFile, modeTrouble, badBase, laterThan } from "./mode-file.js?v=fd37940e37b0";

export const SLATE_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+$/;
export { MAX_LOCKED } from "../../merge-saves.js?v=fd37940e37b0"; // one copy: the page caps a merged save with it too
import { MAX_LOCKED, applySlotDiff, applyPickDiff, capLocks } from "../../merge-saves.js?v=fd37940e37b0";

export const dataRoot = dataDir;

const slateFile = (slate) => path.join(dataRoot(), "slates", slate, "slate.json");
const picksFile = (slate) => path.join(dataRoot(), "cache", "picks", `${slate}.json`);

/** A JSON file: an unreadable file or bad JSON is bad input (lib/bad-input.js), with the same message and code as before, so its readers' catches take only that. */
function readJson(file) {
  return asBadInput(path.basename(file), () => JSON.parse(fs.readFileSync(file, "utf8")));
}

/** The manifest's slate lines, newest name first. A missing manifest is an empty list; an unreadable one throws. */
export function listSlates() {
  const file = path.join(dataRoot(), "slates", "manifest.json");
  if (!fs.existsSync(file)) return [];
  const manifest = readJson(file);
  if (!manifest || !Array.isArray(manifest.slates))
    throw new BadInputError("manifest.json has no slates list", { source: "manifest.json" });
  return [...manifest.slates].sort((a, b) => String(b.slate).localeCompare(String(a.slate)));
}

/** slate.json as built, or null when this slate has none, with his own In and Out calls on it (out-pool.js applyHis: p.his, and the Out men he put In added to the pool). The caller has already checked the name against SLATE_NAME. */
export function readSlate(slate) {
  const built = readSlateAsBuilt(slate);
  return built ? applyHis(slate, built) : null;
}

/** slate.json as built, with none of his calls on it (the site bake reads this, so its figures are the same on every machine), or null. Every man TwoGun's board row lists is in the pool, and no status of TwoGun's is kept (out-pool.js statusFree, joinRowMen; Adam 11-19). */
export function readSlateAsBuilt(slate) {
  const file = slateFile(slate);
  if (!fs.existsSync(file)) return null;
  return asBuilt(readJson(file));
}

/** A slate object as the app reads it (readSlateAsBuilt), from one already in hand: TwoGun's statuses and Out list never leave this read (out-pool.js statusFree); every row man is in the pool; a man who cannot be is
 *  named by name and team (review 12-01, item 1). One copy for the live read and the own-minutes record (tools/own_minutes.mjs), so both work from one player list (bug traced 10:53 AM 12-14). */
export const asBuilt = (raw) => joinRowMen(statusFree(raw), { offList: outNames(raw) });

// ---------- picks: cache/picks/<slate>.json, kept per mode (Adam 11-14; his yes 5:14 PM ET 11-19 and "yes go" 12:42 PM ET 11-20: Cash and
// GPP keep fully separate locks and excludes, so a lock or an exclude made in one never touches the other) ----------
//   { slate, Cash: { locked, excluded, names?, saved_at, carried?, replaced? }, GPP: { ... } }   (read and written by mode-file.js)
// A file in the shape from before the split ({ slate, locked, excluded, saved_at }) is read as the same lists for BOTH modes, each marked
// carried, so nothing he set before disappears. A mode's first save writes the split shape with its own lists; the other mode keeps the
// carried copy, still marked, until its own first save. The answer counts what is carried (G62); the page names it at its foot (G64).
// A mode that cannot be read is answered `unreadable` (never empty lists in its place): its builds and re-fills refuse, and its next save
// replaces it, the old file copied aside (mode-file.js; review 11-20).
export const PICK_MODES = SPLIT_MODES;
const picksRel = (slate) => `cache/picks/${slate}.json`;
/** One mode's stored lists (ids not checked against the slate). A list present but not a list of text ids makes the mode unreadable (review 11-20). */
function parsePicksMode(one) {
  const list = (k) => {
    const v = one?.[k];
    if (v == null) return [];
    if (!Array.isArray(v) || v.some((id) => typeof id !== "string"))
      throw new Error(`"${k}" is not a list of player ids`);
    return v;
  };
  const names = one?.names && typeof one.names === "object" && !Array.isArray(one.names) ? one.names : null; // { dk_id: name }, kept since 12-15 so a man who leaves the slate can still be named
  return { locked: list("locked"), excluded: list("excluded"), ...(names ? { names } : {}) };
}
const readPicksFile = (slate) => readModeFile(picksFile(slate), picksRel(slate), parsePicksMode);

/** What is still carried from the shared list of before the split: { modes, locked, excluded } (counts of men on the slate, the same
 *  lists in each carried mode), or null when no mode holds a carried man. */
function carriedOf(byMode) {
  const modes = PICK_MODES.filter((m) => byMode[m].carried && byMode[m].locked.length + byMode[m].excluded.length > 0);
  if (!modes.length) return null;
  return { modes, locked: byMode[modes[0]].locked.length, excluded: byMode[modes[0]].excluded.length };
}

/**
 * The saved picks of both modes: { slate, Cash: { locked, excluded, dropped, saved_at, carried, replaced, unreadable }, GPP: { ... },
 * dropped, saved_at, carried, unreadable, replaced }. Empty lists when none were saved. Ids no longer in the slate's players (slate rebuilt,
 * man gone) are left out of the lists and returned as `dropped` (per mode, and once each at the top), so a stale id can never block the next
 * save. Top-level saved_at is the newer mode's. A mode that cannot be read has empty lists AND `unreadable` (its why); the top-level
 * `unreadable` and `replaced` ({ mode: ... } or null) are for the page foot.
 */
export function readPicks(slate, slateData) {
  const stored = readPicksFile(slate);
  const known = new Set((slateData?.players ?? []).map((p) => String(p.dk_id)));
  const on = (list) => list.filter((id) => known.has(id));
  const out = { slate, dropped: [], saved_at: null, carried: null, ...modeTrouble(stored) };
  for (const m of PICK_MODES) {
    const e = stored?.[m];
    if (e?.unreadable) {
      out[m] = {
        locked: [],
        excluded: [],
        dropped: [],
        saved_at: null,
        carried: false,
        replaced: null,
        unreadable: e.unreadable,
      };
      continue;
    }
    const f = e?.fields ?? { locked: [], excluded: [] };
    const dropped = [...f.locked, ...f.excluded].filter((id) => !known.has(id));
    out[m] = {
      locked: on(f.locked),
      excluded: on(f.excluded),
      dropped,
      saved_at: e?.saved_at ?? null,
      carried: e?.carried ?? false,
      replaced: e?.replaced ?? null,
      unreadable: null,
    };
    for (const id of dropped) if (!out.dropped.includes(id)) out.dropped.push(id);
    if (out[m].saved_at && (!out.saved_at || out[m].saved_at > out.saved_at)) out.saved_at = out[m].saved_at;
  }
  out.carried = carriedOf(out);
  return out;
}

/** One mode's saved picks, as readPicks gives them: { slate, mode, locked, excluded, dropped, saved_at, carried, replaced, unreadable }.
 *  A mode other than Cash or GPP, or one that cannot be read, throws: who is locked or excluded is then unknown (a build refuses).
 *  dropped_locked and dropped_excluded tell `dropped` apart and names gives the saved names, so a build can say which it left out (12-15). */
export function modePicks(slate, slateData, mode) {
  if (!PICK_MODES.includes(mode))
    throw new Error(`Picks are kept for Cash and GPP only, not ${String(mode).slice(0, 20)}.`);
  const one = readPicks(slate, slateData)[mode];
  if (one.unreadable) throw new Error(one.unreadable);
  const stored = readPicksFile(slate)?.[mode]?.fields;
  const gone = (list) => (list ?? []).filter((id) => one.dropped.includes(id));
  return {
    slate,
    mode,
    ...one,
    dropped_locked: gone(stored?.locked),
    dropped_excluded: gone(stored?.excluded),
    names: stored?.names ?? {},
  };
}

/**
 * Checks a picks body { mode, locked, excluded, base? } against the slate's players. Returns { ok: true, mode, locked, excluded, base? } or
 * { ok: false, message }. Rule: mode is Cash or GPP (the lists are that mode's only); ids are strings found in the slate's players;
 * no repeats; nobody both locked and excluded.
 */
export function checkPicks(body, slateData) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { ok: false, message: "Body must be a JSON object." };
  if (!PICK_MODES.includes(body.mode))
    return {
      ok: false,
      message:
        '"mode" must be "Cash" or "GPP": locks and excludes are kept per mode. Reload the page if it is older than that.',
    };
  const known = new Set((slateData.players ?? []).map((p) => String(p.dk_id)));
  const lists = {};
  for (const key of ["locked", "excluded"]) {
    const list = body[key];
    if (!Array.isArray(list)) return { ok: false, message: `"${key}" must be a list of player ids.` };
    for (const id of list) {
      if (typeof id !== "string") return { ok: false, message: `"${key}" holds a non-text id.` };
      if (!known.has(id)) return { ok: false, message: `Unknown player id in "${key}": ${id.slice(0, 40)}` };
    }
    if (new Set(list).size !== list.length) return { ok: false, message: `"${key}" repeats an id.` };
    lists[key] = list;
  }
  if (lists.locked.length > MAX_LOCKED) return { ok: false, message: `At most ${MAX_LOCKED} players can be locked.` };
  const both = lists.locked.filter((id) => lists.excluded.includes(id));
  if (both.length) return { ok: false, message: `A player cannot be both locked and excluded: ${both[0]}` };
  // base: the mode's saved_at as the page last read or saved it (null: none saved), so a page with an older copy cannot save over newer picks (11-13 audit, state 3); absent: no check
  if (badBase(body)) return { ok: false, message: '"base" must be the time the picks were last saved, or null.' };
  return {
    ok: true,
    mode: body.mode,
    locked: lists.locked,
    excluded: lists.excluded,
    ...(Object.hasOwn(body, "base") ? { base: body.base } : {}),
  };
}

/**
 * Sets one mode's lists and keeps the other mode's exactly as stored (ids off the slate, its carried and replaced marks included): one read
 * and one atomic write with nothing awaited between, so two pages saving different modes never undo each other (the audit's "last page
 * wins"). A file in the old shared shape is split here: the other mode keeps the carried copy. A file holding an unreadable mode is copied
 * aside first and only that mode is emptied, marked replaced (mode-file.js saveModeFile). Returns { replaced: null | { copy, emptied, why } }.
 */
export function savePicks(slate, mode, locked, excluded, base = undefined, slateData = null) {
  // base: the mode's saved_at as the page last saw it (mode-file.js saveModeFile; 11-13 audit, state 3); slateData: the men's names are kept with the lists
  if (!PICK_MODES.includes(mode))
    throw new Error(`Picks are kept for Cash and GPP only, not ${String(mode).slice(0, 20)}.`);
  const ids = new Set([...locked, ...excluded]);
  const names = Object.fromEntries(
    (slateData?.players ?? []).filter((p) => ids.has(String(p.dk_id)) && p.name).map((p) => [String(p.dk_id), p.name]),
  );
  const fields = { locked, excluded, ...(Object.keys(names).length ? { names } : {}) };
  return {
    replaced: saveModeFile({
      file: picksFile(slate),
      rel: picksRel(slate),
      slate,
      mode,
      fields,
      parse: parsePicksMode,
      empty: () => ({ locked: [], excluded: [] }),
      base,
    }),
  };
}

// ---------- the working lineup: cache/working/<slate>.json, per mode, each { slots: [8 dk_ids or null in SLOTS order], saved_at } ----------
// The optimizer panel's hand-picked men (server/board/worklineup.js), kept per slate on the server as the picks are.
const workingFile = (slate) => path.join(dataRoot(), "cache", "working", `${slate}.json`);

/** Checks a list of hand-picked men against the slate: up to 8 distinct ids found in its players. { ok, ids } or { ok: false, message }. */
function checkHandIds(list, slateData, what = "Hand-picked") {
  if (!Array.isArray(list) || list.some((id) => typeof id !== "string"))
    return { ok: false, message: `${what} men must be a list of player ids.` };
  if (list.length > SLOTS.length) return { ok: false, message: `At most ${SLOTS.length} men can be hand-picked.` };
  if (new Set(list).size !== list.length) return { ok: false, message: `${what} men repeat an id.` };
  const known = new Set((slateData.players ?? []).map((p) => String(p.dk_id)));
  const unknown = list.filter((id) => !known.has(id));
  if (unknown.length) return { ok: false, message: `${what} player ${unknown[0].slice(0, 40)} is not on this slate.` };
  return { ok: true, ids: list };
}

/**
 * Checks a working-lineup body { slots: 8 entries, each a player id or null, in SLOTS order }: each man on the slate,
 * once, and legal in his own slot. Returns { ok: true, slots } or { ok: false, message }. The optimize route checks its
 * handPicks (the same 8 entries) here too, with `what` "Hand-picked".
 */
export function checkWorking(body, slateData, what = "Working-lineup") {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { ok: false, message: "Body must be a JSON object." };
  const { slots } = body;
  if (
    !Array.isArray(slots) ||
    slots.length !== SLOTS.length ||
    slots.some((id) => id !== null && typeof id !== "string")
  ) {
    return {
      ok: false,
      message: `${what} men must be ${SLOTS.length} entries, each a player id or null, in the order ${SLOTS.join(", ")}.`,
    };
  }
  const ids = slots.filter((id) => id !== null);
  const checked = checkHandIds(ids, slateData, what);
  if (!checked.ok) return checked;
  const byId = new Map((slateData.players ?? []).map((p) => [String(p.dk_id), p]));
  const off = slots.findIndex((id, i) => id !== null && !(byId.get(id).roster_positions ?? []).includes(SLOTS[i]));
  if (off >= 0) return { ok: false, message: `${byId.get(slots[off]).name} cannot play ${SLOTS[off]}.` };
  if (badBase(body))
    return { ok: false, message: '"base" must be the time the working lineup was last saved, or null.' };
  return { ok: true, slots, ...(Object.hasOwn(body, "base") ? { base: body.base } : {}) };
}

// Kept per mode as the picks are (Adam 11-14, 11-19 and 11-20: Cash and GPP keep fully separate player picks and lineups):
//   { slate, Cash: { slots, saved_at, carried? }, GPP: { slots, saved_at, carried? } }
// A file from before the split ({ slate, slots, saved_at }) is read as the same lineup for both modes, marked carried, until each mode's first save.
const openSlots = () => new Array(SLOTS.length).fill(null);

const workingRel = (slate) => `cache/working/${slate}.json`;
/** One mode's stored lineup: 8 entries (an id or null); anything else makes the mode unreadable (mode-file.js). */
function parseWorkingMode(one) {
  if (one == null) return { slots: openSlots() };
  if (
    !Array.isArray(one.slots) ||
    one.slots.length !== SLOTS.length ||
    one.slots.some((id) => id != null && typeof id !== "string" && typeof id !== "number")
  )
    throw new Error("has no 8-slot list");
  return { slots: one.slots };
}
const readWorkingFile = (slate) => readModeFile(workingFile(slate), workingRel(slate), parseWorkingMode);

/**
 * The saved working lineups: { slate, Cash: { slots, dropped, saved_at, carried, replaced, unreadable }, GPP: { ... }, dropped, saved_at,
 * carried, unreadable, replaced }, 8 open slots for a mode with none. A man no longer on the slate (or no longer legal in his slot) opens his
 * slot and is named in his mode's `dropped` (and once at the top). carried: { modes, men } while a mode still holds the lineup from before
 * the split (G62), else null. A mode that cannot be read has open slots AND `unreadable` (its why), never an empty lineup passed off as his.
 */
export function readWorking(slate, slateData) {
  const stored = readWorkingFile(slate);
  const byId = new Map((slateData?.players ?? []).map((p) => [String(p.dk_id), p]));
  const out = { slate, dropped: [], saved_at: null, carried: null, ...modeTrouble(stored) };
  for (const m of PICK_MODES) {
    const e = stored?.[m];
    if (e?.unreadable) {
      out[m] = {
        slots: openSlots(),
        dropped: [],
        saved_at: null,
        carried: false,
        replaced: null,
        unreadable: e.unreadable,
      };
      continue;
    }
    const dropped = [];
    const slots = (e?.fields.slots ?? openSlots()).map((id, i) => {
      if (id == null) return null;
      const p = byId.get(String(id));
      if (p && (p.roster_positions ?? []).includes(SLOTS[i])) return String(id);
      dropped.push(String(id));
      return null;
    });
    out[m] = {
      slots,
      dropped,
      saved_at: e?.saved_at ?? null,
      carried: e?.carried ?? false,
      replaced: e?.replaced ?? null,
      unreadable: null,
    };
    for (const id of dropped) if (!out.dropped.includes(id)) out.dropped.push(id);
    if (out[m].saved_at && (!out.saved_at || out[m].saved_at > out.saved_at)) out.saved_at = out[m].saved_at;
  }
  const modes = PICK_MODES.filter((m) => out[m].carried && out[m].slots.some((id) => id !== null));
  out.carried = modes.length ? { modes, men: out[modes[0]].slots.filter((id) => id !== null).length } : null;
  return out;
}

/**
 * A working-lineup body as it is to be checked and saved. A page being closed (board/work-panel.js sendLeaving) sends { mode, slots, diff }: diff his slot changes not yet answered, with no `base`, since it
 * cannot know whether the save before it landed and nobody is left to send it again. They are laid on the lineup saved now, so one that did land and another page's change both stand; on a mode that
 * cannot be read, the whole lineup as that page showed it is saved, as any change there is. A diff that is not well formed comes back as no lineup, which checkWorking refuses. Any other body is itself.
 */
export function leavingBody(body, read) {
  if (body?.diff === undefined) return body;
  const isSlot = (d) =>
    Number.isInteger(d?.i) &&
    d.i >= 0 &&
    d.i < SLOTS.length &&
    [d.from, d.to].every((id) => id === null || typeof id === "string");
  if (!Array.isArray(body.diff) || body.diff.length > SLOTS.length || !body.diff.every(isSlot)) return { slots: null };
  const saved = read()[body.mode];
  return { slots: saved.unreadable ? body.slots : applySlotDiff(saved.slots, body.diff).slots };
}

/**
 * A picks body as it is to be checked and saved. A page being closed (board/board-saves.js) sends { mode, locked, excluded, diff }: diff the men his changes not yet answered moved, with no `base`, as
 * leavingBody. They are laid on the lists saved now; a man who has left the slate since is passed over, and a lock past the most a mode may hold is left out as the page's own merge does (capLocks):
 * both come back named in `left_out`, for the log, as nobody is left to tell. On a mode that cannot be read the whole lists are saved, as any change there is. Any other body is itself.
 */
export function leavingPicks(body, slateData, read) {
  if (body?.diff === undefined || !PICK_MODES.includes(body.mode)) return body;
  const { mode, locked, excluded, diff } = body,
    state = (s) => s === null || s === "locked" || s === "excluded";
  if (
    !diff ||
    typeof diff !== "object" ||
    Object.keys(diff).length > 2000 ||
    !Object.values(diff).every((d) => d && state(d.from) && state(d.to))
  )
    return { mode, locked: null };
  const saved = read()[mode];
  if (saved.unreadable) return { mode, locked, excluded };
  const known = new Set((slateData.players ?? []).map((p) => String(p.dk_id))),
    his = Object.fromEntries(Object.entries(diff).filter(([id]) => known.has(id))),
    laid = capLocks(applyPickDiff(saved, his), his, saved),
    left_out = [...Object.keys(diff).filter((id) => !known.has(id)), ...laid.dropped];
  return { mode, locked: laid.lists.locked, excluded: laid.lists.excluded, ...(left_out.length ? { left_out } : {}) };
}

/** One mode's working lineup, as readWorking gives it: { slate, mode, slots, dropped, saved_at, carried, replaced, unreadable }. */
export function modeWorking(slate, slateData, mode) {
  if (!PICK_MODES.includes(mode))
    throw new Error(`Working lineups are kept for Cash and GPP only, not ${String(mode).slice(0, 20)}.`);
  return { slate, mode, ...readWorking(slate, slateData)[mode] };
}

/** Sets one mode's working lineup and keeps the other mode's exactly as stored, in one read and one atomic write; a file holding an
 *  unreadable mode is copied aside and only that mode emptied, marked (mode-file.js, as savePicks). Returns { replaced: null | { copy, emptied, why } }. */
export function saveWorking(slate, mode, slots, base = undefined) {
  // base: the mode's saved_at as the page last saw it (mode-file.js saveModeFile; 11-13 audit, state 3)
  if (!PICK_MODES.includes(mode))
    throw new Error(`Working lineups are kept for Cash and GPP only, not ${String(mode).slice(0, 20)}.`);
  return {
    replaced: saveModeFile({
      file: workingFile(slate),
      rel: workingRel(slate),
      slate,
      mode,
      fields: { slots },
      parse: parseWorkingMode,
      empty: () => ({ slots: openSlots() }),
      base,
    }),
  };
}

// ---------- saved lineups: cache/lineups/<slate>.json, { slate, next_id, lineups: [{ id, mode, slots, names, saved_at, late, no?, built_on?, label?, label_at?, tag?, tag_at? }] } ----------
// `tag` is the short label put on many lineups at once (a chip on the card and a filter, Adam 12-23), "" when taken off; apart from `label`, the card's own name.
// `built_on` is the number the Cash build it came from was worked on ("projection" or "floor"); a lineup made by hand, a GPP one and one saved before 12-18 have none.
// `label` is the name he typed on its card ("" when he took it off again, absent when he never named it) and `label_at` when; kept with the lineup so it
// follows him to his other computer, whatever number the lineup has there (a merge may give it a new one, saved-merge.js).
// `slots` is the lineup slot for slot, as the page shows it, its DK file and its spots write it, and Late swap starts from it: nothing re-seats
// it after the save. `late` is { started, lock } (dk_ids) for a lineup saved from a Late Optimize run, null for any other; a lineup saved
// before 12-15 has no `late` at all: whether it came from a Late run is then unknown, never guessed here.
// The file's `removed` ({ a lineup's identity: when he deleted it }) is there only once he has deleted one, and only for lineups not saved again since: with it a merge with his other computer's
// file knows a deleted lineup from one never there (saved-merge.js).
export const MAX_SAVED = 1000; // per slate (shown lineups, copies in an older file not counted); room for two full builds of 500 (slots.js MAX_COUNT)
const LABEL_MAX = 40; // the name box's own limit (board/saved-panel.js NAME_MAX; a test holds the two to each other)
export { TAG_MAX }; // a label put on many lineups at once is a short chip on each card (Adam 12-23); its one copy is the page's label box limit
const MODES = ["Cash", "GPP"];
const lineupsFile = (slate) => path.join(dataRoot(), "cache", "lineups", `${slate}.json`);

/** The saved file as stored, or an empty one. An unreadable file throws (the request becomes a 500), never an empty list. */
function readLineupsFile(slate) {
  const file = lineupsFile(slate);
  if (!fs.existsSync(file)) return { lineups: [], next_id: 1, removed: {} };
  const saved = readJson(file);
  if (!saved || !Array.isArray(saved.lineups)) throw new Error(`cache/lineups/${slate}.json has no lineups list`);
  const top = Math.max(0, ...saved.lineups.map((l) => Number(l.id)).filter(Number.isInteger));
  return {
    lineups: saved.lineups,
    next_id: Math.max(Number.isInteger(saved.next_id) ? saved.next_id : 1, top + 1),
    removed: saved.removed && typeof saved.removed === "object" && !Array.isArray(saved.removed) ? saved.removed : {},
  };
}
/** Writes the saved file whole, a deletion on record left out once its lineup is saved again. */
function writeLineupsFile(slate, { next_id, lineups, removed }) {
  const here = new Set(lineups.filter((l) => Array.isArray(l.slots)).map(identity)),
    off = Object.entries(removed).filter(([k]) => !here.has(k));
  writeFileAtomic(
    lineupsFile(slate),
    `${JSON.stringify({ slate, next_id, lineups, ...(off.length ? { removed: Object.fromEntries(off) } : {}) }, null, 1)}\n`,
  );
}

/** A Late lineup's Started and Lock men checked against its slots: { value: { started, lock } } or { problem }. Each is a list of men of
 *  the lineup, nobody twice. null is a lineup that came from no Late run. */
function checkHeld(late, slots) {
  if (late === null) return { value: null };
  const no = (why) => ({ problem: `"late" ${why}.` });
  if (typeof late !== "object" || Array.isArray(late)) return no("must be an object of started and lock");
  const { started, lock } = late;
  if (!Array.isArray(started) || !Array.isArray(lock)) return no("must hold a started and a lock list");
  const all = [...started, ...lock];
  const off = all.find((id) => !slots.includes(id));
  if (off !== undefined) return no(`names ${String(off).slice(0, 40)}, who is not in the lineup`);
  if (new Set(all).size !== all.length) return no("names a man twice");
  return { value: { started: [...started], lock: [...lock] } };
}

/** A stored lineup with its `late` record checked: one that cannot be used is left off, with why in `late_dropped` (the card says so, G62),
 *  and the lineup then reads as one saved before the record was kept. */
function withHeld(l) {
  if (l.late === undefined) return l;
  const held = checkHeld(l.late, Array.isArray(l.slots) ? l.slots : []);
  if (!held.problem) return l;
  const { late: _bad, ...rest } = l;
  return { ...rest, late_dropped: held.problem };
}

/**
 * The saved lineups, each re-checked against the slate file as it is now: legal and reasons from the one validator, and
 * stale: true when a man is no longer in the slate's players (a stale lineup is never legal). Nothing is dropped.
 */
export function readLineups(slate, slateData) {
  const byId = new Map((slateData?.players ?? []).map((p) => [String(p.dk_id), p]));
  const { lineups } = readLineupsFile(slate);
  return {
    slate,
    // Each mode-and-men set shows once, even in a file that holds copies (older saves); the file itself is never rewritten for it.
    lineups: dedupeSaved(lineups).map((l) => {
      const ids = Array.isArray(l.slots) ? l.slots.map(String) : [];
      const gone = ids.filter((id) => !byId.has(id));
      const check = checkLineup(ids.map((id) => byId.get(id) ?? null));
      const reasons = gone.length
        ? [`No longer on this slate: ${gone.join(", ")}.`, ...check.reasons.filter((r) => !/empty slot/.test(r))]
        : check.reasons;
      const stale = gone.length > 0 || !Array.isArray(l.slots);
      return { ...withHeld(l), stale, legal: check.ok && !stale, reasons };
    }),
  };
}

/** One lineup { slots: [8 dk_ids], mode } checked by the one validator: { ok, slots, mode } or { ok: false, message, reasons }. */
function checkOne(body, slateData) {
  const bad = (message, reasons = []) => ({ ok: false, message, reasons });
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Body must be a JSON object.");
  if (!MODES.includes(body.mode)) return bad('"mode" must be "Cash" or "GPP".');
  const { slots } = body;
  if (!Array.isArray(slots) || slots.length !== SLOTS.length || slots.some((id) => typeof id !== "string")) {
    return bad(`"slots" must be a list of ${SLOTS.length} player ids in the order ${SLOTS.join(", ")}.`);
  }
  const byId = new Map((slateData.players ?? []).map((p) => [String(p.dk_id), p]));
  const unknown = slots.filter((id) => !byId.has(id));
  if (unknown.length)
    return bad(`Unknown player id: ${unknown.map((id) => id.slice(0, 40)).join(", ")}`, [
      `Not in this slate: ${unknown.map((id) => id.slice(0, 40)).join(", ")}.`,
    ]);
  const check = checkLineup(slots.map((id) => byId.get(id)));
  if (!check.ok) return bad(`This lineup is not legal: ${check.reasons.join(" ")}`, check.reasons);
  // Late swap's pins (a started man keeps his slot): each must be a man of this lineup, at the slot the lineup gives him.
  let pinned = null;
  if (body.pinned !== undefined && body.pinned !== null) {
    const pins = body.pinned;
    if (typeof pins !== "object" || Array.isArray(pins)) return bad('"pinned" must be an object of player id to slot.');
    for (const [id, slot] of Object.entries(pins)) {
      if (slots.indexOf(id) < 0 || SLOTS[slots.indexOf(id)] !== slot)
        return bad(`"pinned" must match the lineup: ${id.slice(0, 40)} is not at ${String(slot).slice(0, 10)}.`);
    }
    pinned = Object.keys(pins).length ? pins : null;
  }
  // A Late lineup's Started and Lock men (second walkthrough 12-15): kept with it, and each one pinned where the lineup has him even when the save names no pin.
  const held = checkHeld(body.late ?? null, slots);
  if (held.problem) return bad(held.problem);
  const heldIds = held.value ? [...held.value.started, ...held.value.lock] : [];
  if (heldIds.length)
    pinned = { ...pinned, ...Object.fromEntries(heldIds.map((id) => [id, SLOTS[slots.indexOf(id)]])) };
  // The NO line of the build it came from (lineup/no-list.js, Adam 11-19): kept with the saved lineup, so it stays after the NO is cleared.
  if (!noNamesOk(body.no)) return bad(NO_NAMES_RULE);
  const no = noOf(body.no); // each name cut to 60 characters, so a long name never refuses the save
  const on = body.built_on ?? null;
  if (on !== null && !(body.mode === "Cash" && BUILD_ON.includes(on)))
    return bad(`"built_on" must be one of ${BUILD_ON.join(", ")}, on a Cash lineup.`);
  return {
    ok: true,
    slots,
    mode: body.mode,
    pinned,
    late: held.value,
    ...(no ? { no } : {}),
    ...(on ? { built_on: on } : {}),
  };
}
/** What a lineup keeps of the build it came from, when it came from one: its NO line, and the number a Cash build was worked on. */
const fromBuild = (it) => ({ ...(it.no ? { no: it.no } : {}), ...(it.built_on ? { built_on: it.built_on } : {}) });
/** A checked lineup as an item to save: slots, mode, pins, a Late lineup's Started and Lock men (else null), and fromBuild. */
const itemOf = (c) => ({ slots: c.slots, mode: c.mode, pinned: c.pinned, late: c.late, ...fromBuild(c) });

export const MAX_BATCH = 150; // lineups in one Save all call: a DraftKings contest's most entries

/**
 * Checks a lineups body. { remove: id } → { ok, remove }. { names: { id: text }, first? } → { ok, names, first } (nameLineups). { slots: [8 dk_ids], mode } or { batch: [{ slots, mode }, ...] } (Save
 * all) → { ok, items: [{ slots, mode }] } when every lineup is legal under the one validator (checkLineup); otherwise
 * { ok: false, message, reasons }. A batch is all or nothing: one bad lineup refuses it.
 */
export function checkLineupBody(body, slateData) {
  const bad = (message, reasons = []) => ({ ok: false, message, reasons });
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Body must be a JSON object.");
  if ("remove" in body) {
    if (typeof body.remove !== "string" || !body.remove || body.remove.length > 40)
      return bad('"remove" must be a saved lineup id.');
    return { ok: true, remove: body.remove };
  }
  // Many at once (Adam 12-23): { removeMany: [ids] } deletes, { top: [ids] } moves to the top of the list, { tag: { ids, text } } labels ("" takes the label off).
  const idList = (v, what) => {
    if (!Array.isArray(v) || !v.length || v.length > MAX_SAVED)
      return { problem: `"${what}" must be a list of 1 to ${MAX_SAVED} saved lineup ids.` };
    if (v.some((id) => typeof id !== "string" || !id || id.length > 40))
      return { problem: `"${what}" must hold saved lineup ids only.` };
    return { ids: [...new Set(v)] };
  };
  if ("removeMany" in body) {
    const r = idList(body.removeMany, "removeMany");
    return r.problem ? bad(r.problem) : { ok: true, removeMany: r.ids };
  }
  if ("top" in body) {
    const r = idList(body.top, "top");
    return r.problem ? bad(r.problem) : { ok: true, top: r.ids };
  }
  if ("tag" in body) {
    const t = body.tag;
    if (!t || typeof t !== "object" || Array.isArray(t)) return bad('"tag" must be { ids, text }.');
    const r = idList(t.ids, "tag.ids");
    if (r.problem) return bad(r.problem);
    if (typeof t.text !== "string") return bad("The label must be text.");
    const text = t.text.trim();
    if (text.length > TAG_MAX) return bad(`A label is at most ${TAG_MAX} characters.`);
    if (/[\u0000-\u001f\u007f]/.test(text)) return bad("A label cannot hold control characters.");
    return { ok: true, tag: { ids: r.ids, text } };
  }
  if ("names" in body) {
    const { names } = body;
    if (
      !names ||
      typeof names !== "object" ||
      Array.isArray(names) ||
      !Object.keys(names).length ||
      Object.keys(names).length > MAX_SAVED
    )
      return bad('"names" must give at least one saved lineup id its name.');
    const off = Object.entries(names).find(
      ([id, n]) => id.length > 40 || typeof n !== "string" || n.trim().length > LABEL_MAX,
    );
    if (off) return bad(`The name of lineup ${off[0].slice(0, 40)} must be text of at most ${LABEL_MAX} characters.`);
    return {
      ok: true,
      names: Object.fromEntries(Object.entries(names).map(([id, n]) => [id, n.trim()])),
      first: body.first === true,
    };
  }
  if ("batch" in body) {
    if (!Array.isArray(body.batch) || !body.batch.length || body.batch.length > MAX_BATCH)
      return bad(`"batch" must be a list of 1 to ${MAX_BATCH} lineups.`);
    const items = [];
    for (const [i, one] of body.batch.entries()) {
      const c = checkOne(one, slateData);
      if (!c.ok) return { ...c, message: `Lineup ${i + 1}: ${c.message}` };
      items.push(itemOf(c));
    }
    return { ok: true, items };
  }
  const c = checkOne(body, slateData);
  return c.ok ? { ok: true, items: [itemOf(c)] } : c;
}

/** A saved lineup's identity: its mode and its set of men, whatever the slot order (Adam, 2026-11-09: never saved twice). */
const identity = (l) => `${l.mode}#${setKey(Array.isArray(l.slots) ? l.slots : [])}`;

/** The list with each identity once, the first saved kept, order kept. A lineup with no slots list is never merged. Pure; the file on disk is not touched. */
export function dedupeSaved(lineups) {
  const seen = new Set();
  return lineups.filter((l) => {
    if (!Array.isArray(l.slots)) return true;
    const k = identity(l);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The 8 men in late-swap order (later tips in the more flexible slots), the order every built lineup is made in; as given when a tip is unreadable.
 *  `pinned` (dk_id -> slot) keeps a started man in the slot he holds; only the others are re-seated around him. */
function seated(slate, slots, byPlayer, pinned = null) {
  const a = arrangeForLateSwap(
    slots.map((id) => byPlayer.get(id)),
    { refMs: slateRefMs(slate) ?? Date.now(), pinned },
  );
  return a.arranged ? a.slots.map((p) => String(p.dk_id)) : slots;
}

/**
 * Saves checked lineups [{ slots, mode }] in one read-and-write with nothing awaited in between, so two overlapping saves cannot
 * both land: a lineup whose mode and men equal one already saved (or earlier in this call) is never stored twice (Adam 11-09). Each saved one is
 * stored in late-swap order. A Late lineup (it.late) whose men are already saved brings its own slots and record to that copy (lateOnCopy, 12-15):
 * any other repeat is skipped. asIs: the slots are kept as given (an entry's lineup, entries-places.js); nameOf(id): the name of a man off the slate. `spots`: Map of saved id -> the spots holding it (spots.js spotsHolding); null when they are not known, and no
 * saved copy's slots are then changed. Answers { lineups: the list as readLineups gives it, saved, already, updated: [id], recorded: [id],
 * kept: [{ id, spots }] }, each item counted in one of them; { over: true, room } when the new ones would take the slate past MAX_SAVED
 * (nothing is written), room being how many more would fit.
 */
export function addLineups(slate, items, slateData, { spots = null } = {}) {
  const file = readLineupsFile(slate);
  const byPlayer = new Map((slateData?.players ?? []).map((p) => [String(p.dk_id), p]));
  const now = new Date().toISOString(),
    lineups = [...file.lineups],
    at = new Map(), // identity -> its place in `lineups`, the first saved one (the one the Saved list shows)
    fresh = new Set(),
    done = { saved: 0, already: 0, updated: [], recorded: [], kept: [] };
  lineups.forEach((l, i) => {
    if (!at.has(identity(l))) at.set(identity(l), i);
  });
  for (const it of items) {
    const i = at.get(identity(it));
    if (i !== undefined && !it.late) {
      done.already += 1;
      continue;
    }
    const slots = it.asIs ? [...it.slots] : seated(slate, it.slots, byPlayer, it.pinned ?? null);
    // The men's names are kept with the lineup: a man who is Out leaves the slate's players, and his name is all that is left to say who he was.
    const names = slots.map((id) => byPlayer.get(id)?.name ?? it.nameOf?.(id) ?? null);
    if (i === undefined) {
      const id = String(file.next_id + done.saved);
      at.set(identity(it), lineups.length);
      fresh.add(id);
      const saved_at = laterThan(now, file.removed[identity(it)]); // after its own deletion, whichever computer's clock that was made by
      lineups.push({ id, mode: it.mode, slots, names, saved_at, late: it.late ?? null, ...fromBuild(it) });
      done.saved += 1;
      continue;
    }
    const copy = lineups[i],
      holders = fresh.has(String(copy.id)) ? [] : spots && (spots.get(String(copy.id)) ?? []);
    const { what, lineup } = lateOnCopy(
      copy,
      { slots, names, saved_at: now, late: it.late, ...fromBuild(it) },
      holders,
    );
    lineups[i] = lineup;
    if (what === "already") done.already += 1;
    else if (what === "kept") done.kept.push({ id: String(copy.id), spots: holders });
    else done[what].push(String(copy.id));
  }
  // The cap counts what the Saved list shows: hidden copies in an older file take no room.
  const room = Math.max(0, MAX_SAVED - dedupeSaved(file.lineups).length);
  if (done.saved > room) return { over: true, room };
  if (done.saved || done.updated.length || done.recorded.length)
    writeLineupsFile(slate, { ...file, next_id: file.next_id + done.saved, lineups });
  return { ...readLineups(slate, slateData), ...done };
}

const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * A Late lineup saved on a copy already saved with the same men (12-15, money: the copy's old slots could put a started man in the wrong slot
 * of a file). next: { slots, names, saved_at, late, no?, built_on? } as a new save would store them. Returns { what, lineup }: "already" (same slots, same record: nothing changes), "recorded" (same slots: the Started and Lock men are
 * added), "updated" (the slots, the names, the record and the time are the new ones), or "kept": the copy sits on a spot (holders: the spots' names,
 * null when they could not be read) in other slots, so it stays exactly as it is and the page says so. Pure.
 */
function lateOnCopy(copy, next, holders) {
  const { slots, late } = next;
  if (sameList(copy.slots, slots)) {
    const men = (r) => r && [[...r.started].sort(), [...r.lock].sort()];
    const had = copy.late === undefined || checkHeld(copy.late, slots).problem ? null : copy.late;
    return sameList(men(had), men(late))
      ? { what: "already", lineup: copy }
      : { what: "recorded", lineup: { ...copy, late } };
  }
  if (!holders || holders.length) return { what: "kept", lineup: copy };
  const { no: _was, built_on: _on, ...rest } = copy; // the NO line and the number it was built on are the run's own, as for a new save
  return { what: "updated", lineup: { ...rest, ...next } };
}

/** Hidden id -> shown id for each older-file copy the Saved list hides (same mode, same men as the first saved). Read only; the file is not touched. */
export function hiddenIdAliases(slate) {
  const first = new Map(),
    out = new Map();
  for (const l of readLineupsFile(slate).lineups) {
    if (!Array.isArray(l.slots)) continue;
    const k = identity(l);
    if (!first.has(k)) first.set(k, String(l.id));
    else out.set(String(l.id), first.get(k));
  }
  return out;
}

/** The ids a delete of lineup `id` takes: itself and any older-file copies of it hidden by the Saved list (same mode, same men); [] when no lineup has that id. */
export function idsRemovedWith(slate, id) {
  const { lineups } = readLineupsFile(slate);
  const target = lineups.find((l) => String(l.id) === id);
  if (!target) return [];
  return lineups
    .filter(
      (l) =>
        String(l.id) === id ||
        (Array.isArray(target.slots) && Array.isArray(l.slots) && identity(l) === identity(target)),
    )
    .map((l) => String(l.id));
}

/**
 * Gives saved lineups the names he typed ({ id: text }, "" takes one off) and answers the list as readLineups gives it, or null when none of the ids is saved. first: the names a browser held from
 * before the app kept them, taken only by a lineup never named here. Nothing is written when nothing changes.
 */
export function nameLineups(slate, names, slateData, { first = false } = {}) {
  const file = readLineupsFile(slate),
    at = new Date().toISOString();
  let known = false,
    moved = false;
  const lineups = file.lineups.map((l) => {
    const id = String(l.id);
    if (!Object.hasOwn(names, id)) return l;
    known = true;
    if (first ? l.label !== undefined : (l.label ?? "") === names[id]) return l;
    moved = true;
    return { ...l, label: names[id], label_at: at };
  });
  if (!known) return null;
  if (moved) writeLineupsFile(slate, { ...file, lineups });
  return readLineups(slate, slateData);
}

/** Removes one saved lineup by id, with its hidden copies (idsRemovedWith), so a copy never surfaces in its place; null when no lineup has that id. */
export function removeLineup(slate, id, slateData) {
  const out = removeLineups(slate, [id], slateData);
  if (!out) return null;
  const { removed: _n, missing: _m, ...list } = out;
  return list;
}

/** The ids a delete of every lineup in `ids` takes: each one and its hidden copies (idsRemovedWith), each once. */
export function idsRemovedWithAll(slate, ids) {
  return [...new Set(ids.flatMap((id) => idsRemovedWith(slate, String(id))))];
}

/**
 * Removes many saved lineups by id in one read and one atomic write, each with its hidden copies. Answers the list as readLineups gives it plus
 * { removed: how many shown lineups went, missing: [the ids no saved lineup has] }, so the page can say what was already gone (G62); null when
 * none of the ids is saved (nothing is written).
 */
export function removeLineups(slate, ids, slateData) {
  const file = readLineupsFile(slate);
  const known = new Set(file.lineups.map((l) => String(l.id)));
  const want = [...new Set(ids.map(String))];
  const missing = want.filter((id) => !known.has(id)),
    found = want.filter((id) => known.has(id));
  if (!found.length) return null;
  const gone = new Set(idsRemovedWithAll(slate, found));
  const lineups = file.lineups.filter((l) => !gone.has(String(l.id))),
    now = new Date().toISOString(),
    removed = { ...file.removed };
  // later than anything on the lineup itself, so a clock that is behind the other computer's never makes the deletion the older of the two
  for (const l of file.lineups)
    if (gone.has(String(l.id)) && Array.isArray(l.slots))
      removed[identity(l)] = [l.saved_at, l.label_at, l.tag_at].reduce(laterThan, removed[identity(l)] ?? now);
  writeLineupsFile(slate, { ...file, lineups, removed });
  return { ...readLineups(slate, slateData), removed: found.length, missing };
}

/**
 * Gives every lineup in `ids` the short label `text` (Adam 12-23: labels put on many lineups at once; "" takes it off, kept as "" with its time so a
 * merge with his other computer knows it was taken off, as a name is). The label is kept with the lineup (`tag`, `tag_at`). Answers the list as
 * readLineups gives it plus { tagged: how many changed, missing: [ids no saved lineup has] }; null when none of the ids is saved. Nothing is
 * written when nothing changes.
 */
export function tagLineups(slate, ids, text, slateData) {
  const file = readLineupsFile(slate),
    at = new Date().toISOString(),
    want = new Set(ids.map(String)),
    seen = new Set();
  let tagged = 0;
  const lineups = file.lineups.map((l) => {
    const id = String(l.id);
    if (!want.has(id)) return l;
    seen.add(id);
    if ((l.tag ?? "") === text) return l;
    tagged += 1;
    return { ...l, tag: text, tag_at: at };
  });
  if (!seen.size) return null;
  if (tagged) writeLineupsFile(slate, { ...file, lineups });
  return { ...readLineups(slate, slateData), tagged, missing: [...want].filter((id) => !seen.has(id)) };
}

/**
 * Moves the lineups in `ids` to the top of the Saved list (Adam 12-23), in the order they are listed now. The Saved list shows the file newest last
 * first, so they go to the end of the file, keeping their order among themselves; each one's hidden copies go with it, so the copy the list shows
 * stays the same one (dedupeSaved keeps the first in the file). Answers the list plus { moved, missing }; null when none of the ids is saved.
 */
export function moveToTop(slate, ids, slateData) {
  const file = readLineupsFile(slate);
  const known = new Set(file.lineups.map((l) => String(l.id)));
  const want = [...new Set(ids.map(String))];
  const found = want.filter((id) => known.has(id));
  if (!found.length) return null;
  const going = new Set(idsRemovedWithAll(slate, found));
  const lineups = [
    ...file.lineups.filter((l) => !going.has(String(l.id))),
    ...file.lineups.filter((l) => going.has(String(l.id))),
  ];
  const same = lineups.every((l, i) => l === file.lineups[i]);
  if (!same) writeLineupsFile(slate, { ...file, lineups });
  return { ...readLineups(slate, slateData), moved: found.length, missing: want.filter((id) => !known.has(id)) };
}
