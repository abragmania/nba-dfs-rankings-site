// The board's minutes rules (Adam 1:49 PM 12-03 and 10:42-10:55 AM 12-04: "Untangle that bullshit"): every man starts from the minutes predictor's figure (predictor-core.js projectTeam, run on
// tonight's five and Outs by minutes-plan.js), then five plain rules, each one pure function here with its own direct test (tests/minutes_rules.test.mjs):
//  1. pickFive: who starts. The lineup pages' confirmed (or agreed) five when read, else the usual starters by the box scores of the men playing, his depth-chart moves on top (depth-cols.js usualFive; TwoGun's starter flags only on inputs with no chart at all);
//     a place left open goes to the man who plays that position and has been starting most (depth-cols.js shortFiveFill). His Starter mark puts a man in (in place of the man he picked, else the lowest starter at his column), his Bench or Bench+ mark takes one out.
//  2. hisNumber: his typed minutes (or his standing minutes override) replace that man's figure and nobody else moves (Adam 1:33 PM 11-17), so the team may come off 240, said; his Out marks and
//     out-of-rotation marks put a man at 0 before anything runs (console-tier.js), his role marks act through rule 1 and the predictor's role input.
//  3. An Out man's minutes are handed to nobody by name: they are open at his spots, and the men who play those spots tonight take them (Adam 5:27 PM 12-17).
//  4. team-minutes.js settle: the one step to 240 a team, spot by spot, inside the projection itself (predictor-core.js).
//  5. chartOrder: the position chart as he set it (the sources' consensus with his moves) decides the order: the five, then the bench by its place in the columns.
// Rule R15 (a plain bench man never above the lowest starter) is retired on Adam's word, 10:54 AM 12-04; the replay counts how often the new rules put one there.
// Pure, no file or environment reads: the Console page loads this file and runs the same rules in the browser.
import { POSITIONS } from "./depth-cols.js?v=b206037f2f42";
import { TEAM_MINUTES } from "./team-minutes.js?v=b206037f2f42";
export { TEAM_MINUTES } from "./team-minutes.js?v=b206037f2f42";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
/** The men who start. */
export const FIVE = 5;

/**
 * Rule 1, the five. pool: tonight's playing men in order (ids); conf: { ids, kind } (the lineup pages' five) or null; tops: who starts with no five named (ids, depth-cols.js usualFive over the pool), null with no chart; sure: the ones of tops who are usual
 * starters and not fills (usualHere; none given: all of them), so a Starter mark or the lineup news's start takes a fill's place;
 * fill: the next men at the positions a short pages' five leaves open (ids, depth-cols.js shortFiveFill); refill(ids, off): the same for the place a Bench or Bench+ mark opens; disputed(id): a man the pages dispute, who fills no place; flags: TwoGun's starter flags (ids), read only with neither a pages' five nor a chart; marks: { id: role }
 * in force (starter, bench_plus, bench; the newer of his mark and a news call already chosen, console-tier.js withStanding); pickOf(id): whom his Starter mark on id replaces, or null; colOf(id): his
 * column; nameOf(id). Returns { five: Set, kind ("confirmed" | "agreed" | "chart" | "expected" | "none"), real: [ids] (the five before any mark), claims: { id: replaced id }, choices: { id: { gone, dflt (the rule's choice), picked, from: [the free men he could replace], more: [] } }, notes }. Pure.
 */
export function pickFive({
  pool,
  conf = null,
  tops = null,
  sure = tops,
  fill = [],
  refill = () => fill,
  disputed = () => false,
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
  if (ids.length > FIVE) {
    notes.push(`${ids.length} men named to start; the first ${FIVE} on tonight's order are used`);
    ids = pool.filter((id) => ids.includes(id)).slice(0, FIVE);
  }
  const topUp = (list, next, skip = () => false) => {
    const add = [...new Set([...next, ...(tops ?? []), ...pool].map(String))]
      .filter((id) => here.has(id) && !list.includes(id) && !skip(id) && !disputed(id))
      .slice(0, FIVE - list.length);
    return [...list, ...add];
  };
  const named = new Set(kind === "chart" && sure ? ids.filter((id) => sure.map(String).includes(id)) : ids); // the men the source itself named, before any fill: with no pages' five, the usual starters playing
  if (ids.length < FIVE) {
    const before = ids.length;
    ids = topUp(ids, fill);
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
    if (ids.length < FIVE) {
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
  if (ids.length < FIVE) ids = topUp(ids, refill(ids, off), off);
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
