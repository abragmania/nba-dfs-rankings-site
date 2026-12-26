// What a man's newest Monster status card does to the lineup read's Out claims (Adam 11-13): a Doubtful card counts as Out (minutes 0, his minutes to teammates as an Out man's), a Probable or Playing
// card counts as In, and an upgrade (Out or Doubtful to Probable, Playing, Available) takes effect on the first read that holds the card. Probable alone changes nothing: he is In. A newer Questionable card
// ends a Doubtful claim, and an Out older than it as an IN word does (Adam 3:49 PM 12-21; questionLifts says which Questionable can): he plays, but is not marked In. Pure.
// withCardStatus returns the read with: monster_news.out gaining the men whose newest card says Doubtful (detail "Doubtful: <body part>"; claimsFor/newsOutsOf/makeProposals read them like any Out claim);
// a lineup page that was read before that card and lists him in its five has him flagged Out in that page ("Doubtful (card)") so the older five does not dispute the newer word; the news page's Out claim and
// the lineup pages' Out flags dropping a man whose newest card is an IN word and is newer than that page's last read (a page read after the card is the later word and stands); news_upgrades { id: { word, at, from } }
// (always present, {} when empty) naming every man whose newest card is an IN word over an older Doubtful or Out card, for the reversal (news-reverse.js); and card_status_skipped [{ id, name, why }] for every
// card set aside (G62). TwoGun's status never decides here (Adam 11-19, 3:18 PM ET: our own feeds only); a man in `typed` (his own typed number, minutes or S) is never made
// Doubtful. Adam's own Out mark is not in the read and is never touched. A card with no DraftKings id is not acted on (as for any Out).
// The page's own status squares (monster_news.statuses) act as the cards do, the later word winning between the two (news-status.js statusEntries). A square says what it was before (`was`), so a man
// whose square turned from Doubtful is an upgrade though no card ever said Doubtful. The slate teams' squares tied to no man of the board are named in status_unmatched [{ name, team, word }].
import { cardWord, newestStatusCards, questionLifts, statusEntries, cleanBody } from "./news-status.js?v=ca5eaaab3a6a";
import { isOut } from "./figures.js?v=ca5eaaab3a6a";
import { LINEUP_KEYS, keptMs, withFreshness } from "./lineup-proposals.js?v=ca5eaaab3a6a";

/** Whether a source's block was last read well before `at` (unknown: no, the page then stands). */
const readBefore = (fl) => (key, team, at) => {
  const ms = keptMs(fl, key, fl.teams?.[team]?.[key]);
  return Number.isFinite(ms) && ms < at;
};
const IN_WORDS = new Set(["Available", "Probable"]); // cardWord maps Playing to Available

/** The Doubtful note of a card: "Doubtful: hamstring". */
const doubtfulDetail = (card) => {
  const part = cleanBody(cleanBody(card.body)?.split(/\s+-\s+/)[0]);
  return part ? `Doubtful: ${part}` : "Doubtful";
};

