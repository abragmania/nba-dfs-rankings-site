// GM Mode's facts (Adam 1:15-3:17 PM 12-16): one team tonight as its chief executive sees it, who starts, who is out, who is back, who is Questionable and who comes off the bench, each man under the position
// he really plays. No projection, value or ownership anywhere; his salary is shown small beside his positions (Adam 6:35 PM 12-17); his DraftKings positions are a label alone. Everything is read as the board has it: tonight's minutes and roles are the board's, the
// seats are the Console's own (console-tier.js seatsOf), Questionable is the board's current reading (the caller's), and the games missed and comebacks are counted from the boxes (slate/gm-route.js).
// Pure: no page, clock or network. The sentences are gm-words.js, the markup gm-cards.js.
import { isNum, outFor } from "./figures.js?v=9c3113cace98";
import { pageChart, seatsOf } from "./console-tier.js?v=9c3113cace98";
import { recentStarts, usuallyStarts } from "./board-marks.js?v=9c3113cace98";
import { SAT_BY_ODDS } from "./q-odds.js?v=9c3113cace98";
import { teamOrder } from "./bench-order.js?v=9c3113cace98";
import { profileFromJson } from "./predictor-json.js?v=9c3113cace98";

export const SEATS = ["PG", "SG", "SF", "PF", "C"];
/** How big a player he is: his usual minutes times his usual DraftKings points a minute, the cuts of sizes 1 (a star) to 4 (a role player); below the last he is not named when out. */
export const SIZE_CUTS = [43, 33, 24, 13];
/** How new an absence or a comeback is, by tonight's game number in it: the brightest, then still fresh, then settled; past the last it is old. */
export const AGE_CUTS = [1, 3, 10];
/** A role player (the smallest size) is no longer named from this game of his absence on. */
export const ROLE_GONE = 10;
/** A man on the bench is shown from this many minutes tonight, and an arrow from this many over or under his usual. */
export const BENCH_MIN = 9;
/** A man counts in tonight's rotation from this many minutes, as the minutes model counts a coach's (rotation-tonight.js). */
export const ROTATION_MIN = 10;
/** A Questionable man's label says how many games he has been out from this many on. */
export const BACK_FAR = 5;
export const MOVE_MIN = 2; // Adam 5:22 PM 12-18 (question X-9): from 4, when several men up 2 or 3 showed nothing

/** 1 (a star) to 5 (not named when out), from his usual minutes times his usual DraftKings points a minute. Pure. */
export const sizeOf = (weight) => {
  const i = SIZE_CUTS.findIndex((cut) => weight >= cut);
  return i < 0 ? SIZE_CUTS.length + 1 : i + 1;
};
/**
 * His size with the one star rule GM Mode and Injuries share (Adam 1:06 PM 12-27): a star (1) is one of the league's top 30 by DraftKings points a game (tier, the /gm answer's: slate/inj-tiers.js), and
 * nobody else is, whatever his own figures say. ranked: whether tonight's tiers were read at all; when they were not, his own figures decide. Pure.
 */
export const sizeWith = (weight, tier, ranked) =>
  !ranked ? sizeOf(weight) : tier === "star" ? 1 : Math.max(2, sizeOf(weight));
/** 1 (new tonight) to 4 (old), from tonight's game number; one with no count is old. Pure. */
export const ageOf = (n) => {
  const i = isNum(n) ? AGE_CUTS.findIndex((cut) => n <= cut) : -1;
  return i < 0 ? AGE_CUTS.length + 1 : i + 1;
};
/** "1st", "2nd", "13th". Pure. */
export const ordinal = (n) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
/** A name as a card shows it: { first, last }, the suffix left off ("Wendell Carter Jr.": Wendell, Carter; "Tristan da Silva": Tristan, da Silva). Pure. */
export function splitName(name) {
  const w = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter((x, i) => i === 0 || !SUFFIX.test(x));
  return w.length < 2 ? { first: "", last: w[0] ?? "" } : { first: w[0], last: w.slice(1).join(" ") };
}

