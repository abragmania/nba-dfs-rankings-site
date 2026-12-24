// Adam's per-slate overrides (Adam, 5:20 PM ET 2026-10-29: "bring all the functionality from that over"): per DraftKings id
// a bump in steps, a typed projection, a typed projected ownership, a star. Ported from NFLDFSRankings
// server/overrides/store.js and server/overrides/merge.js at 7e49266 (that project's rules D28 and D72), adapted to this
// app: one file per slate, data/slates/<slate>/overrides.json, written atomically; it never modifies slate.json. Ceiling is
// left out throughout: a bump never moves the ceiling.
// Effective figures (the board, the optimizer and the DK file all read these): the projection is the figure to scale (the
// typed projection when one is set, else the base) x (1 + 5% x steps). Adam, 5:41 PM ET 2026-10-29: "if there's a typed
// number, thumbs up and down increase or decrease the typed number"; as in the NFL app's merge.js, the bump stays stored
// as steps on top of the typed number (so a press can be reversed), and typing a new number keeps the existing bump.
// Value is recomputed from the effective projection (per $1,000, two decimals, as the slate's own value is); projected
// ownership is the typed one when set. A bump is refused for a man with no number to scale (no typed number, no base).
// "Reset all overrides" clears typed numbers and bumps, never stars (NFL D72); a row's reset does the same for one man.
// `min` holds the minutes a console Apply set, so the board's Min and Chg show the applied scenario. Only an Apply writes it: the overrides
// route refuses it. Display only: the projection reaches the optimizer and the DK file through `proj`, and no build reads minutes.
// `auto` lists, per section (proj, min), the men whose stored number a send wrote from news or the engine, not from his hand (Adam 11-12: only his
// own numbers wear the marker and the reset). Absent means his; the figures are the same either way. A number he types (the overrides route) is his.
import fs from "../../site/shim/fs.js";
import path from "../../site/shim/path.js";
import { dataDir } from "../../site/shim/log.js";
import { writeFileAtomic } from "../../site/shim/atomic.js";
import { BadInputError } from "../lib/bad-input.js";
import { keepSlatePrelock } from "./prelock-copy.js";
import { BUMP_STEP_PCT, BUMP_MAX_STEPS, PROJ_MAX, OWN_MAX } from "../../override-limits.js";
import { isNum, isPlain, round2, projAside, outFor } from "../../figures.js";
import { MARK_MODES, badModes, readModes, modesFile, copyModes, marksOf, marksOrNone, marksHolder } from "./mode-marks.js";

// Thumbs (bump) and stars are kept per mode, the rest shared (Adam 1:24 PM 11-20; mode-marks.js holds the shape, the carry-over and the
// unreadable-mode rule): the top-level bump and stars are GPP's, `modes.Cash` Cash's own. Every reader of a bump or a star names its mode:
// mergeOverrides and hisNumbers default to GPP, the mode a reader that cannot know one (the console, news, the nightly checks) works on; a
// change (applyChanges, the resets) takes the mode it was made in.
export { BUMP_STEP_PCT, BUMP_MAX_STEPS, PROJ_MAX, OWN_MAX, MARK_MODES };
const SECTIONS = ["proj", "own", "bump", "stars"];
// Typed per-player notes were retired (Adam, 2026-11-09). A file's `notes` key is kept on disk exactly as found through every
// read, save and reset, but is never checked, shown, sent to the page or accepted from it.
/** A man's applied minutes are 0 to a team's whole 240; his own ceiling is the console's to hold. */
const MINUTES_MAX = 240;

// `min_ref` (Adam 5:19 PM 12-23, the Update chip): beside a minutes number he typed, what the model said when he typed it: { typed, model, at, outs: his teammates Out then }. Additive: a number saved
// before this has none, so what the model said is not known and he is never listed. Only a send of a number he typed writes it (console-apply.js pinnedMin).
const teamOuts = (players, team) => (players ?? []).filter((q) => q.team === team && outFor(q, { engine: true })).map((q) => q.name);
const goodRef = (r) => isPlain(r) && isNum(r.typed) && isNum(r.model) && typeof r.at === "string" && Array.isArray(r.outs) && r.outs.every((n) => typeof n === "string");
const refPart = (ref) => (ref && Object.keys(ref).length ? { min_ref: { ...ref } } : {});

