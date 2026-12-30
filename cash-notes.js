// The cash ranks' notes under a row (Adam 1:25-1:30 PM 12-07): a note only when it adds what the row does not show, else nothing at all. Never his value, ownership, minutes, steadiness or
// "settled starter" words (Adam was emphatic). The kinds, in order: who is out that opens his role, named ("Embiid and Maxey out; starts for Maxey"); a questionable teammate whose status decides
// his role; his own return from missed games or a minutes limit; his team total or game total among the night's top (team totals and games each: the top third, at most three, at least one, so a
// four-game night names only its best game); his opponent among the night's most or least generous at what he does, judged stat by stat (the app has no defence-by-position figures): the most
// generous a plus, the least a caution. Direction matters: an opponent that turns it over the most means steals for him (a plus); an opponent that forces the most turnovers is a caution, never a
// plus (that figure, forced_tov, is not on the board yet: no such note is made until it is). Pure: the page draws the parts, each { t (text), tone: null | "out" | "q" | "caution" }.
// Adam 11:35 AM 12-08: the order is by significance. A key teammate Out or Doubtful (high-usage and/or at his position) leads, in the injury colour ("Jaylen Brown OUT: usage up 5%, +0.04 DK/min (+3.4%)"); a
// Questionable teammate stays but quiet (plain muted text, no colour) and comes last, because many Questionable men play.
import { isNum, outFor } from "./figures.js?v=43091dec631d";

/** A teammate who matters: a usual starter or 25+ minutes a game (Adam 1:25-1:30 PM 12-07). */
export const MATTERS_MIN = 25;
const matters = (q) => q.role_usual === "starter" || (isNum(q.min_usual) && q.min_usual >= MATTERS_MIN);
/** His minutes over his usual that count as a role opened by an Out teammate. */
export const OPENED_MIN = 3;
/** A stat counts as what he does when it is at least this part of his DK points a minute (minutes/board.js oppFacts stat_share). */
export const SHARE_MIN = Object.freeze({
  threes: 0.2,
  fta: 0.12,
  reb: 0.22,
  ast: 0.18,
  stl: 0.07,
  blk: 0.07,
  forced_tov: 0.05,
});
/** An opponent factor this close to 1 says nothing, whatever its rank. */
export const FACTOR_MIN = 0.03;
// stat -> [the words when the opponent is high, the words when low, whether high is good for him]. forced_tov: high is a caution, never a plus (Adam 1:30 PM 12-07).
const STAT_WORDS = {
  threes: ["allows the {r} threes", "allows the {f} threes", true],
  fta: ["fouls the {r}", "fouls the {l}", true],
  reb: ["gives up the {r} rebounds", "gives up the {f} rebounds", true],
  ast: ["gives up the {r} assists", "gives up the {f} assists", true],
  stl: ["turns it over the {r}", "turns it over the {l}", true],
  blk: ["gets blocked the {r}", "gets blocked the {l}", true], // plain English, one clause per fact (the lead's critique 12-07)
  forced_tov: ["forces the {r} turnovers", null, false],
};
const MOST = ["most", "2nd-most", "3rd-most"],
  FEWEST = ["fewest", "2nd-fewest", "3rd-fewest"],
  LEAST = ["least", "2nd-least", "3rd-least"],
  HIGHEST = ["Highest", "2nd-highest", "3rd-highest"];
/** How many of the night's top count as "in the night's top": a third of them, at most three, at least one. Pure. */
export const topCount = (n) => Math.max(1, Math.min(3, Math.floor(n / 3)));
const last = (p) =>
  String(p?.name ?? "")
    .split(" ")
    .filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w))
    .at(-1) ??
  p?.name ??
  "";
const names = (men, tone) =>
  men.flatMap((q, i) => [
    ...(i ? [{ t: i === men.length - 1 ? " and " : ", ", tone: null }] : []),
    { t: last(q), tone },
  ]);
const basePos = (p) =>
  new Set((p.positions ?? []).flatMap((x) => (x === "G" ? ["PG", "SG"] : x === "F" ? ["SF", "PF"] : [x])));
const shares = (a, b) => [...basePos(a)].some((x) => basePos(b).has(x));

