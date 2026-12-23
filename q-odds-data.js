// Written by tools/q_odds.mjs --write; never edited by hand. How many rotation men (15 or more minutes a game over their last 5 played) the NBA injury report or Monster's status list had Questionable
// 3 and 6 hours before their tip played that night: [played, of], by group (server/board/q-odds.js oddsGroup). Source: the report editions the watcher saved (data/cache/injury-timing/nba.jsonl) and
// the saved Monster pages (data/slates/<slate>/news/bbm) against the stored box scores (data/boxes). since: the first night counted; as_of: the last. The app reads data/minutes/q-odds.json, made
// again after each night, before this copy (server/slate/q-counts.js).
export const Q_ODDS = Object.freeze({
  source: "saved NBA injury reports and Monster status lists against stored box scores (tools/q_odds.mjs)",
  since: "2026-11-03",
  as_of: "2026-12-20",
  hours: {
    3: {
      long: [22, 25],
      back: [28, 36],
      one: [22, 33],
      b2b: [9, 27],
      late: [15, 35],
      early: [38, 59],
      leftover_back: [0, 0],
      leftover: [3, 3],
    },
    6: {
      long: [21, 24],
      back: [25, 34],
      one: [23, 37],
      b2b: [2, 9],
      late: [8, 17],
      early: [43, 78],
      leftover_back: [8, 17],
      leftover: [11, 15],
    },
  },
});
