// One look at each of the many files an answer is checked against (12-15: a board load asked Windows for the time of the same 1,700 box scores up to five times, 4,300 calls in all). Outside a look
// every call here goes to the disk, as before. Inside one (withLook, one request's work in one go) a file is looked at once and every reader of it gets that one answer, so a load also sees one state
// of the box folder from end to end. The looks of the files the last load asked about can be made beforehand, all at once and off the server's one thread (openLook). A look lasts for its one run and
// is never carried to the next request, so a changed file is seen by the first request after the change.
// recordReads (server/minutes/engine-cache.js) is told of every look made here, held or not, so an answer it keeps still knows every file it was made from.
import fs from "../../site/shim/fs.js?v=9162ceb0d5f7";
import path from "../../site/shim/path.js?v=9162ceb0d5f7";

let look = null; // path -> { stat } or { error }, while a look is open
let watcher = null; // recordReads' ear: { note(kind, path, answer, re), part(reader, arg), settled(file, save), statSync, readdirSync } (the last two: the unwatched fs calls)
let lastAsked = []; // the files the last look was asked about: what openLook looks at for the next one

/** Puts recordReads' ear in place and gives back the one that was there. */
export function setLookWatcher(next) {
  const was = watcher;
  watcher = next;
  return was;
}

// ---------- what a run takes out of a file that holds more ----------
// His Console work and his board numbers sit in one file each (scenarios.json, overrides.json), rewritten whole by every save of his, and our minutes engine takes only a little out of them: his In and
// Out calls with the news's role flips, and whether he typed a number on a Doubtful man or on a man off the board. An answer kept from such a read stands on what was taken: while the files are
// untouched it stands, and once one is rewritten the part is worked out again from the files as they are. Any other read of the same file is still watched as the file it is, so a reader that does not
// say what it takes costs a fresh run, never a wrong answer.

/**
 * A reader whose answer, not its files, is what a kept answer depends on. read(arg): the reader, which takes everything it answers from arg and from files it opens whatever they hold. sign(value): the
 * text of all that was taken. stands(value, sig): whether a later reading still says what sig says (by default: the same text). late: sign only when the run has ended, for a value that notes what it
 * is asked. Returns the reader.
 */
export function takenPart(
  read,
  { sign = JSON.stringify, stands = (value, sig) => sign(value) === sig, late = false } = {},
) {
  const reader = { read, sign, stands, late };
  return (arg) => (watcher?.part ? watcher.part(reader, arg) : read(arg));
}

/** A run's own save of `file` that leaves its answer as a fresh run would give it, so the answer may be kept once the save has landed. save() may throw: the run is then not kept. */
export const settledSave = (file, save) => (watcher?.settled ? watcher.settled(file, save) : save());

/**
 * The disk's own folder listing and file look, for housekeeping in a folder the run itself fills (lib/kept-derived.js pruning): never noted as something the answer was made from. Noted, the next kept
 * file of the same run would make the answer look out of date, and every such run was made twice.
 */
export const unwatched = {
  readdirSync: (p) => (watcher?.readdirSync ?? fs.readdirSync)(p),
  statSync: (p) => (watcher?.statSync ?? fs.statSync)(p),
};

function ask(p) {
  try {
    return { stat: (watcher?.statSync ?? fs.statSync)(p) };
  } catch (error) {
    return { error };
  }
}

/** A file's answer, { stat } or { error }: the open look's when there is one, else the disk's now. p: an absolute path. */
export function lookAt(p) {
  if (!look) return ask(p);
  let hit = look.held.get(p);
  if (!hit) {
    hit = ask(p);
    look.held.set(p, hit);
  }
  look.asked.add(p);
  return hit;
}

/** make()'s answer once in the open look under key, so every reader in one request's work gets the one answer (lib/kept-derived.js folder prints); outside a look, make() now. */
export function lookMemo(key, make) {
  if (!look) return make();
  if (!look.memo.has(key)) look.memo.set(key, make());
  return look.memo.get(key);
}

/** fs.statSync through the open look. */
export function statOnce(file) {
  const p = path.resolve(file),
    got = lookAt(p);
  watcher?.note("held", p, got);
  if (got.error) throw got.error;
  return got.stat;
}

/** The names in a folder that match re, sorted. An answer kept from this read depends on these names only, so another file landing in the folder does not touch it. Throws as readdirSync does. */
export function listNames(dir, re) {
  const p = path.resolve(dir),
    names = matching((watcher?.readdirSync ?? fs.readdirSync)(p), re);
  watcher?.note("names", p, names, re);
  return names;
}
export const matching = (names, re) => names.filter((n) => re.test(n)).sort();

/** Looks at every file the last look was asked about, at once and without holding the server's thread. Gives what withLook starts from. */
export async function openLook(files = lastAsked) {
  const held = new Map();
  if (typeof fs.stat !== "function") return held; // the public site's stand-in (site-src/shim/fs.js) holds its files in memory: nothing to look at beforehand, each is looked at when asked for
  await new Promise((resolve) => {
    let left = files.length;
    if (!left) resolve();
    for (const p of files)
      fs.stat(p, (error, stat) => {
        held.set(p, error ? { error } : { stat });
        left--;
        if (!left) resolve();
      });
  });
  return held;
}

/**
 * Runs fn (synchronous: nothing else runs meanwhile) with one look at each file. held: openLook's answer, made for this request, or null; a file not in it is looked at when first asked for. Inside an
 * open look fn runs on that one. fn must not rewrite a file it reads through statOnce: it would not see its own change.
 */
export function withLook(held, fn) {
  return withSharedLook(sharedLook(held), fn);
}

/**
 * One look for a request whose work is done in several runs with other requests answered between them (his save: console-route.js sendSaved), so its second run does not ask the disk again for what
 * the first one asked. It holds the files as they stood when first asked for, as one long run would. What the request itself writes must be let go of before the next run (forgetUnder).
 */
export const sharedLook = (held = null) => ({ held: new Map(held ?? []), asked: new Set(), memo: new Map() });
/** Lets go of every file of a shared look under the folder dir, and of everything worked out from its files: the next run looks at them again. */
export function forgetUnder(shared, dir) {
  const under = path.resolve(dir) + path.sep;
  for (const p of shared.held.keys()) if (p.startsWith(under)) shared.held.delete(p);
  shared.memo.clear();
}
/** withLook on a shared look (sharedLook). Inside an open look fn runs on that one. */
export function withSharedLook(shared, fn) {
  if (look) return fn();
  look = shared;
  try {
    return fn();
  } finally {
    if (look.asked.size) lastAsked = [...look.asked];
    look = null;
  }
}