/** latest: the lineup read; players: the slate's men (dk_id, injury_status, status_since) or []; typed: Set of dk_ids he typed minutes, a number or an S mark on. Returns a new read (the argument is not changed), or the argument itself when there are no cards. */
export function withCardStatus(latest, { players = [], typed = new Set() } = {}) {
  const cards = statusEntries(latest?.monster_news);
  const status_unmatched = cards
    .filter((c) => c.list && c.dk_id == null && latest.teams?.[c.team])
    .map((c) => ({ name: c.name, team: c.team, word: cardWord(c) }));
  const plain = () => ({ ...latest, news_upgrades: {}, card_status_skipped: [], status_unmatched }); // no card to act on: the same shape, nothing in it
  if (!cards.length) return plain();
  const news = latest.monster_news,
    newsUsable = news.status === "ok" || (news.last_good_at && Array.isArray(news.out));
  if (!newsUsable) return plain(); // a news read that failed and kept nothing gives no claim to add or drop
  void players; // kept in the signature for its callers; TwoGun's status on them is not read (Adam 11-19)
  const read = structuredClone(latest),
    upgrades = {},
    skipped = [],
    fl = withFreshness(latest, Number.MAX_SAFE_INTEGER); // each page's last good read, whatever its age
  if (!Array.isArray(read.monster_news.out)) read.monster_news.out = [];
  const tableAt = Date.parse(news.fetched_at ?? news.last_good_at ?? ""); // when the news page's own status table was read
  const atOf = (c) => Date.parse(c?.at ?? "");
  const skip = (card, why) =>
    skipped.push({ id: String(card.dk_id), name: card.name ?? null, why, ...(card.list ? { list: true } : {}) });
  /** His square on the status list, standing at `word` now, said something `test` accepts just before. */
  const squareWas = (id, word, test) =>
    cards.some((c) => c.list && String(c.dk_id) === id && cardWord(c) === word && test({ label: c.was }));
  /** Drops his Outs that are older than the card, from the news page's list and the lineup pages: the sources dropped ([] with none), or null when the news page's own Out is the later word. */
  const endOuts = (id, card, word) => {
    const from = [],
      at = atOf(card),
      listed = read.monster_news.out.filter((m) => String(m.id) === id);
    // The news page's own status list is the later word when his Out turned on it after the card (out_since, tools/lineups_read.mjs outSinceMap); a card newer than the start of that run wins. A read from before out_since was kept: the list's read time against the card.
    const cardWins = (e) => {
      const since = Date.parse(e.out_since ?? "");
      return Number.isFinite(since) ? at > since : tableAt < at;
    };
    if (listed.some((e) => !cardWins(e))) {
      skip(card, "the news page's own status list turned him Out after the card, so the Out stays");
      return null;
    } // before any page block is touched
    if (listed.length) {
      read.monster_news.out = read.monster_news.out.filter((m) => String(m.id) !== id);
      from.push("monster_news");
    }
    for (const key of LINEUP_KEYS) {
      const b = read.teams?.[card.team]?.[key];
      if (!b || !readBefore(fl)(key, card.team, at)) continue; // a page read after the card is the later word
      const wasOut = (b.men ?? []).filter((m) => String(m.id) === id && m.status === "Out");
      for (const m of wasOut) {
        m.status_was = "Out";
        m.status = word === "Available" ? "Playing" : word;
      }
      const mnp = Array.isArray(b.may_not_play) ? b.may_not_play.filter((m) => String(m.id) !== id) : null;
      if (mnp && mnp.length !== b.may_not_play.length) {
        b.may_not_play = mnp;
        from.push(key);
      }
      if (wasOut.length) from.push(key);
    }
    return [...new Set(from)];
  };
  const lifts = questionLifts(cards);
  for (const [id, card] of newestStatusCards(cards)) {
    const word = cardWord(card),
      at = atOf(card);
    if (!word || !Number.isFinite(at)) continue; // an Out card gives no word: it blocks an older IN (newestStatusCards) and adds nothing
    // TwoGun's status, and DraftKings' that reaches us through it, neither stands over a card nor sets one aside (Adam 11-19, 3:18 PM ET): a card is judged against our own feeds only
    if (word === "Doubtful") {
      if (typed.has(id)) {
        skip(card, "you typed minutes, a number or an S mark on him");
        continue;
      }
      if (!read.monster_news.out.some((m) => String(m.id) === id))
        read.monster_news.out.push({
          name: card.name,
          team: card.team,
          id,
          match: card.match ?? "exact",
          status: "Out",
          detail: doubtfulDetail(card),
          doubtful: true,
        });
      for (const key of LINEUP_KEYS) {
        // a five read before the card does not dispute the later word (the later-word test, as for an IN card), and a five only projected never does, whenever read: the pages keep a Doubtful man in it by habit,
        // and of 17 rotation men Doubtful 3 hours before tip none played (Adam 12-21). A confirmed five read later stands.
        const b = read.teams?.[card.team]?.[key];
        if (!b || (b.confirmed && !readBefore(fl)(key, card.team, at))) continue;
        for (const m of (b.men ?? []).filter((x) => String(x.id) === id && x.status !== "Out")) {
          m.status_was = m.status ?? null;
          m.status = "Out";
          m.flag = card.list ? "Doubtful (status list)" : "Doubtful (card)";
        }
      }
    } else if (word === "Questionable") {
      // Adam 11-13: a Questionable card after a Doubtful one puts him back at once, playable (his minutes come back) but not marked In: an upgrade for the reversal, no claim.
      const before = cards
        .filter((c) => String(c.dk_id) === id && cardWord(c) && atOf(c) < at)
        .sort((x, y) => atOf(y) - atOf(x))[0];
      const wasDoubtful = squareWas(id, word, (c) => cardWord(c) === "Doubtful");
      if (wasDoubtful || (before && cardWord(before) === "Doubtful"))
        upgrades[id] = { word, at, from: ["monster_news_card"] };
      const lift = lifts.get(id),
        from = lift ? endOuts(id, lift, word) : null;
      if (from?.length) upgrades[id] = { word, at: atOf(lift), from };
    } else if (IN_WORDS.has(word)) {
      const bad = (c) => isOut(c.label) || cardWord(c) === "Doubtful";
      const olderBad = cards.some((c) => String(c.dk_id) === id && bad(c) && atOf(c) < at) || squareWas(id, word, bad);
      const from = endOuts(id, card, word);
      if (!from) continue;
      if (olderBad && !from.length) from.push("monster_news_card"); // nothing to remove (a Doubtful card made no claim in the read), but he was Doubtful or Out and is not now
      if (from.length) upgrades[id] = { word, at, from };
    }
  }
  read.news_upgrades = upgrades;
  read.card_status_skipped = skipped;
  read.status_unmatched = status_unmatched;
  return read;
}