// ---------- why he is out ----------
// the report's and the news's words to the one or two a card has room for; the first part named in the reason is his
const PARTS = [
  [/high ankle/i, "High ankle"],
  [/pectoral/i, "Pectoral"],
  [/ankle/i, "Ankle"],
  [/achilles/i, "Achilles"],
  [/\bacl\b/i, "ACL"],
  [/\bmcl\b/i, "MCL"],
  [/menisc/i, "Meniscus"],
  [/knee|patell/i, "Knee"],
  [/hamstring/i, "Hamstring"],
  [/quad/i, "Quad"],
  [/adductor/i, "Adductor"],
  [/groin|pubalgia/i, "Groin"],
  [/calf|soleus/i, "Calf"],
  [/shin|tibia|lower leg/i, "Shin"],
  [/thigh/i, "Thigh"],
  [/heel/i, "Heel"],
  [/\btoe/i, "Toe"],
  [/foot|plantar|metatars|lisfranc/i, "Foot"],
  [/\bhip\b/i, "Hip"],
  [/oblique/i, "Oblique"],
  [/abdom/i, "Abdomen"],
  [/back|lumbar|disc|sciatica/i, "Back injury"], // "NEW Back" reads as if he had returned
  [/neck|cervical/i, "Neck"],
  [/shoulder|rotator|ac joint|labr/i, "Shoulder"],
  [/elbow/i, "Elbow"],
  [/forearm/i, "Forearm"],
  [/wrist/i, "Wrist"],
  [/finger/i, "Finger"],
  [/thumb/i, "Thumb"],
  [/hand|metacarp/i, "Hand"],
  [/concussion/i, "Concussion"],
  [/\beye|orbital/i, "Eye"],
  [/nasal|nose|face|facial|jaw/i, "Face"],
  [/head/i, "Head"],
  [/chest|rib|sternum/i, "Ribs"],
  [/illness|flu\b|virus/i, "Illness"],
  [/personal/i, "Personal"],
  [/suspen/i, "Suspended"],
  [/not with team/i, "Away"],
  [/trade pending/i, "Trade"],
  [/recondition|conditioning/i, "Conditioning"],
];
const REST = /management|maintenance|\brest\b/i;
/** Reasons that are no absence: with the G League team, or the coach's choice. */
const NO_INJURY = /g league|two-? ?way|on assignment|coach's decision/i;

/** The reason inside a board mark's words ("Out: RotoWire (...); Monster news (right knee ...); Out on the NBA injury report (Injury/Illness - Right Knee ...)"): [the report's, the news's], each null when not there. Pure. */
export function reasonsOf(text) {
  const t = String(text ?? ""),
    report = /on the NBA injury report \((.*)\)\s*$/.exec(t)?.[1] ?? null,
    news =
      (/Monster news \((.*?)\)(?=;|$|\s—)/.exec(t) ??
        (SAT_BY_ODDS.test(t) ? /\(([^()]*)\)$/.exec(t) : null))?.[1]?.replace(/\s*-\s*Est\. Return.*$/i, "") ?? null; // a man his odds sit carries his injury at the end
  return [report?.replace(/^Injury\/Illness\s*-\s*/i, "") ?? null, news];
}
const partOf = (reason) => {
  let best = null;
  for (const [re, word] of PARTS) {
    const at = reason ? reason.search(re) : -1;
    if (at >= 0 && (best === null || at < best.at)) best = { at, word };
  }
  return best?.word ?? null;
};
/**
 * Why he is out, in one or two words: { word (null: nothing says), kind, rest (a night off, not a new injury) }. kind: "hurt" (an injury, an illness, a personal reason or a night's rest), "sent" (with the
 * G League team, or the coach's choice: no absence to name), "away" (not with the team, no reason given) or "none" (nothing says). The report's reason first, the news's when the report names no part of
 * him. Pure.
 */
