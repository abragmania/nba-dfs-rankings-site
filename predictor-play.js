// The minutes predictor's chance-to-play estimate (Adam's ok of 7:44 PM 11-29 to "a chance-to-play estimate" for end-of-bench men; his aim, "is there any way we can make this work w/o the
// rotation men coming out low?"). The allocation (predictor-alloc.js benchBase) already counts the games the coach sat a bench man as 0, so his figure is an expected value, chance times minutes:
// a hedge spread over every healthy fringe man. The coach then sits some of them, and the rotation comes out low by what the hedge took. This is the yes-or-no call per man: a healthy man not in
// tonight's five whose chance to play is under the cut gets 0, and the fit to 240 (projectTeam, predictor-core.js) puts his minutes on the men who play. A man above the cut keeps his figure as the
// allocation has it (his chance is counted once there, never again here). A man in tonight's five, a man with no game here (carried from another team or last season) and a man with no figure are
// never touched; Adam's typed or locked minutes replace the blend's figure after it (figures.js), so they are never touched either. Pure, no file or environment reads: the page loads this file.
import { dayNum } from "./predictor-return.js"; // one copy

/**
 * The chance (a logistic in two things known before tip): his share of the games he was available for here that he played (listed did-not-play counts as available and not played; inactive as not
 * available; only games since his first game played here), weighted by recency with a half-life of hl days; and his slack: the team's usual count of men who play (the mean count of men who played
 * in its games here) minus his place among tonight's healthy men by their figures (1 for the highest, the five included). Chance = 1 / (1 + e^-(a + rec x share + slack x slack)).
 * Measured 11-29 on the season's boxes to 11-28 (scratch, the builder's report; the replay's chain, open view: 3,286 healthy men not in the five with a game here, 762 of them sat): area under
 * the curve, tuning window (to 11-13) / later window (11-14 on), plain share 0.756 / 0.772, recency share 0.754 / 0.782, played his last game 0.634 / 0.669, his last three 0.715 / 0.748, slack
 * 0.780 / 0.774, regulars Out tonight 0.521 / 0.531, healthy men tonight against the usual count 0.551 / 0.576; recency share and slack together 0.787 / 0.792, and adding the last game, the last
 * three or the regulars Out moved it under 0.005. a, rec and slack are that fit on the tuning window. Nobody is a sure sitter: the lowest groups still played about 4 in 10 (slack under -2: 0.40
 * of 155; recency share under 0.2: 0.49 of 63), so a cut only pays where a man's chance is under a half (a 0 is then nearer what he plays than any hedge, on the average miss).
 * cut: the chance under which he gets 0; keep 1: the cut never leaves fewer healthy men with a figure than the team usually plays (rounded), the lowest chances cut first (a thin night, several
 * regulars Out: their places move the fringe men up and the slack term raises their chance; keep is the floor under that).
 */
// Graded 11-29 (average miss / 10+ misses, off to on), regraded after code review 11-29 item 1 (a cut man out of the Out men's split too): the replay's figures did not move at its three decimals,
// the back-test's predictor went 4.57 to 4.58 on its average, the rest as before. The replay's open view (tools/minutes_predictor_replay.mjs --play: the learner's chain, live settings otherwise, boxes to 11-28; 5,507 men):
// cut set on the tuning window, the only one of 0.40, 0.45, 0.46, 0.47, 0.48, 0.49, 0.50, 0.55, 0.60 lowering both there: 0.46, 4.579 / 268 to 4.577 / 267 (0.45 4.579 / 265, 0.50 4.571 / 269);
// later window 4.851 / 283 to 4.835 / 281; all 4.710 / 551 to 4.702 / 548; 214 men set to 0, 97 of whom played; men who played 20+ real minutes, average signed miss -2.212 to -2.146 (2,720
// men). keep 0 changed under 0.002 and two misses. The standing view does not move (the learner knows who played). The nightly back-test (node tools/minutes_backtest.mjs, then with
// NBADFS_PREDICTOR_PLAY=on, 11-29; 25 nights 10-29 to 11-27; 4,068 men): predictor 4.58 / 392 to 4.58 / 399, three-way blend 4.51 / 384 to 4.50 / 385, board 4.54 / 392 to 4.53 / 395 (later
// half predictor 4.60 / 170 to 4.57 / 171, three-way 4.50 / 156 to 4.48 / 157, board 4.45 / 150 to 4.44 / 151); men who played 20+, signed miss: predictor -2.63 to -2.57, board -1.85 to -1.84.
// Off: the back-test's 10+ misses rose for the predictor, the blend and the board (a man set to 0 who then plays 10+ is a new 10+ miss), so the keep rule is not met.
export const PLAY_PRIOR = Object.freeze({ a: -0.263, rec: 1.51, slack: 0.303, cut: 0.46, hl: 7, keep: 1 });
export const PLAY_PRIOR_DEFAULT_ON = false; // the back-test's 10+ misses rose for the predictor, the three-way blend and the board (replay and back-test, 11-29)

/**
 * Every man's availability over the team's games (teamGames' form, date order), for the profile when the estimate is on (minutes-predictor.js teamProfile and the learner's open view):
 * { played: the mean count of men who played a game here, men: Map id -> { n: games available since his first game played here, p: of them played, w: the recency-weighted share played } }. Pure.
 */
