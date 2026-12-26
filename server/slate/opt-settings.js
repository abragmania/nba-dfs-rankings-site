// The optimizer's settings kept by the app, per slate and per mode (landmine 5, Adam 12-15), so every computer and the phone build the same:
//   data/cache/opt-settings/<slate>.json  { slate, Cash: { raw, teams, limits, seed?, saved_at }, GPP: { ... } }   (read and written by mode-file.js)
// raw: the typed fields as typed (settings-panel.js FIELDS, the ownership rules in GPP), only those he has set; teams: { team or game: { min?, max? } };
// limits: { dk_id: { min?, max? } }, his Min % and Max %; logic (absent with none): his logic rules, the list the optimizer's settings.logic takes (lineup/optimize.js
// readLogic checks it here too), laid whole by a change that names it. The page (board/opt-store.js) sends what changed, never the whole set, and the change is laid
// on the file as it is then, so two windows never undo each other. It travels with his other saved work (shared-inputs.js). The public site does
// not use it: a visitor's settings stay in his browser. A body that cannot be used is refused whole with its reason (G62).
import path from "../../site/shim/path.js?v=9f50b7717578";
import { dataRoot } from "./store.js?v=9f50b7717578";
import { MODES, readModeFile, saveModeFile, replacedWords } from "./mode-file.js?v=9f50b7717578";
import { error } from "../../site/shim/log.js?v=9f50b7717578";
import { SLOTS } from "../../slots.js?v=9f50b7717578";
import { BUILD_ON } from "../../floor.js?v=9f50b7717578";
import { RAW_FIELDS, MAX_LOW_RULES, panelRule } from "../../settings-panel.js?v=9f50b7717578";
import { clashesOf, clashWords, isRuleKey, layChange, ruleKey } from "../../opt-change.js?v=9f50b7717578";
import { send, fail, readJson, openSlate } from "./http-helpers.js?v=9f50b7717578";
import { readLogic } from "../lineup/optimize.js?v=9f50b7717578";

const MAX_LIMITS = 600,
  MAX_TEAMS = 80,
  TEXT_MAX = 40,
  LOGIC_BYTES = 64_000; // his logic rules as JSON: readLogic caps their number and size, this the whole list's text
const optFile = (slate) => path.join(dataRoot(), "cache", "opt-settings", `${slate}.json`);
const rel = (slate) => `cache/opt-settings/${slate}.json`;
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const short = (v) => String(v).slice(0, 40);
const isPct = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
const isMen = (v) => Number.isInteger(v) && v >= 0 && v <= SLOTS.length;

/** A { min?, max? } pair whose given sides pass `ok`, or a problem; a null side stands for "taken off" when `off`. A min above its max is refused only
 *  when `ordered`: the panel lets a team's stand while it names the fault and builds nothing (settings-panel.js readSettings). */
function pairProblem(v, ok, words, off, ordered) {
  if (v === null && off) return null;
  if (!plain(v) || Object.keys(v).some((k) => k !== "min" && k !== "max")) return "must be { min, max }";
  if (v.min == null && v.max == null) return off && Object.keys(v).length ? null : "gives neither a min nor a max";
  if ((v.min != null && !ok(v.min)) || (v.max != null && !ok(v.max))) return words;
  return ordered && v.min != null && v.max != null && v.min > v.max ? "has its min above its max" : null;
}

/** Why one mode's parts { raw, teams, limits } cannot be kept, or null. off: a change (board/opt-change.js), where null takes a side of a limit off
 *  and the ownership rules come one by one in `rules`, never as the list. */
