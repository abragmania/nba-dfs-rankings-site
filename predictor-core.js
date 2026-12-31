// One team's projected minutes (the board and the Console both run it, Adam 9:49 AM 11-25), from the top down (Adam 1:16 to 1:36 PM 12-21): first the team, then each man inside it.
//  1. rotation-tonight.js: each man's seat tonight.     2. team-minutes.js ownFigures: his normal and how far he goes, from his own games in his role.
//  3. return-ramp.js: a man just back is eased in.      4. team-spots.js: where each man plays, and where tonight's five stand.
//  5. team-minutes.js settle: each claims his normal at his spots, and the open or surplus minutes are settled spot by spot to 240; what a fill-in starter's
//     rise takes from a bench man is shared as the two have shared their minutes when both played (settleTogether).     6. minutes-moves.js: what moved him, in words.
// Nothing reads who was out in a man's past games: every night is its own set of absences (Adam 5:27 PM 12-17). The five is always given. No salary enters it. Pure, no file or environment reads (the page loads
// this file): the learner and the box reads are in server/minutes/minutes-predictor.js.
import { isNum } from "./is-num.js?v=6169bfb8fdba";
import { NEAR_SPOT, STARTER_SHARE, byHisHand, newWithRole, rotationTonight, sitOut } from "./rotation-tonight.js?v=6169bfb8fdba";
import { TEAM_MINUTES, GAME_MAX, mostOf, ownFigures, settleTogether, starterMean } from "./team-minutes.js?v=6169bfb8fdba";
import { PLAYS_SPOT, SPOTS, SPOT_MIN, bigAndSmall, mainSpot, playsOf, posOverlap, spotsTonight } from "./team-spots.js?v=6169bfb8fdba";
import { FORCED_FLOOR, coverOf, freshShare, teamNeed, tierAt } from "./team-need.js?v=6169bfb8fdba";
import { movesOf, starterMoves, whyLine } from "./minutes-moves.js?v=6169bfb8fdba";
import { benchClaims } from "./bench-claims.js?v=6169bfb8fdba";
import { blendTeam, withBlend } from "./minutes-blend.js?v=6169bfb8fdba";
import { crowdedNights } from "./team-trim.js?v=6169bfb8fdba";
import { holdOf, rampReal } from "./return-ramp.js?v=6169bfb8fdba";
import { FEW_K, dressedFigure, towardNeed } from "./role-mean.js?v=6169bfb8fdba";
export { posOverlap } from "./team-spots.js?v=6169bfb8fdba";
export { profileToJson, profileFromJson, chartToJson, chartFromJson } from "./predictor-json.js?v=6169bfb8fdba";

export const TEAM_MIN = TEAM_MINUTES;
export const BENCH_SLOTS = 8;
/** A regular: a man who usually plays this many minutes or more. One Out tonight keeps out a man the coach sat healthy last game (rotation-tonight.js sitOut); it moves nobody's minutes. */
export const REGULAR_MIN = 25;

/** What a man plays in the role he usually has, by his own games: the one figure that ranks the rotation and that his absence frees. Pure. */
export const usualMinutes = (profile, id) => {
  const usual = profile.usual.has(id),
    long = longFigure(profile, id);
  // a bench man is ranked, and frees, what his usual is (Adam 11:21 AM 12-22): his dressed games over his bench figure
  return usual ? long.v : benchFigure(profile.byId.get(id), long).v;
};

/** What he plays in his usual role by his own games without his last games dressed: a usual starter's starts, else his bench figure (the recent run for a plain bench man, as manOf reads it). Pure. */
function longFigure(profile, id) {
  const man = profile.byId.get(id),
    figs = man?.figs;
  if (profile.usual.has(id)) return ownFigures(figs, { starter: true, usual: true });
  const plain = man?.bench_plus !== true && !man?.carried && figs?.recent;
  return ownFigures(plain ? { ...figs, b: figs.recent } : figs, { starter: false, usual: false });
}

/**
 * Whether a man may be in tonight's rotation at all (rotation-tonight.js): Adam's usual for him over 0, else his usual or his long figure over 0. Five straight coach's sits put his dressed figure at 0, and that ranks
 * him last among the men competing for the same minutes, never shuts him out of a place his position needs (Adam 11:28 AM 12-22, team need first; code review 12-22, finding 1). Pure.
 */
const ableOf = (profile, set, usual) => (id) =>
  isNum(set.get(id)?.usual) ? set.get(id).usual > 0 : usual(id) > 0 || longFigure(profile, id).v > 0;

/** A bench man's figure: his last games dressed here (role-mean.js dressedFigure) in place of `long`, his figure from his bench games; a man come from another team keeps `long`, the role he brought having his games here in it already. Pure. */
function benchFigure(man, long) {
  const d = man && !man.carried && !man.moved ? dressedFigure(man.dressed, long) : null;
  return d ? { ...long, ...d } : long;
}

