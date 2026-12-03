// The minutes predictor's return prior (Adam's yes 10:06 AM 11-25, the predictor's feeding order: "minutes limits for men back from injury"; Adam's 11-12 yes: a man back from 5 or more games out is
// judged on the games since his return). A man in his first K games back from an absence of 3 or more of his team's games (consecutive team games he did not play in, after at least 3 he did) is held
// to ratio x his recency-weighted mean over the games before the absence: min(his projection, ratio x that mean), never a raise. projectTeam (predictor-core.js) applies it as a cap in the fit to 240,
// so the minutes it frees go where the fit already sends them (the rest of the rotation, in proportion, each to his own cap). Pure, no file or environment reads: the page loads this file.

/**
 * Measured 11-29 on the season's boxes to 11-28 (286 games; scratch measurement, the builder's report): a man's minutes (team scaled to 240) in his 1st, 2nd and 3rd games back over his pre-absence
 * mean (half-life 7 days back from his last game before it), as the minutes-weighted mean ratio. Men with a pre-absence mean of 15 or more (rot): back from 3-4 games 0.801 (n 23), 0.933 (20),
 * 0.893 (17); 5-9 games 0.952 (9), 1.000 (7), 1.205 (6); 10+ games 0.540 (1), none, none; all three buckets 0.838 (33), 0.950 (27), 0.975 (23). A cell with under 20 absences (5-9, 10+, and the
 * 3-4 bucket's 3rd game) takes the all-bucket figure. Men under 15 played more than their mean on return (all men, all buckets: 0.985, 1.026, 1.075), so the cap would not bind and they are left alone.
 * k: games back capped; rot: the pre-absence mean a man needs to be capped; buckets: from (absence length in team games) and r (the ratio for his 1st, 2nd, ... game back); hl: the pre-absence
 * mean's half-life in days: a second copy of minutes-predictor.js RECENCY_PRIOR.hl (7), kept here because that file reads node modules and this one is loaded by the page (code review 11-29, item 5).
 */
export const RETURN_PRIOR = Object.freeze({
  k: 3, rot: 15, hl: 7,
  buckets: Object.freeze([Object.freeze({ from: 3, r: Object.freeze([0.801, 0.933, 0.975]) }), Object.freeze({ from: 5, r: Object.freeze([0.838, 0.950, 0.975]) }),
    Object.freeze({ from: 10, r: Object.freeze([0.838, 0.950, 0.975]) })]),
});
// Graded 11-29 (average miss / 10+ misses; off to on). The replay (tools/minutes_predictor_replay.mjs --return: the learner's chain, allocation and recency on, 4,684 men to 11-28): k 3 4.407 / 377
// to 4.422 / 381 (to 11-13 4.423 / 211 to 4.440 / 210; 11-14 on 4.390 / 166 to 4.404 / 171), the 83 men it could touch 4.270 / 5 to 5.247 / 6; k 2 4.417 / 379; k 1 4.412 / 377 (11-14 on 166 to
// 168; its 33 men 4.783 to 5.612). The scoreboard's 25 nights 10-29 to 11-27 (tools/minutes_backtest.mjs): k 3 predictor 4.583 / 392 to 4.585 / 393, three-way blend 4.505 / 384 to 4.506 / 383,
// board 4.539 / 392 to 4.538 / 391, the 31 men it held 5.608 / 5 to 6.620 / 5; k 1 predictor 4.578 / 389, later half 170 to 168, three-way 4.503 / 384, but its 17 held men 6.517 to 6.580.
// Off: every k raised the replay's average miss, and the men it held were missed by more in both tools (the predictor already projects a man back from an absence about as low as he plays).
export const RETURN_PRIOR_DEFAULT_ON = false; // the replay's average miss rose at every k and the men it held were missed by more (replay and scoreboard, 11-29)
export const RETURN_MIN_APPS = 3; // games he must have played here before an absence counts

/** A YYYY-MM-DD date as a day number (one copy: minutes-predictor.js imports it; code review 11-29, item 5). Pure. */
export const dayNum = (d) => Date.parse(`${d}T00:00:00Z`) / 86400000;

/**
 * One man's return state over his team's games (teamGames' form, date order): { absent, back, pre } for his latest absence of at least the shortest bucket's length after RETURN_MIN_APPS games
 * played: absent, its length in team games; back, the games he has played since (0: he has not played since, so tonight would be his first game back); pre, his recency-weighted mean (hl days back
 * from his last game before it) over every game he played before it. null with no such absence. A game he played is one where he is in the box's players (minutes above 0). Pure.
 */
