// The stored player aliases (data/players/aliases.json; Adam 10:10 AM 12-08: a man is matched once and stays matched): each entry is one man, his Basketball-Reference id and every spelling
// a source has used for him, with how and when the match was confirmed and its evidence. The one copy of the hand-checked name lists (it replaces board_figures.js ALIAS and box-names.js
// BOX_NAME_ALIASES). Read by every join through server/lib/identity.js; written only by tools/identity_audit.mjs (a confirmed match, or a tie left for the lead under `open`).
// A spelling two entries claim for different men is a conflict: it joins through neither, and the conflict is named (G62). The file missing or unreadable leaves an empty book with its
// problem said; it never stops a read.
// The pull's learn step marks what it writes `learned`: it only ever adds to its own entries, never to one a person made. A person takes a wrong entry out by writing "off": true in it: it then joins
// nobody, and the learn step never stores that spelling for that man again (deleting it would let the next pull learn it back).
import fs from "../../site/shim/fs.js?v=c461315c98b6";
import path from "../../site/shim/path.js?v=c461315c98b6";
import { fileURLToPath } from "../../site/shim/url.js?v=c461315c98b6";
import { dataDir } from "../../site/shim/log.js?v=c461315c98b6";
import { identityKey, sameSuffix, suffixOf } from "./names.js?v=c461315c98b6";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=c461315c98b6";
import { statOnce } from "./file-looks.js?v=c461315c98b6";