/**
 * The team's projected rows: [{ bbr_id, min, main (the main model's own, before the second model's half and any drag), slot ("starter" | "bench" | "out"), seat, spot (where he starts, or where he plays most), own (his normal by his own games and role, or Adam's usual for him), plain (the same
 * without that), normal, upper (his normal and how far he goes, as eased in and limited tonight), computed (what he claims), part (0: no man is handed an Out man's minutes by name), cap (the most he can be given), fill_in
 * (he starts and is not a usual starter), held (what holds him: "ramp" | "restriction" | "limit" | "own" | null), moves ([{ step, delta, words }] adding to min), number (what the learner holds his real minutes against), why }] with
 * `notes`. opts: starters (the five), out (Set), roster, pos (Map id -> position), spots (Map id -> { spot: share of his minutes there this season }; none for a man: his position alone), chart ({ his, backup }),
 * forceRole (Map id -> "bp" | "b", his Bench+ or Bench mark), ramp (return-ramp.js rampOf), order (predictor-chart.js chartOrder), listed (Set: on tonight's injury report), idle (idle-bench.js idleOf), set (Map id ->
 * { usual, cap, restriction }: Adam's overrides in force and a news restriction), numbered (Set: the men whose minutes are his own number, put on after this run, so no drag moves them), board (Set of the ids the
 * 240 is shown over; none: everyone playing), second (Map id -> the second model's minutes, second-minutes.js secondMinutes: each man's minutes are then half of each, minutes-blend.js, and a man it blended or has no
 * figure for carries `blend` { main, second, held } on his row; null: the main model alone), lacks (Map id -> why the second model has no games of his, second-minutes.js secondLacks), nameOf (id -> his name, for the words). Each null where the caller has none. Pure.
 */
export function projectTeam(
  profile,
  {
    starters = [],
    out = new Set(),
    roster = [],
    pos = new Map(),
    spots = null,
    chart = null,
    forceRole = null,
    order = null,
    listed = null,
    idle = null,
    ramp = null,
    set = new Map(),
    numbered = new Set(),
    board = null,
    second = null,
    lacks = new Map(),
    nameOf = String,
  } = {},
) {
  const five = new Set(starters.filter((id) => !out.has(id))),
    healthy = roster.filter((id) => !out.has(id)),
    overlap = (a, b) => posOverlap(pos.get(a), pos.get(b)),
    usual = (id) => set.get(id)?.usual ?? usualMinutes(profile, id);
  const playsBy = new Map(),
    plays = (id) => {
      if (!playsBy.has(id)) playsBy.set(id, playsOf(spots?.get(id), pos.get(id)));
      return playsBy.get(id);
    },
    otherSize = (a, b) => bigAndSmall({ plays: plays(a).shares }, { plays: plays(b).shares }),
    playsHis = (a, b) => (plays(b).shares[mainSpot(plays(a).shares)] ?? 0) >= PLAYS_SPOT,
    // where a man covers, every spot he has played a few real minutes at (the depth chart's line at a spot); his listed position alone when the play-by-play has nothing of him
    coverBy = (id) => coverOf(spots?.get(id)) ?? (plays(id).from === "none" ? null : plays(id).shares),
    lineTier = (u, id) =>
      coverBy(u) && coverBy(id) ? tierAt(coverBy(id), mainSpot(coverBy(u))) : overlap(u, id) >= NEAR_SPOT ? 1 : null;
  const tonight = {
      five,
      healthy,
      usual,
      able: ableOf(profile, set, usual),
      overlap,
      otherSize,
      playsHis,
      lineTier,
      ramp,
      listed,
      order,
      idle,
      marked: forceRole,
      his: chart?.his ?? null,
      out,
      outs: roster.filter((id) => out.has(id)),
    },
    seats = rotationTonight(profile, tonight);
  // a man long gone who would not be in the rotation if in changes nobody's place tonight
  if (seats.freed.some((id) => profile.byId.has(id) && usualMinutes(profile, id) >= REGULAR_MIN))
    sitOut(profile, seats, tonight);
  const stands = spotsTonight(five, new Map([...five].map((id) => [id, plays(id).shares]))),
    manFor = (id) =>
      manOf(profile, id, {
        seat: seats.seat.get(id),
        spot: stands.get(id) ?? null,
        plays,
        set,
        ramp,
        mates: matesMean(profile, id),
        kept: tonight.his?.has(id) === true,
        top: seats.top?.has(id) === true,
        idle: seats.idle?.has(id) === true,
        marked: forceRole?.get(id) ?? null,
      });
  const men = new Map(healthy.map((id) => [id, manFor(id)]));
  flowOuts(men, seats, { profile, tonight, usual, coverBy, manFor });
  const on = new Map([...men].filter(([id]) => !board || board.has(id))),
    unneeded = notNeeded(on, seats, { set, his: byHisHand(tonight), nameOf }),
    // a team over 240 gives back as its own crowded nights show (team-trim.js; Adam 9:28 to 9:31 PM 12-24, question M-115)
    S = settleTogether(
      seats.order.filter((id) => !board || board.has(id)).map((id) => men.get(id)),
      profile.together,
      Math.round(profile.depth),
      profile.crowd ?? (profile.together ? crowdedNights(profile.together) : null),
    ),
    starts = startersOwn(men, S);
  // the bench's words name who gave the extra: never a starter, who gave nothing in the end
  if (S.trim?.by) S.trim = { ...S.trim, by: new Map([...S.trim.by].filter(([id]) => !starts.has(id))) };
  // then half of each man's minutes is the second model's; starts and S.first keep the main model's own, which its words add up to
  const blend = blendTeam(men, S.min, starts, second, lacks);
  // last, his drags on the bench: what changes hands passes between the men of a drag alone (bench-claims.js); S.first keeps the minutes before it
  const claimed = benchClaims(men, blend.min, { over: order?.over ?? [], numbered, line: order?.ids ?? [], nameOf });
  S.min = claimed.min;
  S.passed = claimed.passed;
  const rows = roster.map((id) =>
    rowOf(id, men.get(id), {
      ...{ profile, seats, S, nameOf },
      own: starts.get(id) ?? null,
      blend: blend.by.get(id) ?? null,
    }),
  );
  rows.notes = notesOf({ profile, seats, S, men, pos, healthy, usual, unneeded, starts, blend });
  return rows;
}

