// One team's minutes plan (Adam 1:49 PM 12-03 and 10:42-10:55 AM 12-04): what Adam and the news set on each man is passed into the one projection (predictor-core.js), and its answer is worded for the page. Nothing
// is worked here but a team the predictor cannot run for, whose men take their depth chart's usual through the same step (team-minutes.js settle). The board's engine (server/minutes/one-plan.js) and the Console
// (console-tier.js tierScenario, in the browser) both run this one function, so a man's minutes are the same on both. A man with no figure at all is missing, named; never a stand-in (R1).
// Pure; tests/minutes_rules.test.mjs.
import { predictTeamMinutes, profileFromJson, chartFromJson } from "./predictor-core.js?v=68d30c13e618";
import { settle, GAME_MAX } from "./team-minutes.js?v=68d30c13e618";
import { claimsAt, playsOf } from "./team-spots.js?v=68d30c13e618";
import { movesOf, whyLine as movesLine } from "./minutes-moves.js?v=68d30c13e618";
import { byImportance } from "./rotation-tonight.js?v=68d30c13e618";
import { benchPlusBy } from "./bench-plus-rule.js?v=68d30c13e618";
import { gapNotes, BOARD_MEMBERS } from "./predictor-foot.js?v=68d30c13e618";
import { rampOf } from "./return-ramp.js?v=68d30c13e618";
import { idleOf } from "./idle-bench.js?v=68d30c13e618";
import { planNotes } from "./minutes-plan-notes.js?v=68d30c13e618";
import { noGamesWhy, secondLacks, secondMinutes } from "./second-minutes.js?v=68d30c13e618";
import { isNum } from "./is-num.js?v=68d30c13e618";

export const r1 = (v) => Math.round(v * 10) / 10;
export const signed = (v) => `${v > 0 ? "+" : "−"}${r1(Math.abs(v))}`;
export const ROLE_OF_TIER = { starter: "starter", bench_plus: "B+", bench: "bench" };
export const FAR_BELOW = 0.4,
  FAR_BELOW_MIN = 8; // the TwoGun-far-lower flag (Adam 2:00 PM 11-17): a warning, never a limit

export const RECENT_GAMES = 10; // the Console's Avg Min (Last 10) column
/** A man's recent games: his own games dated on or after `since` (the date of the team's RECENT_GAMES-th last game; null: none): { n, total, avg (when he played) }. Pure. */
export function recentOf(rows, since) {
  const mine = since ? rows.filter((r) => r.date >= since) : [],
    total = mine.reduce((s, r) => s + r.min, 0);
  return { n: mine.length, total, avg: mine.length ? total / mine.length : null };
}

/** The role a standing override applies in (Adam 11-12): the one saved with it, else the one he held when it was set, as the server read it (overrides/apply.js ovMeta), else null (any role). Pure. */
export const overrideRole = (meta) => (meta?.role === "starter" || meta?.role === "bench" ? meta.role : null);
/** Whether a standing override applies in tonight's role: { ok, for_role, text (when it does not) }. Pure. */
export function ovGate(value, meta, role) {
  const forRole = overrideRole(meta);
  if (!forRole || forRole === role) return { ok: true, for_role: forRole, text: null };
  return {
    ok: false,
    for_role: forRole,
    text: `your override of ${value} is for his ${forRole} role; tonight he ${role === "starter" ? "starts" : "is on the bench"}`,
  };
}
/** A standing minutes override in force for his plan entry e (its role gate passed), else null. */
export const ovMinutesIn = (ov, e) => (isNum(ov) && e && e.minutes_gate?.ok !== false ? ov : null);

/** The men whose standing usual or cap override goes into the plan tonight: the idle-bench rule leaves them alone. Typed minutes and a standing minutes override replace a man's figure after the plan and change
 *  nothing in it, so nobody else moves for them. A Set of ids. Pure. */
export function hisFigures(men, five) {
  const inForce = (m, f) =>
    isNum(m.ov?.[f]) && ovGate(m.ov[f], m.ov.meta?.[f], five.has(m.id) ? "starter" : "bench").ok;
  return new Set(men.filter((m) => inForce(m, "usual") || inForce(m, "cap")).map((m) => m.id));
}

