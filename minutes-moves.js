// What moved each man's minutes, in order, and his why line: first his spot and who is available (what he claims, what was open or too many), then what moved him as a man (his return, a limit, Adam's own number).
// The moves add up to his minutes, and the figures printed on the line add up to the minutes printed. Pure, no file or environment reads (the page loads this file); tests/team_minutes.test.mjs.
import { SPOTS, mainSpot } from "./team-spots.js?v=c70078625166";
import { TEAM_MINUTES } from "./team-minutes.js?v=c70078625166";
import { rampWords } from "./return-ramp.js?v=c70078625166";
import { NEED_SAY, towardNeed } from "./role-mean.js?v=c70078625166";

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const listWords = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const tenth = (v) => Number(v.toFixed(1));

/** What his normal is made of. f: team-minutes.js ownFigures'; man: his profile entry, or null. */
function normalWords(f, man, starter) {
  if (f.moved && f.of === "b") {
    // the role he brought from another team, his games here taking over (minutes/predictor-carry.js movedRole)
    const { from, starter: started, old, n, here, own } = f.moved;
    return `his ${started ? "starter's" : "season's"} figure from ${from}, ${old.toFixed(1)} over ${plural(n, started ? "start" : "game")}${started ? "" : " off the bench"}, ${here ? `with his ${plural(here, "game")} here (${own.toFixed(1)}) in it` : "none here in it yet"}`;
  }
  const from = man?.carried ? ` for ${man.carried}, none here yet` : "";
  if (!f.of) return `no games for this team`;
  if (f.of === "team") return `no games this season: what this team's starters at his spot play`;
  if (f.of === "dressed") return `the average of ${f.left}`; // a bench man's usual from his games dressed (role-mean.js dressedFigure)
  const games =
    f.of === "s" ? plural(f.n, "start") : f.of === "b" ? plural(f.n, "game") + " off the bench" : plural(f.n, "game");
  // lead: his starts with the latest weighing most (predictor-core.js starterFigs), no plain average
  const own = [
    f.lead ? `the average of ${games}${from}, the latest weighing most` : `the plain average of ${games}${from}`,
    starter && f.fillIn ? "not a usual starter" : "",
    f.left,
  ]
    .filter(Boolean)
    .join(", ");
  // demoted: a starter sent to the bench with too few bench games here plays a share of his starts, as such starters have (predictor-core.js demotedFigure)
  if (f.demoted) {
    const share = `what starters sent to the bench play at first, cut from his starts' ${f.demoted.starts.toFixed(1)} (${own})`;
    return f.demoted.plus && f.v > f.demoted.share * f.demoted.starts + 1e-9
      ? `what a Bench+ man plays off the bench, over ${share}`
      : share;
  }
  // few: a lesser player's few starts, docked as the spot figure is (predictor-core.js startedFigure)
  if (f.few)
    return `his starts' ${f.few.own.toFixed(1)} cut a little, as he mostly plays under a starter's minutes and they are few (${own})`;
  // spot: a starter whose own starts are too few, or under what this team's starters at his spot play, gets that spot figure (predictor-core.js startedFigure)
  if (!f.spot) return own;
  const cut = f.spot.dock < 1,
    mine = `his starts' ${f.spot.own.toFixed(1)}${f.spot.enough ? "" : ", cut a little as they are few"}`;
  return `what this team's starters at his spot play${cut ? `, cut a little as he mostly plays under a starter's minutes` : ""}, over ${mine} (${own})`;
}

const spotWords = (spot, plays) =>
  plays.from === "none"
    ? "no position known"
    : `${spot ? `starts at ${spot}` : `plays mostly ${mainSpot(plays.shares)}`}${plays.from === "chart" ? ", his position from the depth chart alone" : ""}`;

/** The spots a man of these shares can take open minutes at, and what was open there. */
function openWords(at, open, up, min, standIn, took) {
  const short = SPOTS.filter((s) => (at[s] ?? 0) > 0 && open[s] >= 0.05);
  // the men beside him may have moved over to the open spot and left him theirs
  const his =
    !took.length || took.some((s) => (open[s] ?? 0) >= 0.05) ? "" : `, his at ${listWords(took)} as others move over`;
  const where =
    (short.length
      ? `${listWords(short.map((s) => `${open[s].toFixed(1)} open at ${s}`))} tonight`
      : "minutes open at other spots tonight") + his;
  if (min > up + 0.05 && standIn)
    return `${where}: past ${up.toFixed(1)}, on to what the regular starters beside him play`;
  return min > up + 0.05
    ? `${where}, past his usual high of ${up.toFixed(1)}: his spot was still open with the men who play it at theirs`
    : `${where}, with room up to ${up.toFixed(1)}`;
}

