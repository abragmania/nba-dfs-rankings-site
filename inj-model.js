// The Injuries screen's facts (Adam 2:16-2:34 PM 12-23): who is out or in doubt tonight, and which of them change who the best plays are. Each man is read as GM Mode reads him (gm-model.js teamModel: the
// board's own status, Questionable odds, games missed and usual minutes), so this screen says exactly what the rest of the app says. Pure: no page, clock or network; the markup is inj-cards.js, the screen
// inj-view.js.
//
// How big a player he is: his league-wide tier, Star, Starter or Role (server/slate/inj-tiers.js, which holds the cut lines: the league's top 30 by DraftKings points a game are Stars, a man who started
// most of his games is a Starter, the rest Role), judged on what he does when he plays, never against tonight's slate. A man the season totals do not hold takes his usual role on the board (a usual
// starter a Starter, anyone else Role), marked as such.
// How new: Questionable, Doubtful or Probable today, or Out with no more than NEW_OUT_GAMES games missed in a row before tonight (tonight his 1st to 4th game out), is new or uncertain; from his 5th straight
// game out he is out a while and loses the large look (Adam 3:03 PM 12-23), his absence by then in his teammates' recent minutes.
// What he moves (his leverage, the order within a tier): what his teammates gain from the what-if engine GM Mode's Sit button runs (whatif-model.js runWhatIf), the projected points and minutes that move to
// them if he sits, or, for a man out, what his absence gives them; then his own projection when he plays (usual minutes times DraftKings points a minute).
//
// The three views (Adam 2:33 PM 12-23), each adding to the one before:
//   stars:    Stars only, the new or uncertain ones as big tiles, the ones out a while as small quiet rows;
//   starters: and Starters, the new or uncertain ones as medium rows, the ones out a while fainter;
//   all:      and everyone else, Role players and Probables as small plain text.
// The more important the man, the more visual weight (weightOf): big, mid, long, faint, small.
import { isNum } from "./figures.js";

/** An Out man with at most this many games missed in a row before tonight is new: tonight is his 1st to 4th game out, and he keeps the large look until his 5th (Adam 3:03 PM 12-23). */
export const NEW_OUT_GAMES = 3;
/** A teammate is named in the line of who gains from this many minutes. */
export const GAIN_MIN = 2;
/** At most this many teammates are named in that line. */
export const GAIN_NAMES = 3;
/** In the Stars view, more men than this and the Stars out a while go to one line at the foot of the cards (Adam 2:33 PM 12-23: well under 20). */
export const LONG_STRIP_OVER = 12;
/** The views, left to right. */
export const VIEWS = ["stars", "starters", "all"];

/** His status on this screen: "out", "doubtful", "q" (Questionable; also a man a saved snapshot sat on his odds), "probable", or null when he is none of them. m: gm-model.js's man; word: his injury word as the Player list shows it. Pure. */
export function statusOf(m, word = null) {
  if (m.out) return m.doubtful ? "doubtful" : m.sat ? "q" : "out";
  if (m.q) return "q";
  return /^probable$/i.test(String(word ?? "").trim()) ? "probable" : null;
}

/** His projection when he plays: usual minutes times DraftKings points a minute, or null when either is not known (never zero for a figure missing). Pure. */
export const ownOf = (usual, dkPerMin) => (isNum(usual) && isNum(dkPerMin) ? Math.max(0, usual * dkPerMin) : null);

/**
 * What his teammates gain, from the what-if engine's answer (whatif-model.js runWhatIf): { min, pts, top: [{ id, more }], own }, the minutes and projected points that move to them, the teammates who gain
 * GAIN_MIN minutes or more (the most first), and his own projection in that answer. plays: the answer is the one with him playing (a man out tonight), whose teammates' losses are his absence's gains. Pure.
 */
export function shiftOf(result, id, plays = false) {
  const sign = plays ? -1 : 1,
    me = String(id);
  let min = 0,
    pts = 0,
    own = null;
  const top = [];
  for (const r of result?.rows ?? []) {
    if (String(r.id) === me) {
      own = plays ? (isNum(r.proj1) ? r.proj1 : null) : isNum(r.proj0) ? r.proj0 : null;
      continue;
    }
    const dm = isNum(r.dmin) ? r.dmin * sign : 0,
      dp = isNum(r.dproj) ? r.dproj * sign : 0;
    if (dm > 0) min += dm;
    pts += dp;
    if (Math.round(dm) >= GAIN_MIN) top.push({ id: String(r.id), more: Math.round(dm) });
  }
  top.sort((a, b) => b.more - a.more || a.id.localeCompare(b.id));
  return { min: Math.round(min), pts: Math.round(pts * 10) / 10, top: top.slice(0, GAIN_NAMES), own };
}