const r3 = (v) => Math.round(v * 1000) / 1000;
/**
 * Tonight's five, after the team is settled (Adam 12-27): each stands at what he typically reaches by his own games (role-mean.js starterHigh), whatever the team's fit to 240 took, so the team may stand over it.
 * What the team needs from him is what the flow gives him before that cut: his figure tonight with the Out men's minutes that reached him, or on a team short of 240 what the open minutes took him to (on a full
 * team the fit moves men about only because of its own cuts, which is no need of him). Over his own high, he goes part
 * of the way up to it (towardNeed); under it, it never brings him down. The return ramp then eases that as it eases a normal, and a restriction or cap holds it. A man with no start this season has nothing of his
 * own to read: he keeps what the team needs from him, a starter's minutes as far as he goes up, uncut. No bench man moves, and a starter at Adam's own usual stays on it. men: Map id -> manOf's; S:
 * settleTogether's. Returns Map id -> { to (his minutes), high (starterHigh's, or null with no start), need (what the team needs, when it lifted him, else null), hold (holdOf's, or null), over_fit (minutes over
 * what the fit left him, under it when negative) }. Pure.
 */
export function startersOwn(men, S) {
  const out = new Map();
  for (const [id, m] of men) {
    // inputs saved before the highs were read have starts and no high: the fit's figure stands until the next pull
    if (m.seat !== "five" || m.fixed || !S.min.has(id) || (!m.high && !m.noStart)) continue;
    const fit = S.min.get(id),
      opened = S.asked > TEAM_MINUTES ? 0 : fit,
      most = Math.min(GAME_MAX, m.limit ?? GAME_MAX);
    if (!m.high) {
      const first = r3(Math.max(opened, S.claim.get(id) ?? 0, Math.min(m.upper, most)));
      out.set(id, { to: first, high: null, need: null, hold: null, over_fit: first - fit });
      continue;
    }
    // his figure before the ramp and any limit, which hold over the result, not over each half of it
    const need = Math.max(m.f.v + (m.need?.add ?? 0), opened),
      own = r3(towardNeed(m.high.v, need)),
      hold = holdOf(m.ramp, own),
      to = r3(Math.min(hold?.to ?? own, most));
    out.set(id, { to, high: m.high, need: own > m.high.v ? need : null, hold, over_fit: to - fit });
  }
  return out;
}

/** This few starts say nothing of what a man plays as a starter (Adam 12-21: not one, not two, not three): one of the usual five on so few, who came off the bench before, is a stand-in like any other. */
export const FEW_STARTS = 3;
const usualStarter = (profile, id) => {
  const figs = profile.byId.get(id)?.figs;
  return profile.usual?.has(id) === true && !(figs?.b && (figs.s?.n ?? 0) <= FEW_STARTS);
};
/**
 * A man in tonight's five with a start of his own this season is a starter, whatever the usual five says (Adam 12-23: "a starter is a starter"; Daniss Jenkins had started 20 straight at 28-42 and was given
 * his 7 old bench games, capped at 28.5). Pure.
 */
export const startsAsStarter = (profile, id, starter) =>
  starter && (usualStarter(profile, id) || Boolean(profile.byId.get(id)?.figs?.s));
/**
 * The figures of a starter outside the usual five: his own starts with the recent ones leading (minutes-predictor.js figuresOf sRecent), even from a few (Jayson Kent's 18-34 say 25, not the 31 a starter
 * at his spot plays). A usual starter keeps his season's starts: on this season's games the recent lead did no better for him. Pure.
 */
export const starterFigs = (figs) => (figs?.sRecent ? { ...figs, s: { ...figs.sRecent, lead: true } } : figs);

/** A lesser player's starts stand whole from this many (blowouts and cut-short nights left out); fewer may run high by chance, so they are docked as the spot figure is. A regular's starts stand at any count. */
export const ENOUGH_STARTS = 5;
/** A man whose normal over all his games this season is under this is a lesser player: a bench man most nights, whom a coach may not give a starter's full minutes (a regular starter plays 28 to 36). */
export const LESSER_LINE = 24;
/** What a lesser player keeps of the team's starter figure at his spot (Adam 11:11 AM 12-24: "like a 10% dock roughly"). */
export const LESSER_DOCK = 0.9;