/**
 * One man's moves: [{ step, delta, words }], the deltas adding to his minutes. min: his minutes; f: ownFigures'; seat: rotation-tonight.js's; seatWhy: its words; spot: where he starts, or null; plays: team-spots.js
 * playsOf's; at: where he claims; hold: return-ramp.js holdOf's, or null; limit: { v, kind ("restriction" | "limit") } or null; fixed: Adam's own usual for him, or null; claim: what he claimed; open: the minutes open at
 * each spot; upper: how far he goes tonight; asked: what the team's men came to before the fit; usual: the same before anyone starting in went up; now: his minutes at each spot in the end; shared: what he then took back or gave back (team-minutes.js settleTogether's, each with the other man's name), on top of min.
 * dragged: what Adam's drags on the bench then passed to or from him (bench-claims.js benchClaims' passed), last of all. id: his id; trim: settle's (who gave the team's extra by its own crowded nights), or null; own: predictor-core.js startersOwn's for a starter with no start of his own this season, or null; nameOf: an id's name. Pure.
 */
export function movesOf({
  min,
  f,
  man,
  seat,
  seatWhy = "",
  spot,
  plays,
  at,
  hold,
  limit,
  fixed,
  claim,
  open,
  upper,
  asked = 0,
  usual = 0,
  now = {},
  shared = [],
  dragged = [],
  flow = 0,
  flowWords = "",
  id = null,
  trim = null,
  own: start = null,
  nameOf = String,
}) {
  const none = start
    ? `${f.of && f.of !== "team" ? "his first start this season" : "he has no games of his own this season"}, so his number is what the team needs from him`
    : "";
  const moves = [
    {
      step: "normal",
      delta: f.v,
      words: `base ${f.v.toFixed(1)} min (${[none, normalWords(f, man, seat === "five"), spotWords(spot, plays), seat === "none" ? "" : seatWhy].filter(Boolean).join("; ")})`,
      ...(start ? { over_fit: start.over_fit } : {}),
    },
  ];
  // under two thousandths is the rounding of the sums, no move of his
  const add = (step, delta, words) => (Math.abs(delta) > 0.002 ? moves.push({ step, delta, words }) : 0),
    drags = dragged.map((d) => ({ step: "drag", ...d }));
  if (fixed !== null) {
    add("own", fixed - f.v, `your standing usual override, ${tenth(fixed)}`);
    if (limit) add("limit", min - fixed, limitWords(limit));
    return [...moves, ...drags];
  }
  const plan = seat === "five" || seat === "rotation";
  const got = min - (plan ? claim : 0),
    over = asked - TEAM_MINUTES,
    adds = `the team's usual minutes add to ${usual.toFixed(0)}${asked.toFixed(0) !== usual.toFixed(0) ? `, and to ${asked.toFixed(0)} once anyone starting in for another goes up` : ""}`,
    // what the team's crowded nights took off him (team-trim.js) is said on its own, at its own amount; the rest of what he got or lost has its own words
    trimmed = trim?.team && over > 0.05 ? Math.max(0, trim.by?.get(id) ?? 0) : 0,
    rest = got + trimmed;
  if (!plan) add("seat", -f.v, seat === "none" ? seatWhy || "no minutes tonight" : "outside tonight's rotation");
  if (rest > 0)
    add(
      "open",
      rest,
      seat === "five" && f.fillIn && min <= upper + 0.05
        ? `a starter's minutes at ${spot} come before the bench's, up to ${upper.toFixed(1)}, what the regular starters beside him play or the starters at his spot do, whichever is less${over > 0.05 && !start ? (trim?.team ? "; then he gives some back with the bench men of his size to fit 240" : "; then he gives the same part as the bench to fit 240") : ""}`
        : openWords(
            at,
            open,
            upper,
            min,
            seat === "five" && f.fillIn,
            SPOTS.filter((s) => (now[s] ?? 0) - (plan ? claim * (at[s] ?? 0) : 0) > 0.05),
          ),
    );
  if (trimmed > 0)
    add(
      "too_many",
      -trimmed,
      `${adds}: trimmed the way this team has played its ${plural(trim.games, "crowded night")}: ${trimList(trim, nameOf)}${trim.rate?.has(id) ? "; too few of them his own, so he gives at the rate the team's bench gives" : trim.regular?.has(id) ? "; none of them his own yet, so he gives at the rate the team's regulars give" : ""}`,
    );
  if (rest < 0)
    add(
      "too_many",
      rest,
      !(over > 0.05)
        ? "more men at his spot than minutes there: the bench men at it give together"
        : trim?.team
          ? asked - usual > 0.05
            ? "a man starting in for another went up, paid by the bench men of his size, never a big for a guard or a guard for a big"
            : "more men at his spot than minutes there: the bench men at it give together"
          : `${adds}: the starters and Bench+ men keep theirs, the other bench men give, never a big for a guard or a guard for a big${trim?.why ? ` (${trim.why}, so not read from its own games)` : ""}`,
    );
  if (!plan) return [...moves, ...drags];
  for (const s of shared) add("together", s.delta, sharedWords(s));
  // the Out men's minutes that flowed to him (predictor-core.js flowOuts) are part of his claim: said on their own, and his own figure is the rest of it
  add("need", flow, flowWords);
  const eased = hold ? hold.to : f.v,
    own = claim - flow;
  if (hold) add("hold", eased - f.v, rampWords(hold));
  if (own < eased - 1e-9 && limit) add("limit", own - eased, limitWords(limit));
  return [...moves, ...drags];
}

