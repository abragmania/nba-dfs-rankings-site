// His saved sets of optimizer rules, by name, kept across slates and shared by Cash and GPP (Adam 11:45 PM 12-26), and the rules of an earlier slate offered to this one:
//   data/cache/rule-sets/sets.json  { saved_at, sets: [{ name, rules, men, saved_at }], notes? }   one file for every slate, checked whole on each read and write (rule-men.js parseRuleSets)
//   data/cache/rule-sets/last.json  { slate: { Cash?: pack, GPP?: pack } }                          the public site only (below)
// A set is a mode's whole rule list with who each of its men is (rule-men.js packRules), so it is put on any slate by the men themselves, never by the DraftKings ids alone. The route answers
// with each set already put on the slate asked for, so the page never matches a man itself. A file that cannot be read is said and never written over. It is in a folder of its own because his
// saved work is carried between his computers by folder (shared-inputs.js SHARED_FILES, saved-follow.js).
// The app reads an earlier slate's rules from that slate's own optimizer settings (opt-settings.js). On the public site this same code runs in the browser, where a visitor's rules are kept
// outside any file and an old slate's men are not published: its page sends each changed list as a "note", kept in last.json for its newest NOTED slates.
import fs from "../../site/shim/fs.js?v=a6ed3bf8c788";
import path from "../../site/shim/path.js?v=a6ed3bf8c788";
import { dataRoot, readSlate, SLATE_NAME } from "./store.js?v=a6ed3bf8c788";
import { MODES, laterThan } from "./mode-file.js?v=a6ed3bf8c788";
import { readOptSettings } from "./opt-settings.js?v=a6ed3bf8c788";
import { send, fail, readJson, openSlate } from "./http-helpers.js?v=a6ed3bf8c788";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=a6ed3bf8c788";
import { readAliasBook } from "../lib/aliases.js?v=a6ed3bf8c788";
import { throwIfCodeFault } from "../lib/bad-input.js?v=a6ed3bf8c788";
import { error } from "../../site/shim/log.js?v=a6ed3bf8c788";
import { readLogic } from "../../logic-rules.js?v=a6ed3bf8c788";
import { centralToMs, slateRefMs } from "../../board-util.js?v=a6ed3bf8c788";
import { textOf } from "../../opt-change.js?v=a6ed3bf8c788";
import {
  RULE_SETS_MAX,
  SET_NAME_MAX,
  fitPack,
  nameOfSet,
  packProblem,
  packRules,
  parseRuleSets,
  setName,
  slateMen,
} from "./rule-men.js?v=a6ed3bf8c788";

const REL = "cache/rule-sets/sets.json";
const setsFile = () => path.join(dataRoot(), "cache", "rule-sets", "sets.json");
const lastFile = () => path.join(dataRoot(), "cache", "rule-sets", "last.json");
const NOTED = 5;
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const refusal = (code, message) => Object.assign(new Error(message), { code });

/** A file's text, or null when there is none. Any other failure throws: unknown, never empty. */
function textAt(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return null;
    throw e;
  }
}

/** The kept sets: { saved_at (null with no file), sets, notes, unreadable (a sentence, or null) }. */
export function readRuleSets() {
  const none = { saved_at: null, sets: [], notes: [], unreadable: null },
    text = textAt(setsFile());
  if (text === null) return none;
  let doc;
  try {
    doc = parseRuleSets(JSON.parse(text));
  } catch (e) {
    doc = { unreadable: `it is not JSON (${throwIfCodeFault(e).message})` };
  }
  return doc.unreadable
    ? {
        ...none,
        unreadable: `Your saved sets (${REL}) could not be read: ${doc.unreadable}. The file is left as it is.`,
      }
    : { ...doc, unreadable: null };
}

