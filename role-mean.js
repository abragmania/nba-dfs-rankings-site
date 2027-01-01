// A man's mean in one role, the one copy. The projected minutes and the Console's role flips read normalFigure: a plain mean of his normal games, no game weighing more than another. decayMean, where the recent games
// weigh most, only says who the usual starters are (minutes/usual-role.js); it is no man's minutes.
// Pure, no file or environment reads (the page loads this file).
/** A blowout: decided by this many points or more (Adam 2:11 PM 12-10). */
export const BLOWOUT_MIN = 20;

/** How the usual five weighs a man's games: each one further back weighs this much of the one after it, as the rotation gate weighs its games (rotation-gate.js GATE.decay). */
export const ROLE_DECAY = 0.85;
/** The games that weigh as much as the figure they are blended with: a man's own in a role beside his team's figure (slate/role-figures.js), and a traded man's for his new team beside his season's
 *  figure from before (minutes/predictor-carry.js movedRole). */
export const FEW_K = 6;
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
  Math.abs(g.margin) >= BLOWOUT_MIN
    ? "blowout"
    : g.missed_next && (!before || g.missed_next < before)
      ? "missed the next game"
      : g.hurt && (!before || g.hurt <= before)
        ? "left hurt"
        : null; // hurt: day-reports.js markHurt (Adam 5:45 PM 12-19)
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
  const others = games
      .filter((o) => o !== g)
      .map((o) => o.min)
      .sort((a, b) => a - b),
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
    kept = atLeast(
      whole.filter((g) => !(Math.abs(g.margin) >= BLOWOUT_MIN)),
      whole,
    ),
    last = settled.at(-1);
  // an earlier return he came through says nothing of the latest one, so only his last game does
  const stay = few && games.some((g) => g.eased) ? "all" : last?.eased && last === games.at(-1) ? "through" : null;
  return {
    kept,
    left: {
      eased: games.length - settled.length,
      short: settled.length - whole.length,
      blowout: whole.length - kept.length,
    },
    stay,
  };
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
    out = [
      left.eased && `${left.eased} just back from injury`,
      left.short && `${left.short} cut short`,
      left.blowout && `${left.blowout} blowout${left.blowout === 1 ? "" : "s"}`,
    ].filter(Boolean);
  return {
    v: r3(v),
    up: r3(above.length ? meanOf(above) : v),
    n: kept.length,
    stay,
    left: [
      out.length ? `left out: ${out.join(", ")}` : "",
      stay === "all"
        ? "his games just back from injury count, being most of what he has"
        : stay
          ? "he has played his normal again since he came back"
          : "",
    ]
      .filter(Boolean)
      .join("; "),
  };
}
/** A man with this many normal starts this season is a regular starter; with fewer he is a spot starter, whose few starts say little of how far he goes (Adam 12-27). */
export const REGULAR_STARTS = 5;
/** What a starter typically reaches: he has played under it in this share of the games it is read from. */
export const HIGH_SHARE = 0.75;
/** How far a starter goes from his own high toward what the team needs from him tonight, when that is more: 0 keeps him at his own, 1 gives him all of it (Adam 3:36 PM 12-27: halfway). */
export const NEED_SAY = 0.5;
/** A starter's own high, lifted NEED_SAY of the way to what the team needs from him when that is more, never down. Pure. */
export const towardNeed = (high, need) => (need > high ? high + NEED_SAY * (need - high) : high);
/**
 * What a man typically reaches when he starts, by his own games alone, never a position's, a teammate's or the league's figure (Adam 12-27): { v (the HIGH_SHARE percentile, every game counting the same), n (the
 * normal starts it is read from, 0 when it is his bench nights), big (the bench nights it is read from, 0 when it is his starts), over (the bench average those nights are above, or null), left (normalFigure's words for the games left out) }, or null with no start
 * this season: his bench nights say nothing of how far he goes as a starter (Adam 3:35 PM 12-27). A regular starter (REGULAR_STARTS normal starts) is read from his normal starts. A spot starter gets the higher of two: his few starts, even one, and his bigger nights off the bench, those above
 * his own bench average (all of them when none is). The two are never pooled: a dozen bench nights would outvote three starts (Luke Kornet, started for 29, 23 and 22, came out at 17.8). games: every game he
 * played this season, any team, oldest first; before: normalGames'. Pure.
 */
