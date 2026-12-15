// The board's minutes rules (Adam 1:49 PM 12-03 and 10:42-10:55 AM 12-04: "Untangle that bullshit"): every man starts from the minutes predictor's figure (predictor-core.js projectTeam, run on
// tonight's five and Outs by minutes-plan.js), then five plain rules, each one pure function here with its own direct test (tests/minutes_rules.test.mjs):
//  1. pickFive: who starts. The lineup pages' confirmed (or agreed) five when read, else the usual starters by the box scores of the men playing, his depth-chart moves on top (depth-cols.js usualFive; TwoGun's starter flags only on inputs with no chart at all);
//     a short five is filled position for position. His Starter mark puts a man in (in place of the man he picked, else the lowest starter at his column), his Bench or Bench+ mark takes one out.
//  2. hisNumber: his typed minutes (or his standing minutes override) replace that man's figure and nobody else moves (Adam 1:33 PM 11-17), so the team may come off 240, said; his Out marks and
//     out-of-rotation marks put a man at 0 before anything runs (console-tier.js), his role marks act through rule 1 and the predictor's role input.
//  3. An Out man's minutes split the way his coach has split them (the predictor's own split, minutes-plan.js OUT_SPLIT "predictor": Adam's "ok" of 11:26 AM 12-04, R22), the men in the five then taking none of them and their share going to the bench rotation (predictor-core.js STARTER_OUT_SHARE 0, Adam 8:58 AM 12-09, issue M-5; a quarter before, Q76 12-07). columnSplit is the replay
//     switch's other reading (OUT_SPLIT "column"): his minutes to the healthy men below him in his column on the position chart, in the predictor's own proportions, each to 36; team-wide by the
//     predictor's shares only when his column has nobody healthy or all are at 36 (Adam 10:53 AM 12-04: the next man down fills his spot; the lead's reading B, 11:03 AM 12-04).
//  4. fitTeam: one fit to 240 a team in proportion, nobody above 36 unless his own starter mean is, nobody above a news restriction or his cap override; caps raised to 48 only when 240 cannot be
//     reached under them, said.
//  5. chartOrder: the position chart as he set it (the sources' consensus with his moves) decides the order: the five, then the bench by its place in the columns.
// Rule R15 (a plain bench man never above the lowest starter) is retired on Adam's word, 10:54 AM 12-04; the replay counts how often the new rules put one there.
// Pure, no file or environment reads: the Console page loads this file and runs the same rules in the browser.
import { POSITIONS } from "./depth-cols.js";
import { benchFirst } from "./predictor-alloc.js";

