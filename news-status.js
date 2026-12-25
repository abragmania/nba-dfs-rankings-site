// Which injury status a board row shows when the news and TwoGun disagree (Adam, 11-10, after Jarrett Allen's IN at 6:12 PM ET reached the news panel and not his row).
// RULE (11-10): a man's newest Monster news card that gives a status (Playing = Available, Questionable, Doubtful, Probable) is the ruling the row shows, in place of TwoGun's injury_status, with these exceptions:
// (1) TwoGun's status stands when it last changed AFTER the card: `tgSince` is the time of the earliest saved pull in the unbroken run of his current status (status-since.js walks the pulls back, a move to calm
// counts, a minutes-only pull after a move does not reset it), so a Q card at 4:30 then TwoGun Available at 6:00 shows Available, and a Playing card at 4:30 then TwoGun Doubtful at 5:00 stays Doubtful through a
// minutes-only pull at 5:30. A TwoGun status that has been the same since before the card is a lag and never beats it, however old the card. With no `tgSince` (no saved pulls) the card wins. (2) A card never overrides
// TwoGun's Out, and a news ruling is never shown for a man the board holds Out (the console's Out, news-applied or Adam's own: viewOut), so a news IN cannot hide an Out he has. (3) A card that says what TwoGun already
// says changes nothing. A stale lineup read gives no card (the caller passes none). Where a lineup page's own flag and a card disagree, the one read or reported later wins (teamModel). A news Out still beats his typed
// numbers and S, and Adam's own Out is never touched: this file only changes the word shown. Pure.

const WORDS = [
  [/^playing$/i, "Available"],
  [/^question/i, "Questionable"],
  [/^doubt/i, "Doubtful"],
  [/^probable$/i, "Probable"],
];
import { isOut } from "./figures.js?v=17beba72ef44";
const same = (a, b) =>
  String(a ?? "")
    .trim()
    .toLowerCase() ===
  String(b ?? "")
    .trim()
    .toLowerCase();
const calm = (s) => !String(s ?? "").trim() || same(s, "Available");

/** The status word a card gives, or null when its label is not a status the row shows (Out, Note, Starting, Has Returned ...). */
export const cardWord = (card) => WORDS.find(([re]) => re.test(String(card?.label ?? "")))?.[1] ?? null;

/** card: the man's newest card ({ label, body, at }); tgStatus: TwoGun's injury_status; tgSince: ms TwoGun's current status last changed (status-since.js) or null; viewOut: the board holds him Out.
 *  Returns { word, at, note } for the status to show in place of TwoGun's, or null to keep TwoGun's. */
export function newsRuling({ card, tgStatus, tgSince = null, viewOut = false }) {
  const word = cardWord(card);
  const at = Date.parse(card?.at ?? "");
  if (!word || !Number.isFinite(at) || viewOut) return null;
  if (isOut(tgStatus)) return null;
  if (Number.isFinite(tgSince) && tgSince > at) return null;
  if (same(word, tgStatus) || (calm(word) && calm(tgStatus))) return null;
  return { word, at, note: statusNote(card) };
}

const PLAY_PHRASE = /\b(?:not\s+)?expected\s+to\s+play\b/gi; // Probable already means "expected to play" and Doubtful "not expected to play": a note never repeats them (Adam 11-13)
const EDGE = /^[\s,;:.\-–—]+|[\s,;:.\-–—]+$/g;
/** A card's body without the play phrases and the separators they leave; null when nothing is left. */
export function cleanBody(body) {
  const s = String(body ?? "")
    .replace(PLAY_PHRASE, " ")
    .replace(/\s*([,;])(?:\s*[,;])+/g, "$1")
    .replace(EDGE, "")
    .replace(/\s+/g, " ")
    .trim();
  return s || null;
}
/** The short note a status card gives a row: "Probable: ankle" or "Doubtful: hamstring" (status, then the body part; the coach's sentence after " - " is left to the hover), else the card's words, else its badge word. null with no card. */
export function statusNote(card) {
  if (!card) return null;
  const word = cardWord(card);
  if (word === "Probable" || word === "Doubtful") {
    const part = cleanBody(cleanBody(card.body)?.split(/\s+-\s+/)[0]);
    return part ? `${word}: ${part}` : word;
  }
  return cleanBody(card.body) ?? card.word ?? null;
}

