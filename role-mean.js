// A man's mean in one role, the one copy (RULES R40): over games he played, the recent ones weighing most, his nights cut short out. The predictor, the plan, the Console's role flips and the usual five all read it.
// Pure, no file or environment reads (the page loads this file).
/** A blowout: decided by this many points or more (Adam 2:11 PM 12-10). */
export const BLOWOUT_MIN = 20;

/** A role mean's recency (Adam 7:03 PM 12-14, Coby White's ramp: 25.1 over 16 starts, his last six 30 to 33): each game one further back weighs this much of the one after it, as the rotation
 *  gate weighs its games (rotation-gate.js GATE.decay); over games he played only (R40). */
export const ROLE_DECAY = 0.85;
/** The recency-weighted mean of values listed oldest first: the newest weighs 1, each one before it ROLE_DECAY of the next; null with none. Pure. */
export function decayMean(mins, k = ROLE_DECAY) {
  let s = 0,
    w = 0,
    x = 1;
  for (let i = mins.length - 1; i >= 0; i--) {
    s += x * mins[i];
    w += x;
    x *= k;
  }
  return w > 0 ? s / w : null;
}

/** A night cut short (Adam 5:13 PM 12-15): a regular's game CUT_UNDER or more minutes under his usual, the median of his other games in the role (CUT_OTHERS or more of them), that was a blowout or was
 *  followed by an absence from his team's next game. It says nothing of his role. The usual must be CUT_USUAL or more: a bench man's short night in either is ordinary. */
export const CUT_USUAL = 20;
export const CUT_UNDER = 10;
export const CUT_OTHERS = 3;
/** What can cut a game short, in words, or null; an absence on `before` (a date) or later is not known yet. */
const cutBy = (g, before) =>
  Math.abs(g.margin) >= BLOWOUT_MIN ? "blowout" : g.missed_next && (!before || g.missed_next < before) ? "missed the next game" : g.hurt && (!before || g.hurt <= before) ? "left hurt" : null; // hurt: day-reports.js markHurt (Adam 5:45 PM 12-19)
/**
 * One role's games without his nights cut short. games: [{ min, margin (the final one, either sign), missed_next (the date of his team's next game when he was away from it, markMissed) }]; before: a
 * date, the games as known that day; null: every game given. All of them when fewer than CUT_OTHERS would be left: one or two long nights are too few to stand for him (Precious Achiuwa 11-02, 37.8 off
 * two starts). Pure.
 */
export function withoutCutShort(games, before = null) {
  const kept = games.filter((g) => {
    if (!cutBy(g, before)) return true;
    const others = games.filter((o) => o !== g).map((o) => o.min).sort((a, b) => a - b),
      mid = others.length >> 1,
      usual = others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2;
    return others.length < CUT_OTHERS || usual < CUT_USUAL || usual - g.min < CUT_UNDER;
  });
  return kept.length < CUT_OTHERS ? games : kept;
}
/** A man's mean in one role, his games oldest first: the recent ones weigh most and a night cut short is out; null with none. Pure. */
export const roleMean = (games, before = null) => decayMean(withoutCutShort(games, before).map((g) => g.min));
/** The middle of games listed oldest first, the recent ones weighing most as in decayMean: one odd night does not move it. Pure. */
function recentMiddle(games) {
  const by = games.map((g, i) => [g.min, ROLE_DECAY ** (games.length - 1 - i)]).sort((a, b) => a[0] - b[0]),
    all = by.reduce((s, [, w]) => s + w, 0);
  let sum = 0,
    prev = null;
  for (const [v, w] of by) {
    const at = (sum + w / 2) / all;
    if (at >= 0.5) return prev ? prev.v + ((v - prev.v) * (0.5 - prev.at)) / (at - prev.at) : v;
    prev = { v, at };
    sum += w;
  }
  return prev.v;
}
// A starter's mean sits under what he plays in a normal game, since a foul-trouble or lopsided night pulls it down and nothing pulls it up. Half the gap, tested over 42 nights: the whole gap put stars too high.
export const START_RAISE = 0.5;
/** The games of weight his mean keeps in the middle he is raised toward, so a few starts do not decide it. */
export const START_KEEP = 3;
/** What a starter's mean is raised: START_RAISE of the way to the middle of his starts that were no blowout; 0 when that is not above it, or with no such start. games: his starts, oldest first. Pure. */
export function startRaise(games, before = null) {
  const own = roleMean(games, before),
    normal = games.filter((g) => !(Math.abs(g.margin) >= BLOWOUT_MIN));
  if (own === null || !normal.length) return 0;
  return Math.max(0, START_RAISE * ((normal.length * recentMiddle(normal) + START_KEEP * own) / (normal.length + START_KEEP) - own));
}
/** The last games in a role whose plain mean stops the starter floor (predictor-core.js). */
export const LAST_GAMES = 5;
/** The plain mean of a man's last LAST_GAMES games in one role, oldest first, the same nights cut short out as in roleMean: { n (how many it is over), avg }, or null with none. Pure. */
export function lastMean(games, before = null) {
  const last = withoutCutShort(games, before).slice(-LAST_GAMES);
  return last.length ? { n: last.length, avg: last.reduce((s, g) => s + g.min, 0) / last.length } : null;
}
/** Its words, so no game goes unsaid (G62), e.g. "left out: 22 min 12-05 (blowout)"; "" with none. */
export const cutShortWords = (games, before = null) => {
  const kept = new Set(withoutCutShort(games, before)),
    out = games.filter((g) => !kept.has(g)).map((g) => `${Math.round(g.min)} min ${g.date.slice(5)} (${cutBy(g, before)})`);
  return out.length ? `left out: ${out.join(", ")}` : "";
};
/** Marks, on each man's last game for the team, that he was away from this one (missed_next). last: a Map the caller keeps over the teams' games, oldest first; away: the ids away from this game (a coach's
 *  did-not-play is not away); rows: Map id -> his row of it. */
export function markMissed(last, { team = "", date, away, rows }) {
  for (const id of away) {
    const g = last.get(team)?.get(id);
    if (g) g.missed_next = date;
  }
  last.set(team, rows);
}

/** A starter's usual minutes (Adam 4:20-4:23 PM 12-04, "give starters starter minutes"): the mean of all his starts this season, every team's, at regulation scale (minutes-predictor.js profileFromGames' season); null
 *  with no start this season. Pure. */
export function starterUsual(profile, id) {
  const m = profile.byId.get(id);
  return m && m.startN > 0 && Number.isFinite(m.startAvg) ? m.startAvg : null;
}
