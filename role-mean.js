// A man's mean in one role, the one copy. The projected minutes and the Console's role flips read normalFigure: a plain mean of his normal games, no game weighing more than another. decayMean, where the recent games
// weigh most, only says who the usual starters are (minutes/usual-role.js); it is no man's minutes.
// Pure, no file or environment reads (the page loads this file).
/** A blowout: decided by this many points or more (Adam 2:11 PM 12-10). */
export const BLOWOUT_MIN = 20;

/** How the usual five weighs a man's games: each one further back weighs this much of the one after it, as the rotation gate weighs its games (rotation-gate.js GATE.decay). */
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
 *  followed by an absence from his team's next game; or a start, whatever the score, FOUL_UNDER or more under with FOULS fouls, or under half his usual (Adam 12:00 PM 12-21: Sabonis held at 30.4 by nights of
 *  19 and 21 in foul trouble, Dylan Harper by one of 8 minutes; over 43 nights the 156 starters it moves went from a miss of 3.95 to 3.84). It says nothing of his role. The usual must be CUT_USUAL or more: a bench man's short night in either is ordinary. */
export const CUT_USUAL = 20;
export const CUT_UNDER = 10;
export const CUT_OTHERS = 3;
export const FOULS = 5;
export const FOUL_UNDER = 8;
/** A start under this share of his usual is a night cut short, whatever the box says of why. */
export const SHORT_START_SHARE = 0.5;
/** What can cut a game short, in words, or null; an absence on `before` (a date) or later is not known yet. */
const cutBy = (g, before) =>
  Math.abs(g.margin) >= BLOWOUT_MIN ? "blowout" : g.missed_next && (!before || g.missed_next < before) ? "missed the next game" : g.hurt && (!before || g.hurt <= before) ? "left hurt" : null; // hurt: day-reports.js markHurt (Adam 5:45 PM 12-19)
/**
 * One role's games without his nights cut short. games: [{ min, margin (the final one, either sign), missed_next (the date of his team's next game when he was away from it, markMissed) }]; before: a
 * date, the games as known that day; null: every game given. All of them when fewer than CUT_OTHERS would be left: one or two long nights are too few to stand for him (Precious Achiuwa 11-02, 37.8 off
 * two starts). Pure.
 */
export function withoutCutShort(games, before = null) {
  const kept = games.filter((g) => !whyShort(g, games, before));
  return kept.length < CUT_OTHERS ? games : kept;
}
/** Why one of his games is a night cut short, in words, or null when it stands. */
function whyShort(g, games, before) {
  const others = games.filter((o) => o !== g).map((o) => o.min).sort((a, b) => a - b),
    mid = others.length >> 1;
  if (others.length < CUT_OTHERS) return null;
  const usual = others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2,
    under = usual - g.min;
  if (usual < CUT_USUAL || under < FOUL_UNDER) return null;
  const cut = under >= CUT_UNDER ? cutBy(g, before) : null;
  if (cut || !g.starter) return cut; // off the bench a short night in foul trouble is the coach's choice as often as not: leaving those out made bench men worse (4.95 to 5.32)
  return g.pf >= FOULS ? "foul trouble" : g.min < usual * SHORT_START_SHARE ? "under half his usual" : null;
}
/** His games without the ones he was still being eased in: that is over the first time he again plays what he plays outside them, and his games from there on are his own like any other (Ja Morant: 39, 34 and 36 inside
 *  his first ten back). Pure. */
function settledGames(games) {
  const own = games.filter((g) => !g.eased);
  if (own.length < CUT_OTHERS) return own;
  const usual = meanOf(own.map((g) => g.min));
  let back = false,
    from = null;
  return games.filter((g) => {
    // each return starts over: having played his normal in an earlier one says nothing of this one
    back = g.eased ? (back && g.eased === from) || g.min >= usual : false;
    from = g.eased;
    return !g.eased || back;
  });
}
/** The games in one role that say what a man normally plays: without the ones he was being eased in after an injury (`eased`, return-ramp.js easedGames), his nights cut short and the blowouts. Each kind is left out only
 *  while CUT_OTHERS or more games stay, the same count withoutCutShort keeps: one or two are too few to stand for him, so then they count. { kept, left: how many of each kind are out, stay: "all" when eased games had
 *  to count, "through" when he has played his normal again since his latest return, else null }. games: his in the role, oldest first; before: as withoutCutShort's. Pure. */
export function normalGames(games, before = null) {
  const atLeast = (some, all) => (some.length >= CUT_OTHERS ? some : all),
    few = games.filter((g) => !g.eased).length < CUT_OTHERS,
    settled = atLeast(settledGames(games), games),
    whole = withoutCutShort(settled, before),
    kept = atLeast(whole.filter((g) => !(Math.abs(g.margin) >= BLOWOUT_MIN)), whole),
    last = settled.at(-1);
  // an earlier return he came through says nothing of the latest one, so only his last game does
  const stay = few && games.some((g) => g.eased) ? "all" : last?.eased && last === games.at(-1) ? "through" : null;
  return { kept, left: { eased: games.length - settled.length, short: settled.length - whole.length, blowout: whole.length - kept.length }, stay };
}
const r3 = (v) => Math.round(v * 1000) / 1000,
  meanOf = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
/** A man's two figures in one role: { v (his normal: the plain mean of normalGames, every game counting the same), up (how far he goes: the mean of those above it; v with none above), n, left (what was left out, in
 *  words) }, or null with no game in it. Pure. */
export function normalFigure(games, before = null) {
  const { kept, left, stay } = normalGames(games ?? [], before);
  if (!kept.length) return null;
  const v = meanOf(kept.map((g) => g.min)),
    above = kept.filter((g) => g.min > v + 1e-9).map((g) => g.min),
    out = [left.eased && `${left.eased} just back from injury`, left.short && `${left.short} cut short`, left.blowout && `${left.blowout} blowout${left.blowout === 1 ? "" : "s"}`].filter(Boolean);
  return { v: r3(v), up: r3(above.length ? meanOf(above) : v), n: kept.length, stay, left: [out.length ? `left out: ${out.join(", ")}` : "", stay === "all" ? "his games just back from injury count, being most of what he has" : stay ? "he has played his normal again since he came back" : ""].filter(Boolean).join("; ") };
}
/** normalFigure's two figures with his recent games leading, counted in his games, not days (a man who sat a week has no new games): each kept game back counts ROLE_DECAY as much as the one after it, the
 *  weighting that already says who usually starts, so his last four games carry about half of it. Only for a plain bench or fringe man, whose usual follows his recent run; a usual starter's or a Bench+ man's
 *  never does (Adam 5:20 and 5:27 PM 12-21). Pure. */
export function recentFigure(games, before = null) {
  const base = normalFigure(games, before);
  if (!base) return null;
  const { kept } = normalGames(games ?? [], before),
    v = decayMean(kept.map((g) => g.min)),
    above = kept.filter((g) => g.min > v + 1e-9).map((g) => g.min);
  return { ...base, v: r3(v), up: r3(above.length ? meanOf(above) : v) };
}
/** Marks, on each man's last game for the team, that he was away from this one (missed_next). last: a Map the caller keeps over the teams' games, oldest first; away: the ids away from this game (a coach's
 *  did-not-play is not away); rows: Map id -> his row of it. */
export function markMissed(last, { team = "", date, away, rows }) {
  for (const id of away) {
    const g = last.get(team)?.get(id);
    if (g) g.missed_next = date;
  }
  last.set(team, rows);
}