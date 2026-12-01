// A man's own figure in a role (Adam 3:38 PM 12-01, through the lead: "the 'move' shouldn't matter the ROLE should matter"): one method for every man, so his minutes follow his final role and never the
// path that put him there. Split out of tiers.js (at its line ceiling). Pure; runs in the browser too (the console page), so nothing is imported. Tests: tests/role_figures.test.mjs.
//  - His own games in the role, when he has ROLE_MIN_GAMES of them: their mean. As a starter with fewer (q7, Adam 5:03 PM 12-01): his starts this season and last pooled, when the pool holds 5.
//  - Fewer: all his games this season, each moved into the role by the league's ratio between a starter's and a bench man's minutes (leagueRoleRatio): a start counts as start / ratio off the bench, a
//    bench game as bench x ratio as a starter. Never a flat league figure that ignores the man.
//  - No game at all, or no ratio on file: none here (tiers.js's earlier paths stand, said).
//  - Order (rule b of the lead's 3:38 PM note), before the team's fill to 240, in tiers.js: a plain bench man takes his spot's figure (Adam 11-17; 3:34 PM 11-18); a Bench+ man the higher of this
//    figure and his plain-bench spot's (the lead's 4:18 PM ruling); a starter never below his own figure off the bench, nor, when the plan places him on the bench too (a man moved into the five), that spot's.

export const ROLE_MIN_GAMES = 5; // the games off the bench his own Bench+ mean needs (Adam's "min 5 games", 11-18)
export const STARTER_MIN_GAMES = ROLE_MIN_GAMES; // q7 (Adam 5:03 PM 12-01): under 5 starts this season, his starts pooled with last season's, else the ratio (replaces 11-17's "any number of starts")
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
const sum = (a) => a.reduce((s, v) => s + v, 0);

/**
 * The league's ratio of a man's minutes as a starter to his minutes off the bench: the median, over every man in the stored boxes before `night` with ROLE_MIN_GAMES or more games in each role, of his
 * starter mean over his bench mean. rows: Map id -> [{ min, started, date }]. { value, n } or { value: null, n: 0, missing: why }. Pure.
 */
export function leagueRoleRatio(rows, night) {
  if (!night) return { value: null, n: 0, missing: "the slate's night is not known, so the stored boxes cannot be cut before it" };
  if (!rows?.size) return { value: null, n: 0, missing: "no box score games were read" };
  // early in the season few men have ROLE_MIN_GAMES of each: the bar steps down (RATIO_STEPS) until RATIO_MIN_MEN men qualify, said in `min`
  for (const k of RATIO_STEPS) {
    const ratios = [];
    for (const rs of rows.values()) {
      const before = rs.filter((r) => r.date < night), s = before.filter((r) => r.started === true).map((r) => r.min), b = before.filter((r) => r.started === false).map((r) => r.min);
      if (s.length >= k && b.length >= k && sum(b) > 0) ratios.push((sum(s) / s.length) / (sum(b) / b.length));
    }
    if (ratios.length < (k === 1 ? RATIO_LAST_MEN : RATIO_MIN_MEN)) continue;
    const a = ratios.sort((x, y) => x - y), mid = (a.length - 1) / 2;
    return { value: Math.max(1, (a[Math.floor(mid)] + a[Math.ceil(mid)]) / 2), n: a.length, min: k }; // code review 12-01, item 1: never under 1, so the ratio never lifts a man off the bench above his starts
  }
  return { value: null, n: 0, missing: `fewer than ${RATIO_LAST_MEN} men in this season's stored boxes before ${night} have a game both as a starter and off the bench` };
}
const RATIO_STEPS = [ROLE_MIN_GAMES, 3, 1], RATIO_MIN_MEN = 20, RATIO_LAST_MEN = 5; // working values; the last step needs 5 men (code review 12-01, item 1)

/**
 * His own figure as a starter ("starter") or off the bench ("bench"): { value, n (his games used), nRole (his games in the role), source: "role" | "ratio" | "none", words }. rows: [{ min, started }] (a game
 * with no start flag is not read); ratio: leagueRoleRatio's answer or null. Pure.
 */
export function ownRoleFigure(rows, role, ratio, last = null) {
  const start = role === "starter", mine = rows.filter((r) => r.started === start).map((r) => r.min), other = rows.filter((r) => r.started === !start).map((r) => r.min);
  const where = start ? "as a starter" : "off the bench";
  if (mine.length >= ROLE_MIN_GAMES) return { value: sum(mine) / mine.length, n: mine.length, nRole: mine.length, source: "role", words: `mean ${r1(sum(mine) / mine.length)} over ${mine.length} games ${where} this season` };
  // q7 (Adam 5:03 PM 12-01): under 5 starts this season, his starts this season and last season pooled, game by game (last: { n, sum }, regular season, overtime-scaled; last-starts.js), when the pool holds 5
  const ln = start && isNum(last?.n) && last.n > 0 && isNum(last?.sum) ? last.n : 0;
  if (ln && mine.length + ln >= ROLE_MIN_GAMES) {
    const n = mine.length + ln, value = (sum(mine) + last.sum) / n;
    return { value, n, nRole: mine.length, source: "role", pooled: true, words: `mean ${r1(value)} over ${n} starts, this season and last (${mine.length} this season, ${ln} last season)` };
  }
  const R = isNum(ratio?.value) && ratio.value > 0 ? Math.max(1, ratio.value) : null, n = mine.length + other.length; // never under 1 (code review 12-01, item 1)
  if (!n) return { value: null, n: 0, nRole: 0, source: "none", words: "no game this season" };
  if (!R || !other.length) { // no ratio, or every game of his in the role: his own mean there, however few
    if (mine.length) return { value: sum(mine) / mine.length, n: mine.length, nRole: mine.length, source: "role", words: `mean ${r1(sum(mine) / mine.length)} over ${mine.length} game${mine.length === 1 ? "" : "s"} ${where} this season${R ? " (all his games)" : ` (no league ratio between the roles on file: ${ratio?.missing ?? "none"})`}` };
    return { value: null, n: 0, nRole: 0, source: "none", words: `no game ${where} this season and no league ratio between the roles on file (${ratio?.missing ?? "none"})` };
  }
  const moved = start ? sum(other) * R : sum(other) / R, value = (sum(mine) + moved) / n;
  return { value, n, nRole: mine.length, source: "ratio", ratio: R,
    words: `${r1(value)}: his ${n} games this season (${mine.length} ${where}, under ${ROLE_MIN_GAMES}; ${other.length} ${start ? "off the bench" : "as a starter"} moved by the league's ratio ${R.toFixed(2)} between a starter's and a bench man's minutes)` };
}