export const MINUTES_CAP = 36; // Adam 11-17: nobody above 36 projected minutes, except a starter whose own starter mean is above it
export const GAME_MAX = 48; // a regulation game: the caps rise to it only when 240 cannot be reached under them
export const TEAM_MINUTES = 240;
const EPS = 1e-9;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * Rule 1, the five. pool: tonight's playing men in order (ids); conf: { ids, kind } (the lineup pages' five) or null; tops: who starts with no five named (ids, depth-cols.js usualFive over the pool), null with no chart;
 * fill: the tops of the columns holding nobody of the pages' five (ids), for a short five; flags: TwoGun's starter flags (ids), read only with neither a pages' five nor a chart; marks: { id: role }
 * in force (starter, bench_plus, bench; the newer of his mark and a news call already chosen, console-tier.js withStanding); pickOf(id): whom his Starter mark on id replaces, or null; colOf(id): his
 * column; nameOf(id). Returns { five: Set, kind ("confirmed" | "agreed" | "chart" | "expected" | "none"), real: [ids] (the five before any mark), claims: { id: replaced id }, choices: { id: { gone, dflt (the rule's choice), picked, from: [the free men he could replace], more: [] } }, notes }. Pure.
 */
export function pickFive({
  pool,
  conf = null,
  tops = null,
  fill = [],
  flags = [],
  marks = {},
  pickOf = () => null,
  colOf = () => null,
  nameOf = (id) => id,
}) {
  const here = new Set(pool),
    notes = [],
    off = (id) => marks[id] === "bench" || marks[id] === "bench_plus";
  let ids, kind;
  if (conf?.ids?.length) {
    ids = conf.ids.map(String).filter((id) => here.has(id));
    kind = conf.kind ?? "confirmed";
  } else if (tops?.length) {
    ids = tops.map(String).filter((id) => here.has(id));
    kind = "chart";
  } else if (flags.length) {
    ids = flags.map(String).filter((id) => here.has(id));
    kind = "expected";
  } else {
    ids = [];
    kind = "none";
  }
  if (ids.length > 5) {
    notes.push(`${ids.length} men named to start; the first 5 on tonight's order are used`);
    ids = pool.filter((id) => ids.includes(id)).slice(0, 5);
  }
  const topUp = (list, skip = () => false) => {
    const add = [...new Set([...fill, ...(tops ?? []), ...pool].map(String))]
      .filter((id) => here.has(id) && !list.includes(id) && !skip(id))
      .slice(0, 5 - list.length);
    return [...list, ...add];
  };
  const named = new Set(ids); // the men the source itself named, before any fill
  if (ids.length < 5) {
    const before = ids.length;
    ids = topUp(ids);
    if (ids.length > before)
      notes.push(
        `${before} named starter${before === 1 ? "" : "s"} available: ${ids.length - before} filled position for position from the chart, then tonight's order`,
      );
  }
  const real = [...ids],
    claims = {},
    choices = {};
  ids = ids.filter((id) => !off(id));
  const marked = (id) => marks[id] === "starter";
  // the rule's choice among the free men: a fill man first (the review of 11-19, finding 1, money: a Starter mark on a short five takes a fill place, never a named starter's), at his column, else the last
  const choose = (free, w) => {
    const at = (xs) => xs.filter((id) => colOf(id) && colOf(id) === colOf(w)).at(-1) ?? xs.at(-1),
      fills = free.filter((id) => !named.has(id));
    return fills.length ? at(fills) : at(free);
  };
  for (const w of pool.filter((id) => marked(id) && !ids.includes(id))) {
    if (ids.length < 5) {
      ids.push(w);
      continue;
    }
    const free = ids.filter((id) => !marked(id)),
      pick = pickOf(w),
      dflt = choose(free, w),
      target = free.includes(pick) ? pick : dflt;
    // every man of the five holds a Starter call: never six (Adam 3:52 PM 11-20, "there should only EVER be 5 starters"), so this call is not used, named (G62)
    if (target === undefined) {
      notes.push(
        `${nameOf(w)}'s Starter mark is not used: every man of the five holds a Starter call, and only five start`,
      );
      continue;
    }
    ids = ids.map((id) => (id === target ? w : id));
    claims[w] = target;
    choices[w] = { gone: target, dflt, picked: target === pick, from: [...free], more: [] }; // the Console's one-click pick line (console-picks.js pickChoices): the men he could replace, the rule's choice and whether his pick is in force
    notes.push(`${nameOf(w)} starts on a Starter mark in place of ${nameOf(target)}`);
  }
  if (ids.length < 5) ids = topUp(ids, off);
  for (const id of real.filter((x) => off(x) && !ids.includes(x)))
    notes.push(`${nameOf(id)} is off the five on a ${marks[id] === "bench_plus" ? "Bench+" : "Bench"} mark`);
  return { five: new Set(ids), kind, real, claims, choices, notes };
}

/**
 * Rule 2, his own number: the figures with his typed minutes (or a standing minutes override in force) put in, nobody else moved (Adam 1:33 PM 11-17). figs: Map id -> minutes or null; typed: Map id
 * -> minutes; ov: Map id -> a standing minutes override in force. Returns { minutes: Map id -> minutes, by: Map id -> "typed" | "override", total, note (the team off 240, said; null when not) }. Pure.
 */
export function hisNumber(figs, typed = new Map(), ov = new Map(), names = new Map()) {
  const minutes = new Map(figs),
    by = new Map();
  for (const [id, v] of ov)
    if (isNum(v) && !typed.has(id)) {
      minutes.set(id, v);
      by.set(id, "override");
    }
  for (const [id, v] of typed)
    if (isNum(v)) {
      minutes.set(id, v);
      by.set(id, "typed");
    }
  const vals = [...minutes.values()],
    total = vals.every(isNum) ? vals.reduce((s, v) => s + v, 0) : null;
  let note = null;
  if (by.size && total !== null && Math.abs(total - TEAM_MINUTES) >= 0.05) {
    const whose = [
      [...by.values()].includes("typed") ? "your typed minutes" : null,
      [...by.values()].includes("override") ? "your standing minutes overrides" : null,
    ]
      .filter(Boolean)
      .join(" and ");
    note = `With ${whose} this team adds to ${r1(total)} (${r1(Math.abs(total - TEAM_MINUTES))} ${total > TEAM_MINUTES ? "over" : "under"} ${TEAM_MINUTES}): nobody else's minutes move for them`;
  } else if (by.size && total === null) {
    const held = [...by.keys()].filter((id) => !isNum(figs.get(id))).map((id) => names.get(id) ?? id);
    if (held.length) note = `${held.join(", ")} typed, with no figure of ours: the total is not worked`;
  }
  return { minutes, by, total, note };
}

/**
 * Rule 3, one Out man's minutes: give (what the predictor would give him) to the men below him in his column (below: ids, nearest first), in the predictor's own proportions (weight(id): his share of
 * this Out man in the predictor's split; all 0: equal), each up to cap (now(id): his minutes so far); what the column cannot hold goes team-wide (all: every healthy man) by the same weights, no cap
 * here (rule 4's fit caps it). Returns { add: Map id -> minutes, col (to the column), wide (team-wide) }. Pure.
 */
export function columnSplit({ give, below = [], all = [], weight = () => 0, now = () => 0, cap = MINUTES_CAP }) {
  const add = new Map(),
    got = (id) => add.get(id) ?? 0,
    w = (ids) => {
      const ws = ids.map((id) => Math.max(0, weight(id) || 0)),
        s = ws.reduce((a, b) => a + b, 0);
      return s > EPS ? ws.map((x) => x / s) : ids.map(() => 1 / ids.length);
    };
  let left = Math.max(0, give || 0),
    col = 0;
  for (let round = 0; round < 50 && left > EPS; round++) {
    const room = below.filter((id) => now(id) + got(id) < cap - EPS);
    if (!room.length) break;
    const sh = w(room);
    let took = 0;
    room.forEach((id, i) => {
      const t = Math.min(left * sh[i], cap - now(id) - got(id));
      add.set(id, got(id) + t);
      took += t;
    });
    left -= took;
    col += took;
    if (took < EPS) break;
  }
  const wide = left > EPS && all.length ? left : 0;
  if (wide) {
    const sh = w(all);
    all.forEach((id, i) => add.set(id, got(id) + wide * sh[i]));
  }
  return { add, col, wide };
}

/**
 * Rule 4, one fit: items [{ id, v (his figure, null: none), cap, hard (a restriction or cap override that never rises; none: undefined), starter (in the five) }] fitted to `target`: over it the
 * bench gives first (R23, benchFirst), under it in proportion, each held to his cap; when the caps cannot hold the target they rise to GAME_MAX, said (`raised`);
 * a man with no figure is left out (`none`) and the team is fitted without him. Returns { fit: Map id -> minutes, raised: bool, short (minutes the team still lacks, 0 when none), none: [ids] }. Pure.
 */
export function fitTeam(items, target = TEAM_MINUTES) {
  const has = items.filter((x) => isNum(x.v)),
    none = items.filter((x) => !isNum(x.v)).map((x) => x.id);
  const run = (capOf) => {
    // R23 over the target (Adam 4:20 PM 12-04): the bench gives first, a starter (x.starter) never below his figure (predictor-alloc.js benchFirst, the one copy); under it, in proportion as before
    const over = benchFirst(
      has.map((x) => ({ id: x.id, min: Math.max(0, x.v), x })),
      (y) => capOf(y.x),
      target,
      (y) => y.x.starter === true,
    );
    if (over) return new Map(has.map((x) => [x.id, over.get(x.id) ?? 0]));
    const fit = new Map(),
      fixed = new Set();
    for (let round = 0; round <= has.length; round++) {
      const free = has.filter((x) => !fixed.has(x.id)),
        left = target - [...fixed].reduce((s, id) => s + fit.get(id), 0),
        tot = free.reduce((s, x) => s + Math.max(0, x.v), 0);
      const val = (x) => (tot > EPS ? (Math.max(0, x.v) / tot) * Math.max(0, left) : 0),
        over = free.filter((x) => val(x) > capOf(x) + EPS);
      if (!over.length) {
        for (const x of free) fit.set(x.id, val(x));
        break;
      }
      for (const x of over) {
        fit.set(x.id, capOf(x));
        fixed.add(x.id);
      }
    }
    return fit;
  };
  const sum = (f) => [...f.values()].reduce((s, v) => s + v, 0);
  let fit = run((x) => x.cap),
    raised = false;
  // the 36 cap rises; a news restriction and his cap override (hard) never do (R23: nobody above either)
  if (has.length && sum(fit) < target - 0.05) {
    fit = run((x) => Math.min(Math.max(x.cap, GAME_MAX), x.hard ?? Infinity));
    raised = true;
  }
  return { fit, raised, short: Math.max(0, Math.round((target - sum(fit)) * 100) / 100), none };
}

/** A man's cap for rule 4: 36, his own starter mean where it is above 36 (Adam 11-17), held under a news restriction (cap) and his cap override (limit). personal: a starter's own expected minutes
 *  by game closeness in place of the 36 (close-minutes.js personalCap, never under 36 so it only raises: Adam 2:11-2:30 PM and 5:35 PM 12-10), his starter mean still the floor; null: the 36. Pure. */
export const capOf = ({ starterMean = null, restriction = null, limit = null, personal = null } = {}) =>
  Math.min(
    Math.max(isNum(personal) ? personal : MINUTES_CAP, isNum(starterMean) ? starterMean : 0),
    isNum(restriction) ? restriction : Infinity,
    isNum(limit) ? limit : Infinity,
  );

/**
 * Rule 5, the order: the five in column order (PG to C), then the bench by its place in the columns (every column's next man, then the one after, PG to C), then the men on no column in `rest`'s
 * order. five: ids; view: { PG: [keys], ..., none: [keys] } over tonight's playing men; idOf: Map key -> id; rest: every playing id in tonight's order. Pure.
 */
export function chartOrder({ five, view = null, idOf = new Map(), rest = [] }) {
  const inFive = new Set(five),
    out = [],
    seen = new Set(),
    put = (id) => {
      if (id && !seen.has(id) && rest.includes(id)) {
        seen.add(id);
        out.push(id);
      }
    };
  const cols = view ? POSITIONS.map((p) => (view[p] ?? []).map((k) => idOf.get(k)).filter(Boolean)) : [];
  for (const c of cols) for (const id of c) if (inFive.has(id)) put(id);
  for (const id of rest) if (inFive.has(id)) put(id);
  const bench = cols.map((c) => c.filter((id) => !inFive.has(id)));
  for (let r = 0; bench.some((c) => c.length > r); r++) for (const c of bench) put(c[r]);
  for (const id of rest) put(id);
  return out;
}

/** The men below an Out man in his column (rule 3): his healthy place (places: Map key -> { pos, idx }, depth-cols.js healthyPlaces), tonight's playing men ([{ id, key }]) there below him, nearest
 *  first, as ids; null when the chart gives him no column. Pure. */
export function belowIn(places, outKey, playing) {
  const me = places?.get(outKey);
  if (!me?.pos || !isNum(me.idx)) return null;
  const at = (x) => places.get(x.key);
  return playing
    .filter((x) => at(x)?.pos === me.pos && at(x).idx > me.idx)
    .sort((a, b) => at(a).idx - at(b).idx)
    .map((x) => x.id);
}
