// The rotation test, one copy (R40, Adam 4:05 PM 12-14: a DNP counts only toward whether a man is in the rotation, never in a minutes mean). The depth build (server/slate/depth-build.js
// recentOf) and the minutes predictor's rotation pick (rotation-tonight.js, through minutes-predictor.js profileFromGames' `gate`) both call it, so the chart and the predictor judge a man
// alike (the lead's brief of 12-14: Dailyn Swain, out of the rotation on the built chart, was still put in the predictor's rotation). Pure, no imports: the page loads it.

// rot_min 10 / rot_share 0.5 (Adam 3:34 PM 12-14) and rot_mean 8 (chosen on the 2027 boxes on 12-14: 10+ in half his games alone took in men averaging 6.3 minutes, a garbage-time spread of
// spot nights; 8 keeps every chart-oor man who averages 15+ in the rotation, Hendricks 22.9, Conwell 23.4, Javon Small 15.0, Hawkins 19.0); last 10 games, min_games 3, decay 0.85 per game back.
// Moved here from depth-build.js's BUILD on 12-14 (BUILD spreads these, so the depth build reads the same numbers).
export const GATE = Object.freeze({ last: 10, min_games: 3, rot_min: 10, rot_share: 0.5, rot_mean: 8, decay: 0.85 });

/** The recency-weighted mean of minutes listed newest first (weight cfg.decay per game back). */
export const weightedMean = (mins, cfg = GATE) => {
  let w = 0,
    s = 0;
  mins.forEach((m, i) => {
    const x = cfg.decay ** i;
    w += x;
    s += x * m;
  });
  return w > 0 ? s / w : 0;
};

/**
 * One man's rotation call from his minutes in his last available games, newest first (a game he played, or one the coach sat him in at 0; a game he was inactive, injured or away for is not
 * his and is never in the list). Only the first cfg.last are read. { n (games read), ten (games with cfg.rot_min or more), sat (games at 0), mean (recency weighted, a DNP as 0: the rotation
 * call only, R40), rotation: true when ten is at least cfg.rot_share of n and mean is cfg.rot_mean or more; false otherwise; null with fewer than cfg.min_games games (too few to judge) }. Pure.
 */
export function rotationGate(mins, cfg = GATE) {
  const xs = mins.slice(0, cfg.last);
  if (!xs.length) return { n: 0, ten: 0, sat: 0, mean: 0, rotation: null };
  const mean = weightedMean(xs, cfg),
    ten = xs.filter((m) => m >= cfg.rot_min).length,
    sat = xs.filter((m) => m === 0).length;
  return {
    n: xs.length,
    ten,
    sat,
    mean,
    rotation: xs.length < cfg.min_games ? null : ten >= xs.length * cfg.rot_share && mean >= cfg.rot_mean,
  };
}

/** The gate's words for a man it keeps out of the rotation (G62), e.g. "out of the rotation: 10+ minutes in 3 of his last 10 games"; his mean is added when it, not the count, failed. */
export const gateWords = (g, cfg = GATE) =>
  `out of the rotation: ${cfg.rot_min}+ minutes in ${g.ten} of his last ${g.n} games${g.ten >= g.n * cfg.rot_share ? `, ${g.mean.toFixed(1)} a game counting the games he sat` : ""}`;