export function starterHigh(games, before = null) {
  const inRole = (starter) => (games ?? []).filter((g) => Boolean(g.starter) === starter),
    role = (starter) => normalGames(inRole(starter), before).kept.map((g) => g.min),
    leftOf = (starter) => normalFigure(inRole(starter), before)?.left ?? "",
    starts = role(true),
    bench = starts.length < REGULAR_STARTS ? role(false) : [],
    over = bench.length ? meanOf(bench) : null,
    bigger = bench.filter((m) => m > over + 1e-9),
    byStarts = highOf(starts),
    byBench = highOf(bigger.length ? bigger : bench);
  if (byStarts === null) return null;
  return byStarts >= (byBench ?? 0)
    ? { v: byStarts, n: starts.length, big: 0, over: null, left: leftOf(true) }
    : {
        v: byBench,
        n: 0,
        big: bigger.length || bench.length,
        over: bigger.length ? r3(over) : null,
        left: leftOf(false),
      };
}
/** A night off the bench this long says something of how far a bench man goes; a shorter one is the end of a decided game, or a try (Adam's yes of 12-28, question M-121). */
export const BENCH_NIGHT_MIN = 8;
/**
 * A bench man's good night: the HIGH_SHARE percentile of his own games off the bench this season, any team's, of BENCH_NIGHT_MIN minutes or more, each counting the same; null with none. How far a man Adam moves
 * up the bench has first call on its minutes (bench-claims.js). games: starterHigh's. Pure.
 */
export const benchHigh = (games) =>
  highOf((games ?? []).filter((g) => !g.starter && g.min >= BENCH_NIGHT_MIN).map((g) => g.min));
