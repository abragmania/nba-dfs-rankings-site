// Who gives back the extra when a team's usual minutes add to more than 240: read from this team's own games, never one share for the whole league (Adam 9:28 to 9:31 PM 12-24, question M-115: "just
// figure out who should get the minutes").
// On each of the team's close games this season (minutes-predictor.js togetherOf), a man's usual is the mean of the games he played there. A night was crowded when the usuals of the men who played it add
// to more than the minutes they played: the extra that night is that difference, and each man who played gave his usual less what he played. A man's share is how much he gave per minute the team was over,
// across the crowded nights he played (a least-squares slope, so a night barely over says little); tonight's extra is split over tonight's men by those shares.
// A night a man left hurt says nothing of who gives on a crowded team: his own minutes that night are left out of his record and of the night's extra (minutes-predictor.js reads the box's hurt mark).
// A man with too few crowded nights of his own (TRIM_GAMES), or whose crowded nights carry too little extra to read his share from (TRIM_EXCESS): a starter keeps his usual, as the starter rules give him;
// a regular come from another team gives at the rate of this team's men of his size (a usual of CUT_USUAL or more), and with none of those keeps his usual too;
// anyone else gives at the rate per minute this team's other bench men with a record give. Nobody gives more than the whole extra (a share is held between 0 and 1). A team with too few crowded nights, or
// whose men tonight gave nothing on them, is fitted by the older rule (team-minutes.js fitTeam), and says so.
// Pure, no file or environment reads (the page loads this file); tests/team_trim.test.mjs.
import { CUT_OTHERS, CUT_USUAL } from "./role-mean.js?v=3747a303509f";

/** A man's, or a team's, crowded nights count from this many, the count every other cut keeps. */
export const TRIM_GAMES = CUT_OTHERS;
/**
 * A man's own share is read only when his crowded nights add up to this many minutes over: TRIM_GAMES nights each a used man's minutes over (minutes-predictor.js COACH_USED_MIN, 10, the bar for a man the
 * coach used). Under it the nights are mostly a minute or two over, where one man's ordinary swing of a few minutes reads as most of the extra (three nights 3 over gave a share of 2.7 in review).
 */
export const TRIM_EXCESS = 30;
const EPS = 1e-6;
const sumOf = (xs) => xs.reduce((s, v) => s + v, 0);
/** A share as used: never under 0 (nobody goes up for a trim) and never over 1 (nobody gives more than the whole extra). Pure. */
export const shareUsed = (r) => Math.min(1, Math.max(0, r.share));

/**
 * The team's crowded nights. together: { id: [minutes in each close game, 0 where he did not play] }; hurt: { id: [true where he left that game hurt] } in the same games, or null. Returns { games (crowded
 * nights), record: Map id -> { usual (mean of the games he played), games (crowded nights he played whole), over (the team's extra on those nights, added), share (minutes he gave per minute the team was over
 * on them, unbounded) } }. Pure.
 */
export function crowdedNights(together, hurt = null) {
  const ids = Object.keys(together ?? {}).filter((id) => Array.isArray(together[id])),
    n = Math.max(0, ...ids.map((id) => together[id].length)),
    usual = new Map();
  for (const id of ids) {
    const played = together[id].filter((v) => v > 0);
    if (played.length) usual.set(id, sumOf(played) / played.length);
  }
  const acc = new Map();
  let games = 0;
  for (let g = 0; g < n; g++) {
    // a man who left hurt played what his injury left him: no part of the night's extra, and no night of his record
    const on = ids.filter((id) => (together[id][g] ?? 0) > 0 && hurt?.[id]?.[g] !== true),
      over = sumOf(on.map((id) => usual.get(id) - together[id][g]));
    if (!(over > EPS)) continue;
    games++;
    for (const id of on) {
      const a = acc.get(id) ?? { games: 0, over: 0, gaveOver: 0, overSq: 0 };
      a.games++;
      a.over += over;
      a.gaveOver += (usual.get(id) - together[id][g]) * over;
      a.overSq += over * over;
      acc.set(id, a);
    }
  }
  const record = new Map(
    [...acc].map(([id, a]) => [
      id,
      { usual: usual.get(id), games: a.games, over: a.over, share: a.overSq > 0 ? a.gaveOver / a.overSq : 0 },
    ]),
  );
  return { games, record };
}

/**
 * Tonight's extra split by the team's record. crowd: crowdedNights'; men: [{ id, has (his minutes now), floor (the least he keeps), starter (a starter by the starter rules: keeps his usual without a record
 * of his own), regular (a regular come from another team: gives as the men here with a usual of CUT_USUAL or more do) }]; extra: the minutes to take off. Returns { by: Map id -> minutes he gives, own: Set (ids given by their own record), rate: Set (ids given at the team's bench rate), regular: Set (ids given at the rate of its men of CUT_USUAL or more), left (what nobody could
 * give), games } or { team: false, why } when the team's own record cannot say. Pure.
 */
export function trimShares(crowd, men, extra) {
  if (!crowd || crowd.games < TRIM_GAMES)
    return {
      team: false,
      why: `this team has ${crowd?.games ?? 0} crowded night${crowd?.games === 1 ? "" : "s"} of its own, under ${TRIM_GAMES}`,
    };
  const ownOf = (m) => {
      const r = crowd.record.get(m.id);
      return r && r.games >= TRIM_GAMES && (r.over ?? 0) >= TRIM_EXCESS ? r : null;
    },
    withOwn = men.filter(ownOf),
    // the team's rate per minute played: its bench men with a record first, else all its men with one
    rateOf = (group) => {
      const u = sumOf(group.map((m) => ownOf(m).usual));
      return group.length && u > 0 ? sumOf(group.map((m) => shareUsed(ownOf(m)))) / u : null;
    },
    rate = rateOf(withOwn.filter((m) => !m.starter)) ?? rateOf(withOwn) ?? 0,
    regularRate = rateOf(withOwn.filter((m) => ownOf(m).usual >= CUT_USUAL)) ?? 0,
    weight = new Map(
      men.map((m) => [
        m.id,
        ownOf(m) ? shareUsed(ownOf(m)) : m.starter ? 0 : (m.regular ? regularRate : rate) * Math.max(0, m.has),
      ]),
    );
  if (!(sumOf([...weight.values()]) > EPS))
    return { team: false, why: "this team's men tonight gave nothing on its crowded nights" };
  const by = new Map(men.map((m) => [m.id, 0])),
    room = (m) => Math.max(0, m.has - (m.floor ?? 0) - by.get(m.id));
  let left = extra;
  // each by his share; one who reaches the least he keeps stops there and the others give the rest by theirs
  for (let pass = 0; left > EPS && pass < men.length + 1; pass++) {
    const can = men.filter((m) => weight.get(m.id) > EPS && room(m) > EPS),
      all = sumOf(can.map((m) => weight.get(m.id))),
      start = left;
    if (!(all > EPS)) break;
    for (const m of can) {
      const v = Math.min(room(m), (start * weight.get(m.id)) / all);
      by.set(m.id, by.get(m.id) + v);
      left -= v;
    }
  }
  return {
    team: true,
    games: crowd.games,
    by,
    own: new Set(withOwn.map((m) => m.id)),
    rate: new Set(men.filter((m) => !ownOf(m) && !m.starter && !m.regular && weight.get(m.id) > EPS).map((m) => m.id)),
    regular: new Set(men.filter((m) => !ownOf(m) && m.regular && weight.get(m.id) > EPS).map((m) => m.id)),
    left: Math.max(0, left),
  };
}