/** What changed on his team since he typed, in words for the chip's hover. Pure. */
function newsSince(ref, players, team) {
  const now = teamOuts(players, team);
  const ruled = now.filter((n) => !ref.outs.includes(n)), back = ref.outs.filter((n) => !now.includes(n));
  return [...(ruled.length ? [`${ruled.join(", ")} ruled out`] : []), ...(back.length ? [`${back.join(", ")} back in`] : [])].join(" and ");
}

/** An overrides error: code OVERRIDES_UNREADABLE (the file), OVERRIDES_INVALID (a value) or BUMP_NO_PROJECTION (a bump with nothing to scale). */
export class OverridesError extends BadInputError { // a bad-input error (lib/bad-input.js): a read's catch takes it, a code fault passes through
  constructor(code, message) {
    super(message, { code });
  }
}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const AUTO_SECTIONS = ["proj", "min"]; // proj, min: figures a send wrote from news or the engine. pin: projections a send wrote from his console marks (not typed on the board, so a board reset leaves them)
const AUTO_LISTS = [...AUTO_SECTIONS, "pin"];
const EMPTY_AUTO = () => ({ proj: [], min: [], pin: [] });
// A slate with no file yet is flag-aware from its first write (auto present, empty), so every number a send writes is told from a typed one; only a file already on disk without the key stays a pre-flag file.
const EMPTY = () => ({ proj: {}, own: {}, bump: {}, min: {}, auto: EMPTY_AUTO(), stars: [], notes: {}, updated_at: null });
export const PROJ_TOL = 0.05; // DK points: the engine rounds minutes x rate to hundredths and the rate to four places
export const MIN_TOL = 0.05; // minutes: stored minutes are kept to thousandths, shown ones to hundredths
/** `{ auto }` for a record that has any flag or is flag-aware (`aware`: its source already had the key), else `{}`. A file with no `auto` key is a pre-flag file, which a send may re-mark freely; once the key is written, even empty, it stays. */
const autoPart = (auto, rec, aware = auto !== undefined) => { const a = cleanAuto(auto, rec); return aware || a.proj.length || a.min.length || a.pin.length ? { auto: a } : {}; };
/** The auto lists of a record: both sections always, ids only for a number the record holds (a flag never outlives its number). */
function cleanAuto(auto, rec) {
  const out = EMPTY_AUTO();
  for (const list of AUTO_LISTS) out[list] = [...new Set((auto?.[list] ?? []).filter((id) => has(rec[list === "pin" ? "proj" : list] ?? {}, id)))];
  return out;
}

export const overridesFile = (slate) => path.join(dataDir(), "slates", slate, "overrides.json");

/** A value check shared by the file read and a change: null when `v` is good for `section`, else the reason. */
function badValue(section, v) {
  if (section === "proj") return isNum(v) && v >= 0 && v <= PROJ_MAX ? null : `must be a number from 0 to ${PROJ_MAX}`;
  if (section === "own") return isNum(v) && v >= 0 && v <= OWN_MAX ? null : `must be a percentage from 0 to ${OWN_MAX}`;
  if (section === "bump") return Number.isInteger(v) && v !== 0 && Math.abs(v) <= BUMP_MAX_STEPS ? null : `must be a whole number of steps from -${BUMP_MAX_STEPS} to ${BUMP_MAX_STEPS}, never 0`;
  if (section === "min") return isNum(v) && v >= 0 && v <= MINUTES_MAX ? null : `must be a number from 0 to ${MINUTES_MAX}`;
  return null;
}