/** A checked change to the sets: { op: "save", name, rules, base, replace } or { op: "delete", name, base } or { op: "note", mode, rules }; or { message }. */
export function checkSetsBody(body) {
  const bad = (message) => ({ message });
  if (!plain(body)) return bad("Body must be a JSON object.");
  const fields = {
    save: ["op", "name", "rules", "base", "replace"],
    delete: ["op", "name", "base"],
    note: ["op", "mode", "rules"],
  }[Object.hasOwn(body, "op") ? String(body.op) : ""];
  if (!Array.isArray(fields)) return bad('"op" must be "save", "delete" or "note".');
  const extra = Object.keys(body).find((k) => !fields.includes(k));
  if (extra) return bad(`A ${body.op} has a field it does not take: ${extra.slice(0, 40)}.`);
  if (body.op !== "delete") {
    const chk = Array.isArray(body.rules) ? readLogic(body.rules) : { error: "The rules must be a list." };
    if (chk.error) return bad(chk.error);
    if (body.op === "save" && !body.rules.length) return bad("There are no rules to save.");
  }
  if (body.op === "note")
    return MODES.includes(body.mode)
      ? { op: "note", mode: body.mode, rules: body.rules }
      : bad('"mode" must be "Cash" or "GPP".');
  const name = setName(body.name);
  if (!name) return bad(`Give the set a name of at most ${SET_NAME_MAX} characters.`);
  if (body.base !== null && !(typeof body.base === "string" && Number.isFinite(Date.parse(body.base))))
    return bad('"base" must be when the sets on this page were saved, or null.');
  if (body.replace !== undefined && typeof body.replace !== "boolean") return bad('"replace" must be true or false.');
  return { op: body.op, name, base: body.base, rules: body.rules, replace: body.replace === true };
}

/**
 * One checked save or delete, in one read and one atomic write. here: this slate's men (slateMen). Throws code SETS_UNREADABLE (nothing is written over a file that cannot be read), SETS_CHANGED
 * (the file is no longer the one the page read, so another window's save is not undone), SET_EXISTS (a name in use, without replace), SETS_FULL or SET_TOO_BIG. The same save or delete sent
 * twice (wait-fetch.js) finds itself done and changes nothing.
 */
export function changeRuleSets(req, here) {
  const now = readRuleSets(),
    key = nameOfSet(req.name),
    had = now.sets.find((s) => nameOfSet(s.name) === key);
  if (now.unreadable) throw refusal("SETS_UNREADABLE", `Nothing was saved. ${now.unreadable}`);
  if (req.op === "delete" ? !had : had?.name === req.name && textOf(had.rules) === textOf(req.rules)) return;
  if (req.base !== now.saved_at)
    throw refusal(
      "SETS_CHANGED",
      "Your saved sets were changed on another screen, so nothing was saved. The ones shown now are the saved ones; do it again if you still want it.",
    );
  if (req.op === "save" && had && !req.replace)
    throw refusal("SET_EXISTS", `There is a set named "${had.name}" already.`);
  const at = laterThan(new Date().toISOString(), now.saved_at),
    rest = now.sets.filter((s) => s !== had);
  let sets = rest;
  if (req.op === "save") {
    const pack = packRules(req.rules, here),
      why = packProblem(pack);
    if (why) throw refusal("SET_TOO_BIG", `The set was not saved: ${why}.`);
    if (rest.length >= RULE_SETS_MAX)
      throw refusal("SETS_FULL", `At most ${RULE_SETS_MAX} sets can be kept; delete one first.`);
    sets = [...rest, { name: req.name, ...pack, saved_at: at }].sort((a, b) => a.name.localeCompare(b.name));
  }
  writeFileAtomic(setsFile(), `${JSON.stringify({ saved_at: at, sets }, null, 1)}\n`);
}

// ---------- the rules of an earlier slate ----------

/** The public site's noted lists: { slate: { mode: pack } }; one that cannot be read is said by the caller's log and read as none noted. */
function readNoted() {
  const text = textAt(lastFile());
  if (text === null) return {};
  try {
    const doc = JSON.parse(text);
    if (plain(doc)) return doc;
  } catch (e) {
    throwIfCodeFault(e);
  }
  error("the noted rule lists of earlier slates could not be read", { file: "cache/rule-sets/last.json" });
  return {};
}
/** Keeps a slate's rule list for the public site's next slate; an empty list takes it off. */
export function noteRules(slate, { mode, rules }, here) {
  const doc = readNoted(),
    of = { ...doc[slate] };
  if (rules.length) of[mode] = packRules(rules, here);
  else delete of[mode];
  const next = Object.entries({ ...doc, [slate]: of })
    .filter(([, v]) => Object.keys(v).length)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, NOTED);
  writeFileAtomic(lastFile(), `${JSON.stringify(Object.fromEntries(next))}\n`);
}

