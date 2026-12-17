// The one minutes calculation (Adam 11-12: one minutes model; Adam 12:42-12:43 PM 12-03, "make it calculate ONCE"; rebuilt on Adam's orders of 1:49 PM 12-03 and 10:42-10:55 AM 12-04): the minutes
// predictor's figure for each man, then the five plain rules of minutes-rules.js (the five; his typed minutes and marks; an Out man's minutes down his column; one fit to 240 and the 36 cap; the
// chart's order), worked by minutes-plan.js. Pure ES module shared by the Console page and the server: the board's engine runs tierScenario on the same inputs for tonight (server/minutes/one-plan.js),
// so a man's minutes are the same on the board, the Console and the site. The inputs carry, per team, `tier` (server/minutes/tier-inputs.js): each man's games, TwoGun's figure, his standing
// overrides, tonight's order, the lineup pages' five, our position chart and the predictor's team input.
// Roles: Starter (the five), Bench+ (his mark, else Adam's 20-over-5 rule), Bench; Out of rotation is his mark (0 minutes, like Out).
// Typed minutes (Adam 1:33 PM 11-17): the plan is worked as if nothing were typed, then a typed man's figure, or a standing minutes override in force, is replaced by his number; nobody else moves for
// it, so the team may come to more or less than 240, said plainly (minutes-rules.js hisNumber).
import { pickFive, hisNumber, chartOrder } from "./minutes-rules.js";
import { minutesPlan, outKeys, ovMinutesIn, ROLE_OF_TIER, starterMean } from "./minutes-plan.js";
import { marksNote, newsFlips, newsFlipTimes, newerThanFive, newsHeldNote, newsOverNote } from "./role-marks.js";
import { typedVerdicts, unstampedNote, heldNote } from "./typed-aside.js";
import {
  chartCols,
  tonightCols,
  usualFive,
  usualHere,
  healthyPlaces,
  fillEmpty,
  balanceFive,
  shortFiveFill,
  splitAtTip,
} from "./depth-cols.js";
import { factsOf } from "./five-fit.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The team's depth chart on the page (Adam 11-17): the payload's seed with his moves (the page's own live list, team.depth_moves, else the saved one); null without one. ids: tonight's men (no empty
 *  column, the lead 11-17); five (ids): seated one a position (balanceFive), as the Console shows them and the minutes read them (seatsOf). A move made after the team's tip is not read (tier-core.js
 *  moves_before), where the server cuts it (splitAtTip), so a drag never moves a played night's starters, seats or minutes; `late` on the chart counts them. standing: every move is read, for the two
 *  callers that want his standing chart and not tonight's (console-chart.js healthyView, console-chart-ui.js chartNow). */
export function pageChart(team, ids = null, five = null, { standing = false } = {}) {
  const D = team.tier?.depth;
  if (!D) return null;
  const all = (Array.isArray(team.depth_moves) ? team.depth_moves : D.moves) ?? [],
    { kept, late } = splitAtTip(all, standing ? null : D.moves_before),
    ch = Object.assign(chartCols(D.seed, kept), { late: late.length });
  if (!ids) return ch;
  const present = new Set(ids.map((id) => keyOfId(team.tier, id)).filter(Boolean)),
    alts = Object.fromEntries(Object.entries(D.votes ?? {}).map(([k, v]) => [k, v.alts])),
    nameOf = (k) => D.names?.[k] ?? k;
  const f = fillEmpty(ch, present, alts, new Set(D.likely ?? []), nameOf);
  if (!five) return Object.assign(f.chart, { fills: f.fills, late: ch.late });
  const keys = new Set([...five].map((id) => keyOfId(team.tier, id)).filter(Boolean)),
    facts = Object.fromEntries([...keys].map((k) => [k, factsOf(D.votes?.[k])])),
    b = balanceFive(f.chart, present, keys, facts, nameOf);
  return Object.assign(b.chart, { fills: f.fills, shifts: b.shifts, unsure: b.unsure, late: ch.late });
}
const keyOfId = (T, id) => T.men[id]?.key ?? null;
/** Where each man of the five stands tonight, by id: the Console's own seats (pageChart), which the minutes read too, so a man is never at one spot on the page and another in his minutes. null with no
 *  chart (an input read without positions). order: tonight's men; five: Set of ids. */