/** Rank of each key by its number, highest first (ties share a rank): Map key -> rank 1.. . Pure. */
function ranks(entries) {
  const v = entries.filter(([, x]) => isNum(x)).sort((a, b) => b[1] - a[1]),
    out = new Map();
  v.forEach(([k, x], i) => out.set(k, i && x === v[i - 1][1] ? out.get(v[i - 1][0]) : i + 1));
  return out;
}

/**
 * The night's context the notes read: { byTeam: Map team -> board rows, teamRank, gameRank (Map -> rank, highest total first), teamN, gameN, opp: { stat: Map opponent team -> rank }, oppN, oppF
 * (Map team -> its factors) }. players: the board's rows (the what-if layer on when it is on); games: the slate's games. Pure.
 */
export function cashContext(players, games) {
  const byTeam = new Map();
  for (const p of players ?? []) {
    if (!byTeam.has(p.team)) byTeam.set(p.team, []);
    byTeam.get(p.team).push(p);
  }
  const teamTotals = (games ?? []).flatMap((g) => [
    [g.away, g.implied?.[g.away]],
    [g.home, g.implied?.[g.home]],
  ]);
  const oppF = new Map();
  for (const p of players ?? []) {
    const f = p.our_rate?.opp_factors;
    if (p.opponent && f && Object.keys(f).length && !oppF.has(p.opponent)) oppF.set(p.opponent, f);
  }
  const opp = Object.fromEntries(Object.keys(STAT_WORDS).map((k) => [k, ranks([...oppF].map(([t, f]) => [t, f[k]]))]));
  return {
    byTeam,
    teamRank: ranks(teamTotals),
    gameRank: ranks((games ?? []).map((g) => [g.game, g.total])),
    teamN: teamTotals.filter(([, x]) => isNum(x)).length,
    gameN: (games ?? []).filter((g) => isNum(g.total)).length,
    opp,
    oppN: oppF.size,
    oppF,
  };
}

/** A season usage rate (the board row's usage, percent) at or over this makes an Out or Doubtful teammate a key one (Adam 11:35 AM 12-08: "high-usage"). A working value, not ruled on by Adam. */
export const HIGH_USAGE = 25;
/** His minutes tonight over his usual by OPENED_MIN or more: a role that a teammate's absence really opened. */
const minutesUp = (p) => isNum(p.minutes) && isNum(p.min_usual) && p.minutes - p.min_usual >= OPENED_MIN;
/** His minutes tonight under his usual by OPENED_MIN or more, a limit or a return ramp that really cuts them. null min figures: cannot judge, so it counts (carried, not hidden: G62). */
const minutesDown = (p) => !isNum(p.minutes) || !isNum(p.min_usual) || p.min_usual - p.minutes >= OPENED_MIN;
const isDoubt = (q, injOf) => /^d/i.test(String(injOf(String(q.dk_id)) ?? "").trim());
/** His key teammates (Adam 11:35 AM 12-08): Out or Doubtful, a man who matters, and high-usage or at his position; the highest usage first, at most two. Pure. */
export function keyMates(p, mates, injOf = () => null) {
  const gone = (q) => outFor(q, { engine: true }) || q.whatif?.out || isDoubt(q, injOf);
  return mates
    .filter((q) => gone(q) && matters(q) && ((isNum(q.usage) && q.usage >= HIGH_USAGE) || shares(p, q)))
    .sort((a, b) => (b.usage ?? 0) - (a.usage ?? 0) || (b.min_usual ?? 0) - (a.min_usual ?? 0))
    .slice(0, 2);
}

/** What teammates out add to his minutes, whole and from 1 up: "+3 min"; null with less, or with a figure missing. */
const minWords = (p) => {
  const d = isNum(p.minutes) && isNum(p.min_usual) ? Math.round(p.minutes - p.min_usual) : 0;
  return d >= 1 ? `+${d} min` : null;
};
/**
 * How much more usage, from the board's own usage lift (our_rate.effects.usage): the team factor, then what it adds to his DK/min, raw and as a share of his DK/min without it, e.g.
 * "usage up 10%, +0.07 DK/min (+6.6%)" (Adam 11:38 AM 12-30). null with no lift the figures show: a bare "more usage for him" told him nothing and stood on men whose usage had not moved.
 */