/** The HIGH_SHARE percentile of these minutes, between two games where it falls between them; null with none. Pure. */
function highOf(minutes) {
  const mins = [...minutes].sort((a, b) => a - b);
  if (!mins.length) return null;
  const at = HIGH_SHARE * (mins.length - 1),
    low = Math.floor(at),
    next = mins[Math.min(low + 1, mins.length - 1)];
  return r3(mins[low] + (at - low) * (next - mins[low]));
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
/** A bench man's usual from his last games dressed for the team (the lead's measure of 11:13 AM 12-22 over 2,908 bench games this season, a sit scored 0: his long figure missed by 6.41 minutes,
 *  his last 5 dressed by 5.82). Live since 12-22 with the team-need flow (Adam's go 2:24 PM 12-22, M-92). */
export const DRESSED_SHORT = 5;
/** A rise is read from this many games dressed: a fall shows fast in his last DRESSED_SHORT, a rise only as fast as his last DRESSED_LONG carry it (Adam's yes 2:57 PM 12-24, M-88 (b): the replay of
 *  12-22 had bench men the last 5 raised miss more, 5.33 to 5.64, while the ones it lowered missed less). */
export const DRESSED_LONG = 10;
/**
 * An injury exit, for his dressed games (Adam 11:21 AM 12-22, M-86; code review 12-22, finding 2): he left hurt (the day's report, on or before `before`) or missed his team's next game (dated before `before`), and
 * played CUT_UNDER or more under the median of his other games, or under SHORT_START_SHARE of it. Read before any blowout, with no minimum usual: a 15-minute bench man who leaves after 3 is one. Needs CUT_OTHERS
 * other games. Pure.
 */
export function injuryExit(g, games, before = null) {
  const hurt = (g.hurt && (!before || g.hurt <= before)) || (g.missed_next && (!before || g.missed_next < before));
  if (!hurt) return false;
  const others = games
      .filter((o) => o !== g)
      .map((o) => o.min)
      .sort((a, b) => a - b),
    mid = others.length >> 1;
  if (others.length < CUT_OTHERS) return false;
  const usual = others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2;
  return usual - g.min >= CUT_UNDER || g.min < usual * SHORT_START_SHARE;
}
/**
 * His played games left out of his dressed games: { eased, hurt (Sets of their dates) }: the ones he was still being eased in after an injury (as normalGames leaves them out) and his injury exits (injuryExit), each
 * kind only while CUT_OTHERS or more games stay, as normalGames keeps. A blowout stays in (Adam: he is not convinced blowouts matter). played: his games played for the team, oldest first (normalGames' shape),
 * those dated before `before` read; before: a date, or null for every game given. Pure.
 */
export function dressedLeftOut(played, before = null) {
  const games = (played ?? []).filter((g) => !before || g.date < before),
    eased = settledGames(games),
    settled = eased.length >= CUT_OTHERS ? eased : games,
    healthy = settled.filter((g) => !injuryExit(g, settled, before)),
    kept = healthy.length >= CUT_OTHERS ? healthy : settled,
    inSettled = new Set(settled),
    keep = new Set(kept);
  return {
    eased: new Set(games.filter((g) => !inSettled.has(g)).map((g) => g.date)),
    hurt: new Set(settled.filter((g) => !keep.has(g)).map((g) => g.date)),
  };
}
/**
 * His games dressed for the team: { mins (his minutes in each, oldest first), eased, hurt (how many games of each kind dressedLeftOut left out within the span of his last DRESSED_LONG dressed games, the ones his
 * figure reads: a return in November is not said in December) }. entries: [{ date, min, sat (the coach sat him: 0) }]; played, before: dressedLeftOut's. Every coach's sit counts 0 (Adam 11:21 AM 12-22, M-85: a
 * game he did not play), a sit he has played since as much as one at the end (Adam's ruling, restated by the code review of 12-22: 20, sit, 20, sit, 20 is 12, not 20). Pure.
 */
export function dressedMinutes(entries, played, before = null) {
  const out = dressedLeftOut(played, before),
    list = (entries ?? []).filter((e) => !before || e.date < before),
    kept = list.filter((e) => e.sat || (!out.eased.has(e.date) && !out.hurt.has(e.date))),
    from = kept.at(-DRESSED_LONG)?.date ?? kept[0]?.date ?? "",
    within = (dates) => [...dates].filter((d) => d >= from).length;
  return { mins: kept.map((e) => e.min), eased: within(out.eased), hurt: within(out.hurt) };
}
/**
 * A bench man's own figure from his games dressed for the team (in the box's player list: a game the coach sat him counts 0; a game he was inactive or away is no game of this list): { v, up, n, left, of:
 * "dressed" }, or null with fewer than DRESSED_SHORT such games or no long figure. v: the mean of his last DRESSED_SHORT when that is at or under long.v (a fall shows at once); over it, a rise, the mean of
 * his last DRESSED_LONG instead, held between long.v and the last-DRESSED_SHORT mean: a slower rise is never a fall below his season figure nor more than his recent run (M-88 (b)). up: the mean of his last
 * DRESSED_LONG games above v, else v. dressed: dressedMinutes' { mins, eased, hurt }; long: the figure it replaces ({ v, ... }). Pure.
 */
export function dressedFigure(dressed, long) {
  const xs = (dressed?.mins ?? []).filter((v) => Number.isFinite(v));
  if (xs.length < DRESSED_SHORT || !Number.isFinite(long?.v)) return null;
  const short = meanOf(xs.slice(-DRESSED_SHORT)),
    ten = xs.slice(-DRESSED_LONG),
    tenMean = meanOf(ten),
    rise = short > long.v + 1e-9,
    v = rise ? Math.min(short, Math.max(long.v, tenMean)) : short,
    above = ten.filter((m) => m > v + 1e-9);
  const why = `his last ${DRESSED_SHORT} games dressed (${r3(short)}) run over his season's ${r3(long.v)}, a rise read from his last ${ten.length} (${r3(tenMean)})`;
  const words = !rise
    ? `his last ${DRESSED_SHORT} games dressed, a coach's sit counting 0`
    : tenMean < long.v
      ? `${why}, kept at his season's`
      : tenMean > short
        ? `${why}, kept at his last ${DRESSED_SHORT}`
        : why;
  const out = [
    dressed.hurt && `${dressed.hurt} left hurt`,
    dressed.eased && `${dressed.eased} just back from injury`,
  ].filter(Boolean); // G62: the games left out are said
  return {
    v: r3(v),
    up: r3(above.length ? meanOf(above) : v),
    n: ten.length,
    left: out.length ? `${words}, left out: ${out.join(", ")}` : words,
    of: "dressed",
  };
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