export function seatsOf(team, order, five) {
  const ch = pageChart(team, order, [...five]);
  return ch ? new Map([...five].map((id) => [id, ch.posOf.get(keyOfId(team.tier, id)) ?? null]).filter(([, p]) => p)) : null;
}
/** Tonight's view of the chart over the men `ids` (console ids): { view, idOf: key -> id }. */
export function chartView(team, ch, ids) {
  const idOf = new Map(ids.map((id) => [keyOfId(team.tier, id), id]).filter(([k]) => k));
  return { view: tonightCols(ch, new Set(idOf.keys())), idOf };
}

/** Whether the team carries the calculation's inputs: { ok: true } or { ok: false, why } (why null for a fixture with no `tier` field at all). */
export function tierUse(team) {
  if (team.tier === undefined) return { ok: false, why: null };
  if (team.tier === null || team.tier.missing)
    return { ok: false, why: team.tier?.missing ?? `no minutes inputs for ${team.code ?? "this team"}` };
  return { ok: true };
}

const rowsOf = (T, id) =>
  (T.men[id]?.rows ?? []).map(([min, s, date, margin, missed]) => ({
    min,
    started: s === 1 ? true : s === 0 ? false : null,
    date,
    margin: margin ?? null,
    ...(missed ? { missed_next: missed } : {}),
  }));

/**
 * Rule 1 on a scenario, with no plan run: { gone, order, five: Set of ids, base: { kind, note }, conf, notes, fixed, claims (whom each Starter mark replaced), replaced: {}, real (the five before any
 * mark) }. outSet: the scenario's Outs; markIn: { id: role } (per-night flips, read over his standing marks only when newer, withStanding).
 */