/** Throws OVERRIDES_INVALID (naming the field) unless `obj` is a well-formed overrides record. */
export function validateOverrides(obj) {
  const invalid = (msg) => { throw new OverridesError("OVERRIDES_INVALID", msg); };
  if (!isPlain(obj)) invalid("The overrides must be an object.");
  for (const section of ["proj", "own", "bump", "min"]) {
    const sec = obj[section] ?? {};
    if (!isPlain(sec)) invalid(`"${section}" must be an object keyed by DraftKings id.`);
    for (const [id, v] of Object.entries(sec)) {
      const why = badValue(section, v);
      if (why) invalid(`The ${section} value for ${id.slice(0, 40)} ${why}.`);
    }
  }
  if (!isPlain(obj.min_ref ?? {}) || !Object.values(obj.min_ref ?? {}).every(goodRef)) invalid('"min_ref" must hold the typed and model minutes, the time and the Outs of each man.');
  if (!isPlain(obj.notes ?? {})) invalid('"notes" must be an object.');
  if (!isPlain(obj.auto ?? {})) invalid('"auto" must be an object.');
  const extra = Object.keys(obj.auto ?? {}).filter((k) => !AUTO_LISTS.includes(k));
  if (extra.length) invalid(`"auto" has an unknown section: ${extra[0].slice(0, 20)}.`);
  for (const sec of AUTO_LISTS) {
    const list = obj.auto?.[sec] ?? [];
    if (!Array.isArray(list) || list.some((id) => typeof id !== "string" || id === "")) invalid(`"auto.${sec}" must be a list of DraftKings ids.`);
  }
  const stars = obj.stars ?? [];
  if (!Array.isArray(stars) || stars.some((id) => typeof id !== "string" || id === "")) invalid('"stars" must be a list of DraftKings ids.');
  if (new Set(stars).size !== stars.length) invalid('"stars" repeats an id.');
  const modesWhy = badModes(obj.modes); // each mode's own entry is judged apart (mode-marks.js readModes / modesFile): only a `modes` that is not a Cash and GPP map fails the whole record
  if (modesWhy) invalid(`${modesWhy}.`);
  // A typed projection and a bump for one man is well formed: the bump scales the typed number (Adam, 2026-10-29 5:41 PM ET).
}

/** The record as the page may see it and as the public site seeds its file: everything but the retired `notes` kept on disk, each mode's thumbs and stars as stored. */
export const publicOverrides = ({ notes, ...rest }) => (rest.modes ? { ...rest, modes: modesFile(rest.modes) } : rest);

/**
 * The slate's overrides, always the full shape. No file (or an empty one) is the empty shape; a file that cannot be read,
 * is not JSON, or fails the write's own check throws OVERRIDES_UNREADABLE, never partial or empty data (it fails closed).
 */
export function readOverrides(slate) {
  const file = overridesFile(slate);
  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return EMPTY();
    throw new OverridesError("OVERRIDES_UNREADABLE", `This slate's overrides file could not be read (${e?.message ?? e}).`);
  }
  if (raw.trim() === "") return EMPTY();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new OverridesError("OVERRIDES_UNREADABLE", `This slate's overrides file is not valid JSON (${e.message}).`);
  }
  try {
    validateOverrides(parsed);
  } catch (e) {
    throw new OverridesError("OVERRIDES_UNREADABLE", `This slate's overrides file is not well formed: ${e.message}`);
  }
  return {
    proj: { ...(parsed.proj ?? {}) }, own: { ...(parsed.own ?? {}) }, bump: { ...(parsed.bump ?? {}) }, min: { ...(parsed.min ?? {}) }, ...autoPart(parsed.auto, parsed), ...refPart(parsed.min_ref),
    stars: [...(parsed.stars ?? [])], ...(parsed.modes !== undefined ? { modes: readModes(parsed.modes) } : {}), notes: { ...(parsed.notes ?? {}) }, updated_at: parsed.updated_at ?? null,
  };
}

/**
 * Writes the slate's overrides atomically, stamping updated_at; throws OVERRIDES_INVALID on a bad record. Returns the record. `his`: the time of his own click (ISO), which sets his_at; every other write (the
 * server's resend and news apply) carries the his_at on disk unchanged, so only his clicks move it. The stamp is what the sync judges two computers' copies by (pullnow/resolve.js).
 */
export function writeOverrides(slate, obj, { his = null } = {}) {
  validateOverrides(obj);
  let onDisk;
  try { onDisk = JSON.parse(fs.readFileSync(overridesFile(slate), "utf8"))?.his_at; } catch { onDisk = undefined; }
  const hisAt = his ?? obj.his_at ?? onDisk;
  const modes = modesFile(obj.modes); // a readable mode checked again, an unreadable one written back exactly as it was stored (mode-marks.js)
  const record = {
    slate, proj: { ...(obj.proj ?? {}) }, own: { ...(obj.own ?? {}) }, bump: { ...(obj.bump ?? {}) }, min: { ...(obj.min ?? {}) }, ...autoPart(obj.auto, obj), ...refPart(obj.min_ref),
    stars: [...(obj.stars ?? [])], ...(Object.keys(modes).length ? { modes } : {}), notes: { ...(obj.notes ?? {}) }, ...(hisAt ? { his_at: hisAt } : {}), updated_at: new Date().toISOString(),
  };
  keepSlatePrelock(slate, "overrides.json"); // the overrides as they stood at lock, for the back-tests (R5, Adam 11-18)
  writeFileAtomic(overridesFile(slate), JSON.stringify(record, null, 1) + "\n");
  return record.modes ? { ...record, modes: readModes(record.modes) } : record; // as readOverrides gives it
}

