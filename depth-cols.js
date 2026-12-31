// Our depth chart by position (Adam 11-17, 2:07-2:58 PM): one position per man, five columns PG, SG, SF, PF and C, the starter on top; never DraftKings' positions. Pure ES module shared by the
// server's minutes engine (server/minutes/engine.js, personal-view.js) and the console page (console-tier.js, console-chart.js), so the board and the page place every man the same way
// (tests/depth_chart_minutes_*.test.mjs holds the two equal).
// The chart is a SEED (the position sources' consensus, server/minutes/pos-consensus.js: { PG: [keys], ..., none: [keys with no position] }) with Adam's MOVES replayed on it in time order. A move
// { key, pos, after, before, at } puts the man in column `pos` directly below `after` (null: at the top) or, when `after` is not in that column, directly above `before` (null: at the bottom). His
// moves are standing (they carry to later nights) and win over every source; only his newest move per man is kept (addMove), so the list never grows past the team's men.
// The order of the bench on every page is the chart read across (minutes-rules.js chartOrder).
// A move also says what it claims (withClaims): `over`, the men he was put over, and `under`, the men put over him. What a drag says of the minutes is read from these (claimPairs), not from where the
// sources have the men, so it stands when they change their order. A move saved before 12-28 has neither field.
import { POSITIONS, UNLISTED, bestFive, factsOf, factsFromList, unsureOf } from "./five-fit.js?v=fd37940e37b0";
export { POSITIONS };

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** A position source's label in plain words: "ESPN", "Basketball-Reference" (Adam 5:17 PM 12-03: no file names or URLs in a note he reads). */
export const shortSource = (label) => String(label ?? "").replace(/ depth chart| per game/, "");
/** Why a source was not read, in plain words (G62 keeps the reason): a refusal (401, 403, 429, 451) reads "refused, 403"; any URL is dropped. Pure. */
export function plainWhy(why) {
  const w = String(why ?? "not read")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/tonight's read failed \((.*)\)/, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const st = /\b(401|403|429|451)\b/.exec(w);
  return st ? `refused, ${st[1]}` : w || "not read";
}
export const MOVES_MAX = 80; // more moves than this on one team is refused (a team has at most about 20 men)
const KEY = /^[a-z0-9-]{1,80}$/,
  ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Null when `m` is a well-formed move, else why. Checked on every read and write (store.js) and on the route (outside input). */
export function badMove(m) {
  if (!isPlain(m)) return "a move is not an object";
  if (!KEY.test(m.key ?? "")) return "a move names no man";
  if (!POSITIONS.includes(m.pos)) return `a move's position must be one of ${POSITIONS.join(", ")}`;
  for (const k of ["after", "before"])
    if (!(m[k] === null || (typeof m[k] === "string" && KEY.test(m[k]) && m[k] !== m.key)))
      return `a move's ${k} must be another man or null`;
  if (!ISO.test(m.at ?? "")) return "a move has no time";
  for (const k of ["over", "under"])
    if (m[k] !== undefined && !goodClaim(m[k], m.key)) return `a move's ${k} must be a list of other men, each once`;
  if (m.over?.some((k) => m.under?.includes(k))) return "a move puts a man both over and under another";
  if (Object.keys(m).some((k) => !["key", "pos", "after", "before", "at", "over", "under"].includes(k)))
    return "a move carries a field it should not";
  return null;
}
const goodClaim = (list, key) =>
  Array.isArray(list) &&
  list.length <= MOVES_MAX &&
  list.every((k) => typeof k === "string" && KEY.test(k) && k !== key) &&
  new Set(list).size === list.length;
/** Null when `list` is a well-formed moves list, else why. */
export function badMoves(list) {
  if (!Array.isArray(list)) return "the moves must be a list";
  if (list.length > MOVES_MAX) return `more than ${MOVES_MAX} moves`;
  for (const m of list) {
    const why = badMove(m);
    if (why) return why;
  }
  if (new Set(list.map((m) => m.key)).size !== list.length) return "a man has two moves (only his newest is kept)";
  return null;
}