/**
 * The figures of a man in the five with starts of his own who is no usual starter: a starter's minutes, never a blend toward his bench games (Adam 11:11 AM 12-24, "when someone is a STARTER, he should get
 * STARTER minutes"; Brice Sensabaugh's 2 starts at 31.4 had been blended down to 24.2 by his 19.8 off the bench). The larger of his own starts' figure (starterFigs, the recent ones leading) and what this
 * team's starters at his spot play (asStarter). A lesser player (LESSER_LINE) gets LESSER_DOCK of the spot figure, and of his own starts too while they are fewer than ENOUGH_STARTS; a regular is never
 * docked, so a star with a few starts keeps them (Jaren Jackson Jr. on 12-23 would have fallen from 31.8 to his low-minute team's 24 at his spot). On this season's replay (box fives, 11-01 to 12-23),
 * against the blend: starters with 1 to 4 starts 5.13 minutes missed a man against 4.94, all men 4.88 against 4.85. A man back from an injury is then eased toward this figure by the return ramp as anyone
 * is (manOf's holdOf). { ...ownFigures', few: { dock, own } when his docked few starts decide, spot: { v, dock (1 or LESSER_DOCK), own (his starts' figure), enough } when the spot figure does }. Pure.
 */
export function startedFigure(figs, asStarter = null) {
  const lead = starterFigs(figs),
    fs = ownFigures(lead, { starter: true, usual: true }),
    docked = isNum(figs?.all?.v) && figs.all.v < LESSER_LINE,
    few = docked && (lead?.s?.n ?? 0) < ENOUGH_STARTS,
    ownDock = few ? LESSER_DOCK : 1,
    own = lead?.s ? fs.v * ownDock : null,
    spot = isNum(asStarter) ? asStarter * (docked ? LESSER_DOCK : 1) : null;
  if (!isNum(spot) || (isNum(own) && own >= spot))
    return few && isNum(own)
      ? { ...fs, v: own, up: Math.max(own, fs.up * ownDock), fillIn: false, few: { dock: ownDock, own: fs.v } }
      : { ...fs, fillIn: false };
  return {
    ...fs,
    v: spot,
    up: Math.max(spot, asStarter, fs.up ?? 0),
    fillIn: false,
    spot: { v: spot, dock: docked ? LESSER_DOCK : 1, own: fs.v, enough: !few },
  };
}

/** A starter sent to the bench is figured as a bench man until he has this many bench games of his own here; from then his bench games decide. */
export const DEMOTED_GAMES = 3;
/**
 * What a starter sent to the bench plays in his first bench games, as a share of his starter minutes: 0.732, the mean over 707 bench games (the first three after each of 341 demotions: a man who had started 8
 * of his last 10 games played at 20+ minutes, then came off the bench or was sat by his coach with no injury between) in the three NBA.com seasons of data/boxes-history (2022-23 to 2024-25).
 */
export const DEMOTED_SHARE = 0.73;
/** What a Bench+ man plays off the bench: 23.6, the mean of the 268 men with 10+ bench games for a team at 20+ a game in those three seasons. A starter Adam marks Bench+ gets at least this. */
export const BENCH_PLUS_PLAYS = 23.6;

/**
 * Whether a man off tonight's five is a starter just sent to the bench with too few bench games here to go by (Adam 11:21 AM 12-24: "he's a fucking bench guy ... he should be getting BENCH minutes"):
 * a usual starter, or one who started most of his games here, with fewer than DEMOTED_GAMES bench games for this team. Never a man who only changed teams (moved): this coach has taken no place from him. Pure.
 */
const demoted = (profile, id) => {
  const man = profile.byId.get(id),
    figs = man?.figs;
  return (
    Boolean(figs?.s) &&
    !man.moved &&
    (profile.usual?.has(id) === true || (man.startShare ?? 0) > STARTER_SHARE) &&
    (figs.b?.n ?? 0) < DEMOTED_GAMES
  );
};

/**
 * A demoted starter's figures: DEMOTED_SHARE of his starts' figure, as starters who lose their place have played; marked Bench+ by Adam (a sixth man, not a demotion), the larger of that and BENCH_PLUS_PLAYS.
 * A usual starter's starts figure is their plain mean, as it is when he starts (no short window of recent starts for him); a man who only started most of his games here reads his starts with the recent
 * ones leading (starterFigs). How far he goes stays his starts' high, so open minutes can still reach him. { ...ownFigures', demoted: { share, starts, plus } }. Pure.
 */
export function demotedFigure(figs, plus = false, usual = false) {
  const fs = ownFigures(usual ? figs : starterFigs(figs), { starter: true, usual: true }),
    base = fs.v * DEMOTED_SHARE,
    // never past his own starts: a bench role is no promotion
    v = plus ? Math.min(fs.v, Math.max(base, BENCH_PLUS_PLAYS)) : base;
  return { ...fs, v, up: Math.max(v, fs.up), fillIn: false, demoted: { share: DEMOTED_SHARE, starts: fs.v, plus } };
}

/**
 * A man brought in from outside the usual rotation is needed only while the men ahead of him leave minutes open: with what they usually play (a stand-in starter at his starter's share) already filling the game, he is out of
 * tonight's rotation, and his row says who fills his spot (Adam 3:02 PM 12-21, Jabari Walker). The last of them goes first, and the first who is needed ends it, so nobody is out with a man behind
 * him in. The men left must also be able to fill his own spot. A man Adam has marked, dragged up or given a number stays. men: the men the 240 is shown over. Changes men and seats; returns their ids. Pure but for those.
 */