/** His role word: starter (in the five), bench_plus (his Bench+ mark, else the Bench+ rule of Adam 10:25 AM 11-18 with no Bench mark), else bench. */
export function tierOf(m, inFive, rows) {
  if (inFive) return "starter";
  if (m.tier_force === "bench_plus") return "bench_plus";
  if (m.tier_force === "bench") return "bench";
  return benchPlusBy(rows).ok ? "bench_plus" : "bench";
}

/** What is set on a man tonight, by Adam and the news: { usual, limit (his usual and cap overrides that apply in this role, or null), mr (the news restriction, or null), gate (his minutes override's), used, skipped }. */
function setOn(m, tier) {
  const role = tier === "starter" ? "starter" : "bench",
    used = [],
    skipped = [];
  const inForce = (f) => {
    const v = m.ov?.[f];
    if (!isNum(v)) return null;
    const g = ovGate(v, m.ov.meta?.[f], role);
    if (g.ok) used.push(f);
    else skipped.push({ field: f, text: g.text });
    return g.ok ? v : null;
  };
  const usual = inForce("usual"),
    limit = inForce("cap");
  return {
    usual,
    limit,
    mr: isNum(m.mr?.cap) ? m.mr : null,
    gate: isNum(m.ov?.minutes) ? ovGate(m.ov.minutes, m.ov.meta?.minutes, role) : null,
    used,
    skipped,
  };
}

/**
 * The predictor run for the team: { byId: Map id -> projectTeam's row, known: Set of the ids it has games for, carried: Map id -> { team, games }, split (its Out men, each by name), gaps, notes, empty } or
 * { missing }. pred: predictor-inputs.js's team input; playing: ids; five: ids; set: Map id -> { usual, cap, restriction }; marks: { id: role }; his: the ids the idle-bench rule leaves alone; second: the second model's
 * team pack (tier-core.js T.second), half of each man's minutes; null: inputs saved before there was one, the main model alone. Pure.
 */
export function runPredictor(
  pred,
  { playing, five, set = new Map(), marks = {}, his = new Set(), numbered = [], second = null, nameOf },
) {
  if (!pred || pred.missing) return { missing: pred?.missing ?? "no predictor input was made" };
  const profile = profileFromJson(pred.profile),
    men = [...profile.byId.values()],
    on = new Set(playing),
    idOf = new Map(pred.men.map((m) => [m.key, m.id]));
  // without each man's own figures everybody would come out at 0
  if (men.length && !men.some((m) => m.figs))
    return { missing: "these inputs were saved before the minutes were rebuilt; the next pull makes new ones" };
  const out = new Set([
    ...pred.men.filter((m) => !String(m.key).startsWith("out:") && !on.has(m.key)).map((m) => m.key),
    ...(pred.off_out ?? []),
  ]);
  const force = new Map(
    Object.entries(marks)
      .filter(([, r]) => r === "bench_plus" || r === "bench")
      .map(([id, r]) => [id, r === "bench_plus" ? "bp" : "b"]),
  );
  const res = predictTeamMinutes(profile, {
    men: pred.men.map((m) => ({ key: m.key, id: m.id })),
    five: [...five],
    out,
    set,
    numbered,
    pos: new Map(pred.pos ?? []),
    spots: new Map(pred.spots ?? []), // where each man has really played this season, as shares
    chart: chartFromJson(pred.chart ?? null),
    forceRole: force,
    ramp: rampOf(pred.ramp),
    idle: idleOf(pred.idle ?? null, new Set([...his].map((k) => idOf.get(k)).filter(Boolean))),
    listed: new Set(pred.listed_tonight ?? []), // on tonight's injury report
    order: pred.order ?? null, // the depth chart's order, for the next men into a short rotation
    board: on, // a man off the board who plays holds his seat, and the 240 is shown over the men on it
    second: secondMinutes(second, { five, playing }),
    lacks: secondLacks(second),
    nameOf,
  });
  const man = (id) => profile.byId.get(idOf.get(id)) ?? null,
    here = playing.filter((id) => idOf.has(id));
  return {
    byId: new Map(here.map((id) => [id, res.byKey.get(id)])),
    known: new Set(here.filter(man)),
    carried: new Map(
      here.filter((id) => man(id)?.carried).map((id) => [id, { team: man(id).carried, games: man(id).games ?? null }]),
    ),
    split: res.notes.outs.map((o) => ({ ...o, out: nameOf(o.u) })),
    notes: { ...res.notes, no_report: pred.idle?.no_report === true },
    gaps: runGaps(pred, res.notes, on, five, nameOf),
    empty: !(profile.games > 0), // no box-score game of this team's yet
  };
}