/**
 * His moves split at the team's tip: { kept, late }. late: the ones made at or after beforeMs, and the ones whose time cannot be read; with no beforeMs (the game has not started) every move is kept. The one
 * cut, for the server (minutes/predictor-inputs.js depthBefore) and the page (console-tier.js pageChart), so both leave out and count the same moves. Pure.
 */
export function splitAtTip(moves, beforeMs) {
  const all = moves ?? [];
  if (!Number.isFinite(beforeMs)) return { kept: all, late: [] };
  const before = (m) => Date.parse(m?.at ?? "") < beforeMs;
  return { kept: all.filter(before), late: all.filter((m) => !before(m)) };
}
/** The team note on the moves left out (splitAtTip's late), or null with none. */
export const lateNote = (n) =>
  n > 0
    ? `${n} depth-chart move${n === 1 ? "" : "s"} after the tip ${n === 1 ? "was" : "were"} not used tonight`
    : null;

/** An empty seed: every column empty. */
export const emptySeed = () => ({ ...Object.fromEntries(POSITIONS.map((p) => [p, []])), none: [] });

/**
 * The whole chart: the seed with the moves replayed in order. Returns { cols: { PG: [keys], ... }, none: [keys with no position], posOf: Map key -> position (null: none), moved: Set of keys his moves
 * placed, moves: the moves replayed, bad: [{ key, why }] the moves skipped as not well formed }. A man a move names who is not in the seed is placed all the same (he may be on another night's list). Pure.
 */
export function chartCols(seed, moves = []) {
  const cols = Object.fromEntries(POSITIONS.map((p) => [p, [...(seed?.[p] ?? [])]]));
  let none = [...(seed?.none ?? [])];
  const moved = new Set(),
    made = [],
    bad = [];
  for (const m of moves ?? []) {
    const why = badMove(m);
    if (why) {
      bad.push({ key: typeof m?.key === "string" ? m.key.slice(0, 80) : null, why });
      continue;
    } // never trusted blindly: a bad move is skipped and counted (G62; the store refuses one on write)
    for (const p of POSITIONS) cols[p] = cols[p].filter((k) => k !== m.key);
    none = none.filter((k) => k !== m.key);
    const col = cols[m.pos],
      a = m.after === null ? -1 : col.indexOf(m.after),
      b = m.before === null ? -1 : col.indexOf(m.before);
    const at = a >= 0 ? a + 1 : b >= 0 ? b : m.after === null ? 0 : col.length; // below the man above him, else above the man below him, else the top (he was put at the top) or the bottom
    col.splice(at, 0, m.key);
    moved.add(m.key);
    made.push(m);
  }
  const posOf = new Map();
  for (const p of POSITIONS) for (const k of cols[p]) posOf.set(k, p);
  for (const k of none) posOf.set(k, null);
  return { cols, none, posOf, moved, moves: made, bad };
}

/** This many of the pages' starters in one column: one of them is the first to fill a column nobody plays tonight. */
export const SHARED_COLUMN = 2;

/**
 * No empty column tonight (the lead, 11-17): a position with no man of `present` (Set of keys) takes the best man with any vote or listing there (alts: key -> { P: { score, espn } }, pos-consensus.js): first one the
 * lineup pages name in the five (`likely`, Set of keys) who sits in a column holding two of that five, then any man of the five, then the higher score, then ESPN's place there, then name. Never a man Adam moved
 * (his moves win) and never a column's only man tonight. The man goes at the column's end, behind tonight's Out men, so an Out starter keeps his healthy place. A column stays empty only when no man present has
 * a vote or listing for it. Returns { chart (chartCols's shape), fills: [{ key, from (null: no position), to }] }. Pure.
 */