export function returnState(games, id, hl = RETURN_PRIOR.hl, minRun = RETURN_PRIOR.buckets[0].from) {
  let apps = 0, run = 0, runApps = 0, runPre = 0, last = null, state = null;
  const played = []; // [day, minutes] of his games so far
  const meanNow = () => {
    let ws = 0, wm = 0;
    for (const [d, m] of played) { const w = Math.pow(0.5, (last - d) / hl); ws += w; wm += w * m; }
    return ws > 0 ? wm / ws : 0;
  };
  for (const g of games) {
    const p = g.players.find((x) => x.id === id);
    if (!p) {
      if (run === 0) { runApps = apps; runPre = apps ? meanNow() : 0; }
      run += 1;
      continue;
    }
    if (run >= minRun && runApps >= RETURN_MIN_APPS) state = { absent: run, back: 0, pre: runPre };
    if (state) state.back += 1;
    run = 0; apps += 1; last = dayNum(g.date); played.push([last, p.min]);
  }
  if (run >= minRun && runApps >= RETURN_MIN_APPS) state = { absent: run, back: 0, pre: runPre };
  return state;
}

/** Every man's return state over the team's games (returnState), for the profile (minutes-predictor.js profileFromGames): Map id -> state, only the men with one. Pure. */
export function returnStates(games) {
  const ids = new Set(games.flatMap((g) => g.players.map((p) => p.id))), out = new Map();
  for (const id of ids) { const s = returnState(games, id); if (s) out.set(id, s); }
  return out;
}

/**
 * Tonight's cap for a man from his return state: { cap, ratio, game (his game back tonight, 1 for the first), absent, pre } when the prior is on (cfg), he is in his first cfg.k games back and his
 * pre-absence mean is cfg.rot or more; else null. The ratio is his absence's bucket's (the longest bucket it reaches) for his game back. Pure.
 */
export function returnCap(state, cfg) {
  if (!cfg || !state || !(state.back < cfg.k) || !(state.pre >= cfg.rot)) return null;
  const bucket = [...cfg.buckets].filter((b) => state.absent >= b.from).sort((a, b) => b.from - a.from)[0];
  const ratio = bucket?.r[Math.min(state.back, bucket.r.length - 1)];
  if (!Number.isFinite(ratio)) return null;
  return { cap: ratio * state.pre, ratio, game: state.back + 1, absent: state.absent, pre: state.pre };
}

/** The brief's form: from the team's game list and a man's id, tonight's cap (returnCap of returnState), or null. Pure. */
export const returnFor = (games, id, cfg) => returnCap(returnState(games, id, cfg?.hl ?? RETURN_PRIOR.hl), cfg);

/** His why-line words when the cap held his figure (G62). */
export const returnWords = (c) => `back ${c.game === 1 ? "tonight" : `${c.game - 1} game${c.game === 2 ? "" : "s"}`} from ${c.absent} games out, held to ${c.cap.toFixed(1)} (x${c.ratio.toFixed(2)} his ${c.pre.toFixed(1)} before)`;

/** A profile's return states as plain JSON for the page, and back (predictor-core.js profileToJson / profileFromJson). Pure. */
export const returnToJson = (m) => (m ? [...m] : null);
export const returnFromJson = (j) => (j ? new Map(j) : null);

/**
 * The return prior's setting from an environment value (minutes-predictor.js returnSetting passes NBADFS_MINUTES_RETURN): "on", "off", or values ("k=1,rot=15"; a value left out keeps
 * RETURN_PRIOR's), which turn it on; unset or "" RETURN_PRIOR_DEFAULT_ON. Returns the setting, or null for off. Any other value, or a value that is not a number 0 or more, throws, naming it.
 */
export function returnSettingOf(env) {
  if (env === "on") return RETURN_PRIOR;
  if (env === "off") return null;
  if (env === undefined || env === "") return RETURN_PRIOR_DEFAULT_ON ? RETURN_PRIOR : null; // unset; any other value is on, off or values, else it throws (code review 11-29, item 1)
  if (typeof env !== "string" || !env.includes("=")) throw new Error(`NBADFS_MINUTES_RETURN: "${env}" is not on, off or a return value (k, rot)`);
  const cfg = { ...RETURN_PRIOR };
  for (const part of env.split(",")) {
    const [k, v] = part.split("=").map((s) => s.trim());
    if (!["k", "rot"].includes(k) || !v || !(Number(v) >= 0)) throw new Error(`NBADFS_MINUTES_RETURN: "${part}" is not on, off or a return value (k, rot)`);
    cfg[k] = Number(v);
  }
  return Object.freeze(cfg);
}
