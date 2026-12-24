// Who is Bench+ (Adam 1:43 PM 12-20): 20 or more minutes a game over his last 10 games off the bench, the recent ones weighing most, at least 5 of them. The one answer to who is Bench+ (Adam, 12-15), over the same games everywhere: every team's this season (minutes/season-ledger.js roleRows). minutes-plan.js reads it for the
// role word, the predictor's profile (minutes-predictor.js), the depth build and refresh for the depth file's role, the usual-role read (minutes/roles.js), the Bench+ suggestions and
// the Console's fallback roles (slate/role-figures.js). Pure; tests/minutes_rules.test.mjs, tests/one_rule_each.test.mjs.
//  A game counts off the bench only when its box says he did not start (started false); a game with no start flag is left out and counted, never read as a bench game (the review of 11-18).

export const BENCH_PLUS_MEAN = 20;
export const BENCH_PLUS_MIN_GAMES = 5;
/** The games off the bench read, the newest first, and each one's weight against the one after it. */
export const BENCH_PLUS_LAST = 10;
export const BENCH_PLUS_FADE = 0.85;
const EPS = 1e-9,
  r1 = (v) => Math.round(v * 10) / 10,
  games = (n) => `${n} game${n === 1 ? "" : "s"}`;

/** The mean of his last BENCH_PLUS_LAST games off the bench (minutes, oldest first), each weighing BENCH_PLUS_FADE of the one after it; null with none. Pure. */
function recentMean(mins) {
  const last = mins.slice(-BENCH_PLUS_LAST).reverse(),
    w = last.map((_, i) => BENCH_PLUS_FADE ** i);
  return last.length ? last.reduce((s, v, i) => s + v * w[i], 0) / w.reduce((s, x) => s + x, 0) : null;
}

/**
 * Whether a man is Bench+ by default: recentMean is BENCH_PLUS_MEAN or more and he has at least BENCH_PLUS_MIN_GAMES games off the bench this season. rows: [{ date, min (overtime-scaled), started
 * (true, false, or unknown) }]; read: false when no box-score game of his was read (box scores unusable, or he is not matched to them). Returns { ok, mean (null with none), n, unknown, words }. Pure.
 */
export function benchPlusBy(rows, { read = true } = {}) {
  if (!read) return { ok: false, mean: null, n: 0, unknown: 0, words: "no box-score games read" };
  const off = rows
      .filter((r) => r.started === false)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .map((r) => r.min),
    unknown = rows.filter((r) => r.started !== true && r.started !== false).length;
  const n = off.length,
    mean = recentMean(off),
    left = unknown ? `; ${games(unknown)} with no start flag left out` : "";
  if (n < BENCH_PLUS_MIN_GAMES)
    return {
      ok: false,
      mean,
      n,
      unknown,
      words: `${games(n)} off the bench this season, under the ${BENCH_PLUS_MIN_GAMES} needed${left}`,
    };
  const ok = mean >= BENCH_PLUS_MEAN - EPS,
    shown = !ok && r1(mean) >= BENCH_PLUS_MEAN ? (Math.floor(mean * 100) / 100).toFixed(2) : String(r1(mean)); // floored: 19.96 and 19.996 never read as "20 ... under the 20 needed"
  const words = `${shown} a game in his last ${Math.min(n, BENCH_PLUS_LAST)} games off the bench`;
  return {
    ok,
    mean,
    n,
    unknown,
    words: ok ? `${words}${left}` : `${words}, under the ${BENCH_PLUS_MEAN} needed${left}`,
  };
}