export function notNeeded(men, seats, { set = new Map(), his = new Set(), nameOf = (id) => id } = {}) {
  // what he claims before the Out men's minutes flowed to him: those minutes are the Out men's, never a reason to send another man out, and a man the flow reached is in line for them
  const claims = (m) => Math.min(m.limit ?? GAME_MAX, m.seat === "five" && !m.usual ? m.upper : (m.base ?? m.normal)),
    inIt = [...men.values()].filter((m) => m.seat === "five" || m.seat === "rotation"),
    gone = [];
  let sum = inIt.reduce((s, m) => s + claims(m), 0);
  for (const id of [...seats.order].reverse()) {
    const m = men.get(id);
    if (
      m?.seat !== "rotation" ||
      !seats.came?.has(id) ||
      seats.top?.has(id) ||
      his.has(id) ||
      m.fixed ||
      m.need ||
      isNum(set.get(id)?.cap)
    )
      continue;
    const spot = mainSpot(m.plays),
      there = inIt.filter((o) => o !== m && !gone.includes(o.id) && (o.plays[spot] ?? 0) >= PLAYS_SPOT);
    if (sum - claims(m) < TEAM_MINUTES || there.reduce((s, o) => s + claims(o), 0) < SPOT_MIN) break;
    sum -= claims(m);
    const ahead = there.map((o) => nameOf(o.id));
    m.seat = "none";
    seats.seat.set(id, "none");
    seats.words.set(
      id,
      `out of tonight's rotation: the men ahead of him already fill the game${ahead.length ? ` (at ${spot}: ${ahead.join(", ")})` : ""}`,
    );
    gone.push(id);
  }
  return gone;
}

/**
 * Team need first (team-need.js): each Out man's minutes, as many as his teammates' figures have not already taken in (freshShare), flow down the line at his spots; a man the flow reaches claims them on top of
 * his own, and a man the spot cannot do without is put in tonight's rotation whatever his recent games, a healthy sit or the idle bench, at FORCED_FLOOR at least. A man come from another team was never in
 * this one's rotation, so his absence frees nothing; a man Adam has put out himself takes none. Changes men and seats.
 */
function flowOuts(men, seats, { profile, tonight, usual, coverBy, manFor }) {
  const outs = tonight.outs
    .filter((u) => profile.byId.has(u) && !profile.byId.get(u).carried)
    .map((u) => ({
      id: u,
      minutes: Math.max(0, usual(u)) * freshShare(profile.byId.get(u).away),
      hole: Math.max(0, usual(u)),
      cover: coverBy(u),
    }))
    .filter((o) => o.hole > 0 && o.cover);
  const flow = teamNeed(men, { outs, coverBy, order: tonight.order, skip: (id) => tonight.his?.has(id) === true });
  // the words name the spot and never the Out man: his minutes are open minutes, handed to nobody by name (rule 3)
  for (const [id, e] of flow) {
    const withOut = " with the men out there";
    if (e.forced) {
      const words = `in tonight's rotation: the team needs him at ${e.at.join("/")}${withOut}`;
      if (seats.seat.get(id) === "rotation")
        seats.words.set(id, [seats.words.get(id), words].filter(Boolean).join(", "));
      else seatInRotation(seats, id, words);
      seats.idle?.delete(id);
      men.set(id, { ...manFor(id), idle: false });
    }
    const needWords = e.forced
      ? `a backup's role at ${e.at.join("/")}${withOut}, whatever his recent games`
      : `his part of the minutes open at ${e.at.join("/")}${withOut}, in line there`;
    men.set(id, { ...withFlow(men.get(id), e), needWords });
  }
}

/** A man with the flow's minutes on his own: his normal and how far he goes up by them (a forced man's add already lifts him to FORCED_FLOOR), standing where they are, `base` his normal before them. Pure. */
function withFlow(m, e) {
  const base = m.normal,
    normal = base + e.add,
    add = e.add,
    given = Object.values(e.spots).reduce((s, v) => s + v, 0),
    addAt = (s) => (given > 0 ? ((e.spots[s] ?? 0) * add) / given : e.at.includes(s) ? add / e.at.length : 0),
    at = Object.fromEntries(
      SPOTS.map((s) => [s, normal > 0 ? ((m.at[s] ?? 0) * base + addAt(s)) / normal : (m.at[s] ?? 0)]).filter(
        ([, v]) => v > 0,
      ),
    );
  // his high stays his own: the flow already is his rise, and open minutes the team fills later take him no further than he goes on other nights
  return {
    ...m,
    normal,
    upper: Math.max(m.upper, normal),
    at,
    base,
    need: e,
    next: false,
    floor: e.forced ? FORCED_FLOOR : 0,
  };
}

/** Puts a man in tonight's rotation, last of it in the order, with the words that say why. Changes seats. */
function seatInRotation(seats, id, words) {
  seats.size += 1;
  seats.seat.set(id, "rotation");
  seats.words.set(id, words);
  const rest = seats.order.filter((x) => x !== id),
    last = rest.findLastIndex((x) => seats.seat.get(x) === "five" || seats.seat.get(x) === "rotation");
  seats.order = [...rest.slice(0, last + 1), id, ...rest.slice(last + 1)];
}