function usageWords(p) {
  const u = p?.our_rate?.effects?.usage,
    base = isNum(p?.dk_per_min) && isNum(u?.dk) ? p.dk_per_min - u.dk : 0;
  if (u?.state !== "on" || !isNum(u.factor) || u.factor < 1.005 || base <= 0 || u.dk < 0.005) return null;
  return `usage up ${Math.round((u.factor - 1) * 100)}%, +${u.dk.toFixed(2)} DK/min (+${((u.dk / base) * 100).toFixed(1)}%)`;
}

/**
 * The lead note (Adam 11:35 AM 12-08): a key teammate Out or Doubtful, his name and word in the injury colour, then what it means for him: he starts in his place, else what his usage gains (a
 * high-usage man out), and the minutes over his usual, always as figures. null when no figure moved. forMan: the man he starts for (outsNote's pick), so that fact is said here once.
 */
function keyNote(p, keys, forMan, injOf, nameOf = (q) => q.name) {
  if (!keys.length) return null;
  const word = (q) => (isDoubt(q, injOf) && !outFor(q, { engine: true }) && !q.whatif?.out ? "DOUBTFUL" : "OUT");
  const same = keys.every((q) => word(q) === word(keys[0])); // "Powell and Wilson OUT", or "Powell OUT and Wilson DOUBTFUL"
  const parts = same
    ? [{ t: `${keys.map(nameOf).join(" and ")} ${word(keys[0])}`, tone: "out" }]
    : keys.flatMap((q, i) => [
        ...(i ? [{ t: " and ", tone: null }] : []),
        { t: `${nameOf(q)} ${word(q)}`, tone: "out" },
      ]);
  const starts = forMan && keys.includes(forMan),
    more = minutesUp(p) ? minWords(p) : null; // a position mate out who has not raised his minutes changes nothing that matters (Adam 5:49 PM 12-14)
  const facts = starts
    ? [keys.length > 1 ? `starts for ${last(forMan)}` : "starts in his place", minWords(p)]
    : [keys.some((q) => isNum(q.usage) && q.usage >= HIGH_USAGE) ? usageWords(p) : null, more];
  const why = facts.filter(Boolean).join(", ");
  if (!why) return null;
  return { kind: "key_out", parts: [...parts, { t: `: ${why}`, tone: null }] };
}

/** The man he starts for: a usual starter who is out at his position (or the first such), when he starts tonight and does not usually; null otherwise. */
function startsForMan(p, mates) {
  const isOut = (q) => outFor(q, { engine: true }) || q.whatif?.out;
  if (!(p.role_tonight === "starter" && p.role_usual !== "starter")) return null;
  const starters = mates.filter((q) => isOut(q) && matters(q) && q.role_usual === "starter");
  return starters.find((q) => shares(p, q)) ?? starters[0] ?? null;
}

/** Who is out that opens his role, or null; the key teammates (keyNote) are not named again. */
function outsNote(p, mates, skip = []) {
  const isOut = (q) => outFor(q, { engine: true }) || q.whatif?.out,
    outs = mates.filter((q) => isOut(q) && matters(q) && !skip.includes(q));
  const startsNew = p.role_tonight === "starter" && p.role_usual !== "starter",
    more = minutesUp(p);
  if (!outs.length || !(startsNew || more)) return null;
  const f = startsForMan(p, mates),
    forMan = f && !skip.includes(f) ? f : null; // a key teammate he starts for is said in the lead note (keyNote), never twice
  const others = outs.filter((q) => q !== forMan).sort((a, b) => (b.min_usual ?? 0) - (a.min_usual ?? 0)),
    shown = others.slice(0, 3);
  // one clause per fact: "Wilson out; starts for Powell (out)", never "Powell out; starts for Powell" (visual QA 12-07, V5)
  const outPart = shown.length
    ? [...names(shown, "out"), { t: others.length > 3 ? ` and ${others.length - 3} more out` : " out", tone: null }]
    : [];
  const forPart = forMan
    ? [
        { t: `${outPart.length ? "; s" : "S"}tarts for `, tone: null },
        { t: last(forMan), tone: "out" },
        { t: " (out)", tone: null },
      ]
    : [];
  const gain = minWords(p),
    gainPart = gain ? [{ t: `${forPart.length ? ", " : ": "}${gain}`, tone: null }] : [];
  return outPart.length || forPart.length ? { kind: "outs", parts: [...outPart, ...forPart, ...gainPart] } : null;
}