function partsProblem(parts, mode, off = false) {
  if (!plain(parts)) return "must be an object of raw, teams and limits";
  const extra = Object.keys(parts).find(
    (k) => !["raw", "teams", "limits", "logic", ...(off ? ["rules", "logicBase"] : [])].includes(k),
  );
  if (extra) return `has a part the settings do not keep: ${short(extra)}`;
  // A change's logic list names the list it replaces (logicBase, the text of it: board/opt-change.js textOf); saveOptSettings refuses it when the kept list is another.
  if (
    parts.logicBase !== undefined &&
    (typeof parts.logicBase !== "string" || parts.logicBase.length > LOGIC_BYTES * 2)
  )
    return "names the rules it replaces in a form that cannot be used";
  if (off && parts.logic !== undefined && parts.logicBase === undefined)
    return "changes the logic rules without naming the list it replaces";
  // His logic rules (optimize.js readLogic, the same check a build makes): kept and sent whole, so a change carries the full list.
  if (parts.logic !== undefined) {
    if (JSON.stringify(parts.logic).length > LOGIC_BYTES)
      return `holds logic rules longer than ${LOGIC_BYTES.toLocaleString("en-US")} characters`;
    const logic = readLogic(parts.logic);
    if (logic.error) return `has logic rules that cannot be used: ${logic.error}`;
  }
  const { raw = {}, teams = {}, limits = {}, rules = {} } = parts; // logicBase is read by saveOptSettings (clashesOf) only, never kept
  if (!plain(raw) || !plain(teams) || !plain(limits) || !plain(rules))
    return "must hold raw, teams and limits as objects";
  for (const [k, r] of Object.entries(rules)) {
    if (mode !== "GPP") return "has an ownership rule, which only GPP keeps";
    const rule = r === null ? null : panelRule(r);
    if (r === null ? !isRuleKey(k) : !rule || ruleKey(rule) !== k)
      return `has an ownership rule that cannot be used: ${short(k)}`;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (k === "lowRules" && mode === "GPP" && !off) {
      if (!Array.isArray(v) || v.length > MAX_LOW_RULES || v.some((r) => !panelRule(r)))
        return `holds ownership rules that are not a list of at most ${MAX_LOW_RULES} rules`;
    } else if (!RAW_FIELDS.includes(k)) return `has a setting the page does not know: ${short(k)}`;
    else if (typeof v !== "string" || v.length > TEXT_MAX)
      return `${short(k)} must be the text as typed, at most ${TEXT_MAX} characters`;
    else if (k === "buildOn" && !BUILD_ON.includes(v)) return `must build on one of: ${BUILD_ON.join(", ")}`;
  }
  if (Object.keys(teams).length > MAX_TEAMS || Object.keys(limits).length > MAX_LIMITS)
    return "holds more team or player limits than a slate has";
  for (const [k, v] of Object.entries(teams)) {
    const why = /^[A-Z]{2,4}(@[A-Z]{2,4})?$/.test(k)
      ? pairProblem(v, isMen, `must be whole numbers from 0 to ${SLOTS.length}`, off, false)
      : "is not a team or a game";
    if (why) return `the limit on ${short(k)} ${why}`;
  }
  for (const [k, v] of Object.entries(limits)) {
    const why = /^\d{1,12}$/.test(k)
      ? pairProblem(v, isPct, "must be numbers from 0 to 100", off, true)
      : "is not a player id";
    if (why) return `the Min % or Max % on ${short(k)} ${why}`;
  }
  return null;
}

const EMPTY = () => ({ raw: {}, teams: {}, limits: {} });
/** One mode's stored parts, or a throw naming what is wrong (the mode is then unreadable: never read as no settings). */
function parseMode(mode) {
  return (one) => {
    if (one == null) return EMPTY();
    const parts = {
        raw: one.raw ?? {},
        teams: one.teams ?? {},
        limits: one.limits ?? {},
        ...(one.logic != null ? { logic: one.logic } : {}),
      },
      why = partsProblem(parts, mode);
    if (why) throw new Error(why);
    return { ...parts, ...(one.seed === true ? { seed: true } : {}) };
  };
}
// mode-file.js reads both modes with one parse: a rule list is GPP's alone, and the strict check of what may be stored is at the save.
const parseAny = parseMode("GPP");

/** The slate's kept settings: { slate, Cash: { raw, teams, limits, saved_at, unreadable, replaced, seed? }, GPP: {...} }; saved_at null while a mode has
 *  none. replaced: { at, copy, why } of a mode emptied when the other one of a damaged file was saved, until it is saved itself: the page builds
 *  nothing in it, as if it could not be read (money review 12-15, fault 4). seed: what a browser held, none of it changed by him since. */
export function readOptSettings(slate) {
  const stored = readModeFile(optFile(slate), rel(slate), parseAny);
  const of = (e) =>
    e?.unreadable
      ? { ...EMPTY(), saved_at: null, unreadable: e.unreadable, replaced: null }
      : {
          ...(e?.fields ?? EMPTY()),
          saved_at: e?.saved_at ?? null,
          unreadable: null,
          replaced: e?.saved_at ? null : (e?.replaced ?? null),
        };
  return { slate, ...Object.fromEntries(MODES.map((m) => [m, of(stored?.[m])])) };
}

