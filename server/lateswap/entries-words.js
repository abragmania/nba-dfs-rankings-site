// The Entries page's words. The engine it shares with the old screens says "spot", which on this page is a lineup's name or its place, so each
// sentence is put in this page's words on its way out (slate/entries-route.js) and stays as it is for the old screens. Pure.

const WORDS = [
  [
    /The Lineups tab took this spot's lineup back; answer that on the Entries screen before this entry goes in a file\./g,
    "This entry's lineup was taken back on your Lineups page. Keep it, or put back what DraftKings has, before this entry goes in a file.",
  ],
  [/\bThe spot already holds this lineup\./g, "It already holds this lineup."],
  [/\bso this spot was not re-filled\b/g, "so this lineup was not rolled"],
  [/\b(Cash|GPP) spot figures\b/g, "$1 figures"],
  [/\b(Cash|GPP) spots do not re-fill\b/g, "$1 lineups are not rolled"],
  [/\b(Cash|GPP) spots\b/g, "$1 lineups"],
  [/\bsplit them into separate spots\b/g, "give them separate lineup names"],
  [/\bSplit them into another spot\b/g, "Give them another lineup name"],
  [/\bNo such spot: /g, "There is no lineup called "],
  [/\bNo spot called\b/g, "There is no lineup called"],
  [/\bentries-to-spots map\b/g, "list of entries and their names"],
  [/\b(this|that|the) spot\b/gi, "$1 lineup"],
  [/\bspot name(s?)\b/g, "lineup name$1"],
  [/\bspot(s?)\b/g, "lineup name$1"],
  [/\bThe Lineups tab\b/g, "Your Lineups page"],
  [/\bthe Lineups tab\b/g, "your Lineups page"],
  [/ in entry \d+\b/g, ""], // the page never shows an entry's number
  [/\bcannot be written at\b/g, "cannot go in at"],
];
const TOUCHED = /\bspots?\b|\bthe Lineups tab\b| in entry \d|\bcannot be written at\b/i; // any of them may apply
/** The parts of an answer that hold a sentence, or a list of them. Everything else (names, labels, his rules' names, the file) goes out as it is. */
const SENTENCES = new Set([
  "refused",
  "said",
  "why",
  "reason",
  "reasons",
  "note",
  "notes",
  "marksNotes",
  "error",
  "block",
  "dkWhy",
  "uniqueWhy",
  "warning",
  "frozen",
]);
const forPattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One sentence in this page's words: pageWords(names) -> (text) -> text. names: the lineup names in use. One with "spot" in it, and anything in
 * quotes, is his own word and stays.
 */
export function pageWords(names = []) {
  const his = names.filter((n) => /\bspots?\b/i.test(n)).sort((a, b) => b.length - a.length),
    kept = new RegExp(`(${['"[^"]*"', ...his.map(forPattern)].join("|")})`);
  return (text) =>
    TOUCHED.test(text)
      ? text
          .split(kept)
          .map((part, i) => (i % 2 ? part : WORDS.reduce((t, [from, to]) => t.replace(from, to), part)))
          .join("")
      : text;
}

/** A whole answer with every sentence in it put through `words`. */
export function answerInWords(value, words, sentence = false) {
  if (typeof value === "string") return sentence ? words(value) : value;
  if (Array.isArray(value)) return value.map((v) => answerInWords(v, words, sentence));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, answerInWords(v, words, SENTENCES.has(k))]));
}