/** A questionable teammate whose status decides his role, or null. A teammate whose tag a confirmed start has settled (settledOf) is not questionable any more. */
function questionNote(p, mates, injOf, settledOf) {
  const q = mates
    .filter(
      (m) =>
        !settledOf(String(m.dk_id)) &&
        (/^q/i.test(String(injOf(String(m.dk_id)) ?? "")) || m.nba_status === "Questionable") &&
        matters(m) &&
        !outFor(m, { engine: true }) &&
        (p.role_usual !== "starter" || shares(p, m)),
    )
    .slice(0, 2);
  // quiet (Adam 11:35 AM 12-08: many Questionable men play): plain muted text, no colour, and last in the order
  return q.length
    ? { kind: "q_mate", parts: [...names(q, null), { t: " questionable; his role turns on it", tone: null }] }
    : null;
}

/** His own return from missed games, or his minutes limit, or null. */
function ownNote(p) {
  // a limit or a return shows only when his minutes tonight really sit OPENED_MIN or more under his usual (Adam 5:49 PM 12-14: a note that moves nothing is noise)
  if (p.ours?.mr?.words && minutesDown(p))
    return { kind: "limit", parts: [{ t: `Minutes limit: ${p.ours.mr.words}`, tone: null }] };
  const n = p.absence?.state === "ok" ? p.absence.games_missed : null;
  return isNum(n) && n >= 1 && minutesDown(p)
    ? { kind: "return", parts: [{ t: `Back after ${n} missed game${n === 1 ? "" : "s"}`, tone: null }] }
    : null;
}

/** His team total, else his game's total, among the night's top, or null. */
function totalNote(p, ctx) {
  const tr = ctx.teamRank.get(p.team),
    gr = ctx.gameRank.get(p.game);
  if (tr && tr <= topCount(ctx.teamN))
    return { kind: "total", parts: [{ t: `${HIGHEST[tr - 1]} team total of the night`, tone: null }] };
  if (gr && gr <= topCount(ctx.gameN))
    return { kind: "total", parts: [{ t: `${HIGHEST[gr - 1]} game total of the night`, tone: null }] };
  return null;
}

/**
 * A matchup note, plus or caution, shows only when the matchup moves his projection by this many DK points or more (Adam 5:49 PM 12-14: a rank alone, "his 0.7 steals might be 0.6", does not
 * matter for cash). The move is estimated as the stat's share of his DK points x |the opponent's factor - 1| x his projected DK points.
 */
export const MATCHUP_MIN_PTS = 1.0;
/** The estimated DK-point move of one matchup stat on his projection (signed: negative when the factor is under 1). null when a figure is missing. Pure. */
export const matchupMove = (share, factor, projection) =>
  isNum(share) && isNum(factor) && isNum(projection) ? share * (factor - 1) * projection : null;
/** A move as shown: "(+1.4 pts)" or "(−1.2 pts)", one decimal. */
const movePts = (m) => `(${m < 0 ? "−" : "+"}${Math.abs(m).toFixed(1)} pts)`;