export function whyOut(text) {
  const [report, news] = reasonsOf(text),
    vague = new Set(["Conditioning", "Away"]),
    a = partOf(report),
    b = partOf(news),
    part = a && !(vague.has(a) && b) ? a : (b ?? a),
    said = [report, news].filter(Boolean).join("; "),
    rest = REST.test(said);
  if (!said) return { word: null, kind: "none", rest: false };
  if (NO_INJURY.test(report ?? said)) return { word: part, kind: "sent", rest: false };
  return { word: part ?? (rest ? "Rest" : null), kind: part === "Away" ? "away" : "hurt", rest };
}

// ---------- one man ----------
/** His games missed in a row, or null when they cannot be counted: the boxes' count (gm-route.js), else the board row's own when every game since he last played is his and known. Pure. */
export function missedOf(p, fact) {
  if (fact) return { missed: fact.missed, played: fact.played };
  const a = p.absence;
  return a?.state === "ok" && !a.games_off_roster && !a.games_unknown
    ? { missed: a.games_missed, played: a.last_played !== null }
    : null;
}

/** Whether he started each of his last STREAK games: rows as the Console's inputs hold them ([min, started, date, ...], oldest first). Pure. */
const STREAK = 3;
const onStreak = (rows) => (rows ?? []).length >= STREAK && rows.slice(-STREAK).every((r) => r[1] === 1);

/** Whether a man out is a starter who is missing: one of the usual starters (the app judges them by the games they were fit for), or one who started the last game (lastStarted) and is new out tonight. Pure. */
const missedAsStarter = (m) => m.out && (m.usualRole === "starter" || (m.lastStarted && gameOut(m) === 1));

/**
 * One board man as GM Mode reads him. fact: his entry in the /gm answer, or null; chart: his entry on the Console's inputs (his games, and his usual minutes from our own box scores: the one usual that
 * means the same every night, where the board's own column is TwoGun's healthy minutes on a night his board is up, a 2 for a man who has played 15 a game), or undefined. In a what-if (whatIfRows) flip is
 * "sits" or "plays" for a man he has flipped, and before is what he is tonight, { min, starter }: delta is then the change the flips make, and the arrow against his usual is left off. Pure.
 */
function manOf(p, { fact, question, chart, tier = null, ranked = false, flip = null, before = null }) {
  const out = outFor(p, { engine: true }),
    count = missedOf(p, fact),
    min = Math.round(p.minutes ?? 0),
    own = [chart?.chart_usual, p.min_usual].find(isNum),
    weight = isNum(own) && isNum(p.dk_per_min) ? own * p.dk_per_min : 0,
    status = p.ours?.marks?.status?.text ?? "",
    move = !before && isNum(own) ? min - Math.round(own) : 0, // in a what-if the arrow against his usual is left off: only the flip's change is marked
    delta = before ? min - before.min : 0;
  const m = {
    id: String(p.dk_id),
    team: p.team,
    name: p.name,
    ...splitName(p.name),
    dk: p.positions ?? [],
    salary: Number.isInteger(p.salary) ? p.salary : null, // shown small beside his positions (Adam 6:35 PM 12-17)
    rookie: Array.isArray(p.our_rate?.prior_seasons) && p.our_rate.prior_seasons.length === 0,
    min,
    move: Math.abs(move) >= MOVE_MIN ? move : 0,
    delta, // what-if minutes less tonight's, any size; 0 outside a what-if
    usual: own ?? null,
    weight,
    size: sizeWith(weight, tier, ranked),
    out,
    doubtful: out && (/^doubtful/i.test(status) || p.nba_status === "Doubtful"),
    q: !out && question,
    sat: out && p.q_sat === true, // Questionable, sat on his odds by a snapshot saved at a tip before odds stopped sitting anyone (Adam 6:14 PM 12-22)
    missed: count?.missed ?? null,
    playedYet: count?.played ?? null,
    back: out ? null : (fact?.back ?? null),
    why: out ? whyOut(status) : null,
    starter: !out && p.role_tonight === "starter",
    usualRole: p.role_usual ?? null,
    starts: onStreak(chart?.rows) || usuallyStarts(recentStarts(chart?.rows)) === true,
    lastStarted: chart?.rows?.at(-1)?.[1] === 1,
  };
  m.missing = missedAsStarter(m);
  return flip ? flipped(m, flip, before) : m;
}