/** What this team's other usual starters normally play, on average, playing tonight or not (so no stand-in's share falls because one more star sits); null with none. A stand-in for a star gets a starter's minutes, not the star's (Adam 12-21). Pure. */
function matesMean(profile, id) {
  const vs = [...(profile.usual ?? [])]
    .filter((x) => x !== id && usualStarter(profile, x))
    .map((x) => profile.byId.get(x)?.figs?.s?.v)
    .filter(isNum);
  return vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : null;
}
const noMoreThan = (v, top) => (isNum(v) && isNum(top) ? Math.min(v, top) : v);

/** One healthy man as settle reads him, with what his row says of him: f (ownFigures'), hold (holdOf's), own (Adam's usual for him, or null). Pure. */
function manOf(profile, id, { seat, spot, plays, set, ramp, mates, kept, top, idle = false, marked = null }) {
  const man = profile.byId.get(id) ?? null,
    starter = seat === "five",
    // a man in tonight's five with starts of his own is a starter, as a usual starter is: a starter's minutes, his own starts or this team's starters at his spot (startsAsStarter, startedFigure); a man with no start yet is
    // still a fill-in, his bench games going up toward a starter's minutes at his spot (on this season's games basing him on that spot figure missed real minutes by more: 6.60 a man, against 6.05)
    usual = startsAsStarter(profile, id, starter) || usualStarter(profile, id),
    his = set.get(id) ?? {},
    fixed = isNum(his.usual),
    where = plays(id),
    // the others' starts: a short start or two of his own as a fill-in never lower what a starter plays there
    others = (profile.starts ?? []).filter((s) => s.id !== id),
    spotMean = starterMean(others, (x) => plays(x).shares, spot ?? mainSpot(where.shares)),
    asStarter = noMoreThan(spotMean, mates),
    // teamAvg below: a man just come from another team has no games here, so his normal orders him among the leftover men
    // a plain bench or fringe man's usual follows his recent run; a usual starter's, a Bench+ man's and a stand-in's never do (Adam 5:27 PM 12-21)
    plainMan = !usual && !top && !starter,
    // a man come from another team has his bench games there set aside (predictor-carry.js), so their recent run is not his bench figure here either
    started = starter && usual && !usualStarter(profile, id),
    figs = plainMan && !man?.carried && man?.figs?.recent ? { ...man.figs, b: man.figs.recent } : man?.figs,
    // a starter sent to the bench with too few bench games here is a bench man, never figured on his starts; his own last games dressed are starts too, so they do not set him either. A man in his comeback
    // off the bench is no demotion (the share was measured with no injury between): the return ramp alone eases him toward his starts, never a second cut on top of it
    benched = !starter && !ramp?.has(id) && demoted(profile, id),
    long = started
      ? startedFigure(figs, asStarter)
      : benched
        ? demotedFigure(man.figs, marked === "bp", usualStarter(profile, id))
        : ownFigures(figs, { starter, usual, spotMean: starter ? asStarter : null }),
    // a bench man's usual follows his last games dressed here, a coach's sit counting 0 (the lead's measure of 11:13 AM 12-22; Adam M-85, M-86); a usual starter's and a man in tonight's five keep the figure above
    f = !usual && !starter && !benched ? benchFigure(man, long) : long,
    // one who has played his normal again since this return is through it. A normal made of games back from injury is already what he plays while he works his way back: the table would cut him twice, so only a game back
    // of his own to go by eases him
    through = ramp?.get(id)?.k > 1 && (f.stay === "through" || (f.stay === "all" && !isNum(ramp.get(id).last))),
    // the comeback rules are only for a man who normally plays COMEBACK_MIN or more, judged by the same normal the idle and sit holds read (rotation-tonight.js n.usual; Adam 8:50 AM 12-24, question M-109)
    hold =
      fixed || through
        ? null
        : holdOf(ramp?.get(id), f.v, rampReal(man, starter, set.get(id)?.usual ?? usualMinutes(profile, id))),
    figsOf = man?.figs ?? null,
    high = starter ? (figsOf?.sHigh ?? null) : null,
    share = hold?.share ?? 1,
    limits = [
      ["restriction", his.restriction],
      ["limit", his.cap],
    ]
      .filter(([, v]) => isNum(v))
      .sort((a, b) => a[1] - b[1]);
  const limit = limits.length ? { kind: limits[0][0], v: limits[0][1] } : null,
    // a starter nobody has a position for stands at the one spot the others leave him, and fills it
    at = spot && where.from === "none" ? { [spot]: 1 } : where.shares;
  return {
    ...{
      id,
      seat,
      usual,
      kept: kept && !starter,
      top,
      idle,
      plays: where.shares,
      at,
      where,
      spot,
      f,
      hold,
      high,
      // his good night off the bench, for his drags alone (bench-claims.js); null when he has none, undefined on figures saved before it was read
      benchHigh: figsOf ? figsOf.bHigh : null,
      // his own high is eased only while the ramp still eases his normal (startersOwn)
      ramp: hold ? ramp.get(id) : null,
      // no start of his own this season, and none only for want of a read (figures saved before the highs were read have no high at all)
      noStart: starter && !figsOf?.s && (!figsOf || figsOf.sHigh !== undefined),
      own: fixed ? his.usual : null,
      limitBy: limit,
    },
    ...{
      next: seat === "rotation" && man?.gate?.rotation === false && !newWithRole(man),
      // a regular from another team: with no crowded nights of his own here he gives as the team's regulars do (team-trim.js)
      regular: !starter && top === true && Boolean(man?.moved),
      // a starter there is a starter here: he keeps his usual as the starters do, until his games here lead his figure (predictor-carry.js movedRole) and say what this coach makes of him
      brought: man?.moved?.starter === true && man.moved.here < FEW_K,
      reach: fixed ? null : seat === "rotation" ? asStarter : starter && !usual && isNum(mates) ? mates * share : null,
      normal: fixed ? his.usual : f.v * share,
      upper: fixed ? his.usual : f.up * share,
      teamAvg: man?.carried ? null : (man?.figs?.teamAvg ?? null),
      limit: limit?.v ?? null,
      held: hold !== null,
      fixed,
    },
  };
}