export function fillEmpty(chart, present, alts, likely = new Set(), nameOf = (k) => k) {
  const cols = Object.fromEntries(POSITIONS.map((p) => [p, [...chart.cols[p]]])),
    posOf = new Map(chart.posOf);
  let none = [...chart.none];
  const fills = [],
    here = (p) => cols[p].filter((k) => present.has(k));
  for (const p of POSITIONS) {
    if (here(p).length) continue;
    const pages = (q) => (q ? here(q).filter((k) => likely.has(k)).length : 0);
    const cands = [...present]
      .filter((k) => alts?.[k]?.[p] && !chart.moved.has(k) && (!posOf.get(k) || here(posOf.get(k)).length > 1))
      .map((k) => {
        const from = posOf.get(k) ?? null,
          a = alts[k][p];
        return {
          k,
          from,
          two: likely.has(k) && pages(from) >= SHARED_COLUMN ? 0 : 1,
          five: likely.has(k) ? 0 : 1,
          score: a.score,
          espn: Number.isInteger(a.espn) ? a.espn : UNLISTED,
        };
      })
      .sort(
        (x, y) =>
          x.two - y.two ||
          x.five - y.five ||
          y.score - x.score ||
          x.espn - y.espn ||
          String(nameOf(x.k)).localeCompare(String(nameOf(y.k))),
      );
    const c = cands[0];
    if (!c) continue;
    if (c.from) cols[c.from] = cols[c.from].filter((k) => k !== c.k);
    else none = none.filter((k) => k !== c.k);
    cols[p].push(c.k);
    posOf.set(c.k, p);
    fills.push({ key: c.k, from: c.from, to: p });
  }
  return { chart: { cols, none, posOf, moved: chart.moved, bad: chart.bad ?? [] }, fills };
}

/** A man's facts, or his chart column's when no source gives him a position. Pure. */
const factsAt = (facts, k, pos) => (facts[k]?.at ? facts[k] : pos ? factsFromList([pos]) : factsOf(null));

/**
 * Where a team's starters (keys, five or fewer) fit best together, the one seating: the men Adam moved hold their columns (`held`), the rest share the other positions by five-fit.js bestFive. posOf: Map key ->
 * chart column; moved: Set of keys. Returns { men (by name), movers: [{ key, facts }], held: [positions], best } with best.pick in the movers' order. Pure.
 */
function seatMen(keys, posOf, moved, facts, nameOf) {
  // plain character order: a language's own order can differ between Node and a browser, and a tie would then seat the men differently on the page and in the server's minutes
  const byName = (a, b) => {
    const x = String(nameOf(a)),
      y = String(nameOf(b));
    return x < y ? -1 : y < x ? 1 : 0;
  };
  const his = (k) => moved.has(k) && Boolean(posOf.get(k)),
    men = [...keys].sort(byName),
    held = men.filter(his).map((k) => posOf.get(k)),
    movers = men.filter((k) => !his(k)).map((k) => ({ key: k, facts: factsAt(facts, k, posOf.get(k)) })),
    best = bestFive(
      movers.map((m) => m.facts),
      POSITIONS.filter((p) => !held.includes(p)),
    );
  return { men, movers, held, best };
}

/**
 * The five seated one a position (Adam 7:56 PM 12-14: "SHOW HIS REAL POSITION. HE PLAYS PF OR SOMETING. ADJUST THE STARTERS ... FOR WHAT POSITION THEY PLAY"; 8:11 PM: exactly one starter at each of the five
 * positions, never two at one and never an empty one; 1:47 PM 12-15: work the five out together). Who starts comes from the chart before it (review of 11-18, finding 1); where each starter stands, on the
 * Console and in the minutes alike, is this. five: Set of keys; facts: key -> five-fit.js factsOf's (what each source says he plays), bestFive judging the five as a whole; a man with none goes by his
 * chart column. A man Adam moved never moves. A mover goes directly above the column's first present man, so he tops tonight's view and the Out men keep their healthy places. Returns { chart,
 * shifts: [{ key, from (null: no position), to, over (the man Adam moved who topped that column, or null) }], unsure (five-fit.js unsureOf) }. Pure.
 */