/** A man he has flipped: sitting he is out for no counted games and stands up top if he starts tonight; playing he is neither Questionable nor a comeback. Pure. */
function flipped(m, flip, before) {
  if (flip === "plays") return { ...m, flip, q: false, back: null };
  return {
    ...m,
    flip,
    q: false,
    sat: false,
    doubtful: false,
    back: null,
    missed: null,
    why: { word: "Sits", kind: "hurt", rest: false },
    missing: before?.starter === true || m.usualRole === "starter",
  };
}

/** Tonight's game number in an Out man's absence: 1 the first; null with no count; Infinity when he has missed the whole season so far. Pure. */
export const gameOut = (m) =>
  m.missed === null ? null : m.playedYet === false && m.missed >= ROLE_GONE ? Infinity : m.missed + 1;

/**
 * Whether an Out man is named: a starter who is missing (missedAsStarter) of any size, else big enough to matter (SIZE_CUTS); hurt or otherwise really away; never a man who has not played this season and
 * is not hurt, nor a role player whose absence is settled (ROLE_GONE). Pure.
 */
export function namedOut(m) {
  if (m.flip === "sits") return true; // he sat him: he is shown crossed out whatever his size
  if (!m.out || m.why.kind === "sent") return false;
  if (m.why.kind !== "hurt" && m.playedYet === false) return false;
  return m.missing || m.size < SIZE_CUTS.length || (m.size === SIZE_CUTS.length && !(gameOut(m) >= ROLE_GONE));
}

/** The usual minutes that make a man off the bench as much of an absence as a starter's. */
export const STAGE_MIN = 24;
/** Whether an Out man stands on the stage behind a starter, where he reads as a starter who is out: one who is (missedAsStarter), or one who plays STAGE_MIN or more as a rule. Anyone else is a line in the bench. Pure. */
export const onStage = (m) => m.out && (m.missing || m.size === 1 || (isNum(m.usual) && m.usual >= STAGE_MIN)); // a star out always stands up top, however long he has been gone (Adam 10:57 AM 12-22: Leonard, 27 games out)

// ---------- one team ----------
/**
 * Each man's number on the team when everyone is healthy (bench-order.js teamOrder; Adam 10:41 AM 12-28): { numbers: Map card id -> 6 and on (none for a usual starter), unranked: [card ids of bench men with
 * no minutes to rank them by] }. P: the Console's predictor inputs for the team (predictorPart's answer), or null; its men's keys are the cards' ids. Pure.
 */
export function teamNumbers(P) {
  const numbers = new Map(),
    unranked = [];
  if (!P?.profile || !P.men) return { numbers, unranked };
  const card = new Map(P.men.map((m) => [m.id, String(m.key)]));
  for (const o of teamOrder(profileFromJson(P.profile), {
    roster: P.men.map((m) => m.id),
    order: P.order ?? null,
    last: P.no_profile ?? [],
  })) {
    if (o.number !== null) numbers.set(card.get(o.id), o.number);
    else if (!o.starter) unranked.push(card.get(o.id));
  }
  return { numbers, unranked };
}

/**
 * Whether he is one of the team's usual starters: true, false, or null when not known. The app's one answer (role_usual, the Player list's own), and his own starts for a man it does not know, or for one who
 * has been starting while no usual starter is out or on the bench (unseated): starts he made for another team, or for a man who now sits behind him, do not make him one. Pure.
 */
const regularOf = (m, unseated) =>
  m.usualRole === "starter" || (m.starts && (m.usualRole === null || !unseated))
    ? true
    : m.usualRole === null
      ? null
      : false;

/** A usual starter who runs the point: DraftKings has him a point guard first. Pure. */
export const runsPoint = (m) => m.usualRole === "starter" && m.dk[0] === SEATS[0];