/**
 * Checks a POST body at the boundary against the slate's players. One of three shapes:
 *   { resetAll: true } -> { ok, kind: "resetAll" }; { reset: dk_id } -> { ok, kind: "reset", id };
 *   { proj?, own?, bump?, stars? } -> { ok, kind: "changes", changes }, each section keyed by a DraftKings id on the
 *   slate: proj and own a number or null (null removes), bump a whole number of steps -10..10 (0 or null removes),
 *   stars true or false.
 * Each shape may carry mode ("Cash" or "GPP", answered as `mode`, left out when absent): the mode the page was on, whose thumbs and stars a bump, a
 * star or a reset changes (Adam 1:24 PM 11-20; the route refuses one of those without it, needsMode). Typed numbers are shared and need none.
 * Anything else is { ok: false, message }.
 */
export function checkChanges(body, slateData) {
  const bad = (message) => ({ ok: false, message });
  if (!isPlain(body)) return bad("Body must be a JSON object.");
  const known = new Set((slateData?.players ?? []).map((p) => String(p.dk_id)));
  if ("mode" in body && !MARK_MODES.includes(body.mode)) return bad('"mode" must be "Cash" or "GPP".');
  const mode = body.mode ? { mode: body.mode } : {}, keys = Object.keys(body).filter((k) => k !== "mode");
  if ("resetAll" in body || "reset" in body) {
    if (keys.length !== 1) return bad("A reset is sent on its own.");
    if ("resetAll" in body) return body.resetAll === true ? { ok: true, kind: "resetAll", ...mode } : bad('"resetAll" must be true.');
    if (typeof body.reset !== "string" || !known.has(body.reset)) return bad(`"reset" must be a DraftKings id on this slate.`);
    return { ok: true, kind: "reset", id: body.reset, ...mode };
  }
  const unknown = keys.filter((k) => !SECTIONS.includes(k));
  if (unknown.length) return bad(`Unknown override field: ${unknown.map((k) => k.slice(0, 20)).join(", ")}.`);
  const changes = {};
  let count = 0;
  for (const section of SECTIONS) {
    if (!(section in body)) continue;
    const sec = body[section];
    if (!isPlain(sec)) return bad(`"${section}" must be an object keyed by DraftKings id.`);
    changes[section] = {};
    for (const [id, raw] of Object.entries(sec)) {
      if (!known.has(id)) return bad(`Player id ${id.slice(0, 40)} is not on this slate, so nothing was saved.`);
      let v = raw;
      if (section === "stars") {
        if (typeof v !== "boolean") return bad(`The star for ${id.slice(0, 40)} must be true or false.`);
      } else if (section === "bump" && v === 0) v = null;
      if (section !== "stars" && v !== null) {
        const why = badValue(section, v);
        if (why) return bad(`The ${section === "proj" ? "projection" : section === "own" ? "ownership" : "bump"} for ${id.slice(0, 40)} ${why}.`);
        // Typed numbers are kept to hundredths, the slate's own precision (review round 2).
        if (section === "proj" || section === "own") v = round2(v);
      }
      changes[section][id] = v;
      count++;
    }
  }
  if (!count) return bad("The change names no player.");
  return { ok: true, kind: "changes", changes, ...mode };
}

/** Whether a checked change touches a mode's thumbs or stars (a bump, a star, a reset): the route then needs its mode, and replaces an unreadable one first. */
export const touchesMarks = (checked) => checked.kind !== "changes" || "bump" in checked.changes || "stars" in checked.changes;
/** The route's refusal for such a change without a mode (a page from before the split). */
export const NEEDS_MODE = 'Thumbs, stars and resets are kept per mode, so the change must say "mode" ("Cash" or "GPP"). Reload the page if it is older than that.';

/** Where a thumb or star change of `mode` is made in the fresh record `next` (mode-marks.js marksHolder: the record for GPP, Cash's own entry for Cash;
 *  throws OVERRIDES_UNREADABLE while Cash's cannot be read), or, with no mode, the top level of a record from before the split (the tests' and tools' records). */