export function balanceFive(chart, present, five, facts = {}, nameOf = (k) => k) {
  const cols = Object.fromEntries(POSITIONS.map((p) => [p, [...chart.cols[p]]])),
    posOf = new Map(chart.posOf);
  let none = [...chart.none];
  const shifts = [],
    moved = chart.moved ?? new Set();
  const { men, movers, best } = seatMen(
    [...five].filter((k) => present.has(k)),
    posOf,
    moved,
    facts,
    nameOf,
  );
  movers.forEach(({ key: k }, j) => {
    const p = best.pick[j],
      own = posOf.get(k) ?? null;
    if (p === own) return;
    if (own) cols[own] = cols[own].filter((x) => x !== k);
    else none = none.filter((x) => x !== k);
    const at = cols[p].findIndex((x) => present.has(x)),
      top = at < 0 ? null : cols[p][at];
    cols[p].splice(at < 0 ? cols[p].length : at, 0, k);
    posOf.set(k, p);
    shifts.push({ key: k, from: own, to: p, over: top && moved.has(top) ? top : null });
  });
  // a starter already in his own column goes on top of it too (Adam 10:19 AM 12-15: one list of starters, the starter on top), unless the man above him is there by a move of Adam's
  for (const k of men) {
    const col = cols[posOf.get(k)],
      at = col ? col.findIndex((x) => present.has(x)) : -1,
      i = col ? col.indexOf(k) : -1;
    if (at >= 0 && i > at && !five.has(col[at]) && !moved.has(col[at])) col.splice(at, 0, ...col.splice(i, 1));
  }
  const unsure = unsureOf(movers, best);
  return { chart: { cols, none, posOf, moved: chart.moved, bad: chart.bad ?? [] }, shifts, unsure };
}

/** The team note on the shifts (balanceFive; Adam 7:56 PM 12-14): "Starters seated as a five: Quenton Jackson moved to PG from SG (the best fit of the five by where each man plays)". */
export function shiftNote(shifts, nameOf) {
  const said = shifts.map(
    (s) =>
      `${nameOf(s.key)} moved to ${s.to} from ${s.from ?? "no position"}${s.over ? `, and starts there above your move of ${nameOf(s.over)}` : ""}`,
  );
  return said.length
    ? `Starters seated as a five: ${said.join("; ")} (the best fit of the five by where each man plays)`
    : null;
}

/** The team note on each fill (fillEmpty):"Our chart had no healthy SF tonight: Kevin Huerter moved there from SG (his next-best vote); move him back on the chart to undo it". */
export const fillNote = (fills, nameOf) =>
  fills.length
    ? `Our chart had no healthy man at ${fills.map((f) => f.to).join(" and ")} tonight: ${fills.map((f) => `${nameOf(f.key)} moved to ${f.to} from ${f.from ?? "no position"}`).join("; ")} (his next-best vote there; your own move overrides it)`
    : null;

/** Tonight's view: the chart cut to the men in `present` (a Set of keys), in chart order; a present man the chart does not hold goes to `none`. { PG: [keys], ..., none: [keys] }. Pure. */
export function tonightCols(chart, present) {
  const view = Object.fromEntries(POSITIONS.map((p) => [p, chart.cols[p].filter((k) => present.has(k))]));
  const placed = new Set(POSITIONS.flatMap((p) => view[p]));
  view.none = [
    ...chart.none.filter((k) => present.has(k)),
    ...[...present].filter((k) => !placed.has(k) && !chart.none.includes(k)),
  ];
  return view;
}

/** A man plays a position when this much of him is there (five-fit.js factsOf `at`). Measured on the absences of 11-17 to 12-15: 5% and 10% name the same starters, 20% and 33% fewer of the real ones. */
export const PLAYS_THERE = 0.1;

/** A center: he plays there more than anywhere else. Pure. */
const isCenter = (at) => at !== null && at[4] > 0 && at[4] === Math.max(...at);

/**
 * For a short five: who takes each place the missing men leave, the surest first. The known starters are seated where they fit best together (seatMen, as the Console seats a whole five), and each position left
 * over goes, the first that answers: to the man a lineup page names (named); to the next man of a column Adam has moved somebody in; among the men in the rotation, before any man out of it (idle), to the one who
 * plays it (PLAYS_THERE), else plays nearest to it, then whoever has been starting most (starts: usual-role.js's order), then the column's order. The center's place goes to a center while one is here (Adam 5:01 PM
 * 12-16: when a center sits, another center starts). Who started the last time the missing man sat is never read: that night had its own men out. The columns alone do not say which place is open: San Antonio 12-16,
 * Wembanyama Out, had Harper charted at SG, so PG read as empty and a third guard started with a center on the bench. In a column of his moves only the next man can start, unless a page names another. five: Set of
 * keys; moved: the men his moves placed, who keep their columns; facts: key -> five-fit.js factsOf's. Pure.
 */