/**
 * Checks a body: { mode, change } (what he just changed), { mode, seed } (what a browser held before the app kept settings: taken only while the
 * mode has none), { mode, first } (the same with a change he has just made in it: his, not a seed) or { mode, whole } (every setting, which alone may replace a copy that cannot be read). { ok, mode, kind, parts } or { ok: false, message }.
 */
export function checkOptBody(body) {
  const bad = (message) => ({ ok: false, message });
  if (!plain(body)) return bad("Body must be a JSON object.");
  if (!MODES.includes(body.mode)) return bad('"mode" must be "Cash" or "GPP": the settings are kept per mode.');
  const kinds = ["change", "seed", "first", "whole"].filter((k) => k in body);
  if (kinds.length !== 1 || Object.keys(body).length !== 2)
    return bad('Send "mode" and one of "change", "seed", "first" or "whole".');
  const why = partsProblem(body[kinds[0]], body.mode, kinds[0] === "change");
  return why
    ? bad(`The ${body.mode} settings ${why}.`)
    : { ok: true, mode: body.mode, kind: kinds[0], parts: body[kinds[0]] };
}

/** Saves a checked body in one read and one atomic write. Returns { taken (false: a seed or a first on a mode that has settings already), replaced }, or throws
 *  code SETTINGS_UNREADABLE for a change or a seed on a mode that cannot be read, or a change on one emptied since (nothing is written over it), or
 *  OPT_SETTINGS_CLASH for a change that leaves a min above its max or too many ownership rules once laid on what is saved. A seed is marked as one
 *  until his first change, so a real save on another computer beats it (shared-inputs.js savedChoice; money review 12-15, fault 2). */
export function saveOptSettings(slate, { mode, kind, parts }) {
  const now = readOptSettings(slate)[mode];
  if ((kind === "seed" || kind === "first") && now.saved_at) return { taken: false, replaced: null };
  const lost = now.unreadable ?? (kind === "change" ? now.replaced?.why : null);
  if (lost && kind !== "whole") throw Object.assign(new Error(lost), { code: "SETTINGS_UNREADABLE" });
  const clashes = kind === "change" ? clashesOf(now, parts) : [];
  if (clashes.length)
    throw Object.assign(new Error(clashes.map((c) => clashWords(c, mode)).join(" ")), { code: "OPT_SETTINGS_CLASH" });
  // The logic list is laid whole: a change that names it replaces the kept list (an empty list clears it), one that does not keeps it.
  const logic = parts.logic !== undefined ? parts.logic : kind === "change" ? now.logic : undefined;
  const fields = {
    ...layChange(kind === "change" ? now : EMPTY(), parts),
    ...(logic?.length ? { logic } : {}),
    ...(kind === "seed" ? { seed: true } : {}),
  };
  return {
    taken: true,
    replaced: saveModeFile({
      file: optFile(slate),
      rel: rel(slate),
      slate,
      mode,
      fields,
      parse: parseAny,
      empty: EMPTY,
    }),
  };
}

/** GET both modes' settings; POST as checkOptBody. Both answer readOptSettings' shape; a POST adds `taken`, and `replaced_unreadable` when it replaced a damaged copy. */
export async function handleOptSettings(req, res, slate) {
  if (!openSlate(req, res, slate, "Optimizer settings")) return;
  if (req.method === "GET") return send(res, 200, readOptSettings(slate));
  const read = await readJson(req, res);
  if (!read) return;
  const checked = checkOptBody(read.body);
  if (!checked.ok) return fail(res, 400, "BAD_OPT_SETTINGS", checked.message);
  let out;
  try {
    out = saveOptSettings(slate, checked);
  } catch (e) {
    if (e?.code === "SETTINGS_UNREADABLE")
      return fail(res, 409, e.code, `The saved ${checked.mode} settings could not be read: ${e.message}`);
    if (e?.code === "OPT_SETTINGS_CLASH") return fail(res, 409, e.code, e.message);
    error("optimizer settings could not be saved", { slate, mode: checked.mode, message: e.message });
    return fail(res, 500, "OPT_SETTINGS_SAVE_FAILED", e.message);
  }
  if (out.replaced)
    error("optimizer settings were unreadable; copied aside and replaced by a save", {
      slate,
      mode: checked.mode,
      ...out.replaced,
    });
  send(res, 200, {
    ...readOptSettings(slate),
    taken: out.taken,
    ...(out.replaced ? { replaced_unreadable: replacedWords(out.replaced, "optimizer settings") } : {}),
  });
}