function marksTarget(next, mode) {
  if (mode != null) return marksHolder(next, mode);
  if (Object.keys(next.modes ?? {}).length) throw new OverridesError("OVERRIDES_INVALID", "A thumb or star change must name its mode (Cash or GPP): they are kept per mode.");
  return next;
}

/** A man's bump taken off in every mode (GPP's top-level set and a readable Cash entry): with no number left to scale he has nothing in any mode. In place on a fresh record. */
function dropBumpEverywhere(next, id) {
  delete next.bump[id];
  for (const [m, e] of Object.entries(next.modes ?? {})) if (!e?.unreadable && has(e.bump ?? {}, id)) { const bump = { ...e.bump }; delete bump[id]; next.modes[m] = { ...e, bump }; }
}

/**
 * Pure: `current` with checked `changes` applied, as a new record. As the NFL app's applyOverrideChanges does, a typed
 * projection never touches the man's bump: typing a new number keeps the steps, which then scale the new number. A bump
 * sent for a man with no number to scale (no typed projection after this change, and a base in `players` that is not a
 * number) throws BUMP_NO_PROJECTION. `players`: the slate's players (dk_id, projection). `mode`: the mode whose thumbs and stars a bump or a
 * star changes (marksTarget; the other mode's stay as they are); typed numbers, ownership and minutes are shared and need none.
 */
export function applyChanges(current, changes, players = [], mode = null) {
  const next = { proj: { ...current.proj }, own: { ...current.own }, bump: { ...current.bump }, min: { ...current.min }, stars: [...current.stars], ...(current.modes ? { modes: copyModes(current.modes) } : {}), notes: { ...current.notes }, updated_at: current.updated_at };
  const held = cleanAuto(current.auto, current), auto = { proj: new Set(held.proj), min: new Set(held.min), pin: new Set(held.pin) };
  const baseOf = new Map((players ?? []).map((p) => [String(p.dk_id), p.projection]));
  for (const [id, v] of Object.entries(changes.proj ?? {})) {
    auto.proj.delete(id); auto.pin.delete(id); // a number set here is typed on the board, his, unless changes.auto says a send wrote it
    if (v !== null) { next.proj[id] = v; continue; }
    delete next.proj[id];
    // With the typed number gone, a man whose base is not a number has nothing left for his steps to scale: they go too
    // (review round 2), so no bump is ever stored on nothing.
    if (baseOf.has(id) && !isNum(baseOf.get(id))) dropBumpEverywhere(next, id);
  }
  for (const [id, v] of Object.entries(changes.own ?? {})) {
    if (v === null) delete next.own[id];
    else next.own[id] = v;
  }
  for (const [id, v] of Object.entries(changes.min ?? {})) {
    auto.min.delete(id);
    if (v === null) delete next.min[id];
    else next.min[id] = v;
  }
  const marks = changes.bump || changes.stars ? marksTarget(next, mode) : null; // the mode's own thumbs and stars (or a pre-split record's top level)
  for (const [id, v] of Object.entries(changes.bump ?? {})) {
    if (v === null) { delete marks.bump[id]; continue; }
    if (!has(next.proj, id) && !isNum(baseOf.get(id))) throw new OverridesError("BUMP_NO_PROJECTION", `Player ${id.slice(0, 40)} has no projection to raise or lower; type one first.`);
    marks.bump[id] = v;
  }
  for (const [id, v] of Object.entries(changes.stars ?? {})) {
    const on = marks.stars.includes(id);
    if (v && !on) marks.stars.push(id);
    else if (!v && on) marks.stars = marks.stars.filter((s) => s !== id);
  }
  // changes.auto { proj|min: { id: true (news or engine) | false (his console marks) } } re-marks men holding a number, after the numbers, so a number left as it was is marked too.
  // A projection the console wrote for his marks is also listed in `pin`: it is his, but not typed on the board, so a board reset leaves it.
  for (const sec of AUTO_SECTIONS) {
    for (const [id, on] of Object.entries(changes.auto?.[sec] ?? {})) {
      if (!has(next[sec], id)) continue;
      if (on) auto[sec].add(id); else auto[sec].delete(id);
      if (sec === "proj") { if (on) auto.pin.delete(id); else auto.pin.add(id); }
    }
  }
  Object.assign(next, autoPart({ proj: [...auto.proj], min: [...auto.min], pin: [...auto.pin] }, next, current.auto !== undefined || changes.auto !== undefined));
  // A new number of his (changes.typedMin) takes the model's figure of this moment as its reference; any other new number, and one that is gone or news's, drops the old one.
  const ref = { ...(current.min_ref ?? {}) };
  for (const [id, v] of Object.entries(changes.min ?? {})) {
    if (v === current.min?.[id]) continue;
    delete ref[id];
    if (v === null || !changes.typedMin?.[id]) continue;
    const man = (players ?? []).find((p) => String(p.dk_id) === id);
    const model = man && "base_minutes" in man ? man.base_minutes : man?.minutes;
    if (isNum(model)) ref[id] = { typed: v, model, at: new Date().toISOString(), outs: teamOuts(players, man.team) };
  }
  for (const id of Object.keys(ref)) if (!has(next.min, id) || auto.min.has(id)) delete ref[id];
  Object.assign(next, refPart(ref));
  return next;
}

