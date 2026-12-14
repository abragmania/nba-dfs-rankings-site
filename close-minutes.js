// Close-game minutes (Adam 2:11-2:30 PM 12-10): a starter's ceiling in the fit to 240 is his own minutes by game closeness instead of the flat 36 (minutes-rules.js capOf, R23).
//  1. His close-game figure: his minutes in his regulation starts (no overtime) decided by CLOSE_MAX or fewer, this season blended with last season by games (closeFigures; SEASON_K_GAMES).
//  2. His blowout figure: the same in starts decided by BLOWOUT_MIN or more, held toward his close figure less the league's gap when he has few such games (BLOWOUT_K, BLOWOUT_GAP).
//  3. Tonight's line sets the mix (marginOdds): the final margin around the line is normal with MARGIN_SD, measured from our boxes and the slates' lines; one figure for both sides (Adam 2:30 PM
//     12-10: no model of which side's starters sit earlier). A team with no line takes the season's own shares of close, middle and blowout games (leagueOdds), said in the team's notes (G62).
//  4. His expected minutes (expectedMinutes) are his ceiling (personalCap: never under 36, at most BACKSTOP; Adam 5:35 PM 12-10); a man under MIN_CLOSE_STARTS close starts keeps 36. Mode "pull" also lifts a starter's own figure
//     toward it on a night with no regular Out (closePull), the extra off the bench by the fit's R23 rule.
// The setting (CLOSE_MINUTES_MODE) is off: nothing here runs live until Adam's yes after he sees the replay. Pure, no file or environment reads (the page loads predictor-core.js, which imports
// this file); the server's reads are server/minutes/close-inputs.js. Tests: tests/close_minutes.test.mjs.

/** The setting: "off" (the flat 36, as before), "ceiling" (his expected minutes are his ceiling) or "pull" (ceiling, plus the full-strength pull). Off until Adam's yes (2:11-2:30 PM 12-10). */
export const CLOSE_MINUTES_MODE = "ceiling"; // on as the personal ceiling only (Adam 4:16 PM 12-10: "personal ceilling only"); the pull stays off (it graded worse)
export const CLOSE_MODES = Object.freeze(["off", "ceiling", "pull"]);
export const CLOSE_MAX = 10; // a close game: decided by this many points or fewer (Adam 2:11 PM 12-10)
export const BLOWOUT_MIN = 20; // a blowout: decided by this many or more (Adam 2:11 PM 12-10)
// The final margin's spread around the line, measured 12-10: 192 games of this season's slates (10-29 to 12-08) with a line (ESPN's, else TwoGun's) and our box: residual SD 13.85, mean -0.95
// (the outside figure is 12-13). A replay passes the spread measured on the nights before each night.
export const MARGIN_SD = 13.85;
// A game decided by 11 to 19: his minutes sit this share of the way from his close figure to his blowout figure. Measured on 2025-26 regular-season starters with 20+ starts, against their own mean:
// close +1.38, middle +0.08, blowout -2.77, so (1.38 - 0.08) / (1.38 + 2.77) = 0.31 (this season 0.26).
export const MID_TOWARD_BLOWOUT = 0.3;
// The same starters' blowout minutes against their close minutes, 2025-26: -4.15 (this season -4.74); the prior a man's few blowout games are held toward, at BLOWOUT_K games' weight.
export const BLOWOUT_GAP = 4;
export const BLOWOUT_K = 4;
// This season's games at half weight against last season's (the DK per minute's season weighting, our-rate.js: SEASON_HALF_MINUTES 500 x SEASON_K_X 0.5 = 250 minutes, about 7 starts).
export const SEASON_K_GAMES = 7;
export const BACKSTOP = 40; // the league backstop: no personal ceiling above it (Adam 2:30 PM 12-10, "about 40")
// the flat cap a personal ceiling never goes under (Adam 5:35 PM 12-10); the same 36 as minutes-rules.js MINUTES_CAP and predictor-core.js FALLBACK_MIN, kept here so this file stays a leaf the page loads
export const FLAT_CAP = 36;
export const MIN_CLOSE_STARTS = 5; // fewer close starts (this season and last together): he keeps the flat 36
export const REGULAR_MIN = 20; // a regular: a usual starter, or 20+ minutes a game here (the Bench+ level); a night with one Out is not full strength
export const PULL = 1; // mode "pull": the share of the way a starter's figure moves up toward his expected minutes on a full-strength night

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** The standard normal's distribution function (Abramowitz and Stegun 26.2.17, error under 1e-7). Pure. */
export function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)),
    d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

