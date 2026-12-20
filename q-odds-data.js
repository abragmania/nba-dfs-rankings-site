// Written by tools/q_odds.mjs --write; never edited by hand. How many rotation men (15 or more minutes a game over their last 5 played) the NBA injury report had Questionable 3 and 6 hours before
// their tip played that night: [played, of], by group (server/board/q-odds.js oddsGroup). Source: the report editions the watcher saved (data/cache/injury-timing/nba.jsonl) against the stored box
// scores (data/boxes). since: the first night counted; as_of: the last.
export const Q_ODDS = Object.freeze({
  source: "saved NBA injury reports against stored box scores (tools/q_odds.mjs)",
  since: "2026-11-03",
  as_of: "2026-12-15",
  hours: {
    3: { back: [32, 36], b2b: [8, 27], late: [13, 26], other: [41, 59] },
    6: { back: [27, 31], b2b: [1, 7], late: [6, 10], other: [46, 75] },
  },
});