/** What the predictor's run itself ran short of, added to its input's gaps for the team's notes and the foot (G62). Pure. */
function runGaps(pred, notes, on, five, nameOf) {
  const conf = pred.confirmed_five ?? null;
  return {
    ...(pred.gaps ?? {}),
    pos_missing: notes.posMissing,
    five: !conf
      ? "guess"
      : conf.length === five.size && conf.every((id) => five.has(id))
        ? "confirmed"
        : "not the confirmed five",
  };
}

/** The TwoGun-far-lower flag (Adam 2:00 PM 11-17): a warning on his row, both figures shown, ours stands. */
const flagOf = (m, v) =>
  isNum(m.tg) && isNum(v) && m.tg < v * (1 - FAR_BELOW) && v - m.tg >= FAR_BELOW_MIN
    ? {
        kind: "twogun_far_below",
        twogun: m.tg,
        own: r1(v),
        text: `TwoGun far lower: TwoGun has ${m.tg}, ours ${r1(v)}`,
      }
    : null;

/** A man the predictor has no game of for this team: the flag on his row, or null. */
function gamesFlag(m, v, P) {
  const away = P.carried.get(m.id) ?? null,
    flag = { kind: "no_role_games", twogun: m.tg ?? null, own: r1(v) };
  if (away)
    return {
      ...flag,
      other_team: away.team,
      text: `No games for this team this season: the predictor's ${r1(v)} is from his ${away.games ?? ""}${away.games ? " " : ""}games for ${away.team}; check him`,
    };
  return P.known.has(m.id)
    ? null
    : { ...flag, text: `No games for this team this season: the predictor's ${r1(v)} stands; check him` };
}

/**
 * A team the predictor cannot run for: each man's usual override, else his depth chart's usual, through the same step to 240. Nothing says where they play, so every spot is alike to them. Returns { byId: Map id -> a row
 * shaped as projectTeam's (min null for a man with neither), short }.
 */
function chartPlan(men, tiers, sets) {
  const { shares } = playsOf(null);
  const itemOf = (m) => {
    const s = sets.get(m.id),
      starter = tiers.get(m.id) === "starter",
      fixed = s.usual !== null,
      own = s.usual ?? (isNum(m.chart_usual) && m.chart_usual > 0 ? m.chart_usual : null),
      limits = [
        ["restriction", s.mr?.cap],
        ["limit", s.limit],
      ]
        .filter(([, v]) => isNum(v))
        .sort((a, b) => a[1] - b[1]);
    return {
      id: m.id,
      seat: starter ? "five" : "rotation",
      usual: starter,
      plays: shares,
      at: claimsAt(shares),
      normal: own,
      upper: own,
      limit: limits[0]?.[1] ?? null,
      by: limits[0]?.[0] ?? null,
      held: false,
      fixed,
      top: tiers.get(m.id) === "bench_plus",
    };
  };
  const items = new Map(men.map((m) => [m.id, itemOf(m)])),
    known = [...items.values()].filter((x) => x.normal !== null),
    order = byImportance(
      known.map((x) => x.id),
      {
        seatOf: (id) => items.get(id).seat,
        plus: (id) => tiers.get(id) === "bench_plus",
        worth: (id) => items.get(id).normal,
      },
    ),
    S = settle(order.map((id) => items.get(id)));
  const rowFor = (x) => {
    const cap = Math.min(GAME_MAX, x.limit ?? GAME_MAX);
    if (x.normal === null) return { cap, part: 0, own: null, min: null, computed: null };
    const min = S.min.get(x.id),
      claim = S.claim.get(x.id),
      f = { v: x.normal, of: "all", n: 0, left: "" },
      moves = movesOf({
        min,
        f,
        man: null,
        seat: x.seat,
        spot: null,
        plays: { shares, from: "none" },
        at: x.at,
        hold: null,
        limit: x.limit === null ? null : { kind: x.by, v: x.limit },
        fixed: x.fixed ? x.normal : null,
        claim,
        open: S.open,
        upper: x.normal,
        asked: S.asked,
      });
    moves[0].words = x.fixed
      ? `your standing usual override, ${r1(x.normal)}`
      : `no box-score games for the predictor: his depth chart's usual ${r1(x.normal)}`;
    return {
      cap,
      part: 0,
      own: x.normal,
      min,
      computed: claim,
      normal: x.normal,
      upper: x.normal,
      moves,
      why: movesLine(moves, min),
    };
  };
  return { byId: new Map([...items].map(([id, x]) => [id, rowFor(x)])), short: S.short };
}