/**
 * The moves of a starter at his own high (predictor-core.js startersOwn): what he typically reaches by his own games, the part of the way up to what the team needs from him when that is more, then the return
 * ramp and a limit. own: startersOwn's for him; spot, plays, limit: movesOf's. The first move carries `own_high` and `over_fit` (startersOwn's), what the team's total stands off 240 by (slate/board-check.js). Pure.
 */
export function starterMoves({ own, spot, plays, limit }) {
  const { v, n, big, over, left } = own.high,
    games = big
      ? `${plural(big, "night")} off the bench${over === null ? "" : ` over his ${over.toFixed(1)} average there`}`
      : plural(n, "normal start"),
    share = NEED_SAY,
    lifted = own.need === null ? v : towardNeed(v, own.need),
    eased = own.hold?.to ?? lifted,
    moves = [
      {
        step: "normal",
        delta: v,
        words: `base ${v.toFixed(1)} min (what he typically reaches, the high end of his own ${games} this season${left ? `, ${left}` : ""}; ${spotWords(spot, plays)})`,
        own_high: true,
        over_fit: own.over_fit,
      },
    ];
  if (lifted > v)
    moves.push({
      step: "starter_high",
      delta: lifted - v,
      words: `${share === 1 - share ? "halfway" : `${Math.round(share * 100)}% of the way`} from his own ${v.toFixed(1)} to the ${own.need.toFixed(1)} the team needs from him`,
    });
  if (own.hold) moves.push({ step: "hold", delta: eased - lifted, words: rampWords(own.hold) });
  if (limit && own.to < eased - 1e-9) moves.push({ step: "limit", delta: own.to - eased, words: limitWords(limit) });
  return moves;
}

/** What two men share, from their games together. The amount is the move's own, so it is not said twice. */
function sharedWords({ delta, name, share, games, lost }) {
  const part = `${Math.round(share * 100)}% of the minutes`;
  if (delta < 0)
    return `given back to ${name}, who takes ${part} when both play, counted half beside who starts tonight (${plural(games, "game")})`;
  return `back of the ${lost.toFixed(1)} he loses to ${name} starting: he takes ${part} when both play, counted half beside who starts tonight (${plural(games, "game")})`;
}

/** Who gave the team's extra and how much, the most first, each to a tenth: "Kornet −2.0, Castle −1.0". Pure. */
export function trimList(trim, nameOf = String) {
  return [...(trim?.by ?? [])]
    .filter(([, v]) => v >= 0.05)
    .sort((a, b) => b[1] - a[1])
    .map(([id, v]) => `${nameOf(id)} −${v.toFixed(1)}`)
    .join(", ");
}

const limitWords = (l) =>
  `to ${l.kind === "limit" ? "your cap override" : "his minutes restriction"} of ${l.v.toFixed(1)}`;

/** His why line from his moves, each to a tenth; the tenths lost in rounding go to the largest move after the first, so the line adds up to the minutes printed. Pure. */
export function whyLine(moves, min) {
  const own = moves.find((m) => m.step === "own"),
    shown = own ? [{ ...own, delta: moves[0].delta + own.delta }, ...moves.filter((m) => m !== own).slice(1)] : moves,
    d = shown.map((m) => tenth(m.delta)),
    off = tenth(tenth(min) - d.reduce((s, v) => s + v, 0));
  if (off) {
    // a note says why nothing moved, so no tenth is ever put on it
    const rest = d.map((v, i) => [Math.abs(v), i]).filter(([, i]) => i > 0 && !shown[i].note),
      to = rest.length ? rest.sort((a, b) => b[0] - a[0])[0][1] : 0;
    d[to] = tenth(d[to] + off);
  }
  return shown
    .map((m, i) =>
      i === 0
        ? m.words.replace(/^base -?[\d.]+/, `base ${d[0].toFixed(1)}`)
        : d[i]
          ? `${d[i] > 0 ? "+" : ""}${d[i].toFixed(1)}${m.words.startsWith("to ") || m.words.startsWith("on ") ? " " : ": "}${m.words}`
          : m.note
            ? m.words
            : "",
    )
    .filter(Boolean)
    .join(", ");
}