/** The five seated one a position: { at: Map seat -> man, over: [starters with no seat left] }. seats: seatsOf's Map (null with no chart: then his DraftKings positions, then any seat open). Pure. */
function seatFive(five, seats) {
  const at = new Map(),
    wait = [];
  for (const m of five) {
    const s = seats?.get(m.id);
    if (s && !at.has(s)) at.set(s, m);
    else wait.push(m);
  }
  const over = [];
  for (const m of wait) {
    const open = SEATS.filter((s) => !at.has(s)),
      s = open.find((x) => m.dk.includes(x)) ?? open[0];
    if (s) at.set(s, m);
    else over.push(m);
  }
  return { at, over };
}

/** What a starter's or bench man's card says of him, the strongest first: "q", "back", "fill" (a starter who does not usually start) or null. */
const stateOf = (m) =>
  m.flip === "plays" ? "plays" : m.q ? "q" : m.back ? "back" : m.starter && m.regular === false ? "fill" : null;

/**
 * Two bench men change places when that puts both at positions DraftKings lists them at and one was not (display only): Johnson (PG/SG) under the point guard and Carrington (PG) at shooting guard were the wrong way
 * round (Adam 5:47 PM 12-18). Changes the men's seats.
 */
function tradeSeats(list) {
  const at = (m, seat) => m.dk.includes(seat);
  for (const a of list)
    for (const b of list) {
      if (a.seat === b.seat || (at(a, a.seat) && at(b, b.seat)) || !at(a, b.seat) || !at(b, a.seat)) continue;
      [a.seat, b.seat] = [b.seat, a.seat];
    }
}

/**
 * One team tonight: { code, b2b, five: [{ seat, man | null }], outs: { seat: [men] }, bench: { seat: [men] }, rest: { seat: [men] } (the healthy men with no bench card, most minutes first), gone: { seat: [men] } (the men out who are not named, so that every man can be flipped), men (every man with a card), usualFive (the five are the usual starters: true, false or null),
 * benched (usual starters who come off the bench tonight), names (every man of the team by his id, as a sentence says him), chart (whether the Console's chart seated them), changing (a man ruled out still has a starter's role: his Out is in and the new five is not yet) }. players: the team's board rows; work: the Console's { T, S } for the team, or null;
 * facts: the /gm answer's men; tiers: its league tiers by id (sizeWith); questionOf(p) -> true while he is Questionable now; flips (id -> "sits" or "plays") and tonight (id -> { min, starter }) in a what-if, players then whatIfRows'. Pure.
 */