/** One row of the answer; a man playing but off the board holds what he claims, outside the 240. own: startersOwn's for him; blend: minutes-blend.js blendOf's; each null with none. */
function rowOf(id, m, { profile, seats, S, nameOf, own = null, blend = null }) {
  if (!m) return { bbr_id: id, min: 0, slot: "out", why: "out tonight" };
  const most = Math.min(GAME_MAX, m.limit ?? GAME_MAX),
    plan = m.fixed || m.seat === "five" || m.seat === "rotation",
    claim = S.claim.get(id) ?? (plan ? Math.min(m.normal, most) : 0),
    min = (own ? (blend?.to ?? own.to) : S.min.get(id)) ?? claim,
    // a starter at his own high: the figures beside his minutes are his own too, never the fit's
    high = own?.high ?? null,
    dragged = own ? [] : (S.passed?.get(id) ?? []),
    // how far he goes by the main model, which its words speak of; the blend and a drag may take his minutes past it
    ownUpper = high ? own.to : Math.max(claim, Math.min(m.upper, mostOf(m)), own?.to ?? 0),
    upper = high ? min : blend || dragged.length ? Math.max(ownUpper, min) : ownUpper,
    // a man the settled team gave nothing has no spots of his own there: his drag's minutes stand where he plays
    spotted = Object.values(S.x?.get(id) ?? {}).some((v) => v > 0) ? S.x.get(id) : dragged.length ? m.at : {},
    shared = own ? [] : (S.shared.get(id) ?? []).map((s) => ({ ...s, name: nameOf(s.other) })),
    line = {
      min: own?.to ?? S.first.get(id) ?? claim,
      own,
      shared,
      dragged,
      f: m.f,
      man: profile.byId.get(id),
      seat: m.seat,
      seatWhy: seats.words.get(id) ?? "",
      spot: m.spot,
      plays: m.where,
      at: m.at,
      hold: m.hold,
      limit: m.limitBy,
      fixed: m.own,
      claim,
      open: S.open,
      upper: blend ? ownUpper : upper,
      asked: S.asked,
      flow: m.need && plan ? Math.max(0, claim - Math.min(m.base, most)) : 0,
      flowWords: m.needWords ?? "",
      usual: [...S.claim.values()].reduce((a, v) => a + v, 0),
      now: S.x?.get(id),
      id,
      trim: S.trim ?? null,
      nameOf,
    },
    moves = withBlend(high ? starterMoves(line) : movesOf(line), blend, !high && upper > ownUpper ? ownUpper : null);
  return {
    ...{
      bbr_id: id,
      min,
      main: line.min,
      slot: m.seat === "five" ? "starter" : "bench",
      seat: m.seat,
      spot: m.spot ?? mainSpot(m.plays),
      own: m.own ?? high?.v ?? m.f.v,
      plain: high?.v ?? m.f.v,
      part: 0,
      computed: high ? min : claim,
      cap: most,
    },
    ...{ minutes_at: atSpots(spotted, min) }, // his minutes by position tonight
    ...{ normal: high ? min : Math.min(m.normal, most), upper },
    ...{ fill_in: m.seat === "five" && !high && m.f.fillIn, held: heldBy(m) },
    ...{ number: high ? min : Math.max(claim, min), moves, why: S.min.has(id) ? whyLine(moves, min) : "" },
    ...(blend ? { blend: { main: blend.main, second: blend.second, held: blend.held } } : {}),
    figure: {
      ...(high ? { v: high.v, of: high.big ? "b" : "s", high } : m.f),
      seat: m.seat,
      words: seats.words.get(id) ?? "",
      recent: m.f.of === "b" && m.f.v === profile.byId.get(id)?.figs?.recent?.v,
    }, // where his base comes from, for the minutes page (board/minutes-why.js)
  };
}

/** Where a man's minutes stand, by position, adding to them. Pure. */
function atSpots(at, min) {
  const all = Object.values(at ?? {}).reduce((s, v) => s + v, 0);
  return all > 0
    ? Object.fromEntries(
        Object.entries(at)
          .filter(([, v]) => v > 0.05)
          .map(([s, v]) => [s, Math.round((v / all) * min * 10) / 10]),
      )
    : {};
}
const heldBy = (m) => (m.fixed ? "own" : m.limitBy ? m.limitBy.kind : m.hold ? "ramp" : null);