/**
 * What a board reset clears, by section: a projection typed on the board (one no send wrote: not news's or the engine's, not from his console marks), every
 * typed ownership and every bump of `mode` (GPP when not named; a mode that cannot be read has none a reset could clear). Never a number the console or news wrote, minutes included:
 * those are changed in the console. The one definition Reset all, the row reset and the count use.
 */
export function hisNumbers(o, mode = "GPP") {
  const auto = cleanAuto(o.auto, o), sent = new Set([...auto.proj, ...auto.pin]);
  return { proj: Object.keys(o.proj).filter((id) => !sent.has(id)), own: Object.keys(o.own), bump: Object.keys(marksOrNone(o, mode).bump) };
}

/** True when the record holds a number a board reset in `mode` would clear. */
export const hasNumbers = (o, mode = "GPP") => Object.values(hisNumbers(o, mode)).some((ids) => ids.length > 0);

/** A fresh copy of the record for a reset, with each mode's entry copied too. */
const resetCopy = (current) => ({ ...current, proj: { ...current.proj }, own: { ...current.own }, bump: { ...current.bump }, min: { ...current.min }, stars: [...current.stars], ...(current.modes ? { modes: copyModes(current.modes) } : {}), notes: { ...current.notes } });

/** Pure: one man's projection and ownership typed on the board removed, and his bump in `mode` (the mode on show; the other mode's stays, as does a mode
 *  that cannot be read). No mode: a record from before the split, its one bump. His star and every number the console or news wrote stay (NFL D72). */
export function resetPlayer(current, id, mode = null) {
  const his = hisNumbers(current, mode ?? "GPP");
  const next = resetCopy(current);
  if (his.proj.includes(id)) delete next.proj[id];
  delete next.own[id];
  if (mode == null || his.bump.includes(id)) delete marksTarget(next, mode).bump[id];
  return next;
}

/** Pure: every projection and ownership typed on the board cleared, and every bump of `mode` (as resetPlayer); stars stay (NFL D72); the retired notes are carried
 *  through untouched. The console's and news's numbers, minutes included, stay. */
export function resetAll(current, mode = null) {
  const his = hisNumbers(current, mode ?? "GPP");
  const next = { ...resetCopy(current), own: {} };
  for (const id of his.proj) delete next.proj[id];
  if (mode == null || his.bump.length) marksTarget(next, mode).bump = {};
  return next;
}

/** The bump multiplier, (100 + 5 x steps) / 100 so 20 at +2 is exactly 22; 1 at 0 steps. */
export const bumpFactor = (steps) => (Number.isInteger(steps) && steps ? (100 + BUMP_STEP_PCT * steps) / 100 : 1);

/** The effective projection: (typed when set, else base) x bumpFactor(steps), two decimals; a missing figure stays missing (R1). */
export function effectiveProjection(base, typed, steps) {
  const fig = typed != null ? typed : base;
  if (!isNum(fig)) return fig ?? null;
  if (!steps) return fig;
  // Worked in whole hundredths so a half rounds up as written (33.3 at +5% is 34.97, never 34.96 from 34.964999...).
  return Math.round((Math.round(fig * 100) * (100 + BUMP_STEP_PCT * steps)) / 100) / 100;
}

/** Value from a projection: points per $1,000 of salary, two decimals; null when either is missing (R1). */
export function valueFrom(projection, salary) {
  return isNum(projection) && Number.isInteger(salary) && salary > 0 ? round2((projection * 1000) / salary) : null;
}