export function teamModel(
  code,
  players,
  { work = null, facts = {}, tiers = {}, questionOf = () => false, flips = null, tonight = null } = {},
) {
  const tier = work?.T?.tier?.missing ? null : (work?.T?.tier ?? null),
    ranked = Object.keys(tiers).length > 0,
    men = players.map((p) =>
      manOf(p, {
        fact: facts[String(p.dk_id)] ?? null,
        question: questionOf(p),
        chart: tier?.men?.[String(p.dk_id)],
        tier: tiers[String(p.dk_id)]?.tier ?? null,
        ranked,
        flip: flips?.get(String(p.dk_id)) ?? null,
        before: tonight?.get(String(p.dk_id)) ?? null,
      }),
    );
  const outs = men.filter(namedOut),
    benched = men.filter((m) => !m.out && !m.starter && m.usualRole === "starter"),
    unseated = benched.length > 0 || outs.some((m) => m.usualRole === "starter" || m.size < SIZE_CUTS.length);
  for (const m of men) m.regular = regularOf(m, unseated);
  for (const m of men) m.state = stateOf(m);
  const { numbers, unranked } = teamNumbers(tier?.predictor ?? null);
  for (const m of men) m.number = numbers.get(m.id) ?? null;
  // a last name two men share is said with the first; men who neither play nor matter do not count against the others
  const counts = (m) => m.min > 0 || m.size <= SIZE_CUTS.length;
  for (const m of men) {
    const same = men.some((x) => x !== m && x.last === m.last && (counts(x) || !counts(m)));
    m.say = same && m.first ? `${m.first} ${m.last}` : m.last;
  }

  const five = men.filter((m) => m.starter),
    team = tier?.depth ? { tier, depth_moves: work.S?.depth_moves, men: work.T.men } : null,
    order = team ? men.filter((m) => !m.out && m.min > 0 && tier.men?.[m.id]).map((m) => m.id) : [],
    seated = five.filter((m) => tier?.men?.[m.id]).map((m) => m.id),
    chart = team ? pageChart(team, order, seated) : null,
    { at, over } = seatFive(five, team ? seatsOf(team, order, seated) : null);
  const keyOf = (m) => tier?.men?.[m.id]?.key ?? work?.T?.byId?.[m.id]?.depth_key ?? null,
    seatOf = (m) => chart?.posOf.get(keyOf(m)) ?? SEATS.find((s) => m.dk.includes(s)) ?? SEATS[2];
  const bench = [...men.filter((m) => !m.out && !m.starter && m.min >= BENCH_MIN), ...over],
    bySeat = (list, sort) => Object.fromEntries(SEATS.map((s) => [s, list.filter((m) => m.seat === s).sort(sort)]));
  for (const [seat, m] of at) m.seat = seat;
  for (const m of bench) m.seat = seatOf(m);
  // a column with nobody under its starter takes one bench man who also plays that position, from a column that keeps another (display only)
  for (const seat of SEATS) {
    if (bench.some((m) => m.seat === seat)) continue;
    const fits = (m) =>
      !m.starter &&
      !m.q &&
      bench.filter((x) => x.seat === m.seat).length > 1 &&
      (m.dk.includes(seat) || tier?.depth?.votes?.[keyOf(m)]?.pos === seat);
    // the man who belongs there most: one who does not play the position he would leave, then one DraftKings has there first, then minutes (12-18: Johnson, PG/SG, went under the point guard and Carrington, PG, stayed at SG)
    const away = (m) => Number(!m.dk.includes(m.seat)) * 2 + Number(m.dk[0] === seat);
    const pick = bench.filter(fits).sort((a, b) => away(b) - away(a) || b.min - a.min || b.weight - a.weight)[0];
    if (pick) pick.seat = seat;
  }
  // a third man under one starter makes every face smaller: the one who does not play that position goes to his own, where fewer stand (display only)
  const under = (seat) => bench.filter((m) => m.seat === seat).length;
  for (const m of bench.filter((b) => !b.starter && !b.dk.includes(b.seat)).sort((a, b) => a.min - b.min)) {
    const to = m.dk.filter((s) => SEATS.includes(s)).sort((a, b) => under(a) - under(b))[0];
    if (under(m.seat) > 2 && to && under(to) < under(m.seat) - 1) m.seat = to;
  }
  tradeSeats(bench.filter((m) => !m.starter));
  // the man who runs the point leaves the point, also where the chart lists him at the other guard spot beside a second point guard (the sentence says who runs it now)
  const point = (m) => runsPoint(m) && tier?.depth?.votes?.[keyOf(m)]?.pos === SEATS[0];
  for (const m of outs) m.seat = point(m) ? SEATS[0] : seatOf(m);
  // only one man stands up top at a position: a second there (Leonard beside Barnes at SF, Adam 10:57 AM 12-22) moves over the starter at another position he plays where nobody stands, else to a neighbouring one
  const stands = (s) =>
    outs
      .filter((o) => o.seat === s && onStage(o))
      .sort((a, b) => Number(b.missing) - Number(a.missing) || a.size - b.size || b.weight - a.weight);
  for (const seat of SEATS)
    for (const m of stands(seat).slice(1)) {
      const at = SEATS.indexOf(seat),
        free = (s) => s !== seat && stands(s).length === 0;
      const to =
        SEATS.find((s) => m.dk.includes(s) && free(s)) ?? [SEATS[at + 1], SEATS[at - 1]].find((s) => s && free(s));
      if (to) m.seat = to;
    }
  // every other healthy man stands as a quiet line under the position he plays or would fit at (Adam 5:33 PM 12-18); seated after the move above, so he changes no bench card's place
  const rest = men.filter((m) => !m.out && !m.starter && !bench.includes(m));
  // his DraftKings position decides where the chart has him at one he does not list (Adam 5:49 PM 12-18: those positions are set)
  const gone = men.filter((m) => m.out && !outs.includes(m));
  for (const m of [...rest, ...gone]) {
    const seat = seatOf(m);
    m.seat = m.dk.includes(seat) ? seat : (SEATS.find((s) => m.dk.includes(s)) ?? seat);
  }
  const known = five.length === SEATS.length ? five.map((m) => m.regular) : [null];
  return {
    code,
    b2b: players.some((p) => p.rest_b2b2nd === true),
    five: SEATS.map((seat) => ({ seat, man: at.get(seat) ?? null })),
    outs: bySeat(outs, (a, b) => a.size - b.size || b.weight - a.weight),
    bench: bySeat(bench, (a, b) => b.min - a.min || b.weight - a.weight),
    rest: bySeat(rest, (a, b) => b.min - a.min || b.weight - a.weight),
    gone: bySeat(gone, (a, b) => b.weight - a.weight),
    rotation: men.filter((m) => !m.out && Math.round(m.min) >= 1).length, // "10-man rotation" beside the team's name (Adam 5:42 PM 12-18): every man we have playing (Adam 9:30 PM 12-24: no team runs 7 men; the 10-minute bar left the 6 to 9 minute men out)
    men: [...five, ...outs, ...bench.filter((m) => !m.starter)],
    usualFive: known.every((r) => r === true) ? true : known.some((r) => r === false) ? false : null,
    benched,
    unranked: men.filter((m) => unranked.includes(m.id)).map((m) => m.name),
    names: Object.fromEntries(men.map((m) => [m.id, m.say])),
    chart: chart !== null,
    changing: players.some((p) => p.role_tonight === "starter" && outFor(p, { engine: true })),
  };
}