/** What the run says of the team, by box-score id, for the plan's notes: starts (startersOwn's) are where the main model has the five, blend (blendTeam's) what the second model's half then moved. */
function notesOf({ profile, seats, S, men, pos, healthy, usual, unneeded, starts, blend }) {
  const outs = seats.freed,
    placed = [...healthy, ...outs].filter((id) => profile.byId.has(id) || healthy.includes(id)),
    on = [...men].filter(([id]) => S.min.has(id)),
    // what nobody could take, once the starters stand off the fit
    open = S.short - [...starts.values()].reduce((s, o) => s + o.over_fit, 0),
    half = [...blend.by.values()].reduce((s, b) => s + b.to - b.main, 0),
    // own: the ramp eased his own high, not the normal the team was fitted on
    rampOn = (id, m) => (starts.get(id)?.high ? { ...starts.get(id).hold, own: true } : m.hold);
  return {
    posMissing: pos.size ? placed.filter((id) => !pos.has(id)) : [],
    // a team the main model leaves short is said short by its shown total, the second model's half in it; one that half alone takes under 240 is not short of men
    short: S.short > 0 && open >= 0.05 ? Math.max(0, r3(open - half)) : 0,
    fresh: on
      .filter(([, m]) => m.seat === "five" && m.f.fillIn && !m.high)
      .map(([id, m]) => [id, { spot: m.spot, upper: starts.get(id)?.to ?? m.upper }]),
    ramp: [...men]
      .filter(([id, m]) => (starts.get(id)?.high ? starts.get(id).hold : m.hold))
      .map(([id, m]) => [id, rampOn(id, m)]),
    // a man his drag gave minutes is not one held at none
    restedIds: healthy.filter(
      (id) => seats.seat.get(id) === "none" && !unneeded.includes(id) && !(S.passed.has(id) && S.min.get(id) > 0),
    ),
    unneededIds: unneeded,
    unmovedIds: seats.unmoved.filter((id) => profile.byId.has(id)),
    // the men of the rotation the claims over 240 leave with nothing; one a drag left there has it on his own line
    zeroIds: on
      .filter(
        ([id, m]) => m.seat === "rotation" && !S.passed.has(id) && S.claim.get(id) >= 0.05 && S.min.get(id) < 0.05,
      )
      .map(([id]) => id),
    // each Out man whose place opens tonight and the minutes he plays in his usual role: open minutes, handed to nobody by name
    outs: outs.map((u) => ({ u, total: Math.max(0, usual(u)) })),
    open: S.open,
    seats: seats.seat,
    rotation: seats.size,
  };
}

/**
 * One team's minutes with the men by key. men: [{ key, id }]; five: keys of the five; out: Set of keys not playing; forceRole, set, second, lacks: Maps by key; board: Set of keys; the rest: projectTeam's, by box-score id. Returns
 * { byKey: Map key -> projectTeam's row with `minutes`, notes: projectTeam's with each id as its key }. nameOf: a key's name. Pure.
 */
export function predictTeamMinutes(
  profile,
  {
    men,
    five,
    out,
    forceRole = null,
    set = null,
    numbered = [],
    board = null,
    second = null,
    lacks = null,
    nameOf = String,
    ...rest
  },
) {
  const idOf = new Map(men.map((m) => [m.key, m.id])),
    keyOf = new Map(men.map((m) => [m.id, m.key])),
    idsOf = (keys) => [...keys].map((k) => idOf.get(k)).filter(Boolean),
    byIdOf = (map) => new Map([...(map ?? [])].map(([k, v]) => [idOf.get(k), v]).filter(([id]) => id));
  const rows = projectTeam(profile, {
    ...rest,
    starters: idsOf([...five].filter((k) => !out.has(k))),
    out: new Set(idsOf(out)),
    roster: men.map((m) => m.id),
    forceRole: forceRole ? byIdOf(forceRole) : null,
    set: byIdOf(set),
    numbered: new Set(idsOf(numbered)),
    board: board ? new Set(idsOf(board)) : null,
    second: second ? byIdOf(second) : null,
    lacks: byIdOf(lacks),
    nameOf: (id) => nameOf(keyOf.get(id)),
  });
  const n = rows.notes,
    keys = (ids) => ids.map((id) => keyOf.get(id)),
    byKeyOf = (pairs) => new Map([...pairs].map(([id, v]) => [keyOf.get(id), v]));
  return {
    byKey: new Map(rows.map((r) => [keyOf.get(r.bbr_id), { ...r, minutes: r.min }])),
    notes: {
      posMissing: n.posMissing.length,
      short: n.short,
      outs: n.outs.map((o) => ({ ...o, u: keyOf.get(o.u) })),
      ramp: byKeyOf(n.ramp),
      fresh: byKeyOf(n.fresh),
      seats: byKeyOf(n.seats),
      rested: keys(n.restedIds),
      unneeded: keys(n.unneededIds),
      unmoved: keys(n.unmovedIds),
      zeroed: keys(n.zeroIds),
    },
  };
}