/** An earlier slate as the app reads it, or null when it is gone or cannot be read: the caller names it. */
function slateOrNull(slate) {
  try {
    return readSlate(slate);
  } catch (e) {
    throwIfCodeFault(e);
    return null;
  }
}
const lockMs = (slate, data) => centralToMs(data?.lock, slateRefMs(slate) ?? undefined);
/** The slates before `slate` that may hold rules, newest first: by day, and on one day by lock, the same day's only when they lock earlier. */
function earlierSlates(slate, data, noted) {
  const dir = path.join(dataRoot(), "cache", "opt-settings"),
    day = slate.slice(0, 10),
    own = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => String(f).replace(/\.json$/, "")) : [];
  const all = [...new Set([...own, ...Object.keys(noted)])].filter(
    (s) => SLATE_NAME.test(s) && s !== slate && s.slice(0, 10) <= day,
  );
  const locks = new Map();
  const lockOf = (s) => {
    if (!locks.has(s)) locks.set(s, lockMs(s, slateOrNull(s)));
    return locks.get(s);
  };
  return all
    .filter((s) => s.slice(0, 10) < day || lockOf(s) < lockMs(slate, data))
    .sort((a, b) =>
      a.slice(0, 10) !== b.slice(0, 10) ? (a < b ? 1 : -1) : (lockOf(b) ?? 0) - (lockOf(a) ?? 0) || (a < b ? 1 : -1),
    );
}

/**
 * The newest earlier slate with rules in each mode, put on this one: { Cash, GPP }, each { slate, count, rules, said } or null. said: fitPack's note, and any newer slate whose rules could not
 * be read, named (slate null when none but such are there). idsFor(slateData): dk_id -> ESPN id, or null.
 */
export function earlierRules(slate, data, here, idsFor) {
  const noted = readNoted(),
    slates = earlierSlates(slate, data, noted),
    alias = readAliasBook().lookup.alias;
  return Object.fromEntries(
    MODES.map((mode) => {
      const lost = [],
        lostWords = () => (lost.length ? [`The rules of ${lost.join(" and ")} could not be read.`] : []);
      for (const s of slates) {
        const { logic, unreadable } = readOptSettings(s)[mode];
        const was = logic?.length ? slateOrNull(s) : null;
        const pack = was ? packRules(logic, slateMen(was.players, idsFor(was))) : (noted[s]?.[mode] ?? null);
        if (unreadable || (logic?.length && !was) || (pack && packProblem(pack))) {
          lost.push(s);
          continue;
        }
        if (!pack) continue;
        const fit = fitPack(pack, here, alias),
          said = [...(fit.said ? [fit.said] : []), ...lostWords()];
        return [mode, { slate: s, count: pack.rules.length, rules: fit.rules, said: said.join(" ") || null }];
      }
      return [mode, lost.length ? { slate: null, count: 0, rules: [], said: lostWords()[0] } : null];
    }),
  );
}

// ---------- the route ----------

/** What the page reads: { slate, saved_at, unreadable, notes, sets: [{ name, count, rules, said }] (each put on this slate), earlier: earlierRules' answer }. */
function answer(slate, data, here, idsFor) {
  const { saved_at, unreadable, notes, sets } = readRuleSets(),
    alias = readAliasBook().lookup.alias;
  return {
    slate,
    saved_at,
    unreadable,
    notes,
    sets: sets.map((s) => ({ name: s.name, count: s.rules.length, ...fitPack(s, here, alias) })),
    earlier: earlierRules(slate, data, here, idsFor),
  };
}

const REFUSED = { SETS_UNREADABLE: 409, SETS_CHANGED: 409, SET_EXISTS: 409, SETS_FULL: 409, SET_TOO_BIG: 400 };

/** GET the sets and the earlier rules, put on this slate; POST as checkSetsBody, answered the same. lastingIds(slateData): Map dk_id -> ESPN id (the app; none on the public site and in tests). */
export async function handleRuleSets(req, res, slate, { lastingIds = null } = {}) {
  const data = openSlate(req, res, slate, "Rule sets");
  if (!data) return;
  const idsFor = (d) => {
    const ids = d && lastingIds ? lastingIds(d) : null;
    return (id) => ids?.get(id) ?? null;
  };
  const here = slateMen(data.players, idsFor(data));
  if (req.method === "GET") return send(res, 200, answer(slate, data, here, idsFor));
  const read = await readJson(req, res);
  if (!read) return;
  const checked = checkSetsBody(read.body);
  if (checked.message) return fail(res, 400, "BAD_RULE_SETS", checked.message);
  try {
    if (checked.op === "note") noteRules(slate, checked, here);
    else changeRuleSets(checked, here);
  } catch (e) {
    if (REFUSED[e?.code]) return fail(res, REFUSED[e.code], e.code, e.message);
    error("the rule sets could not be saved", { slate, message: e.message });
    return fail(res, 500, "RULE_SETS_SAVE_FAILED", `Nothing was saved: ${e.message}`);
  }
  send(res, 200, answer(slate, data, here, idsFor));
}