/** The players with only the applied minutes merged: the figures a typed number or a bump works on (under our engine, the projection after applied minutes). For applyChanges' base. */
export const minutesBase = (players, overrides) => mergeOverrides(players, { ...EMPTY(), min: { ...(overrides?.min ?? {}) }, auto: overrides?.auto ?? EMPTY_AUTO() });

/**
 * Which of one man's stored send numbers does not stand (R4, Adam 11-13): { proj, min, no_figure }. Only a number listed in auto.proj / auto.min is ever set aside; Adam's own numbers and his
 * console marks (auto.pin) always stand. A send's numbers come from the console's scenario maths (console-engine.js: scenario Outs, pins, flips, usage-scaled DK/min), which the minutes
 * engine (`ours`) never sees, so on a team the board is held for (`held`, scenarios.js heldTeams) they are never compared with it: the server resend refreshes them (resend.js) and the
 * board foot says when it could not. Two cases only:
 *  - no_figure: under our engine the man has no figure (ours.projection not a number, not Out), so a send's projection stands in for nothing (shown null, said).
 *  - a team NOT held (held is a Set without it): a send's number that no longer equals the engine's goes, and the man's stored 0 and stored minutes are one decision (both go or both stand).
 * `held` null means the caller cannot tell the teams, so no comparison is made. Minutes stored for a man the engine has Out are already set aside by mergeOverrides.
 */
export function staleSendOf(p, o, held = null) {
  const none = { proj: false, min: false, no_figure: false };
  if (p.proj_source !== "ours" && p.ours_changed !== true) return none;
  const id = String(p.dk_id), auto = cleanAuto(o.auto, { proj: o.proj ?? {}, min: o.min ?? {} });
  const sp = has(o.proj ?? {}, id) && auto.proj.includes(id) && !auto.pin.includes(id) ? o.proj[id] : null;
  const sm = has(o.min ?? {}, id) && auto.min.includes(id) ? o.min[id] : null;
  if (sp == null && sm == null) return none;
  if (p.ours_changed === true) return { proj: sp != null, min: sm != null, no_figure: true }; // the public site shows him with TwoGun's numbers (a carried read: his status or TwoGun minutes changed since): a send's numbers were made on figures that no longer stand for him
  const ours = p.ours, outTonight = ours?.playing === false;
  if (!outTonight && !isNum(ours?.projection)) return { proj: sp != null, min: sm != null, no_figure: true }; // stored minutes x the rate would stand in for the figure the engine lacks, so they go with the projection
  if (!(held instanceof Set) || held.has(p.team) || !ours) return none;
  const projOff = sp != null && Math.abs(sp - (outTonight ? 0 : ours.projection)) > PROJ_TOL;
  const minOff = sm != null && !outTonight && isNum(ours.minutes) && Math.abs(sm - ours.minutes) > MIN_TOL;
  return projOff || minOff ? { proj: sp != null, min: sm != null && !outTonight, no_figure: false } : none;
}

/**
 * The slate's players with the overrides applied, without adding or dropping anyone and without touching the inputs.
 * Every player gets starred (true/false); the retired notes are not added. A player with a typed number or a bump also gets
 * projection, value and proj_own as the effective figures, base: { projection, value, proj_own } (the slate's own), and
 * ovr: { steps (0 when none), projection (typed or null), proj_own (typed or null) }. The ceiling is never changed. A man with applied minutes
 * gets minutes as those and base_minutes as the slate's own; they alone leave his projection, value, ownership and ovr as they are, except under our minutes engine
 * (proj_source "ours" with a rate), where his projection becomes those minutes x our DK/min and the typed number and bump work on that.
 * `mode`: whose thumbs and stars are applied (mode-marks.js marksOf; it throws OVERRIDES_UNREADABLE for a mode that cannot be read). GPP when not
 * named: the console, news, the self-check and the back-tests cannot know a mode and work on GPP's; a build and the board name theirs.
 */