export function tierFive(team, outSet, markIn = {}) {
  const T = team.tier,
    known = (id) => Object.hasOwn(T.men, id),
    onTeam = new Set(team.men.map((p) => p.id)),
    mark = withStanding(team, markIn);
  const fixed = (T.base_outs ?? []).filter((o) => !onTeam.has(o.id)); // Out men the console has no row for: Out in every scenario, named
  const gone = new Set([
    ...outSet,
    ...Object.entries(mark)
      .filter(([, r]) => r === "oor")
      .map(([id]) => id),
  ]);
  const order = T.order.filter((id) => known(id) && onTeam.has(id) && !gone.has(id));
  const conf = T.confirmed ? { ids: T.confirmed.ids.filter((id) => order.includes(id)), kind: T.confirmed.kind } : null;
  const ch = pageChart(team, order),
    cv = ch ? chartView(team, ch, order) : null,
    seating = cv
      ? {
          moved: ch.moved,
          facts: Object.fromEntries([...new Set([...cv.idOf.keys(), ...Object.keys(T.depth.votes ?? {})])].map((k) => [k, factsOf(T.depth.votes?.[k])])), // the missing men's too: whose place it is
          nameOf: (k) => T.depth.names?.[k] ?? k,
          starts: T.depth.starts ?? [],
          without: T.depth.without ?? {},
          idle: T.depth.idle ?? [],
        }
      : null;
  const keysOf = (ids) => new Set(ids.map((id) => keyOfId(T, id)).filter(Boolean));
  // a man the pages dispute (Out on one, in another's five) is neither Out nor in the five, so his place is one to fill and never his own to fill
  const disputed = (id) => Boolean(conf?.ids.length) && (T.confirmed.contested ?? []).includes(id);
  // how the place a man leaves is filled, on every path alike: the men a lineup page starts, and whose place it is (the pages' five's missing men, else the usual five's); off: the men a mark of his took off the five
  const fillOpts = (off = () => false) => {
    const away = (k) => !cv.idOf.has(k) || off(cv.idOf.get(k)) || disputed(cv.idOf.get(k)),
      pages = [...keysOf([...(T.confirmed?.ids ?? []), ...(T.confirmed?.contested ?? [])])].filter(away);
    return { ...seating, named: [...keysOf(T.page_starters ?? [])], lost: pages.length ? pages : seating.starts.slice(0, 5).filter(away) };
  };
  const tops = cv ? usualFive(cv.view, ch.moved, seating.starts, fillOpts()).map((k) => cv.idOf.get(k)) : null, // no five named yet: the usual starters of the men playing (Adam 10:19 AM 12-15)
    sure = cv ? usualHere(cv.view, ch.moved, seating.starts).map((k) => cv.idOf.get(k)) : null;
  const nextFor = (ids, off = () => false) => {
    if (!cv) return [];
    const free = (id) => !off(id) && !disputed(id),
      view = Object.fromEntries(Object.entries(cv.view).map(([p, col]) => [p, col.filter((k) => free(cv.idOf.get(k)))]));
    return shortFiveFill(view, keysOf(ids), fillOpts(off)).map((k) => cv.idOf.get(k));
  };
  const standing = team.role_marks ?? T.role_marks ?? {},
    news = newsFlips(team.news, mark),
    his = Object.fromEntries(Object.entries(mark).filter(([id, r]) => !(news[id] === r && standing[id] !== r)));
  const picks = (team.role_marks ? team.role_picks : T.role_picks) ?? {},
    nameOf = (id) => T.men[id]?.name ?? T.role_pick_names?.[id] ?? id;
  const f = pickFive({
    pool: order,
    conf: conf?.ids.length ? conf : null,
    tops,
    sure,
    fill: conf?.ids.length ? nextFor(conf.ids) : [],
    refill: nextFor,
    disputed,
    flags: order.filter((id) => T.men[id].starter_flag === true),
    marks: mark,
    pickOf: (id) => (his[id] === "starter" ? (picks[id] ?? null) : null),
    colOf: (id) => (ch ? (ch.posOf.get(keyOfId(T, id)) ?? null) : null),
    nameOf,
  });
  const mnote = marksNote(his, f.real, f.five, nameOf),
    why = T.confirmed && !conf?.ids.length ? "the lineup pages' five are all Out in this scenario" : null;
  const kindWord =
    f.kind === "confirmed" && T.confirmed?.official
      ? "the NBA's official five"
      : {
          confirmed: "the lineup pages' confirmed five",
          agreed: "the lineup pages' agreed five",
          chart: "no five is named yet, so the usual starters by the box scores of the men playing, your depth-chart moves on top",
          expected: "TwoGun's starter flags (no chart was read)",
          none: "no five could be named",
        }[f.kind];
  const base = { kind: f.kind, note: [`Starters: ${kindWord}`, why, mnote].filter(Boolean).join("; ") };
  return {
    gone,
    order,
    five: f.five,
    base,
    conf,
    notes: f.notes,
    fixed,
    claims: f.choices,
    replaced: {},
    real: f.real,
    fills: conf?.ids.length ? [...f.five].filter((id) => !conf.ids.includes(id)) : [], // who starts in the places the pages' five leaves open: the lineup bar names these men and no other
  }; // claims in the pick line's shape (console-picks.js pickChoices reads gone, dflt, picked, from)
}