export function playStates(games, hl = PLAY_PRIOR.hl) {
  const men = new Map(), last = games.length ? dayNum(games.at(-1).date) : 0;
  let played = 0;
  for (const g of games) {
    const w = Math.pow(0.5, (last - dayNum(g.date)) / hl);
    played += g.players.length;
    for (const p of g.players) { const s = men.get(p.id) ?? { n: 0, p: 0, wn: 0, wp: 0 }; s.n += 1; s.p += 1; s.wn += w; s.wp += w; men.set(p.id, s); }
    for (const id of new Set(g.dnp ?? [])) { const s = men.get(id); if (s) { s.n += 1; s.wn += w; } }
  }
  return { played: games.length ? played / games.length : 0, men: new Map([...men].map(([id, s]) => [id, { n: s.n, p: s.p, w: s.wn > 0 ? s.wp / s.wn : 0 }])) };
}

/** The profile with the estimate's setting and states (the profile given is not changed); as is when cfg is null, so a profile with it off carries neither key. Pure. */
export const withPlay = (profile, games, cfg) => (cfg ? { ...profile, playPrior: cfg, play: playStates(games, cfg.hl) } : profile);

/** His chance to play tonight: st his state (playStates), rank his place among tonight's healthy men by figure (1 the highest), usual the team's usual count of men who play. Pure. */
export const playChance = (st, rank, usual, cfg) => 1 / (1 + Math.exp(-(cfg.a + cfg.rec * st.w + cfg.slack * (usual - rank))));

/**
 * Tonight's calls (projectTeam): Map id -> { p, cut, rank, st } for each healthy man not in the five with a state, a figure above 0 and no carried entry whose chance is under cfg.cut; cut false
 * when the keep floor held him. .usual and .healthy for his words. base: Map id -> his figure before the fit (projectTeam's). Empty with cfg null or no states. Pure.
 */
export function playCuts(profile, { healthy, five, base }, cfg) {
  const out = new Map();
  if (!cfg || !profile.play) return out;
  const usual = profile.play.played, fig = (id) => base.get(id) ?? 0, has = healthy.filter((id) => fig(id) > 0);
  const ranked = [...healthy].sort((a, b) => fig(b) - fig(a) || (a < b ? -1 : 1));
  const low = [];
  for (const id of has) {
    const st = profile.play.men.get(id), m = profile.byId.get(id);
    if (five.has(id) || !st || !m || m.carried) continue;
    const rank = ranked.indexOf(id) + 1, p = playChance(st, rank, usual, cfg);
    if (p < cfg.cut) low.push({ id, p, rank, st });
  }
  let room = cfg.keep ? Math.max(0, has.length - Math.round(usual)) : Infinity;
  for (const c of low.sort((x, y) => x.p - y.p || (x.id < y.id ? -1 : 1))) {
    out.set(c.id, { ...c, cut: room > 0 });
    if (room > 0) room -= 1;
  }
  out.usual = usual; out.healthy = healthy.length; out.has = has.length;
  return out;
}

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** His why-line words (G62): his chance, its counts, and what was done; "" for a man the estimate did not reach. */
export function playWords(c, calls, cfg) {
  if (!c) return "";
  const why = `chance to play about ${Math.round(c.p * 100)}% (played ${c.st.p} of the ${c.st.n} games he was available for here, ${Math.round(c.st.w * 100)}% by recent games; ${ordinal(c.rank)} of tonight's ${calls.healthy} healthy men, the team usually plays ${calls.usual.toFixed(1)})`;
  return c.cut ? `${why}, under the ${Math.round(cfg.cut * 100)}% cut: set to 0, his minutes go to the men who play`
    : `${why}, under the ${Math.round(cfg.cut * 100)}% cut but kept: setting him to 0 too would leave fewer than the ${Math.round(calls.usual)} men the team usually plays with a figure`;
}

/** A profile's states as plain JSON for the page, and back (predictor-core.js profileToJson / profileFromJson). Pure. */
export const playToJson = (s) => (s ? { played: s.played, men: [...s.men] } : null);
export const playFromJson = (j) => (j ? { played: j.played, men: new Map(j.men) } : null);

/**
 * The setting from an environment value (minutes-predictor.js passes NBADFS_PREDICTOR_PLAY): "on", "off", or values ("cut=0.45,keep=0"; a value left out keeps PLAY_PRIOR's), which turn it on;
 * unset or "" PLAY_PRIOR_DEFAULT_ON. Returns the setting, or null for off. Any other value throws, naming it: an unknown key, a value that is not a finite number, a cut outside 0 to 1, an hl under
 * 0.5 days, a keep that is not 0 or 1.
 */
export function playSettingOf(env) {
  if (env === "on") return PLAY_PRIOR;
  if (env === "off") return null;
  if (env === undefined || env === "") return PLAY_PRIOR_DEFAULT_ON ? PLAY_PRIOR : null;
  const bad = (what) => new Error(`NBADFS_PREDICTOR_PLAY: "${what}" is not on, off or a chance-to-play value (a, rec, slack, cut, hl, keep)`);
  if (typeof env !== "string" || !env.includes("=")) throw bad(env);
  const cfg = { ...PLAY_PRIOR }, given = new Set();
  for (const part of env.split(",")) {
    const bits = part.split("=").map((s) => s.trim()), [k, v] = bits, n = Number(v);
    // own keys only (never an inherited name such as constructor), each once, one = per part (code review 11-29, item 3)
    if (bits.length !== 2 || !Object.hasOwn(PLAY_PRIOR, k) || given.has(k) || !v || !Number.isFinite(n) || (k === "cut" && !(n >= 0 && n <= 1)) || (k === "hl" && !(n >= 0.5)) || (k === "keep" && v !== "0" && v !== "1")) throw bad(part);
    cfg[k] = n; given.add(k);
  }
  return Object.freeze(cfg);
}