export function mergeOverrides(players, overrides, { held = null, mode = "GPP" } = {}) {
  const o = overrides ?? EMPTY();
  const marks = marksOf(o, mode);
  const stars = new Set(marks.stars);
  return (players ?? []).map((p) => {
    const id = String(p.dk_id);
    const stale = staleSendOf(p, o, held); // a send's number the engine's figure has moved off (a team not held), or one the engine has no figure for: not used, and said (stale_auto)
    const typedProj = has(o.proj ?? {}, id) && !stale.proj ? o.proj[id] : null;
    const storedMin = has(o.min ?? {}, id) && !stale.min;
    const typedOwn = has(o.own ?? {}, id) ? o.own[id] : null;
    const steps = has(marks.bump, id) ? marks.bump[id] : 0; // the real steps, on a typed row too
    const out = { ...p, starred: stars.has(id), ...(stale.proj || stale.min ? { stale_auto: stale } : {}) };
    const note = (text) => { out.proj_note = [out.proj_note, text].filter(Boolean).join("; "); }; // round 2 item 5: each note joins the ones already on him (applyOurs' "excluded at 0" included), none is lost
    if (stale.no_figure) note(`A ${stale.proj ? `projection (${o.proj[id]})` : "minutes number"} a send wrote is not used: ${p.ours_changed === true ? (p.ours?.missing ?? "our figure for him is carried from an earlier pull and no longer stands") : "the engine has no figure for him"}`);
    // auto: this figure came from a send's news or engine numbers, not his hand; the board marks and resets only his (the figure itself is the same).
    // Minutes count only when they are applied: under our engine a man it has Out ignores them (the proj_note below), so they carry no mark. pin: the projection is the console's, from his marks.
    const outNow = outFor(p, { engine: true }); // round 3, item 6: Out on either projection source (his In first, then his Out, then our engine's), as projAside judges it
    const minApplied = storedMin && !outNow;
    const autoProj = typedProj != null && (o.auto?.proj ?? []).includes(id), autoMin = minApplied && (o.auto?.min ?? []).includes(id), pin = typedProj != null && (o.auto?.pin ?? []).includes(id);
    if (autoProj || autoMin || pin) out.auto = { proj: autoProj, min: autoMin, pin };
    let q = p; // the figures the typed number and bump work on
    if (outNow) {
      // The Minutes page decides who plays: console minutes on a man Out are ignored, and said (the console is being retired). He shows 0 minutes (Adam 5:33 PM: Out is 0 minutes and no projection):
      // on TwoGun's projection source the row still carries TwoGun's own minutes for a man our feeds have Out, which a send's stored 0 used to cover (round 3, item 6).
      if (isNum(p.minutes) && p.minutes !== 0) out.minutes = 0;
      if (storedMin && o.min[id] !== 0) note(`Your console minutes (${o.min[id]}) are ignored: he is Out tonight on the Minutes page`);
    } else if (storedMin) {
      out.minutes = o.min[id]; out.base_minutes = p.minutes ?? null;
      const ref = !autoMin && o.min_ref?.[id];
      if (ref && Math.abs(ref.typed - o.min[id]) < MIN_TOL) out.min_ref = { typed: ref.typed, model: ref.model, news: newsSince(ref, players, p.team) };
      // Under our minutes engine the projection is minutes x DK/min (Adam 11-10), so applied minutes carry it: the shown minutes times our rate, never the engine's minutes' projection.
      if (p.proj_source === "ours" && isNum(p.ours?.rate)) {
        const pr = round2(o.min[id] * p.ours.rate);
        q = { ...p, projection: pr, value: valueFrom(pr, p.salary) };
        Object.assign(out, { projection: q.projection, value: q.value });
        note(`Projection = your applied ${o.min[id]} minutes x our DK/min ${p.ours.rate}`); // round 3, item 5: joined, never over the notes already on him
      }
    }
    if (typedProj == null && typedOwn == null && !steps) return out;
    // Adam 5:33 PM (tests/resend_follows_engine_*.test.mjs): a man the board shows Out has no projection. A typed number on a man not playing (figures.js projAside: his In first, then his Out, then our
    // engine's Out, on either projection source, as minutes/board.js applyOurs puts him at 0) is set aside, kept in ovr, and counts again when he plays; said in proj_note (G62). Before 11-20 only a
    // send's 0 did this, for held teams; a feed's Out now reaches the Console's Tonight with no send (console-inputs.js consoleTonight).
    const aside = projAside(p, typedProj);
    if (aside) note(`Your typed projection (${typedProj}) is set aside while he is Out: it counts again if he plays`);
    const projection = effectiveProjection(q.projection, aside ? null : typedProj, steps);
    const moved = projection !== q.projection;
    return {
      ...out,
      projection,
      value: moved ? valueFrom(projection, p.salary) : q.value,
      proj_own: typedOwn ?? p.proj_own,
      base: { projection: q.projection, value: q.value, proj_own: p.proj_own },
      ovr: { steps, projection: typedProj, proj_own: typedOwn },
    };
  });
}