/**
 * Everything on Monster's news page that gives a man a status before his game: its news cards, then its status list's Doubtful, Questionable, Probable and Playing squares (tools/lineups_read.mjs
 * statusEntry, marked `list`, timed by when his run of that status began). Read this where a status is judged; news shown as news reads the cards alone. A read saved before the squares were kept has
 * the cards only. Pure.
 */
export function statusEntries(news) {
  const gone = new Map(
    (Array.isArray(news?.ended) ? news.ended : []).map((e) => [String(e.dk_id), Date.parse(e.at ?? "")]),
  ); // the list dropped his Doubtful square: a Doubtful card from before then is over too
  return [
    ...(Array.isArray(news?.cards) ? news.cards : []).filter(
      (c) => !(cardWord(c) === "Doubtful" && c.dk_id != null && Date.parse(c.at ?? "") < gone.get(String(c.dk_id))),
    ),
    ...(Array.isArray(news?.statuses) ? news.statuses : []),
  ];
}

/** Monster's words on a square that only carries an earlier game's tag over: nobody has said a thing about tonight yet. */
export const CARRIED_OVER = /status for next game not specified/i;
/**
 * A Monster card or square that names no status for the next game: its "Questionable (undetermined)" label. That is Monster's default after an injury, not an announcement, so it never ends a carried
 * Out or brings an Out man back (Adam 3:08 and 3:14 PM 12-24: out until announced back, never guess a return); it may still be shown as news. The label alone decides: Monster writes "status for next
 * game not specified yet" on nearly every square, so a Probable, Playing, plain Questionable or Doubtful label still counts whatever its words (the lead, 12-24). Pure.
 */
export const unspecified = (e) => /\(undetermined\)/i.test(String(e?.label ?? ""));
/** The words a man held Out over such a square shows after his Out's reason. Pure. */
export const unspecifiedWords = (e) =>
  `Monster: ${String(e?.label ?? "").trim() || "a status"}, next game not specified`;
/**
 * The Questionable card or square that can end an Out, by dk_id (Adam 3:49 PM 12-21: a card newer than the Out puts him back at once): his newest one, unless a later card or square says otherwise. A
 * Questionable that only carries an earlier game's tag over never does, nor a square already on the day's first saved page, whose start nobody knows. entries: statusEntries'. Pure.
 */
export function questionLifts(entries) {
  const words = (e) => `${e.body ?? ""} ${e.detail ?? ""}`,
    counts = (e) =>
      cardWord(e) !== "Questionable" || (!CARRIED_OVER.test(words(e)) && (!e.list || e.start_seen === true));
  return new Map(
    [...newestStatusCards((entries ?? []).filter(counts))].filter(([, e]) => cardWord(e) === "Questionable"),
  );
}

/**
 * The newest status-giving card or square of each man, by dk_id: one with no time never wins. A newer Out card is kept too (it gives no word, so it blocks an older IN). A square newer than a card that
 * says the same keeps the card's fuller words, at the square's time.
 */
export function newestStatusCards(cards) {
  const by = new Map();
  for (const c of cards ?? []) {
    if (c?.dk_id == null || !(cardWord(c) || isOut(c.label))) continue;
    const t = Date.parse(c.at ?? "");
    if (!Number.isFinite(t)) continue;
    const old = by.get(String(c.dk_id));
    if (old && t <= Date.parse(old.at)) continue;
    const sameWord = c.list && old && !old.list && cardWord(old) === cardWord(c);
    by.set(String(c.dk_id), sameWord ? { ...old, at: c.at } : c);
  }
  return by;
}
