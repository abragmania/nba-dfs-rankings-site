// The near-best Cash lineups as the Cash ranks' answer carries them to the page (lineup/near-optimal.js makes them, cash-rank.js rankedLineup reads them): thousands of lineups at every press, so each
// is eight letters in one text instead of a list of numbers, a quarter of the size. Pure: the worker, the page and the record at lock run it.
const SIZE = 8; // men in a lineup
const BASE = 48; // the letter of place 0; JSON escapes only one place above it

/**
 * { ids (the men used, each once), worth (each one's number the lineups were worked on), sets (the text, best lineup first, a letter per man: his place in ids) }. list: lineups as eight places in
 * men; men: the search's pool; obj: the number. Pure.
 */
export function packSets(list, men, obj) {
  const at = new Map();
  const placeOf = (i) => {
    if (!at.has(i)) at.set(i, at.size);
    return at.get(i);
  };
  const sets = list.map((set) => String.fromCharCode(...set.map((i) => BASE + placeOf(i)))).join(""),
    used = [...at.keys()].map((i) => men[i]);
  return { ids: used.map((p) => p.dk_id), worth: used.map(obj), sets };
}

/** The lineups of a packed text, each as eight places in its ids, best first; [] with none. Pure. */
export function unpackSets(packed) {
  const text = packed?.sets ?? "",
    out = [];
  for (let i = 0; i + SIZE <= text.length; i += SIZE)
    out.push(Array.from({ length: SIZE }, (_, k) => text.charCodeAt(i + k) - BASE));
  return out;
}