/**
 * Tonight's odds from the line: his team's expected margin `line` (points, favoured positive), the spread `sd`. Margins are whole points, so close is |margin| up to CLOSE_MAX + 0.5 and a blowout
 * from BLOWOUT_MIN - 0.5. Returns { close, mid, blow } summing to 1, or null with no line. Pure.
 */
export function marginOdds(line, sd = MARGIN_SD) {
  if (!isNum(line) || !(sd > 0)) return null;
  const at = (x) => normCdf((x - line) / sd),
    c = CLOSE_MAX + 0.5,
    b = BLOWOUT_MIN - 0.5;
  const close = at(c) - at(-c),
    blow = 1 - at(b) + at(-b);
  return { close, mid: Math.max(0, 1 - close - blow), blow };
}

/** The season's own shares of close, middle and blowout games (regulation and overtime alike): the odds for a team with no line. games: [{ margin }] (either side's). { close, mid, blow, n }, null with none. Pure. */
export function leagueOdds(games) {
  const ms = (games ?? []).map((g) => Math.abs(g.margin)).filter(isNum);
  if (!ms.length) return null;
  const close = ms.filter((m) => m <= CLOSE_MAX).length / ms.length,
    blow = ms.filter((m) => m >= BLOWOUT_MIN).length / ms.length;
  return { close, mid: 1 - close - blow, blow, n: ms.length };
}

/** His team's expected margin from a slate's game rows ([{ home, away, favourite, spread }], the favourite's spread negative): favoured positive, null with no line for his game. Pure. */
export function teamLine(games, team) {
  const g = (games ?? []).find((x) => x && (x.home === team || x.away === team));
  if (!g || !isNum(g.spread) || (g.favourite !== g.home && g.favourite !== g.away)) return null;
  return (g.favourite === team ? 1 : -1) * Math.abs(g.spread);
}

/** The margin's spread around the line from games [{ margin, line }] (his side's): the residuals' standard deviation, or null under `min` games. Pure. */
export function marginSpread(games, min = 30) {
  const r = (games ?? []).filter((g) => isNum(g.margin) && isNum(g.line)).map((g) => g.margin - g.line);
  if (r.length < min) return null;
  const m = mean(r);
  return Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1));
}

/** Each man's regulation starts from boxes ({ overtime, score, teams: [{ players: [{ bbr_id, starter, did_not_play, seconds }] }] }): Map id -> [{ date, margin (absolute), min }]. Pure. */
export function regulationStarts(boxes) {
  const out = new Map();
  for (const b of boxes ?? []) {
    if (b?.overtime !== 0 || !isNum(b?.score?.home) || !isNum(b?.score?.away)) continue; // overtime, or an unknown count of periods, is no regulation game
    const margin = Math.abs(b.score.home - b.score.away);
    for (const t of b.teams ?? [])
      for (const p of t.players ?? []) {
        if (!p?.bbr_id || p.starter !== true || p.did_not_play || !(p.seconds > 0)) continue;
        if (!out.has(p.bbr_id)) out.set(p.bbr_id, []);
        out.get(p.bbr_id).push({ date: b.date, margin, min: p.seconds / 60 });
      }
  }
  return out;
}

/** One bucket's figure: this season's mean against last season's by games (n / (n + k)); either alone when the other has none; null with neither. Pure. */
export function seasonBlend(now, past, k = SEASON_K_GAMES) {
  const a = mean(now),
    b = mean(past);
  if (a === null) return b;
  if (b === null) return a;
  const w = now.length / (now.length + k);
  return w * a + (1 - w) * b;
}

/**
 * His close and blowout figures from his regulation starts this season (now) and last (past), [{ margin, min }] each: { close, blow, nClose, nBlow } (counts over both seasons), or null under
 * MIN_CLOSE_STARTS close starts (he keeps the flat 36). His blowout figure is held toward close - BLOWOUT_GAP at BLOWOUT_K games' weight, so two odd blowouts never set it. Pure.
 */