/** His tier when the league's totals do not hold him: a usual starter on the board is a Starter, anyone else Role. Pure. */
export const tierFallback = (m) => (m.usualRole === "starter" ? "starter" : "role");

/**
 * One man on this screen: { id, team, name, status, odds, missed, playedYet, why, salary, usual, dkPerMin, own, ownFrom, shift, tier, tierFrom ("league" | "board"), league (the league facts or null) }, or
 * null when he is not out, in doubt or Probable. m: gm-model.js's man; p: his board row; word: his injury word; shift: shiftOf's answer or null; league: his entry in the /gm answer's tiers, or null. Pure.
 */
export function injEntry(m, p, { word = null, shift = null, league = null } = {}) {
  const status = statusOf(m, word);
  if (!status) return null;
  const dkPerMin = isNum(p?.dk_per_min) ? p.dk_per_min : null,
    fromUsual = ownOf(m.usual, dkPerMin),
    fromEngine = isNum(shift?.own) ? shift.own : null,
    known = ["star", "starter", "role"].includes(league?.tier);
  return {
    id: m.id,
    team: m.team,
    name: m.name,
    first: m.first,
    last: m.last,
    status,
    odds: m.q && typeof m.q === "object" ? m.q : null,
    missed: m.missed,
    playedYet: m.playedYet,
    why: m.why ?? { word: null, kind: "hurt", rest: false },
    salary: m.salary,
    usual: isNum(m.usual) ? m.usual : null,
    dkPerMin,
    own: fromUsual ?? fromEngine,
    ownFrom: fromUsual !== null ? "usual" : fromEngine !== null ? "engine" : null,
    shift,
    tier: known ? league.tier : tierFallback(m),
    tierFrom: known ? "league" : "board",
    league: known ? league : null,
  };
}

/** His absence is new or uncertain: Questionable, Doubtful or Probable today, or Out with at most NEW_OUT_GAMES games missed in a row before tonight, or with his games missed not known (unknown is never old). Pure. */
export const isNew = (e) =>
  e.status !== "out" || e.missed === null || e.missed === undefined || e.missed <= NEW_OUT_GAMES;

/** Whether he is listed at all: not a man sent to the G League or sat by his coach (no injury), nor one who has not played this season and is not hurt. Pure. */
export const listable = (e) => e.why.kind !== "sent" && !(e.playedYet === false && e.why.kind !== "hurt");

/** How much he weighs on the screen, the most first: "big" (a Star new or uncertain), "mid" (a Starter new or uncertain), "long" (a Star out a while), "faint" (a Starter out a while), "small" (Role players and Probables). Pure. */
export function weightOf(e) {
  if (e.status === "probable" || e.tier === "role") return "small";
  if (e.tier === "star") return isNew(e) ? "big" : "long";
  return isNew(e) ? "mid" : "faint";
}
const WEIGHTS = ["big", "mid", "long", "faint", "small"];
const SHOWN = { stars: ["big", "long"], starters: ["big", "mid", "long", "faint"], all: WEIGHTS };

/** The order within a weight: what his sitting moves (the projected points his teammates gain) first, then his own projection when he plays (an unknown one last), then by name. Pure. */
export function byLeverage(a, b) {
  const gain = (e) => (isNum(e.shift?.pts) ? e.shift.pts : -Infinity),
    own = (e) => (isNum(e.own) ? e.own : -1);
  return (
    WEIGHTS.indexOf(weightOf(a)) - WEIGHTS.indexOf(weightOf(b)) ||
    gain(b) - gain(a) ||
    own(b) - own(a) ||
    String(a.name).localeCompare(String(b.name))
  );
}

/**
 * The men to draw: { shown: entries in order, each with weight; strip: Stars out a while moved to one line at the foot (the Stars view with more than LONG_STRIP_OVER men), counts: { stars (new or uncertain
 * Stars), starters (new or uncertain Starters), hidden (men a fuller view would add), unlisted (men never listed, by listable), board (names of men tiered by their board role, not the league's totals) } }.
 * view: one of VIEWS. Pure.
 */
export function slateView(entries, { view = "stars" } = {}) {
  const want = SHOWN[view] ?? SHOWN.stars,
    listed = entries
      .filter(listable)
      .map((e) => ({ ...e, weight: weightOf(e) }))
      .sort(byLeverage),
    picked = listed.filter((e) => want.includes(e.weight)),
    strip = view === "stars" && picked.length > LONG_STRIP_OVER ? picked.filter((e) => e.weight === "long") : [];
  return {
    shown: picked.filter((e) => !strip.includes(e)),
    strip,
    counts: {
      stars: listed.filter((e) => e.weight === "big").length,
      starters: listed.filter((e) => e.weight === "mid").length,
      hidden: listed.length - picked.length,
      unlisted: entries.length - listed.length,
      board: picked.filter((e) => e.tierFrom === "board").map((e) => e.name),
    },
  };
}