/** What a comeback's label says: "Back tonight", "4th game back"; for a man who had not played before it "Season debut", and for a rookie's first games "NBA debut", "4th NBA game" (he is back from nothing). Pure. */
export function backWords(m) {
  const { game, first } = m.back;
  if (first && m.rookie) return game === 1 ? "NBA debut" : `${ordinal(game)} NBA game`;
  if (game === 1) return first ? "Season debut" : "Back tonight";
  return `${ordinal(game)} game back`;
}

/** An Out man's line: "Knee · 10th game out", "Shoulder · season", "Calf, rest", "Neck, Doubtful · 4th game out","Knee, Questionable" (his odds of playing sit him). His first game out carries the NEW tag instead of a count. Pure. */
export function outWords(m) {
  const n = gameOut(m),
    word = m.why.word ?? "Out",
    rest = m.why.rest && n === 1 && word !== "Rest" ? ", rest" : "",
    count = n === Infinity ? "season" : n > 1 ? `${ordinal(n)} game out` : ""; // the Injuries screen's own words and count (inj-cards.js outAge)
  return [`${word}${rest}${m.doubtful ? ", Doubtful" : m.sat ? ", Questionable" : ""}`, count]
    .filter(Boolean)
    .join(" · ");
}

// ---------- a what-if: men he has flipped to sit or to play ----------
/**
 * The team's board rows as the what-if engine's answer (whatif-model.js runWhatIf) has them, for teamModel to draw: { rows, tonight: id -> { min, starter } as the board has him now, unworked (flips the
 * engine did not take, by name), kept (men with minutes tonight the engine gives none, who keep tonight's) }. flips: id -> "sits" | "plays". Nothing is changed in players. Pure.
 */
