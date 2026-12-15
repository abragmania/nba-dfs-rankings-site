// The stored player aliases (data/players/aliases.json; Adam 10:10 AM 12-08: a man is matched once and stays matched): each entry is one man, his Basketball-Reference id and every spelling
// a source has used for him, with how and when the match was confirmed and its evidence. The one copy of the hand-checked name lists (it replaces board_figures.js ALIAS and box-names.js
// BOX_NAME_ALIASES). Read by every join through server/lib/identity.js; written only by tools/identity_audit.mjs (a confirmed match, or a tie left for the lead under `open`).
// A spelling two entries claim for different men is a conflict: it joins through neither, and the conflict is named (G62). The file missing or unreadable leaves an empty book with its
// problem said; it never stops a read.
import fs from "../../site/shim/fs.js";
import path from "../../site/shim/path.js";
import { fileURLToPath } from "../../site/shim/url.js";
import { dataDir } from "../../site/shim/log.js";
import { identityKey, nameKey } from "./names.js";
import { writeFileAtomic } from "../../site/shim/atomic.js";
import { statOnce } from "./file-looks.js";

export const ALIAS_FILE = path.join("players", "aliases.json");
const ID = /^[a-z][a-z0-9.'-]{2,15}$/;

/** Problems with one entry, or null: { bbr_id (a Basketball-Reference id, or null for "no man here"), names: [2+ spellings], how, at }. Pure. */
export function entryProblem(e) {
  if (!e || typeof e !== "object") return "not an object";
  if (!(e.bbr_id === null || (typeof e.bbr_id === "string" && ID.test(e.bbr_id)))) return "its bbr_id is not a Basketball-Reference id or null";
  if (!Array.isArray(e.names) || !e.names.length || !e.names.every((n) => typeof n === "string" && n.trim())) return "its names are not a list of spellings";
  for (const k of ["teams", "box_teams"]) if (e[k] !== undefined && !(Array.isArray(e[k]) && e[k].every((t) => typeof t === "string"))) return `its ${k} are not a list of team codes`;
  return null;
}

/**
 * The lookup over a book's entries: { alias(man) -> { name, names, ids: { bbr } } | null | undefined, conflicts: [words], bad: [words], byName: Map identity key -> entry }. A null-id entry answers
 * null (no man here) only for a man on one of its teams (or any team when it names none). Pure.
 */
export function aliasLookup(entries) {
  const byName = new Map(), clash = new Set(), conflicts = [], bad = [];
  for (const [i, e] of (entries ?? []).entries()) {
    const p = entryProblem(e);
    if (p) { bad.push(`entry ${i + 1} (${Array.isArray(e?.names) ? e.names[0] : "no name"}): ${p}`); continue; }
    for (const n of new Set(e.names.map(identityKey))) {
      const had = byName.get(n);
      if (had && had.bbr_id !== e.bbr_id) { clash.add(n); conflicts.push(`${e.names[0]}: the spelling is stored for ${had.bbr_id ?? "no man"} and for ${e.bbr_id ?? "no man"}, so it joins through neither`); }
      else if (!had) byName.set(n, e); // the same man's earlier entry keeps a spelling both hold (a hand-checked team-less entry is never narrowed by a learned one held to a team)
    }
  }
  for (const n of clash) byName.delete(n);
  const alias = (man) => {
    const e = byName.get(identityKey(man?.name ?? ""));
    if (!e) return undefined;
    if (e.teams?.length && man.team && !e.teams.includes(man.team)) return undefined;
    if (e.bbr_id === null) return null;
    const names = kept(e.names, clash);
    return { name: names[0], names, ids: { bbr: e.bbr_id } };
  };
  return { alias, conflicts, bad, byName, clash };
}
/** An entry's spellings less those two men claim (the clash set): a clashing spelling joins neither man, through any lookup (code review 12-08). Pure. */
const kept = (names, clash) => names.filter((n) => !clash?.has(identityKey(n)));

const REPO_DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data");
/** Where the book is read: the data folder's copy, else the repo's committed copy (a throwaway data folder, as tests and builder copies use, still has the confirmed aliases). */
const bookFile = (root) => {
  const own = path.join(root, ALIAS_FILE);
  try {
    statOnce(own); // one look in a request (file-looks.js): this is asked for every man joined by name
    return own;
  } catch {
    return path.join(REPO_DATA, ALIAS_FILE);
  }
};

/** The file readAliasBook uses now with its time and size ("none" when there is none): the key for an answer kept from the book. Never the book object, which is a new one each call when the file is missing. */
export function aliasBookSig(root = dataDir()) {
  const file = bookFile(root);
  try {
    const s = statOnce(file);
    return `${file}:${s.mtimeMs}:${s.size}`;
  } catch {
    return "none";
  }
}

const cache = { file: null, mtime: null, book: null };
/** The book as stored: { entries, open, lookup (aliasLookup's answer), problem }. Kept by the file's time; a read that fails is an empty book with its problem. */
export function readAliasBook(root = dataDir()) {
  const file = bookFile(root);
  let mtime = null;
  try { mtime = statOnce(file).mtimeMs; } catch (e) { return emptyBook(`the player alias file (data/${ALIAS_FILE.replace(/\\/g, "/")}) is not on this machine (${e.code ?? e.message})`); }
  if (cache.file === file && cache.mtime === mtime) return cache.book;
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return emptyBook(`the player alias file could not be read (${e.message.slice(0, 80)})`); }
  if (!Array.isArray(doc?.men)) return emptyBook("the player alias file has no list of men");
  const lookup = aliasLookup(doc.men);
  const book = { entries: doc.men, open: Array.isArray(doc.open) ? doc.open : [], learn: doc.learn && typeof doc.learn === "object" ? doc.learn : null, lookup, problem: lookup.bad.length ? `${lookup.bad.length} player alias entr${lookup.bad.length === 1 ? "y" : "ies"} could not be read: ${lookup.bad[0]}` : null };
  Object.assign(cache, { file, mtime, book });
  return book;
}
const emptyBook = (problem) => ({ entries: [], open: [], learn: null, lookup: aliasLookup([]), problem });

