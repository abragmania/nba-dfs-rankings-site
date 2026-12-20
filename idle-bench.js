// Men who do not really get in (Adam 1:29 PM 12-16; RULES R46): who sat healthy or had a token night in most of his last games. Who of them is held at no minutes tonight is rotation-tonight.js's, with everyone left
// alone there. With no injury report read for the team tonight nobody is held out.
// Every game from 11-10 on, off to on (12-17): this season 482 team games, mean miss 4.202 to 4.140, bench men projected 12 to 24 4.776 to 4.733. 8% of the men held out (39 of 500) played 10 or more, so misses
// of 10+ rose 494 to 500. 2025-26, when every "Did Not Play" still counted as healthy (it has no saved injury reports, so now only its token nights count): 2,166 team games, 4.646 to 4.620 and 5.371 to 5.373.
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the server's reads are server/minutes/idle-inputs.js. Tests: tests/idle_bench.test.mjs.
export const IDLE_GAMES = 5;
export const IDLE_MOST = 3;
/** Under this many minutes is a token night, the end of a decided game: Denver's Diallo, Nnaji and Tyus Jones had 3 and 4 in the two games before 12-15 and then did not play. */
export const TOKEN_MIN = 5;
/**
 * The most regulars Out (rotation-tonight.js regularsOut) for anyone to be held out. With more a coach reaches down his bench: such men, the rotation full by count, played 2.3 and 2.8 a game with none and one out
 * in 2025-26, its sits counted without a report (817 and 1,047 men, 2.2 projected for both), 4.1 with two (496, 2.8) and 6.0 with three or more (295, 4.1).
 */
export const IDLE_OUTS = 1;
/**
 * A man with this many minutes or more in each of his last BACK_GAMES games here is back in the rotation, so he is not held out (Adam 5:28 PM 12-18), unless a regular whose absence got him in plays tonight.
 * Every game from 11-10 to 12-17 (490 team games): 8, 10 and 12 are level, mean miss 4.211 to 4.212 against 4.211 without the rule; it frees 9, 4 and 2 held men, and the exception never came up.
 */
export const BACK_MIN = 10;
export const BACK_GAMES = 2;

const isCount = (v) => Number.isInteger(v) && v >= 0;

/**
 * The team's input for the predictor's (predictor-inputs.js), as plain JSON: { men: [[id, { n (his last games here, IDLE_GAMES at most), idle (how many of them he sat healthy or had a token night), back
 * (backOf's, only with one) }]] }, only the men with an idle game. A game he was away from is left out, and so is a sit on a day with no injury report read to say he was healthy: the box writes the same
 * "Did Not Play" for a hurt man. games: minutes-predictor.js teamGames', oldest first. read: whether tonight's report was read for this team; without it a hurt man cannot be told from a healthy one, so
 * nobody may be held out: { men: [], no_report: true }, said in the team's notes. shares(a, b): the two men share a DraftKings position; nameOf(id): his name. Pure.
 */
export function idleInput({ games, ids, read, shares = () => false, nameOf = (id) => id }) {
  if (!read) return { men: [], no_report: true };
  const lines = new Map((ids ?? []).map((id) => [id, []]));
  for (const g of games) {
    const away = g.away ?? [];
    for (const p of g.players) lines.get(p.id)?.push({ min: p.raw, away });
    for (const id of [...(g.sat_healthy ?? []), ...(g.under_minute ?? [])]) lines.get(id)?.push({ min: 0, away });
  }
  const mates = (id) => [...lines.keys()].filter((x) => x !== id && shares(id, x)).map((x) => [x, nameOf(x)]);
  const men = [...lines].map(([id, all]) => {
    const xs = all.slice(-IDLE_GAMES),
      back = backOf(xs, () => mates(id));
    return [id, { n: xs.length, idle: xs.filter((x) => x.min < TOKEN_MIN).length, ...(back ? { back } : {}) }];
  });
  return { men: men.filter(([, m]) => m.idle > 0) };
}

/** His last BACK_GAMES games here when each was real minutes: { mins (whole minutes, for the words), without: [[id, name]] of the mates away from all of them }, else null. Whether one is a regular playing tonight is backIn's. Pure. */
function backOf(xs, mates) {
  const last = xs.slice(-BACK_GAMES);
  if (last.length < BACK_GAMES || last.some((x) => x.min < BACK_MIN)) return null;
  return { mins: last.map((x) => Math.round(x.min)), without: mates().filter(([id]) => last.every((x) => x.away.includes(id))) };
}

/**
 * Whether his last two games bring him back: { in, words }, or null when he has no such games or the input was saved before they were carried. Not in when a man away from both is playing tonight:
 * returned(id), a regular of the team (rotation-tonight.js). Pure.
 */
export function backIn(m, returned) {
  if (!Array.isArray(m?.back?.mins)) return null;
  const who = (m.back.without ?? []).find(([id]) => returned(id));
  if (who) return { in: false, words: `held: his two games came while ${who[1]} was out, and he is back` };
  return { in: true, words: `back in: ${m.back.mins.join(" and ")} minutes in his last two games` };
}

/** The input read back for projectTeam: Map id -> { n, idle }, or null with it off. his: Set of the ids with a usual or cap override of Adam's in force, whom the rule leaves alone (minutes-plan.js hisFigures). Pure. */
export const idleOf = (input, his = new Set()) =>
  Array.isArray(input?.men) ? new Map(input.men.filter(([id, m]) => id && !his.has(id) && isCount(m?.n) && isCount(m?.idle))) : null;

/** His why-line words. Pure. */
export const idleWords = (m) => `sat healthy or played under ${TOKEN_MIN} minutes in ${m.idle} of his last ${m.n} games here: no minutes while the rotation is filled without him`;