export const ALIAS_FILE = path.join("players", "aliases.json");
const ID = /^[a-z][a-z0-9.'-]{2,15}$/;

/** Problems with one entry, or null: { bbr_id (a Basketball-Reference id, or null for "no man here"), names: [2+ spellings], how, at }. Pure. */
export function entryProblem(e) {
  if (!e || typeof e !== "object") return "not an object";
  if (!(e.bbr_id === null || (typeof e.bbr_id === "string" && ID.test(e.bbr_id))))
    return "its bbr_id is not a Basketball-Reference id or null";
  if (!Array.isArray(e.names) || !e.names.length || !e.names.every((n) => typeof n === "string" && n.trim()))
    return "its names are not a list of spellings";
  for (const k of ["teams", "box_teams"])
    if (e[k] !== undefined && !(Array.isArray(e[k]) && e[k].every((t) => typeof t === "string")))
      return `its ${k} are not a list of team codes`;
  return null;
}

/**
 * The lookup over a book's entries: { alias(man) -> { name, names, ids: { bbr }, held (an entry names the team he was asked on), suffix_kept? } | null | undefined, conflicts: [words], bad: [words],
 * byName: Map spelling key (spellKey) -> entry, clash }. A null-id entry answers null (no man here) only for a man on one of its teams (or any team when it names none). A man asked for on a team has the
 * spellings of every entry of his that answers there; an entry marked off answers nobody. Pure.
 */
export function aliasLookup(entries) {
  const byName = new Map(),
    clash = new Set(),
    conflicts = [],
    bad = [],
    holding = new Map(),
    ofMan = new Map(),
    spelt = new Map();
  for (const [i, e] of (entries ?? []).entries()) {
    const p = entryProblem(e);
    if (p) {
      bad.push(`entry ${i + 1} (${Array.isArray(e?.names) ? e.names[0] : "no name"}): ${p}`);
      continue;
    }
    if (e.off) continue;
    ofMan.set(e.bbr_id, [...(ofMan.get(e.bbr_id) ?? []), e]);
    for (const n of new Set(e.names.map((x) => spellKey(e, x)))) {
      holding.set(n, [...(holding.get(n) ?? []), e]);
      const had = byName.get(n);
      if (had && had.bbr_id !== e.bbr_id) {
        clash.add(n);
        conflicts.push(
          `${e.names[0]}: the spelling is stored for ${had.bbr_id ?? "no man"} and for ${e.bbr_id ?? "no man"}, so it joins through neither`,
        );
      } else if (!had) byName.set(n, e); // the same man's earlier entry keeps a spelling both hold (a hand-checked team-less entry is never narrowed by a learned one held to a team)
    }
  }
  for (const n of clash) byName.delete(n);
  const answers = (e, team) => !team || !holdOf(e) || holdOf(e).includes(team);
  /** What entry e says of its man, and on a named team his other entries that answer there with it: their spellings, whether one names the team, and whether one keeps its suffixes. */
  const said = (e, team) => {
    const k = `${e.bbr_id}|${team}`,
      entries = team ? ofMan.get(e.bbr_id).filter((x) => answers(x, team)) : [e];
    if (team && spelt.has(k)) return spelt.get(k);
    const out = {
      names: [...new Set(entries.flatMap((x) => kept(x, clash)))],
      held: Boolean(team && entries.some(holdOf)),
      suffix_kept: entries.some((x) => x.suffix_kept),
    };
    if (team) spelt.set(k, out);
    return out;
  };
  const alias = (man) => {
    const key = identityKey(man?.name ?? ""),
      suffixed = `${key} ${suffixOf(man?.name)}`,
      at = holding.has(suffixed) ? suffixed : key;
    const e = clash.has(at) ? undefined : (holding.get(at) ?? []).find((x) => answers(x, man.team));
    if (!e) return undefined;
    if (e.bbr_id === null) return null;
    const { names, held, suffix_kept } = said(e, man.team);
    return { name: names[0], names, ids: { bbr: e.bbr_id }, held, ...(suffix_kept ? { suffix_kept } : {}) };
  };
  return { alias, conflicts, bad, byName, clash };
}
/** The teams an entry is held to, or null when it holds on any: its teams, else its box_teams (the hand-checked men of 12-08 carry only those). A namesake on another team is never the stored man. */
const holdOf = (e) => (e.teams?.length ? e.teams : e.box_teams?.length ? e.box_teams : null);
/** A spelling as an entry holds it: its identity key, and in an entry marked suffix_kept its suffix too, as that is what sets the man apart (LeBron James Jr. is Bronny James, LeBron James never is). */
const spellKey = (e, name) =>
  e.suffix_kept && suffixOf(name) ? `${identityKey(name)} ${suffixOf(name)}` : identityKey(name);
/** An entry's spellings less those two men claim (the clash set): a clashing spelling joins neither man, through any lookup (code review 12-08). Pure. */
const kept = (e, clash) => e.names.filter((n) => !clash?.has(spellKey(e, n)));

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

const cache = { file: null, mtime: null, book: null, text: null };
/** The book as stored: { entries, open, lookup (aliasLookup's answer), problem }. Kept by the file's time; a read that fails is an empty book with its problem. */
export function readAliasBook(root = dataDir()) {
  const file = bookFile(root);
  let mtime = null;
  try {
    mtime = statOnce(file).mtimeMs;
  } catch (e) {
    return emptyBook(
      `the player alias file (data/${ALIAS_FILE.replace(/\\/g, "/")}) is not on this machine (${e.code ?? e.message})`,
    );
  }
  if (cache.file === file && cache.mtime === mtime) return cache.book;
  let doc, text;
  try {
    text = fs.readFileSync(file, "utf8");
    doc = JSON.parse(text);
  } catch (e) {
    return emptyBook(`the player alias file could not be read (${e.message.slice(0, 80)})`);
  }
  if (!Array.isArray(doc?.men)) return emptyBook("the player alias file has no list of men");
  const lookup = aliasLookup(doc.men);
  const book = {
    entries: doc.men,
    open: Array.isArray(doc.open) ? doc.open : [],
    learn: doc.learn && typeof doc.learn === "object" ? doc.learn : null,
    lookup,
    problem: lookup.bad.length
      ? `${lookup.bad.length} player alias entr${lookup.bad.length === 1 ? "y" : "ies"} could not be read: ${lookup.bad[0]}`
      : null,
  };
  Object.assign(cache, { file, mtime, book, text });
  return book;
}

/**
 * The book's text and which copy it is ("own" or "repo"), for the kept box answers' keys (lib/kept-derived.js): by default the text of the book readAliasBook hands out now (its kept copy, which a
 * look's earlier stat may leave older than the disk; code review of 12-26, item 2), so a key names what the readers really join through; fresh: the file's text on the disk this moment, past any look
 * or kept copy (the key worked out again after the answer, which must match). { whose, text } with text null for an empty book.
 */
export function aliasBookText(root = dataDir(), { fresh = false } = {}) {
  if (!fresh) {
    const book = readAliasBook(root);
    return {
      whose: cache.file === path.join(root, ALIAS_FILE) ? "own" : "repo",
      text: book === cache.book ? cache.text : null,
    };
  }
  const own = path.join(root, ALIAS_FILE),
    file = fs.existsSync(own) ? own : path.join(REPO_DATA, ALIAS_FILE);
  let text = null;
  try {
    text = fs.readFileSync(file, "utf8");
    if (!Array.isArray(JSON.parse(text)?.men)) text = null;
  } catch (e) {
    if (!(e instanceof SyntaxError) && !e?.code) throw e;
    text = null; // a book that cannot be read is the empty book readAliasBook hands out for it
  }
  return { whose: file === own ? "own" : "repo", text };
}
const emptyBook = (problem) => ({ entries: [], open: [], learn: null, lookup: aliasLookup([]), problem });

/** The book's spellings to Basketball-Reference ids for a lookup that has no team (the old ALIAS list's shape: spelling -> bbr id or null): entries held to named teams are left out. */
export function bbrAliases(root = dataDir()) {
  const out = {},
    lookup = readAliasBook(root).lookup;
  for (const [, e] of lookup.byName) if (!e.teams?.length) for (const n of kept(e, lookup.clash)) out[n] = e.bbr_id;
  return out;
}

const formOf = (e) => [...(holdOf(e) ?? [])].sort().join(","); // an entry's team hold, as mergeEntries compares it
/** Whether two entries' spellings are one: the suffix counts where either entry keeps it, so a spelling of LeBron James is never Bronny's LeBron James Jr. Pure. */
const oneSpelling = (a, m, b, n) =>
  identityKey(m) === identityKey(n) && (!(a.suffix_kept || b.suffix_kept) || sameSuffix(m, n));
/** A learned match less the spellings a person marked off for that man (its first name is the board's own, kept beside any that are left), or null when nothing is left to store. Pure. */
function withoutOff(a, men) {
  const off = new Set(men.filter((e) => e.off && e.bbr_id === a.bbr_id).flatMap((e) => e.names.map(identityKey)));
  const left = a.names.filter((n, i) => !off.has(identityKey(n)) || (i === 0 && a.names.length > 1));
  return left.length === a.names.length ? a : left.length > 1 ? { ...a, names: left } : null;
}
/**
 * Merges confirmed matches into a book's entries: each { bbr_id, names, teams?, how, evidence, at } joins the entry with its id and the same team hold (spellings added, evidence kept), else is
 * added. Returns the new list and the added spellings' count. An addition whose spelling another id holds is not merged and is returned in `refused` (a conflict for the lead). A learned addition joins
 * a learned entry only, so a person's entry stays as he wrote it, and a spelling a person marked off for that man is left out of it. Pure.
 */
export function mergeEntries(entries, additions) {
  const men = (entries ?? []).map((e) => ({ ...e, names: [...e.names] })),
    refused = [];
  let added = 0;
  for (const given of additions ?? []) {
    if (entryProblem(given)) {
      refused.push({ ...given, why: entryProblem(given) });
      continue;
    }
    const a = given.learned ? withoutOff(given, men) : given;
    if (!a) continue;
    const owner = men.find(
      (e) => !e.off && e.bbr_id !== a.bbr_id && e.names.some((n) => a.names.some((m) => oneSpelling(a, m, e, n))),
    );
    if (owner) {
      refused.push({ ...a, why: `a spelling is stored for ${owner.bbr_id ?? "no man"}` });
      continue;
    }
    const his = men.filter(
      (x) => !x.off && x.bbr_id === a.bbr_id && (!holdOf(x) || (holdOf(a) ?? []).every((t) => holdOf(x).includes(t))),
    ); // an entry held to his old team does not answer on his new one
    const known = new Set(his.flatMap((x) => x.names.map(identityKey)));
    if (a.names.every((n) => known.has(identityKey(n)))) continue; // every spelling already stored for him: nothing new
    const e = men.find(
      (x) =>
        !x.off && x.bbr_id !== null && x.bbr_id === a.bbr_id && formOf(x) === formOf(a) && (!a.learned || x.learned),
    ); // an entry held to teams never grows a team-less one: the hand-checked form stays as it is
    if (!e) {
      men.push({ ...a, names: [...new Set(a.names)] });
      added += new Set(a.names.map(identityKey).filter((k) => !known.has(k))).size;
      continue;
    }
    for (const n of a.names)
      if (!e.names.some((m) => identityKey(m) === identityKey(n))) {
        e.names.push(n);
        added++;
      }
    if (a.evidence && !String(e.evidence ?? "").includes(a.evidence))
      e.evidence = e.evidence ? `${e.evidence}; ${a.evidence}` : a.evidence;
  }
  return { men, added, refused };
}

const inOrder = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
const byAge = (x, y) =>
  inOrder(String(x.at ?? ""), String(y.at ?? "")) || inOrder(JSON.stringify(x), JSON.stringify(y));
/** Two entries' words as one: the longer when it holds the other, else both. */
const bothWords = (x, y) => (!x || y?.includes(x) ? y : !y || x.includes(y) ? x : `${x}; ${y}`);
/** A book's entries by what each is about: its man, the teams it is held to and whether the pull or a person wrote it. */
function entriesByMan(men) {
  const out = new Map();
  for (const e of men) {
    const about = entryProblem(e)
      ? JSON.stringify(e)
      : `${e.bbr_id ?? `no man: ${e.names.map(identityKey).sort().join(",")}`}|${formOf(e)}|${e.learned === true}`;
    let n = 1;
    while (out.has(`${about}#${n}`)) n++;
    out.set(`${about}#${n}`, e);
  }
  return out;
}
/** One entry changed on either computer, as { one, more }: the spellings and evidence of both; one a person marked off stays off, and what the other holds beside it is kept as an entry of its own (more). */
function mergeEntry(x, y) {
  const [a, b] = [x, y].sort((p, q) => q.names.length - p.names.length || byAge(p, q)); // the fuller one first, so a merge met again changes nothing
  if (JSON.stringify(a) === JSON.stringify(b)) return { one: a, more: [] };
  if (Boolean(a.off) !== Boolean(b.off)) {
    const [off, on] = a.off ? [a, b] : [b, a],
      left = withoutOff(on, [off]);
    return { one: off, more: left ? [left] : [] };
  }
  const one = { ...a };
  for (const [k, v] of Object.entries(b)) if (!Object.hasOwn(one, k)) one[k] = v;
  one.names = [...new Set([...a.names, ...b.names])];
  for (const k of ["how", "evidence"]) if (a[k] || b[k]) one[k] = bothWords(a[k], b[k]);
  return { one, more: [] };
}
/**
 * The books of both computers ({ men, open, learn } as stored), each changed since the other had it, made into one entry by entry; the same two give the same book whichever is named first. The longer
 * book's order stands, the rest after it. What the pull learned on one side only goes in by the rules a pull stores it by (mergeEntries): a man learned on both is there once, and a match whose spelling another
 * man holds is listed under `open`. { doc, refused } or null when either is not a book. Pure.
 */
export function mergeAliasBooks(x, y) {
  if (!Array.isArray(x?.men) || !Array.isArray(y?.men)) return null;
  const [a, b] = [x, y].sort((p, q) => q.men.length - p.men.length || inOrder(JSON.stringify(p), JSON.stringify(q))),
    A = entriesByMan(a.men),
    B = entriesByMan(b.men),
    base = [],
    fresh = [];
  for (const [k, e] of A) {
    if (!B.has(k)) {
      fresh.push(e);
      continue;
    }
    const { one, more } = mergeEntry(e, B.get(k));
    base.push(one);
    fresh.push(...more);
  }
  for (const [k, e] of B) if (!A.has(k)) fresh.push(e);
  fresh.sort(byAge);
  const learned = fresh.filter((e) => e.learned && !e.off && !entryProblem(e));
  base.push(...fresh.filter((e) => !learned.includes(e)));
  const m = mergeEntries(
    base.filter((e) => !entryProblem(e)),
    learned,
  );
  let at = 0;
  const all = base.map((e) => (entryProblem(e) ? e : m.men[at++])); // an entry that cannot be read is kept, for the board check to name
  all.push(...m.men.slice(at));
  const place = new Map([...A.keys()].map((k, i) => [k, i])),
    men = [...entriesByMan(all)]
      .sort(([p], [q]) => (place.get(p) ?? A.size) - (place.get(q) ?? A.size))
      .map(([, e]) => e);
  const lists = [a.open, b.open].map((l) => (Array.isArray(l) ? l : [])),
    asked = (o) => `${o?.name}|${o?.why}`,
    there = new Set(lists[1].map(asked)),
    both = lists[0].filter((o) => there.has(asked(o)));
  const others = [
    ...lists.flat(),
    ...m.refused.map((r) => ({
      name: r.names[0],
      names: r.names,
      team: r.box_teams?.[0] ?? r.teams?.[0] ?? null,
      slate: null,
      why: `not stored: ${r.why}`,
    })),
  ].sort((p, q) => inOrder(JSON.stringify(p), JSON.stringify(q)));
  const said = new Set(),
    open = [...both, ...others].filter((o) => !said.has(asked(o)) && said.add(asked(o)));
  const learn = [a.learn, b.learn].filter(Boolean).sort(byAge).at(-1) ?? null; // a failed step is never hidden by the other computer's good one; the next step that runs clears it
  return { doc: { men, open, learn }, refused: m.refused.length };
}

/**
 * What the board's self-check names about the book (board-check.js, G62): { problem, conflicts: [words], open: [{ name, why }], learn: { slate, at, problem } | null }: a file problem, spellings
 * two men claim, the men left in question, and the pull's last learn step when it failed (kept in the book; held in this process when even the book could not be written).
 */
export function aliasCheck(root = dataDir()) {
  const book = readAliasBook(root),
    learn = unsaved ?? book.learn ?? null;
  return {
    problem: book.problem,
    conflicts: book.lookup.conflicts,
    open: (book.open ?? []).map((o) => ({ name: o?.name ?? null, why: o?.why ?? "a tie" })),
    learn: learn?.problem ? learn : null,
  };
}

/** An error's words with no path on this computer (a reason shown in the board check never carries one). */
export const noPath = (e) =>
  String(e?.code ? `${e.code}` : (e?.message ?? e))
    .replace(/[A-Za-z]:[\\/][^\s'")]*/g, "<path>")
    .replace(/\/(?:Users|home|tmp)\/[^\s'")]*/g, "<path>")
    .slice(0, 120);
let unsaved = null; // a failed learn step whose note the book could not take (the write itself failed): held here until a learn step's note is saved
/** Keeps the learn step's outcome (slate/alias-learn.js): { slate, at, problem } (problem null: it ran). Saved in the book beside its entries; a note the book cannot take is held in this process. */
export function noteLearn(status, root = dataDir()) {
  const book = readAliasBook(root),
    was = book.learn ?? null;
  if (!status.problem && !was?.problem) {
    unsaved = null;
    return;
  } // nothing to say, nothing to clear: no write
  try {
    writeAliasBook({ men: book.entries, open: book.open, learn: status.problem ? status : null }, root);
    unsaved = null;
  } catch (e) {
    unsaved = {
      ...status,
      problem: `${status.problem ?? "the last learn step ran, but its note could not be saved"} (the alias file could not be written: ${noPath(e)})`,
    };
  }
}

/** The book's text as its file holds it. doc: { men, open, learn? (the pull's last failed learn step) }. Pure. */
export function aliasBookFile(doc) {
  const body = {
    schema: 1,
    about:
      "One entry per man: his Basketball-Reference id and every spelling a source has used for him (server/lib/aliases.js). Written by tools/identity_audit.mjs and the pull's learn step; open: men left in question; learn: the pull's last failed learn step. An entry marked learned was written by the pull; to take one out, add \"off\": true to it (a deleted one can be learned again).",
    men: doc.men,
    open: doc.open ?? [],
    learn: doc.learn ?? null,
  };
  return `${JSON.stringify(body, null, 1)}\n`;
}
/** Writes the book (whole, through a temporary file). doc: aliasBookFile's. */
export function writeAliasBook(doc, root = dataDir()) {
  const file = path.join(root, ALIAS_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, aliasBookFile(doc));
  cache.file = null;
}