/** The book's spellings to Basketball-Reference ids for a lookup that has no team (the old ALIAS list's shape: spelling -> bbr id or null): entries held to named teams are left out. */
export function bbrAliases(root = dataDir()) {
  const out = {}, lookup = readAliasBook(root).lookup;
  for (const [, e] of lookup.byName) if (!e.teams?.length) for (const n of kept(e.names, lookup.clash)) out[n] = e.bbr_id;
  return out;
}

/**
 * Another source's spelling of a man (the old box-names.js pair: the first stored spelling whose name key is not his own), or null. team: his team, for an entry held to named teams; box_teams
 * holds only this lookup (the 12-03 code review: a box spelling joins a man's games league-wide by name, so the pairs moved from box-names.js hold on his DraftKings team only).
 */
export function otherSpelling(name, team, root = dataDir()) {
  const { byName, clash } = readAliasBook(root).lookup, e = byName.get(identityKey(name ?? "")), held = e?.box_teams ?? e?.teams;
  if (!e || (held?.length && !held.includes(team))) return null;
  const own = nameKey(name);
  return kept(e.names, clash).find((n) => nameKey(n) !== own) ?? null;
}

const formOf = (e) => [...(e.teams ?? [])].sort().join(","); // an entry's team hold, as mergeEntries compares it
/**
 * Merges confirmed matches into a book's entries: each { bbr_id, names, teams?, how, evidence, at } joins the entry with its id and the same team hold (spellings added, evidence kept), else is
 * added. Returns the new list and the added spellings' count. An addition whose spelling another id holds is not merged and is returned in `refused` (a conflict for the lead). Pure.
 */
