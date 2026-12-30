// Adam's drags on the depth chart as a say in the minutes (his ask of 12-28: see whom the model puts first at a position, and change it without touching anybody's role). A bench man he put over another gets
// bench minutes first, up to a good bench night of his own, and never fewer than the man he passed, who keeps what is left of what the two had. It is the last step of the one calculation (predictor-core.js
// projectTeam), after the team is settled, so what changes hands passes between the men of a drag and nobody else's minutes, nor the team's total, can move. No drag, no step.
// Pure, no file or environment reads (the page loads this file); tests/bench_claims.test.mjs.
import { GAME_MAX } from "./team-minutes.js?v=c5f6897b88ca";
import { reaches } from "./depth-cols.js?v=c5f6897b88ca";

/** Minutes are kept to the thousandth. */
const MILLI = 1000;
const r3 = (v) => Math.round(v * MILLI) / MILLI,
  sum = (xs) => xs.reduce((s, x) => s + x, 0),
  listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The pairs that contradict no other: one whose lower man is also, straight or through others, over the upper one is left out, both ways. pairs: [[over, under]]. Pure. */
export const agreed = (pairs) => pairs.filter(([a, b]) => !reaches(pairs, b, a));

/** The most a claim may bring a man to, and what holds him there: { most, by (words, or null) }. A man coming back from injury goes no further than his eased normal. m: predictor-core.js manOf's. Pure. */
function reachOf(m) {
  const limit = m.limit ?? GAME_MAX;
  if (m.hold && m.normal < limit) return { most: m.normal, by: "his return from injury" };
  if (m.limit === null || m.limit === undefined) return { most: limit, by: null };
  return {
    most: limit,
    by: `${m.limitBy?.kind === "limit" ? "your cap override" : "his minutes restriction"} of ${limit.toFixed(1)}`,
  };
}

/** The fewest minutes that leave a man no lower than any of the men under him, when each of those gives the same part of what he has: with one man, half of what the two have. now: his; below: theirs. Pure. */
export function evenWith(now, below) {
  const theirs = sum(below),
    top = Math.max(0, ...below);
  return top > 0 ? ((now + theirs) * top) / (theirs + top) : 0;
}

/**
 * Where one man's claim takes him: { to, why }. now: his minutes at his turn; had: before any drag; below: the minutes of the men under him; good: his good bench night, or 0; most: his limit; over: the fewest
 * minutes of the men over him (Infinity with none), which he does not pass. No fewer than the men he passed comes before everything but his limit. why: what decided it: "good" or "had" (he is there), "even",
 * "limit", "over", "all" (the men under him had no more to give). Pure.
 */
function claimOf({ now, had, below, good, most, over }) {
  const even = evenWith(now, below),
    all = now + sum(below),
    wish = Math.max(good, had),
    up = Math.min(wish, all, over),
    want = Math.max(now, even, up),
    to = Math.min(want, Math.max(now, most));
  if (to < want) return { to, why: "limit" };
  if (even > Math.max(now, up)) return { to, why: "even" };
  if (to >= wish) return { to, why: had >= good ? "had" : "good" };
  return { to, why: all <= over ? "all" : "over" };
}

/** What each of these men gives of `got` minutes, the same part of what he has, adding to it exactly: the thousandths lost in rounding come off whoever has the most left. below: their minutes. Pure. */
function partsOf(got, below) {
  const all = sum(below);
  if (!(got > 0) || !(all > 0)) return below.map(() => 0);
  const parts = below.map((v) => Math.floor(((v * got) / all) * MILLI + 1e-6)),
    left = (i) => below[i] * MILLI - parts[i];
  for (let rest = Math.round(got * MILLI) - sum(parts); rest > 0; rest--)
    parts[below.reduce((best, _, i) => (left(i) > left(best) + 1e-6 ? i : best), 0)] += 1;
  return parts.map((v) => v / MILLI);
}

/**
 * The minutes that change hands for his drags: { min: Map id -> minutes, passed: Map id -> [{ delta, words, note (true: nothing moved, and the words say why) }] }, `passed` holding only the men of a drag.
 * men: Map id -> manOf's (benchHigh: role-mean.js benchHigh's, null with no such night, undefined on inputs saved before it was read); minutes: Map id -> what the settled team gives him; over: [[over, under]]
 * (chart-read.js chartOrder's); numbered: Set of the men whose minutes are Adam's own number; line: ids in the chart's order. The men settle from the top down: each takes what claimOf says from everyone under
 * him, straight or through others, each of them giving the same part of what he has then, so they keep their own order. Two men with no claim on each other go in the chart's order. A starter, a man with a
 * number of Adam's and a man he put out of the rotation neither give nor take. Pure.
 */