/** His Minutes-page typed numbers judged against tonight's roles (typed-aside.js), the men with a Console number left out (the money review of 11-20, finding 7): { kept, aside, unstamped, held }. */
function pageVerdicts(team, plan, consoleIds, flips, order) {
  const T = team.tier,
    mp = T.minutes_page ?? {},
    block = new Set(consoleIds);
  const typed = Object.fromEntries(
    Object.entries(mp.typed ?? {}).filter(([id, v]) => isNum(v) && order.includes(id) && !block.has(id)),
  );
  return typedVerdicts(typed, {
    stampOf: (id) => mp.stamps?.[id],
    roleOf: (id) => plan.byId.get(id)?.tier ?? null,
    nameOf: (id) => T.men[id]?.name ?? id,
    changeOf: (id) => changeOn(team, flips, id),
    planHas: (id) => isNum(plan.byId.get(id)?.auto),
  });
}

/**
 * The men whose typed number stands tonight, known before the plan runs (a verdict reads only which side of the starter line a man is on), for the idle-bench rule, which leaves them alone
 * (minutes-plan.js hisMinutes): the Console's (typed: { id: minutes }) and the Minutes page's that no role change set aside. A Set of ids. Pure.
 */
function typedStanding(team, five, consoleIds, flips, order, typed) {
  const sides = { byId: new Map(order.map((id) => [id, { tier: five.has(id) ? "starter" : "bench", auto: 0 }])) };
  const page = pageVerdicts(team, sides, consoleIds, flips, order).kept;
  return new Set([...Object.keys(page), ...Object.keys(typed).filter((id) => isNum(typed[id]))]);
}

/** Adam's q12: the flips that are the lineup news's call only, older than the applied confirmed five and against it, set aside: { dropped: [ids], roles }. His own flips stay. Pure. */
export function q12Drops(team, flips) {
  const nAt = newsFlipTimes(team.news, flips),
    his = (id) => Date.parse(team.stamps?.r?.[team.scenario_key ?? ""]?.[id] ?? ""),
    page = team.role_marks ?? {},
    saved = team.tier?.role_marks ?? {};
  const newsOnly = Object.keys(nAt).filter(
    (id) =>
      !(his(id) > Date.parse(nAt[id])) &&
      !(Object.hasOwn(page, id) && page[id] === flips[id] && page[id] !== saved[id]),
  );
  const roles = Object.fromEntries(newsOnly.map((id) => [id, flips[id]]));
  return { ...newerThanFive(roles, (id) => nAt[id], team.tier?.confirmed ?? null), roles };
}

/** The later of two times in ms, either NaN (unknown): the known one; NaN when neither is. */
const later = (a, b) => (Number.isFinite(a) ? (Number.isFinite(b) ? Math.max(a, b) : a) : b);
/** When the calls on a man were made: flipAt(id) (the news entry's time, else his stamp of the flip in this scenario), markAt(id) (his standing mark's; a mark made on this page since its inputs: its page
 *  stamp, else Infinity), byNews(id). flips: { id: role }. */
export function callTimes(team, flips = {}) {
  const T = team.tier ?? {},
    newsAt = newsFlipTimes(team.news, flips),
    page = team.role_marks,
    saved = T.role_marks ?? {};
  return {
    flipAt: (id) =>
      later(Date.parse(newsAt[id] ?? ""), Date.parse(team.stamps?.r?.[team.scenario_key ?? ""]?.[id] ?? "")),
    markAt: (id) =>
      page && Object.hasOwn(page, id) && page[id] !== saved[id]
        ? Number.isFinite(Date.parse(team.mark_at?.[id] ?? ""))
          ? Date.parse(team.mark_at[id])
          : Infinity
        : later(Date.parse(team.mark_at?.[id] ?? ""), Date.parse(T.role_marks_at?.[id] ?? "")),
    byNews: (id) => Object.hasOwn(newsAt, id),
  };
}
/** Whether a flip reads over his standing mark: the strictly newer call wins (Adam 7:28 PM 11-19; q12 5:41 PM 12-01, "of course newer wins!"); with either time unknown his mark stands against the news's
 *  call (Adam 9:29 AM 12-02, item 3). Out of rotation always stands. */
export const flipWins = (t, id, role) =>
  role === "oor" ||
  (t.markAt(id) !== Infinity &&
    !timeHeld(t, id) &&
    (!Number.isFinite(t.markAt(id)) || !Number.isFinite(t.flipAt(id)) || t.flipAt(id) > t.markAt(id)));