export function mergeEntries(entries, additions) {
  const men = (entries ?? []).map((e) => ({ ...e, names: [...e.names] })), refused = [];
  let added = 0;
  for (const a of additions ?? []) {
    if (entryProblem(a)) { refused.push({ ...a, why: entryProblem(a) }); continue; }
    const owner = men.find((e) => e.bbr_id !== a.bbr_id && e.names.some((n) => a.names.some((m) => identityKey(m) === identityKey(n))));
    if (owner) { refused.push({ ...a, why: `a spelling is stored for ${owner.bbr_id ?? "no man"}` }); continue; }
    const known = new Set(men.filter((x) => x.bbr_id === a.bbr_id).flatMap((x) => x.names.map(identityKey)));
    if (a.names.every((n) => known.has(identityKey(n)))) continue; // every spelling already stored for him: nothing new
    const e = men.find((x) => x.bbr_id !== null && x.bbr_id === a.bbr_id && formOf(x) === formOf(a)); // an entry held to teams never grows a team-less one: the hand-checked form stays as it is
    if (!e) { men.push({ ...a, names: [...new Set(a.names)] }); added += new Set(a.names.map(identityKey).filter((k) => !known.has(k))).size; continue; }
    for (const n of a.names) if (!e.names.some((m) => identityKey(m) === identityKey(n))) { e.names.push(n); added++; }
    if (a.evidence && !String(e.evidence ?? "").includes(a.evidence)) e.evidence = e.evidence ? `${e.evidence}; ${a.evidence}` : a.evidence;
  }
  return { men, added, refused };
}

/**
 * What the board's self-check names about the book (board-check.js, G62): { problem, conflicts: [words], open: [{ name, why }], learn: { slate, at, problem } | null }: a file problem, spellings
 * two men claim, the men left in question, and the pull's last learn step when it failed (kept in the book; held in this process when even the book could not be written).
 */
export function aliasCheck(root = dataDir()) {
  const book = readAliasBook(root), learn = unsaved ?? book.learn ?? null;
  return { problem: book.problem, conflicts: book.lookup.conflicts, open: (book.open ?? []).map((o) => ({ name: o?.name ?? null, why: o?.why ?? "a tie" })), learn: learn?.problem ? learn : null };
}

/** An error's words with no path on this computer (a reason shown in the board check never carries one). */
export const noPath = (e) => String(e?.code ? `${e.code}` : e?.message ?? e).replace(/[A-Za-z]:[\\/][^\s'")]*/g, "<path>").replace(/\/(?:Users|home|tmp)\/[^\s'")]*/g, "<path>").slice(0, 120);
let unsaved = null; // a failed learn step whose note the book could not take (the write itself failed): held here until a learn step's note is saved
/** Keeps the learn step's outcome (slate/alias-learn.js): { slate, at, problem } (problem null: it ran). Saved in the book beside its entries; a note the book cannot take is held in this process. */
export function noteLearn(status, root = dataDir()) {
  const book = readAliasBook(root), was = book.learn ?? null;
  if (!status.problem && !was?.problem) { unsaved = null; return; } // nothing to say, nothing to clear: no write
  try { writeAliasBook({ men: book.entries, open: book.open, learn: status.problem ? status : null }, root); unsaved = null; }
  catch (e) { unsaved = { ...status, problem: `${status.problem ?? "the last learn step ran, but its note could not be saved"} (the alias file could not be written: ${noPath(e)})` }; }
}

/** Writes the book (whole, through a temporary file). doc: { men, open, learn? (the pull's last failed learn step) }. */
export function writeAliasBook(doc, root = dataDir()) {
  const file = path.join(root, ALIAS_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = { schema: 1, about: "One entry per man: his Basketball-Reference id and every spelling a source has used for him (server/lib/aliases.js). Written by tools/identity_audit.mjs and the pull's learn step; open: men left in question; learn: the pull's last failed learn step.", men: doc.men, open: doc.open ?? [], learn: doc.learn ?? null };
  writeFileAtomic(file, `${JSON.stringify(body, null, 1)}\n`);
  cache.file = null;
}
