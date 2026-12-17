// Men who do not really get in (Adam 1:29 PM 12-16), behind its own setting. A plain bench man who in IDLE_MOST or more of his last IDLE_GAMES games here was sat by his coach, healthy, or put in for under
// TOKEN_MIN minutes holds no minutes while the coach has his usual number of rotation men without him: he is out of the rotation and takes nothing of the deep bench's minutes, and what he held stays with the
// rotation men, who are cut that much less in the fit to 240. With fewer rotation men healthy than the coach uses, or more than IDLE_OUTS regulars out, nobody is held out and the next man plays as before.
// Left alone, as under the one-sit rule (predictor-alloc.js satBehind): a man in the five, a Bench+ man, a usual starter, a man on tonight's injury report, one Adam marked or dragged up; and here also a man
// with few games to read (R25) and one on the return ramp, whose short nights are not the coach's word on his place, and one Adam typed minutes for or has a standing override on. With no injury report
// read for the team tonight nobody is held out.
// Every game from 11-10 on, off to on (12-17): this season 482 team games, mean miss 4.202 to 4.140, bench men projected 12 to 24 4.776 to 4.733. 8% of the men held out (39 of 500) played 10 or more, so misses
// of 10+ rose 494 to 500. 2025-26, when every "Did Not Play" still counted as healthy (it has no saved injury reports, so now only its token nights count): 2,166 team games, 4.646 to 4.620 and 5.371 to 5.373.
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the server's reads are server/minutes/idle-inputs.js. Tests: tests/idle_bench.test.mjs.
import { satBehind } from "./predictor-alloc.js";

export const IDLE_BENCH = "on"; // "off" | "on"; on: Adam's yes 10:54 AM 12-17
export const IDLE_MODES = Object.freeze(["off", "on"]);
export const IDLE_GAMES = 5;
export const IDLE_MOST = 3;
/** Under this many minutes is a token night, the end of a decided game: Denver's Diallo, Nnaji and Tyus Jones had 3 and 4 in the two games before 12-15 and then did not play. */
export const TOKEN_MIN = 5;
/**
 * The most regulars Out (close-minutes.js regularsOut) for anyone to be held out. With more a coach reaches down his bench: such men, the rotation full by count, played 2.3 and 2.8 a game with none and one out
 * in 2025-26, its sits counted without a report (817 and 1,047 men, 2.2 projected for both), 4.1 with two (496, 2.8) and 6.0 with three or more (295, 4.1).
 */
export const IDLE_OUTS = 1;

const isCount = (v) => Number.isInteger(v) && v >= 0;

/**
 * The team's input for the predictor's (predictor-inputs.js), as plain JSON: { men: [[id, { n (his last games here, IDLE_GAMES at most), idle (how many of them he sat healthy or had a token night) }]] },
 * only the men with one; null with the setting off. A game he was away from is left out, and so is a sit on a day with no injury report read to say he was healthy: the box writes the same "Did Not Play"
 * for a hurt man. games: minutes-predictor.js teamGames', oldest first. read: whether tonight's report was read for this team; without it a hurt man cannot be told from a healthy one, so nobody may be
 * held out: { men: [], no_report: true }, said in the team's notes. Pure.
 */
export function idleInput({ mode, games, ids, read }) {
  if (mode !== "on") return null;
  if (!read) return { men: [], no_report: true };
  const lines = new Map((ids ?? []).map((id) => [id, []]));
  for (const g of games) {
    for (const p of g.players) lines.get(p.id)?.push(p.raw < TOKEN_MIN);
    for (const id of [...(g.sat_healthy ?? []), ...(g.under_minute ?? [])]) lines.get(id)?.push(true);
  }
  const men = [...lines].map(([id, all]) => {
    const xs = all.slice(-IDLE_GAMES);
    return [id, { n: xs.length, idle: xs.filter(Boolean).length }];
  });
  return { men: men.filter(([, m]) => m.idle > 0) };
}

/** The input read back for projectTeam: Map id -> { n, idle }, or null with it off. his: Set of the ids with minutes of Adam's own in force, whom the rule leaves alone (minutes-plan.js hisMinutes). Pure. */
export const idleOf = (input, his = new Set()) =>
  Array.isArray(input?.men) ? new Map(input.men.filter(([id, m]) => id && !his.has(id) && isCount(m?.n) && isCount(m?.idle))) : null;

/**
 * The men who may be held out tonight: Map id -> { n, idle }. idle: idleOf's; calls: satBehind's { listed, marked, order }; but(id): the men never held out (the five, R25's and the ramp's). Whether one is
 * held out is the allocation's, by how many rotation men there are (predictor-alloc.js restedMen). Pure.
 */
export function idleMen(idle, profile, calls, but) {
  const sat = [...(idle ?? [])].filter(([id, m]) => m.idle >= IDLE_MOST && !but(id)).map(([id]) => id),
    plain = satBehind({ ...profile, last: { sat } }, calls);
  return new Map([...plain].map((id) => [id, idle.get(id)]));
}

/** His why-line words. Pure. */
export const idleWords = (m) => `sat healthy or played under ${TOKEN_MIN} minutes in ${m.idle} of his last ${m.n} games here: no minutes while the rotation is filled without him`;
