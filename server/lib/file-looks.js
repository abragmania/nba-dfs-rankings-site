// One look at each of the many files an answer is checked against (12-15: a board load asked Windows for the time of the same 1,700 box scores up to five times, 4,300 calls in all). Outside a look
// every call here goes to the disk, as before. Inside one (withLook, one request's work in one go) a file is looked at once and every reader of it gets that one answer, so a load also sees one state
// of the box folder from end to end. The looks of the files the last load asked about can be made beforehand, all at once and off the server's one thread (openLook). A look lasts for its one run and
// is never carried to the next request, so a changed file is seen by the first request after the change.
// recordReads (server/minutes/engine-cache.js) is told of every look made here, held or not, so an answer it keeps still knows every file it was made from.
import fs from "../../site/shim/fs.js";
import path from "../../site/shim/path.js";

let look = null; // path -> { stat } or { error }, while a look is open
let watcher = null; // recordReads' ear: { note(kind, path, answer, re), statSync, readdirSync } (the unwatched fs calls)
let lastAsked = []; // the files the last look was asked about: what openLook looks at for the next one

/** Puts recordReads' ear in place and gives back the one that was there. */
export function setLookWatcher(next) {
  const was = watcher;
  watcher = next;
  return was;
}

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
  if (look) return fn();
  look = { held: new Map(held ?? []), asked: new Set() };
  try {
    return fn();
  } finally {
    if (look.asked.size) lastAsked = [...look.asked];
    look = null;
  }
}
