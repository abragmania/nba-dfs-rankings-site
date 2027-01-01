// A player's name as a matching key, on its own so the pages can make it too: the browser is served server/board/ only. server/lib/names.js builds its keys on it and is what the server's own code imports.
const SUFFIX = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

/** A name in lower-case words with accents and punctuation dropped: { toks, suffix } (the generational suffix taken off the end, or null). Pure. */
export function nameParts(name) {
  const toks = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, "")
    .split(/\s+/)
    .filter(Boolean);
  let suffix = null;
  while (toks.length > 1 && SUFFIX.has(toks[toks.length - 1])) suffix = toks.pop();
  return { toks, suffix };
}
/** "Marvin Mims Jr." -> "marvinmims". Pure. */
export const nameKey = (name) => nameParts(name).toks.join("");