/** Whether a news flip meets his standing mark with either time unreadable: his mark stands. */
export const timeHeld = (t, id) =>
  t.byNews?.(id) === true && !(Number.isFinite(t.markAt(id)) && Number.isFinite(t.flipAt(id)));
/** The newest call in force on a man, for typed-aside.js: { at, by } or null. */
export function changeOn(team, flips, id) {
  const t = callTimes(team, flips),
    standing = team.role_marks ?? team.tier?.role_marks ?? {};
  if (Object.hasOwn(flips, id) && (!Object.hasOwn(standing, id) || flipWins(t, id, flips[id]))) {
    const f = t.flipAt(id);
    return Number.isFinite(f) ? { at: new Date(f).toISOString(), by: t.byNews(id) ? "news" : "you" } : null;
  }
  const m = t.markAt(id);
  return Object.hasOwn(standing, id) && Number.isFinite(m) ? { at: new Date(m).toISOString(), by: "you" } : null;
}
function timeHeldNote(team, src) {
  const standing = team.role_marks ?? team.tier?.role_marks ?? {},
    t = callTimes(team, src);
  const held = Object.entries(src ?? {})
    .filter(
      ([id, role]) =>
        role !== "oor" &&
        Object.hasOwn(standing, id) &&
        standing[id] !== role &&
        t.markAt(id) !== Infinity &&
        timeHeld(t, id),
    )
    .map(([id, role]) => ({ id, mark: standing[id], news: role }));
  return newsHeldNote(held, (id) => team.tier?.men?.[id]?.name ?? id);
}
/** His standing role marks under the per-night flips `mark`: a flip reads over a standing mark only when it is the newer call (flipWins). */
export function withStanding(team, mark = {}) {
  const standing = team.role_marks ?? team.tier?.role_marks ?? {};
  if (!Object.keys(standing).length) return mark;
  const t = callTimes(team, mark),
    out = { ...standing };
  for (const [id, role] of Object.entries(mark))
    if (!Object.hasOwn(standing, id) || standing[id] === role || flipWins(t, id, role)) out[id] = role;
  return out;
}
function newsOverMarkNote(team, byNews, mark) {
  const standing = team.role_marks ?? team.tier?.role_marks ?? {};
  const over = Object.entries(byNews ?? {})
    .filter(([id, role]) => role !== "oor" && Object.hasOwn(standing, id) && standing[id] !== role && mark[id] === role)
    .map(([id, role]) => ({ id, mark: standing[id], news: role }));
  return newsOverNote(over, (id) => team.tier?.men?.[id]?.name ?? id);
}

/** The plan's men for a scenario: tonight's men with what minutes-plan.js reads. */
const planMenOf = (T, order, five, mark) =>
  order.map((id) => {
    const m = T.men[id];
    return {
      id,
      key: m.key,
      name: m.name,
      tg: m.tg,
      mr: m.mr ?? null,
      ov: {
        usual: m.ov?.usual ?? undefined,
        cap: m.ov?.cap ?? undefined,
        minutes: m.ov?.minutes ?? undefined,
        meta: m.ov?.meta ?? {},
      },
      chart_usual: m.chart_usual ?? null,
      lid: m.matched ? id : null,
      in_five: five.has(id),
      tier_force: mark[id] === "bench_plus" || mark[id] === "bench" ? mark[id] : undefined,
      positions: m.positions ?? [],
    };
  });

/**
 * One scenario: { minutes: { id: { min, basis (the why line), median: false, tier, flag, label } }, roles: { id: role }, five: [ids], notes, total_note, tier_of }. outSet: the scenario's Outs; flips:
 * { id: role } (his marks); typed: { id: minutes } (each replaces that man's figure; nobody else moves). With `edits` false his flips and typed minutes are ignored, the lineup news's flips still count;
 * his standing marks and his Minutes-page typed minutes always count. opts.full adds { plan, men, typed (his Minutes-page numbers judged), five_kind }. opts.typed: every Console number that stands, for
 * the idle-bench rule, when `typed` leaves out a number equal to the man's own figure (console-engine.js minutesFor); none: `typed`.
 */