/** His why line: where his figure comes from, its sum, and the minutes it comes to. */
function whyLine(m, r, source, P) {
  const away = P.carried?.get(m.id);
  if (source === "none")
    return `${P.missing ? `The predictor could not run (${P.missing})` : "No box-score games for the predictor"}: his minutes are missing`;
  if (source === "chart") return `${r.why[0].toUpperCase()}${r.why.slice(1)}; = ${r1(r.min)}`;
  const games = away
    ? ` from his games for ${away.team} this season, none here yet`
    : P.known?.has(m.id) || !P.known
      ? ""
      : " with no box-score games of his for this team";
  return [
    source === "override" ? `${r.why[0].toUpperCase()}${r.why.slice(1)}` : `Predicted ${r1(r.min)}${games} (${r.why})`, // his own figure is never called a prediction
    `= ${r1(r.min)}`,
  ].join("; ");
}

/** One man's entry: { tier, auto (his minutes), main_minutes (the main model's alone, before the blend and before any drag), blend ({ main, second, held }, or null), computed (what he claims before the open minutes), ceiling, computed_ceiling, normal, upper, moves, spot, fill_in, held (projectTeam's), why, source, flag, restriction, used, skipped, minutes_gate, models, label, ... }. */
function entryOf(m, tier, s, r, P) {
  const ran = !P.missing && !P.empty,
    source = !isNum(r?.min) ? "none" : s.usual !== null ? "override" : ran ? "predictor" : "chart",
    auto = source === "none" ? null : r.min,
    main = source === "none" ? null : (r.main ?? auto),
    none = {
      kind: m.lid ? "no_figure" : "not_matched",
      twogun: m.tg ?? null,
      own: null,
      text: `No figure of ours: ${P.missing ? `the predictor could not run (${P.missing})` : "no box-score games for the predictor"}`,
    },
    chart = {
      kind: "no_games_chart",
      twogun: m.tg ?? null,
      own: auto === null ? null : r1(r.own),
      text: `No games for the predictor: his depth chart's usual ${r1(r?.own ?? 0)} is used`,
    },
    cut = s.mr && isNum(r?.own) && r.own > s.mr.cap ? r1(r.own - s.mr.cap) : 0;
  return {
    tier,
    auto,
    main_minutes: main,
    blend: r?.blend ?? null,
    computed: source === "override" ? r.own : (r?.computed ?? null),
    ceiling: r?.cap ?? null,
    computed_ceiling: r?.cap ?? null,
    normal: r?.normal ?? null,
    upper: r?.upper ?? null,
    moves: r?.moves ?? [],
    spot: r?.spot ?? null,
    minutes_at: r?.minutes_at ?? null,
    fill_in: r?.fill_in === true,
    held: r?.held ?? null,
    figure: r?.figure ?? null,
    why: whyLine(m, r, source, P),
    source,
    basis: source,
    flag:
      (source === "none" ? none : source === "chart" ? chart : source === "predictor" ? gamesFlag(m, auto, P) : null) ??
      flagOf(m, auto),
    restriction: s.mr ? { ...s.mr, cut, words: s.mr.words ?? `Minutes restriction (${s.mr.cap})` } : null,
    used: s.used,
    skipped: s.skipped,
    minutes_gate: s.gate,
    models: { predictor: ran && P.known.has(m.id) ? (source === "override" ? r.plain : main) : null },
    blend_used: null,
    label: {
      kind: source,
      value: source === "none" ? null : r1(r.computed),
      out: r?.part ?? 0,
      fit: source === "none" ? 0 : r1(r.min - r.computed),
      ...(isNum(s.limit) ? { limit: s.limit } : {}),
    },
  };
}