export function benchClaims(men, minutes, { over = [], numbered = new Set(), line = [], nameOf = String } = {}) {
  const min = new Map(minutes),
    pairs = agreed(over.filter(([a, b]) => min.has(a) && min.has(b) && men.get(a).seat !== "five")),
    passed = new Map();
  if (!pairs.length) return { min, passed };
  const own = (id) => men.get(id).fixed || numbered.has(id),
    stopped = ([a, b]) => {
      if (men.get(b).seat === "five") return `${nameOf(b)} starts tonight`;
      if (own(a)) return "his minutes are your own number";
      if (own(b)) return `${nameOf(b)}'s minutes are your own number`;
      if (men.get(a).kept) return "you have him out of the rotation";
      return null;
    },
    live = pairs.filter((p) => !stopped(p)),
    place = new Map(line.map((id, i) => [id, i])),
    at = (id) => place.get(id) ?? line.length,
    ids = [...new Set(live.flat())].sort(
      (a, b) => at(a) - at(b) || minutes.get(b) - minutes.get(a) || (a < b ? -1 : 1),
    ),
    waiting = new Set(live.map(([a]) => a)),
    say = (id, s) => passed.set(id, [...(passed.get(id) ?? []), s]),
    gave = [];
  while (waiting.size) {
    const id = ids.find((x) => waiting.has(x) && !live.some(([a, b]) => b === x && waiting.has(a))),
      under = ids.filter((x) => reaches(live, id, x)),
      below = under.map((x) => min.get(x)),
      now = min.get(id),
      good = men.get(id).benchHigh,
      { most, by } = reachOf(men.get(id)),
      { to, why } = claimOf({
        now,
        had: minutes.get(id),
        below,
        good: good ?? 0,
        most,
        over: Math.min(...ids.filter((x) => reaches(live, x, id)).map((x) => min.get(x))),
      }),
      // to the thousandth: up where he must not end under a man he passed, else down, so no limit is passed
      more = (to - now) * MILLI,
      got = (why === "even" ? Math.ceil(more - 1e-6) : Math.floor(more + 1e-6)) / MILLI;
    waiting.delete(id);
    for (const [i, v] of partsOf(got, below).entries())
      if (v > 0) {
        min.set(under[i], r3(below[i] - v));
        gave.push([under[i], id, v]);
      }
    min.set(id, r3(now + got));
    const words = claimWords({ why, names: under.map(nameOf), good, by, now, got });
    say(id, { delta: got, words, ...(got > 0 ? {} : { note: true }) });
  }
  for (const [x, id, v] of gave)
    say(x, {
      delta: -v,
      words: `you put ${nameOf(id)} over him on the depth chart, so ${nameOf(id)} gets bench minutes first`,
    });
  for (const p of pairs.filter(stopped))
    say(p[0], {
      delta: 0,
      words: `you put him over ${nameOf(p[1])} on the depth chart, but ${stopped(p)}, so no minutes moved between them`,
      note: true,
    });
  return { min, passed };
}

/** What a man's claim did, in words. why: claimOf's; names: the men under him; good: his good bench night, null with none, undefined when not read; by: what limits him; now: his minutes before; got: what he took. Pure. */
function claimWords({ why, names, good, by, now, got }) {
  const them = listed(names),
    one = names.length === 1,
    night = Number.isFinite(good) ? `his good bench night of ${good.toFixed(1)}` : "";
  if (got > 0) {
    const level = one ? `even with ${them}` : "no fewer than any of them",
      noNight =
        good === null
          ? "he has no bench game of 8 minutes or more this season"
          : "his good bench night is not in the figures saved with this slate";
    const upTo = {
      good: `up to ${night}`,
      had: "back to what he had before your moves",
      all: `taking all there was, short of ${night}`,
      over: "as far as the man you put over him",
      limit: `as far as ${by} lets him`,
      even: `${level}${night ? (now + got > good ? `, over ${night}` : "") : ` (${noNight})`}`,
    }[why];
    return `first call on bench minutes over ${them}, ${upTo} (your depth chart move)`;
  }
  const but = {
    had: night ? `he already has ${night} or more` : "he already has as many minutes or more",
    all: `${one ? `${them} has` : "they have"} no minutes to give`,
    over: "the man you put over him has no more than he does",
    limit: `${by} holds him`,
  }[why];
  return `you put him over ${them} on the depth chart, but ${but}, so no minutes moved`;
}