export function shortFiveFill(
  view,
  five,
  { moved = new Set(), facts = {}, nameOf = (k) => k, starts = [], named = [], idle = [] } = {},
) {
  if (five.size >= POSITIONS.length) return [];
  const posOf = new Map(POSITIONS.flatMap((p) => view[p].map((k) => [k, p]))),
    { movers, held, best } = seatMen([...five], posOf, moved, facts, nameOf),
    seated = new Set([...movers.map((_, i) => best.pick[i]), ...held]),
    his = new Set(POSITIONS.filter((p) => view[p].some((k) => moved.has(k)))),
    taken = new Set(five),
    here = [...POSITIONS.flatMap((p) => view[p]), ...(view.none ?? [])],
    out = [];
  let open = POSITIONS.filter((p) => !seated.has(p));
  const placeIn = (list, k) => (list.includes(k) ? list.indexOf(k) : list.length),
    nextIn = (p) => view[p].find((k) => !taken.has(k));
  /** One man at one open place, as the order compares him: smaller is better, the first difference decides. */
  const bid = (k, p) => {
    const i = POSITIONS.indexOf(p),
      own = posOf.get(k),
      at = moved.has(k) ? factsFromList([own]).at : factsAt(facts, k, own).at,
      away = at
        ? Math.min(...at.map((x, j) => (x >= PLAYS_THERE ? Math.abs(j - i) : POSITIONS.length)))
        : POSITIONS.length;
    return [
      // a lineup page's word on who starts is news, not a guess, and takes the open place before any fit; San Antonio 12-16 really started a third guard for its center
      named.includes(k) ? 0 : 1,
      own === p || away <= 1 ? 0 : 1, // among the guesses, he plays there or next to it: a big is never the guess for a guard sitting
      his.has(p) && own === p ? 0 : 1,
      p === "C" && !isCenter(at) ? 1 : 0,
      idle.includes(k) ? 1 : 0,
      away,
      placeIn(starts, k),
      own === p ? 0 : 1,
      own ? view[own].indexOf(k) : 0,
      at ? -at[i] : 0,
    ];
  };
  const before = (a, b) => {
    const i = a.findIndex((x, j) => x !== b[j]);
    return i >= 0 && a[i] < b[i];
  };
  while (open.length && five.size + out.length < POSITIONS.length) {
    let pick = null;
    for (const k of here) {
      if (taken.has(k) || (his.has(posOf.get(k)) && nextIn(posOf.get(k)) !== k && !named.includes(k))) continue;
      for (const p of open) {
        const b = bid(k, p);
        if (!pick || before(b, pick.b)) pick = { k, p, b };
      }
    }
    if (!pick) break;
    out.push(pick.k);
    taken.add(pick.k);
    open = open.filter((p) => p !== pick.p);
  }
  return out;
}

/**
 * Who starts before any five is named (Adam 10:19 AM 12-15: the actual starters, his own calls on top): the top man of each column he has moved somebody in, then the team's usual five who are
 * playing (the first five of starts: keys, server/minutes/usual-role.js's order by the box scores; a man he moved under another is passed over). These are the known ones (usualHere); the places of the ones Out
 * are filled as a short pages' five is (shortFiveFill, opt its options), so a starter Out gives the same man on either path. view: tonightCols's; moved: Set of keys his moves placed. At most five keys. Pure.
 */