export function whatIfRows(players, result, flips) {
  const after = new Map(result.r1.rows.map((r) => [String(r.id), r])),
    role = (r) => (r.role === "starter" ? "starter" : "bench"),
    tonight = new Map(),
    unworked = [],
    kept = [];
  const rows = players.map((p) => {
    const id = String(p.dk_id),
      r = after.get(id),
      flip = flips.get(id) ?? null,
      out = outFor(p, { engine: true });
    tonight.set(id, { min: Math.round(p.minutes ?? 0), starter: !out && p.role_tonight === "starter" });
    if (flip === "sits" && result.sitters.map(String).includes(id))
      return { ...p, his: "out", minutes: 0, role_tonight: null };
    if (flip === "plays" && result.back.map(String).includes(id) && isNum(r?.min))
      return { ...p, his: "in", ours: { ...p.ours, playing: true }, minutes: r.min, role_tonight: role(r) };
    if (flip) unworked.push(p.name);
    if (out) return p;
    if (r && !r.out && isNum(r.min)) return { ...p, minutes: r.min, role_tonight: role(r) };
    if (p.minutes > 0) kept.push(p.name);
    return p;
  });
  return { rows, tonight, unworked, kept };
}

// ---------- who gains if a Questionable man sits ----------
/** The smallest change of minutes worth a line. */
export const GAIN_MIN = 5;
/**
 * From the what-if engine's answer (whatif-model.js runWhatIf) for one man sitting: [{ id, starts, more }] for each man who would start, or play GAIN_MIN or more minutes over tonight's (more: the
 * minutes he gains; at: his position when he starts at another than the sitter's), the starters first and then the biggest gain. seats: that five's positions, id -> seat (seatsIf), or null.
 * gm-words.js gainWords says it. Pure.
 */
export function gainsIf(result, sitter, seats = null) {
  const was = new Map(result.r0.rows.map((r) => [r.id, r]));
  const out = [];
  for (const r of result.r1.rows) {
    const a = was.get(r.id);
    if (!a || a.out || r.out || r.id === sitter.id) continue;
    const more = isNum(r.min) && isNum(a.min) ? Math.round(r.min) - Math.round(a.min) : 0;
    const starts = r.role === "starter" && a.role !== "starter";
    const seat = starts ? (seats?.get(r.id) ?? null) : null;
    if (starts || more >= GAIN_MIN)
      out.push({ id: r.id, starts, more, ...(seat && seat !== sitter.seat ? { at: seat } : {}) });
  }
  return out.sort((a, b) => Number(b.starts) - Number(a.starts) || b.more - a.more);
}
/** Where the Console's chart seats the five of a what-if answer's rows: Map id -> seat, or null with no chart. work: the Console's { T, S } for the team. Pure. */
export function seatsIf({ T, S }, rows) {
  if (!T?.tier?.depth) return null;
  const playing = rows.filter((r) => !r.out && r.min > 0 && T.tier.men?.[r.id]);
  return seatsOf(
    { tier: T.tier, depth_moves: S?.depth_moves, men: T.men },
    playing.map((r) => r.id),
    playing.filter((r) => r.role === "starter").map((r) => r.id),
  );
}

/** How much news a team carries tonight, for the first team shown: each man out by his size and how new it is, each comeback and each Questionable starter. Pure. */
export function newsScore(t) {
  const men = Object.values(t.outs).flat();
  let score = 0;
  for (const m of men) score += (SIZE_CUTS.length + 1 - m.size) * [0, 4, 2, 1, 1][ageOf(gameOut(m))];
  for (const m of t.men) {
    if (m.state === "back") score += (SIZE_CUTS.length + 1 - m.size) * (m.back.game <= 1 ? 2 : 1);
    else if (m.state === "q" && (m.starter || m.size <= 2)) score += 3;
  }
  return score;
}

/** What the picker marks on a team: "out" (a man new out tonight), "back" (a man back from a long absence tonight), or null. Pure. */
export function newsMark(t) {
  if (
    Object.values(t.outs)
      .flat()
      .some((m) => gameOut(m) === 1)
  )
    return "out";
  return t.men.some((m) => m.state === "back" && m.back.game === 1) ? "back" : null;
}