export function closeFigures(now = [], past = []) {
  const c = (xs) => xs.filter((r) => r.margin <= CLOSE_MAX).map((r) => r.min),
    b = (xs) => xs.filter((r) => r.margin >= BLOWOUT_MIN).map((r) => r.min);
  const nClose = c(now).length + c(past).length,
    nBlow = b(now).length + b(past).length;
  if (nClose < MIN_CLOSE_STARTS) return null;
  const close = seasonBlend(c(now), c(past)),
    raw = seasonBlend(b(now), b(past)),
    prior = close - BLOWOUT_GAP;
  const blow = raw === null ? prior : (nBlow * raw + BLOWOUT_K * prior) / (nBlow + BLOWOUT_K);
  return { close, blow, nClose, nBlow };
}

/** His expected minutes tonight: close - (P(blowout) + MID_TOWARD_BLOWOUT x P(middle)) x (close - blow). fig: closeFigures'; odds: marginOdds' or leagueOdds'. null without either. Pure. */
export function expectedMinutes(fig, odds) {
  if (!fig || !odds) return null;
  return fig.close - (odds.blow + MID_TOWARD_BLOWOUT * odds.mid) * (fig.close - fig.blow);
}

/** His ceiling in the fit from his expected minutes: it only raises the flat 36, never lowers it (Adam 5:35 PM 12-10: big-minute starters can go higher, a starter's low figure must not free
 *  minutes for the bench), so max(FLAT_CAP, e), at most BACKSTOP; null (the flat 36) without a figure. The one place both minutes-rules.js capOf and predictor-core.js's fallback step read. Pure. */
export const personalCap = (e) => (isNum(e) ? Math.min(BACKSTOP, Math.max(FLAT_CAP, e)) : null);

/** Whether a team is at full strength: none of its Out men (outIds, with games here, not carried from another team) is a regular (a usual starter, or REGULAR_MIN+ minutes a game here). profile: the predictor's. Pure. */
export function fullStrength(profile, outIds) {
  for (const id of outIds ?? []) {
    const m = profile?.byId?.get(id);
    if (!m || m.carried) continue;
    if (profile.usual?.has(id) || (m.pref ?? 0) >= REGULAR_MIN) return false;
  }
  return true;
}

/**
 * Mode "pull": on a full-strength night each man of the five whose expected minutes (e: Map id -> minutes) are above his figure (base: Map id -> minutes) moves `pull` of the way up to them (never
 * down; Adam 2:30 PM 12-10: a high-minute starter plays that much in close games, the bench does not have more). Returns Map id -> { from, to }. Pure.
 */
export function closePull({ five, base, e, pull = PULL, full = true }) {
  const out = new Map();
  if (!full || !(pull > 0) || !e) return out;
  for (const id of five) {
    const v = base.get(id),
      t = e.get(id);
    if (isNum(v) && isNum(t) && t > v + 1e-9) out.set(id, { from: v, to: v + pull * (Math.min(t, BACKSTOP) - v) });
  }
  return out;
}

/** The team's close-minutes input carried to the board and the page (predictor-inputs.js), as plain JSON: { mode, pull, line, sd, odds, from ("line" | "league"), men: [[box id, { e, close, blow,
 *  n_close, n_blow }]] }; null when the mode is off or no odds can be had (said by the caller). figs: Map id -> closeFigures'. Pure. */
export function closeInput({ mode = CLOSE_MINUTES_MODE, line = null, sd = MARGIN_SD, league = null, figs, ids }) {
  if (mode !== "ceiling" && mode !== "pull") return null;
  const lined = marginOdds(line, sd),
    odds = lined ?? (league ? { close: league.close, mid: league.mid, blow: league.blow } : null);
  if (!odds) return null;
  const men = [];
  for (const id of ids) {
    const f = figs.get(id) ?? null,
      e = expectedMinutes(f, odds);
    if (isNum(e)) men.push([id, { e, close: f.close, blow: f.blow, n_close: f.nClose, n_blow: f.nBlow }]);
  }
  return {
    mode,
    pull: mode === "pull" ? PULL : 0,
    line: lined ? line : null,
    sd,
    odds,
    from: lined ? "line" : "league",
    men,
  };
}

/** The close-minutes input read back for projectTeam: { e: Map box id -> expected minutes, pull } or null (off, or none given). Pure. */
export function closeOf(input) {
  if (!input || (input.mode !== "ceiling" && input.mode !== "pull") || !Array.isArray(input.men)) return null;
  return {
    e: new Map(input.men.filter(([, v]) => isNum(v?.e)).map(([id, v]) => [id, v.e])),
    pull: input.mode === "pull" && isNum(input.pull) ? input.pull : 0,
  };
}