export function usualFive(view, moved = new Set(), starts = [], opt = {}) {
  const five = usualHere(view, moved, starts);
  return [...five, ...shortFiveFill(view, new Set(five), { ...opt, moved, starts })];
}
/** The known part of usualFive: nobody in it is a guess at who fills a missing man's place. Pure. */
export function usualHere(view, moved = new Set(), starts = []) {
  const here = new Set([...POSITIONS.flatMap((p) => view[p]), ...view.none]),
    his = POSITIONS.filter((p) => view[p].some((k) => moved.has(k))).map((p) => view[p][0]);
  const usual = starts.slice(0, POSITIONS.length).filter((k) => here.has(k) && !his.includes(k) && !moved.has(k));
  return [...his, ...usual].slice(0, POSITIONS.length);
}

/**
 * Each present man's place: Map key -> { pos (null: no position), idx (his place in his column, 0 the top), rank (off the five: 1 + the men above him in his column who are not in the five, so the first man
 * behind the five is 1, a "2nd"; null in the five or with no position), tag ("S" in the five, else "2nd", "3rd", ...; "" with no position) }. five: Set of keys starting tonight. Pure.
 */
export function depthPlaces(view, five) {
  const out = new Map();
  for (const p of POSITIONS) {
    let off = 0;
    view[p].forEach((k, idx) => {
      if (five.has(k)) {
        out.set(k, { pos: p, idx, rank: null, tag: "S" });
        return;
      }
      off++;
      out.set(k, { pos: p, idx, rank: off, tag: ordinal(off + 1) });
    });
  }
  for (const k of view.none) out.set(k, { pos: null, idx: null, rank: null, tag: five.has(k) ? "S" : "" });
  return out;
}

/**
 * The move that puts `key` at place `index` (0 the top) of column `pos` in tonight's view (his own place left out first), anchored on the men around him there. Pure.
 */
export function moveAt(view, key, pos, index, at) {
  const col = (view[pos] ?? []).filter((k) => k !== key),
    i = Math.max(0, Math.min(Number.isInteger(index) ? index : col.length, col.length));
  return { key, pos, after: i > 0 ? col[i - 1] : null, before: col[i] ?? null, at };
}

/** One step up (dir -1) or down (+1) in his own column: the move, or null at the edge or with no position. */
export function stepMove(view, key, dir, at) {
  const p = POSITIONS.find((x) => view[x].includes(key));
  if (!p) return null;
  const i = view[p].indexOf(key),
    j = i + dir;
  if (j < 0 || j >= view[p].length) return null;
  return moveAt(view, key, p, j, at);
}

/** Another position for him at the same depth (clamped to the new column's length). */
export function posMove(view, key, pos, at) {
  const from = POSITIONS.find((x) => view[x].includes(key)),
    i = from ? view[from].indexOf(key) : (view[pos] ?? []).length;
  return from === pos ? null : moveAt(view, key, pos, i, at);
}

/** The moves list with `move` as his newest (his older move dropped). */
export const addMove = (moves, move) => [...(moves ?? []).filter((m) => m.key !== move.key), move];

/**
 * `move` with what it claims: over, the men it puts him over, and under, the men it puts over him. Up his own column: over the men he passed. Down it: under the men he passed, and over nobody new. Dropped where
 * he stood: over the man right below him, but nobody new when that man shows no more minutes than he does (inPlace false: the drop only settles his position). From another column, or from no position: over everyone below him. Of his older move's claims, the men still below or above him are kept.
 * view: tonight's columns as shown when he made it, himself still in his old place; old: his move before this one, or null; standing: his new column on the standing chart with this move on it, which says
 * where a man not in tonight's view is. Pure.
 */
export function withClaims(move, view, { old = null, standing = [], inPlace = true } = {}) {
  const { key, pos, after } = move,
    col = (view[pos] ?? []).filter((k) => k !== key),
    i = after === null ? 0 : col.indexOf(after) + 1,
    was = (view[pos] ?? []).indexOf(key),
    passed =
      was < 0
        ? { over: col.slice(i) }
        : i < was
          ? { over: col.slice(i, was) }
          : i > was
            ? { under: col.slice(was, i) }
            : { over: inPlace ? col.slice(i, i + 1) : [] };
  const side = (k) => {
    if (col.includes(k)) return col.indexOf(k) < i ? "under" : "over";
    return standing.includes(k) ? (standing.indexOf(k) < standing.indexOf(key) ? "under" : "over") : null; // null: no longer in his column
  };
  const claim = (f) => [...new Set([...(passed[f] ?? []), ...(old?.[f] ?? []).filter((k) => side(k) === f)])];
  return { ...move, over: claim("over"), under: claim("under") };
}