/** The men the main model gives minutes whom the second one has no figure for, so theirs are the main model's alone: [{ name, why }]. For a team the second model is used on. Pure. */
function mainAlone(men, byId, second) {
  const lacks = secondLacks(second);
  return men
    .filter((m) => byId.get(m.id).blend?.second === null)
    .map((m) => ({ name: m.name, why: noGamesWhy(lacks.get(m.id)) }));
}

/**
 * The plan: { byId: Map id -> entryOf's, notes, total (null when a man has no figure), pot: { gap, given }, blend (the foot's summary: { members, lacking: { predictor: [names], second: mainAlone's }, predictor_missing, predictor_gaps, second_used, second_missing }) }. men: the Console's plan
 * men ([{ id, key, name, tg, mr, ov, chart_usual, lid, tier_force }]); rowsOf(id) -> [{ min, started, date }]; five: Set of ids; pred: the predictor's team input; second: the second model's (runPredictor); marks: { id: role }. A typed
 * number goes on after the plan (minutes-rules.js hisNumber); typed: the ids of the men with one, whom no drag on the chart moves, nor a man with a standing minutes override in force. Pure.
 */
export function minutesPlan({
  men,
  rowsOf,
  five,
  pred,
  second = null,
  marks = {},
  typed = [],
  nameOf: nameOf0 = null,
}) {
  const names = new Map(men.map((m) => [m.id, m.name])),
    nameOf = (k) => names.get(k) ?? nameOf0?.(k) ?? String(k).replace(/^out:/, ""),
    tiers = new Map(men.map((m) => [m.id, tierOf(m, five.has(m.id), rowsOf(m.id))])),
    sets = new Map(men.map((m) => [m.id, setOn(m, tiers.get(m.id))]));
  const P = runPredictor(pred, {
    ...{ five, marks, second, nameOf },
    playing: men.map((m) => m.id),
    set: new Map([...sets].map(([id, s]) => [id, { usual: s.usual, cap: s.limit, restriction: s.mr?.cap ?? null }])),
    his: hisFigures(men, five),
    numbered: [...typed, ...[...sets].filter(([, s]) => s.gate?.ok === true).map(([id]) => id)],
  });
  const C = P.missing || P.empty ? chartPlan(men, tiers, sets) : null,
    byRow = C ? C.byId : P.byId,
    short = C ? C.short : P.notes.short;
  const byId = new Map(men.map((m) => [m.id, entryOf(m, tiers.get(m.id), sets.get(m.id), byRow.get(m.id), P)])),
    figs = [...byId.values()].map((e) => e.auto),
    halves = Boolean(second && !second.missing && !C); // half of each man's minutes is the second model's
  return {
    byId,
    notes: [...planNotes({ P, men, byId, short, nameOf }), ...(P.missing ? [] : gapNotes(P.gaps))],
    total: figs.every(isNum) ? figs.reduce((a, b) => a + b, 0) : null,
    split: P.missing ? [] : P.split, // each Out man's open minutes by name, for the minutes page
    pot: { gap: 0, given: 0 }, // no Out man's minutes are handed to anyone by name: they are open minutes at his spots
    blend: {
      members: [...BOARD_MEMBERS],
      lacking: {
        predictor: P.missing ? [] : men.filter((m) => !P.known.has(m.id)).map((m) => m.name),
        second: halves ? mainAlone(men, byId, second) : [],
      },
      predictor_missing: P.missing ?? null,
      predictor_gaps: P.missing ? null : P.gaps,
      second_used: halves,
      second_missing: second?.missing ?? null, // why that model could not be used at all; null with no word of it (inputs saved before there was one)
    },
  };
}