/** His matchup at what he does: at most one plus and one caution, the strongest of each, each only when it moves his projection MATCHUP_MIN_PTS or more, or []. Pure. */
export function matchupNotes(p, ctx) {
  const share = p.our_rate?.stat_share ?? {},
    f = ctx.oppF.get(p.opponent) ?? {},
    k3 = topCount(ctx.oppN),
    best = { plus: null, caution: null };
  for (const [k, [hi, lo, highGood]] of Object.entries(STAT_WORDS)) {
    const s = share[k],
      x = f[k],
      r = ctx.opp[k]?.get(p.opponent);
    if (!isNum(s) || s < SHARE_MIN[k] || !isNum(x) || !r || Math.abs(x - 1) < FACTOR_MIN) continue;
    const raw = matchupMove(s, x, p.projection);
    if (raw === null || Math.abs(raw) < MATCHUP_MIN_PTS - 1e-9) continue; // 1e-9: float noise in the product must not drop an exact 1.0
    const move = highGood ? raw : -raw; // what it does to him: a higher forced-turnover factor costs him points
    const n = ctx.opp[k].size,
      high = r <= k3 && x > 1,
      low = r > n - k3 && x < 1 && lo;
    if (!high && !low) continue;
    const good = high ? highGood : !highGood,
      kind = good ? "plus" : "caution",
      weight = Math.abs(move);
    const words = high ? hi.replace("{r}", MOST[r - 1]) : lo.replace("{f}", FEWEST[n - r]).replace("{l}", LEAST[n - r]);
    if (!best[kind] || weight > best[kind].weight) best[kind] = { weight, words, move };
  }
  const opp = p.opponent ?? "His opponent",
    say = (w, move) => `${opp} ${w} of tonight's teams ${movePts(move)}`;
  // a caution colours only its marker and the word (Adam 12-07, via the lead): the clause stays plain like every note
  return [
    best.plus ? { kind: "matchup", parts: [{ t: say(best.plus.words, best.plus.move), tone: null }] } : null,
    best.caution
      ? {
          kind: "caution",
          parts: [
            { t: "Caution: ", tone: "caution" },
            { t: say(best.caution.words, best.caution.move), tone: null },
          ],
        }
      : null,
  ].filter(Boolean);
}

/**
 * His notes, most significant first (Adam 11:35 AM 12-08): a key teammate Out or Doubtful (the injury colour), the other men out who open his role, his own return or limit, the totals, the
 * matchups, and last a Questionable teammate, quiet. [] when there is nothing the row does not already show. ctx: cashContext's; injOf(id) -> his injury word; settledOf(id): cashRanks' own
 * (a confirmed start has ended his Questionable tag). Pure.
 */
export function cashNotes(p, ctx, injOf = () => null, settledOf = () => false) {
  const mates = (ctx.byTeam.get(p.team) ?? []).filter((q) => q.dk_id !== p.dk_id);
  return [
    ...roleNotes(p, mates, injOf),
    ownNote(p),
    totalNote(p, ctx),
    ...matchupNotes(p, ctx),
    questionNote(p, mates, injOf, settledOf),
  ].filter(Boolean);
}

/** Who is out that opens his role: the key teammates first (keyNote), then the others (outsNote). nameOf: how a key teammate is named. */
function roleNotes(p, mates, injOf, nameOf) {
  const keys = keyMates(p, mates, injOf),
    key = keyNote(p, keys, startsForMan(p, mates), injOf, nameOf);
  return [key, outsNote(p, mates, key ? keys : [])]; // a key teammate whose note was floored is not hidden from the outs note
}

/** His minutes moved OPENED_MIN or more by the teammates Adam sat on the screen: "Camara out: 24 minutes (was 9)", else null. */
function satNote(p, sat) {
  const d = p.whatif?.dmin;
  if (!sat.length || !isNum(d) || Math.abs(d) < OPENED_MIN || !isNum(p.minutes)) return null;
  return {
    kind: "sat",
    parts: [
      ...names(sat, "out"),
      { t: " out", tone: "out" },
      { t: `: ${Math.round(p.minutes)} minutes (was ${Math.round(p.minutes - d)})`, tone: null },
    ],
  };
}

/**
 * The notes the Cash ranks screen shows (Adam 1:59 PM 12-16): only why a man's role or minutes changed, his own minutes limit or return, and what the men sat on this screen did to his minutes. The
 * totals, the matchups and a Questionable teammate are filler there; the record at lock keeps them all (cashNotes). Men are named by their last names, so a note fits a card. Pure.
 */
export function screenNotes(p, ctx, injOf = () => null) {
  const mates = (ctx.byTeam.get(p.team) ?? []).filter((q) => q.dk_id !== p.dk_id),
    moved = satNote(
      p,
      mates.filter((q) => q.whatif?.out),
    );
  // a man whose minutes the sitters moved is said to have moved by them once, so they are not named again as teammates out
  const rest = moved ? mates.filter((q) => !q.whatif?.out) : mates;
  return [moved, ...roleNotes(p, rest, injOf, last), ownNote(p)].filter(Boolean);
}