/** Whether the pairs lead from one man down to another, straight or through others. pairs: [[over, under]]. Pure. */
export const reaches = (pairs, from, to, seen = new Set()) =>
  pairs.some(([a, b]) => a === from && (b === to || (!seen.has(b) && reaches(pairs, b, to, seen.add(b)))));

/**
 * The pairs his moves claim, [[the man over, the man under]] by key. The newest move speaks first, and a claim that contradicts one already taken, straight or through others, is left out. A claim ends when a
 * later move of his put the other man in another column. A move without the fields claims nothing here. Pure.
 */
export function claimPairs(moves) {
  const ms = (m) => Date.parse(m.at),
    newest = (moves ?? [])
      .filter((m) => m.over || m.under)
      .reverse()
      .sort((a, b) => ms(b) - ms(a)),
    taken = [];
  for (const m of newest) {
    const gone = (k) => moves.some((x) => x.key === k && x.pos !== m.pos && ms(x) > ms(m));
    const said = [...(m.over ?? []).map((k) => [k, m.key, k]), ...(m.under ?? []).map((k) => [k, k, m.key])];
    for (const [other, a, b] of said)
      if (!gone(other) && !reaches(taken, b, a) && !taken.some(([x, y]) => x === a && y === b)) taken.push([a, b]);
  }
  return taken;
}

/** A move as text, whatever the order of its fields: a file and a page write them in different orders. */
const moveText = (m) => JSON.stringify(Object.entries(m).sort(([a], [b]) => (a < b ? -1 : 1)));
/**
 * His list of moves as a closing page holds it, laid on the chart's list as it is now (minutes/route.js). was: the lists the chart may have held if only this page wrote: the one it last read, then each it
 * sent with no answer. A move in none of them was made on another page or the other computer: it stands, unless this page moved the same man later. A man this page left as it read him follows the chart, and a
 * move it took back goes. His own list exactly when nobody else moved anyone. Pure.
 */
export function mergeMoves(mine, live, was) {
  const known = new Set(was.flat().map(moveText)),
    read = new Set((was[0] ?? []).map(moveText)),
    now = new Map(live.map((m) => [m.key, m])),
    ours = new Map(mine.map((m) => [m.key, m])),
    ms = (m) => Date.parse(m.at);
  const foreign = live.filter((m) => {
      const own = ours.get(m.key);
      return !known.has(moveText(m)) && !(own && moveText(own) === moveText(m));
    }),
    theirs = new Set(
      foreign
        .filter((m) => {
          const own = ours.get(m.key);
          return !own || read.has(moveText(own)) || ms(m) > ms(own);
        })
        .map((m) => m.key),
    ),
    // A move this page only read, taken back elsewhere since. Not when a list this page sent dropped the man: that absence may be its own, and an Undo has put him in again.
    putBack = (m) =>
      read.has(moveText(m)) && !now.has(m.key) && was.slice(1).every((list) => list.some((x) => x.key === m.key)),
    kept = mine.filter((m) => !theirs.has(m.key) && !putBack(m));
  if (!theirs.size && kept.length === mine.length) return mine;
  return [...foreign.filter((m) => theirs.has(m.key)), ...kept].sort((a, b) => ms(a) - ms(b));
}

/** Whether two moves of a man say the same, their times aside. Pure. */
export const sameMove = (a, b) =>
  ["pos", "after", "before", "over", "under"].every(
    (f) => JSON.stringify(a[f] ?? null) === JSON.stringify(b[f] ?? null),
  );

/** The list with his move on a man taken back; `instead`: the move the man goes back to (the public site's published one), in its own place in time, or null. Pure. */
export function dropMove(moves, key, instead = null) {
  const rest = (moves ?? []).filter((m) => m.key !== key);
  return instead ? [...rest, instead].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : rest;
}