export function tierScenario(team, outSet, flips = {}, typed = {}, edits = false, consoleIds = null, opts = {}) {
  const block = new Set(consoleIds ?? Object.keys(edits ? typed : {}));
  const q12 = q12Drops(team, flips),
    nRoles = q12.roles;
  if (q12.dropped.length) {
    flips = { ...flips };
    for (const id of q12.dropped) delete flips[id];
  }
  const T = team.tier,
    byNews = newsFlips(team.news, flips),
    mark = withStanding(team, edits ? flips : byNews),
    page = Object.fromEntries(Object.entries(T.minutes_page?.typed ?? {}).filter(([id]) => !block.has(id))),
    typedNow = { ...page, ...(edits ? typed : {}) };
  const known = (id) => Object.hasOwn(T.men, id),
    notes = [];
  const heldNote0 = timeHeldNote(team, edits ? flips : byNews),
    overNote = newsOverMarkNote(team, byNews, mark);
  const { gone, order, five, base, notes: fiveNotes, fixed } = tierFive(team, outSet, mark);
  notes.push(...fiveNotes);
  // name_key: the server's names.js key on each Out man (tier-core.js), never worked here: this module runs in the browser, which is served server/board/ only (code review of 12-04)
  const ch = pageChart(team),
    outs = [...gone]
      .filter(known)
      .map((id) => ({ lid: id, name: T.men[id].name, name_key: T.men[id].name_key ?? null, key: keyOfId(T, id) }))
      .concat(
        fixed.map((o) => ({
          lid: null,
          name: o.name,
          name_key: o.name_key ?? null,
          key: String(o.id ?? "").replace(/^out:/, ""),
        })),
      );
  const places = ch
    ? healthyPlaces(ch, new Set([...order.map((id) => keyOfId(T, id)), ...outs.map((o) => o.key)].filter(Boolean)))
    : null;
  const playing = team.men.filter((p) => !gone.has(p.id)).map((p) => p.id),
    noInputs = playing.filter((id) => !known(id));
  if (noInputs.length)
    notes.push(
      `${noInputs.length} ${noInputs.length === 1 ? "man has" : "men have"} no minutes inputs, so no figure of ours: ${noInputs.map((id) => team.men.find((p) => p.id === id).name).join(", ")}`,
    );
  const men = planMenOf(T, order, five, mark);
  const plan = minutesPlan({
    men,
    rowsOf: (id) => rowsOf(T, id),
    five,
    pred: T.predictor ?? null,
    places,
    outKeyOf: outKeys(outs, (id) => keyOfId(T, id)),
    seats: seatsOf(team, order, five),
    marks: mark,
    typed: T.predictor?.idle ? typedStanding(team, five, [...block], flips, order, opts.typed ?? (edits ? typed : {})) : new Set(),
    nameOf: (k) => T.men[k]?.name ?? outs.find((o) => o.name_key && `out:${o.name_key}` === k)?.name ?? null,
  });
  const cv = ch ? chartView(team, pageChart(team, order), order) : null;
  plan.order = chartOrder({ five: [...five], view: cv?.view ?? null, idOf: cv?.idOf ?? new Map(), rest: order }); // rule 5: the chart sets the order
  const pv = pageVerdicts(team, plan, [...block], flips, order),
    unst = unstampedNote(pv.unstamped),
    held = heldNote(pv.held);
  const typedIn = new Map(
    Object.entries(typedNow).filter(([id, v]) => playing.includes(id) && isNum(v) && !pv.aside[id]),
  );
  for (const n of [unst, held, heldNote0, overNote]) if (n) notes.push(n);
  const ovIn = new Map(
    order.map((id) => [id, ovMinutesIn(T.men[id].ov?.minutes, plan.byId.get(id))]).filter(([, v]) => v !== null),
  );
  const his = hisNumber(
    new Map(order.map((id) => [id, plan.byId.get(id).auto])),
    new Map([...typedIn].filter(([id]) => order.includes(id))),
    ovIn,
    new Map(order.map((id) => [id, T.men[id].name])),
  ); // rule 2
  const minutes = {},
    roles = {};
  for (const id of plan.order) {
    const e = plan.byId.get(id),
      by = his.by.get(id),
      v = his.minutes.get(id);
    roles[id] = e.tier;
    if (by === "typed")
      minutes[id] = {
        min: v,
        basis: "typed",
        median: false,
        tier: e.tier,
        flag: e.flag,
        label: { kind: "typed", value: v },
      };
    else if (by === "override")
      minutes[id] = {
        min: v,
        basis: `${e.why}; your standing minutes override: ${v} minutes (computed ${isNum(e.auto) ? Math.round(e.auto * 10) / 10 : "missing"})`,
        median: false,
        tier: e.tier,
        flag: e.flag,
        label: { kind: "ov_minutes", value: v, limit: e.label?.limit ?? null },
      };
    else if (isNum(T.men[id].ov?.minutes) && e.minutes_gate?.ok === false)
      minutes[id] = {
        min: e.auto,
        basis: `${e.why}; your standing minutes override (${T.men[id].ov.minutes}) is not used: ${e.minutes_gate.text}`,
        median: false,
        tier: e.tier,
        flag: e.flag,
        label: e.label,
      };
    else minutes[id] = { min: e.auto, basis: e.why, median: false, tier: e.tier, flag: e.flag, label: e.label };
  }
  for (const [id, v] of typedIn)
    if (!minutes[id]) {
      minutes[id] = {
        min: v,
        basis: "typed",
        median: false,
        tier: null,
        flag: null,
        label: { kind: "typed", value: v },
      };
      roles[id] = mark[id] ?? "bench";
      notes.push(
        `${team.men.find((p) => p.id === id)?.name ?? id} typed, but has no minutes inputs: his typed minutes stand and nobody else's minutes move for them`,
      );
    }
  for (const [id, a] of Object.entries(pv.aside))
    if (minutes[id])
      minutes[id] = {
        ...minutes[id],
        aside: { ...a, src: "page" },
        basis: `${minutes[id].basis}; your Minutes-page ${a.words.slice(5)}`,
      };
  if (his.note) notes.push(his.note);
  for (const id of gone) if (!known(id) || !order.includes(id)) roles[id] = outSet.has(id) ? "out" : "oor";
  if (q12.dropped.length)
    notes.push(
      `${q12.dropped.length} lineup news role call${q12.dropped.length === 1 ? "" : "s"} older than the confirmed five ${q12.dropped.length === 1 ? "was" : "were"} set aside, the five is newer: ${q12.dropped.map((id) => `${T.men[id]?.name ?? id} (${nRoles[id]})`).join(", ")}`,
    );
  const named =
    fixed.length && !opts.full
      ? [
          `${fixed.length} Out ${fixed.length === 1 ? "man has" : "men have"} no row in the console and stay${fixed.length === 1 ? "s" : ""} Out: ${fixed.map((o) => o.name).join(", ")}`,
        ]
      : [];
  const allNotes = [...new Set([base.note, ...plan.notes, ...T.notes, ...notes, ...named].filter(Boolean))];
  const out = {
    minutes,
    roles,
    five: [...five],
    notes: allNotes,
    total_note: his.note ?? plan.notes.find((n) => /short of 240|not worked|rose to 48/.test(n)) ?? null,
    tier_of: ROLE_OF_TIER,
  };
  return opts.full ? { ...out, plan, men, typed: pv, five_kind: base.kind } : out;
}

export { starterMean };
