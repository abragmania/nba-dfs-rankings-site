// One team's minutes plan (Adam 1:49 PM 12-03 and 10:42-10:55 AM 12-04): each man's figure is the minutes predictor's (predictor-core.js, run here on tonight's five and Outs with the board's
// rule 3 as its Out split), then minutes-rules.js's fit to 240 and the 36 cap. Replaces the tier engine (tiers.js and its floors, holds and guards) and the minutes blend (minutes-blend.js), 12-04.
// The board's engine (server/minutes/one-plan.js) and the Console (console-tier.js tierScenario, in the browser) both run this one function, so a man's minutes are the same on both.
// A man the predictor has no box-score games for keeps the predictor's own figure (in the five, a starter's level: predictor-core.js fewGames), named and flagged; never the depth chart's usual
// (Adam 2:42-2:43 PM 12-04) and never TwoGun's (Adam 1:36 PM 12-01; never a stand-in, R1). Only when the predictor could not run for the team does each man take his chart's usual; with no
// figure at all his minutes are missing, named.
// Every rule that moved a man is named on his why line with how much (G62). Pure; tests/minutes_rules.test.mjs.
import { predictTeamMinutes, profileFromJson, chartFromJson } from "./predictor-core.js";
import { columnSplit, fitTeam, capOf, belowIn, MINUTES_CAP, TEAM_MINUTES } from "./minutes-rules.js";
import { benchPlusBy } from "./bench-plus-rule.js";
import { roleMean, placeOf } from "./predictor-few.js"; // a man's mean in a role and the five's spots' input, one copy each
import { gapNotes, BOARD_MEMBERS } from "./predictor-foot.js";
import { closeOf, personalCap } from "./close-minutes.js"; // close-game minutes (Adam 2:11-2:30 PM 12-10): the input rides on the predictor's (pred.close) only when its setting is on
import { rampOf } from "./return-ramp.js"; // the return ramp (Adam 10:00 PM 12-10): the input rides on the predictor's (pred.ramp) only when its setting is on
import { starterOf } from "./starter-figure.js"; // the starter figure (question M-15, Adam 7:50 PM 12-10): the input rides on the predictor's (pred.starter) only when its setting is on
import { absenceOf } from "./absence-rules.js"; // what an absence does to the teammates: the input rides on the predictor's (pred.absence) only when its setting is on
import { normalOf, levelAfter, holdBench } from "./normal-minutes.js"; // a new starter's minutes and the bench ceiling (Adam 9:14 AM 12-17): the input rides on the predictor's (pred.normal) only when one of them is on
import { idleOf } from "./idle-bench.js"; // the men who do not really get in: the input rides on the predictor's (pred.idle) only when its setting is on
import { outPartWords, planNotes } from "./minutes-plan-notes.js";
export { outPartWords, outKeys } from "./minutes-plan-notes.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
export const r1 = (v) => Math.round(v * 10) / 10;
export const signed = (v) => `${v > 0 ? "+" : "−"}${r1(Math.abs(v))}`;
export const ROLE_OF_TIER = { starter: "starter", bench_plus: "B+", bench: "bench" };
// Rule 3's switch (Adam rules which ships, 12-04): "column" sends an Out man's minutes down his position chart column (minutes-rules.js columnSplit); "predictor" keeps the predictor's own split
// by this coach's history (learned absorption with its position prior), the column left to break nothing. The input may carry its own (predictor-inputs.js out_split, NBADFS_OUT_SPLIT for a replay).
export const OUT_SPLIT = "predictor"; // Adam 11:26 AM 12-04 ("ok"): the predictor's own split ships; "column" kept for the replay
export const FAR_BELOW = 0.4,
  FAR_BELOW_MIN = 8; // the TwoGun-far-lower flag (Adam 2:00 PM 11-17): a warning, never a limit

export const RECENT_GAMES = 10; // the Console's Avg Min (Last 10) column
/** A man's recent games: his own games dated on or after `since` (the date of the team's RECENT_GAMES-th last game; null: none): { n, total, avg (when he played) }. Pure. */
export function recentOf(rows, since) {
  const mine = since ? rows.filter((r) => r.date >= since) : [],
    total = mine.reduce((s, r) => s + r.min, 0);
  return { n: mine.length, total, avg: mine.length ? total / mine.length : null };
}

/** A man's mean over his starts this season (rows: [{ min, started, date, margin, missed_next }]), as his starter figure has it (predictor-few.js roleMean), or null. */
export const starterMean = (rows) =>
  roleMean(
    (rows ?? [])
      .filter((r) => r.started === true)
      .sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? ""))),
  );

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

/** The men with minutes of Adam's own in force: typed (ids whose typed number stands), or a standing override (minutes, usual or cap) that applies in tonight's role. A Set of ids. Pure. */
export function hisMinutes(men, five, typed = new Set()) {
  const inForce = (m, f) => isNum(m.ov?.[f]) && ovGate(m.ov[f], m.ov.meta?.[f], five.has(m.id) ? "starter" : "bench").ok;
  return new Set(men.filter((m) => typed.has(m.id) || ["minutes", "usual", "cap"].some((f) => inForce(m, f))).map((m) => m.id));
}

/** His role word: starter (in the five), bench_plus (his Bench+ mark, else the Bench+ rule of Adam 10:25 AM 11-18 with no Bench mark), else bench. */
export function tierOf(m, inFive, rows) {
  if (inFive) return "starter";
  if (m.tier_force === "bench_plus") return "bench_plus";
  if (m.tier_force === "bench") return "bench";
  return benchPlusBy(rows).ok ? "bench_plus" : "bench";
}

/**
 * The predictor run for the team with rule 3 as its Out split: { byId: Map id -> minutes, why: Map id -> words, known: Set ids it has games for, split: [{ out (name), col: Map id -> minutes,
 * wide: Map id -> minutes, pos, total }], unplaced: [names of Out men with no column] } or { missing }. pred: predictor-inputs.js's team input; playing: [{ id, key }]; five: ids; places: Map chart
 * key -> { pos, idx } (depth-cols.js healthyPlaces), null with no chart; outKeyOf(predictor key) -> the Out man's chart key or null; seats: Map id -> where he stands in tonight's five (console-tier.js
 * seatsOf), null with no chart; marks: { id: role }; his: Set of the ids with minutes of Adam's own in force (hisMinutes), read by the idle-bench rule alone. Pure.
 */
export function runPredictor(pred, { playing, five, places, outKeyOf, seats = null, marks = {}, his = new Set(), nameOf }) {
  if (!pred || pred.missing) return { missing: pred?.missing ?? "no predictor input was made" };
  const profile = profileFromJson(pred.profile),
    on = new Set(playing.map((x) => x.id));
  const out = new Set([
    ...pred.men.filter((m) => !String(m.key).startsWith("out:") && !on.has(m.key)).map((m) => m.key),
    ...(pred.off_out ?? []),
  ]);
  const split = [],
    unplaced = [],
    mode = pred.out_split === "predictor" || pred.out_split === "column" ? pred.out_split : OUT_SPLIT;
  const outSplit = (u, healthy, share, nowOf) => {
    const give = share.reduce((s, x) => s + x, 0);
    if (mode === "predictor") {
      // the coach's own split, as the predictor learned it, recorded for the notes and his teammates' rows; nothing moved
      split.push({
        key: u,
        out: nameOf(u),
        pos: null,
        total: give,
        coach: new Map(healthy.map((k, i) => [k, share[i]]).filter(([, v]) => v >= 0.05)),
        col: new Map(),
        wide: 0,
      });
      return share;
    }
    const below = places ? belowIn(places, outKeyOf(u), playing) : null,
      w = new Map(healthy.map((k, i) => [k, share[i]]));
    if (!below) unplaced.push(nameOf(u));
    const r = columnSplit({
      give,
      below: (below ?? []).filter((k) => w.has(k)),
      all: healthy,
      weight: (k) => w.get(k),
      now: nowOf,
      cap: MINUTES_CAP,
    });
    const colIds = new Set(below ?? []);
    split.push({
      key: u,
      out: nameOf(u),
      pos: places?.get(outKeyOf(u))?.pos ?? null,
      total: give,
      col: new Map([...r.add].filter(([k]) => colIds.has(k))),
      wide: r.wide,
    });
    return healthy.map((k) => r.add.get(k) ?? 0);
  };
  const force = new Map(
    Object.entries(marks)
      .filter(([, r]) => r === "bench_plus" || r === "bench")
      .map(([id, r]) => [id, r === "bench_plus" ? "bp" : "b"]),
  );
  const closeRead = closeOf(pred.close ?? null); // null with the setting off (no pred.close): the flat 36, as before
  const starterRead = starterOf(pred.starter ?? null); // null with the setting off (no pred.starter): the plain mean of all his starts and the fit, as before
  const rampRead = rampOf(pred.ramp ?? null); // null with the setting off (no pred.ramp): no return ramp, as before
  const normalRead = normalOf(pred.normal ?? null); // null with both settings off (no pred.normal), as before
  const res = predictTeamMinutes(profile, {
    men: pred.men.map((m) => ({ key: m.key, id: m.id })),
    five: [...five],
    out,
    pos: new Map(pred.pos ?? []),
    chart: chartFromJson(pred.chart ?? null),
    outSplit,
    forceRole: force,
    close: closeRead,
    starter: starterRead,
    ramp: rampRead,
    absence: absenceOf(pred.absence ?? null), // null with its setting off (no pred.absence), as before
    normal: normalRead,
    idle: idleOf(pred.idle ?? null, new Set(pred.men.filter((m) => his.has(m.key)).map((m) => m.id))), // null with its setting off (no pred.idle), as before
    // the five's spots (predictor-few.js spotsOf; Adam 10:19 AM 12-15): the Console's own seats; with no chart, every position each man plays and the men Adam placed himself
    place: seats ? { seats: new Map(pred.men.filter((m) => seats.has(m.key)).map((m) => [m.id, seats.get(m.key)])) } : placeOf(pred.place),
    listed: new Set(pred.listed_tonight ?? []), // on tonight's injury report; an input made before 12-15 carries none
    order: pred.order ?? null, // the depth chart's order, for the next men into a short rotation; an input made before 12-15 carries none (by rank then)
  });
  afterFiveCut(split, res.notes.outShares, res.notes.outFive, res.notes.seenHeld);
  const close = closeRead
    ? {
        read: closeRead,
        input: pred.close,
        idOf: new Map(pred.men.map((m) => [m.key, m.id])),
        full: res.notes.close?.full ?? true,
        pulled: (res.notes.close?.pulled ?? []).filter((k) => on.has(k)),
      }
    : null;
  const byId = new Map(),
    why = new Map(),
    known = new Set(),
    carried = new Map();
  for (const m of pred.men)
    if (on.has(m.key)) {
      byId.set(m.key, res.byKey.get(m.key).minutes);
      why.set(m.key, res.byKey.get(m.key).why);
      const pm = profile.byId.get(m.id);
      if (pm) known.add(m.key);
      if (pm?.carried) carried.set(m.key, { team: pm.carried, games: pm.games ?? null }); // R25 (Adam 1:17 PM 12-05): his figure is from his games for another team this season, flagged (startOf)
    }
  const starter = starterRead
    ? {
        parts: [...starterRead.parts],
        ...res.notes.starter,
        moved: (res.notes.starter?.moved ?? []).filter((k) => on.has(k)),
      }
    : null; // the starter figure, only when on (M-15)
  const ramp = rampRead ? new Map([...(res.notes.ramp ?? [])].filter(([k]) => on.has(k))) : null; // the return ramp, only when on: key -> { missed, k, share, from, to }
  return {
    byId,
    why,
    known,
    carried,
    split,
    unplaced,
    empty: !(profile.games > 0),
    gaps: runGaps(pred, res.notes, on, five, nameOf),
    close,
    starter,
    ramp,
    normal: normalRead ? { ...res.notes.normal, ...(normalRead.bench ? { men: new Map(pred.men.map((m) => [m.key, normalRead.men.get(m.id)])) } : {}) } : null,
    zeroOuts: res.notes.zeroOuts ?? [],
    rested: (res.notes.rested ?? []).filter((k) => on.has(k)),
    restedNoReport: pred.idle?.no_report === true, // the idle-bench rule on, and tonight's injury report not read for this team: nobody held out, said in the notes
    starterMeans: res.notes.starterMeans,
  }; // empty: no box-score game of this team's yet
}

/** Rule 3's recorded split (the why lines and the team's notes) set to what each man is given after the five's cut (Adam 12:18 PM 12-07, his yes to question Q76; Adam 8:58 AM 12-09, issue M-5:
 *  the five keep none; predictor-core.js starterOutShare), so the figures shown are the ones used; each Out man's total is unchanged. five: Map key -> the part of a man's figure that is the five's given up minutes (0.05 and up),
 *  never credited to the coach or the column (code review 12-07). The column switch: its column men take theirs the same way; the bench rotation men outside the column who took the five's
 *  part are named (fiveTo), and the team-wide part is what is left, so the note's figures add to the Out man's total. covered: the part of his minutes the men playing already have by their own
 *  figures, handed to nobody (predictor-alloc.js gapShare). */
// M-16 (Adam 4:29 PM 12-14; code review 12-14): held, the Out man's minutes held back from men whose figures already hold his absence (seenHeld, by Out key), is its own part of the note, never
// counted as spread team-wide; seen: those men's keys, so the column note never says nobody healthy is in his column when its men were seen.
function afterFiveCut(split, shares, fives, seenHeld = null) {
  const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
  for (const sp of split) {
    const got = shares?.get(sp.key),
      fv = fives?.get(sp.key) ?? new Map();
    if (!got) continue;
    sp.seen = new Set((seenHeld?.get(sp.key) ?? new Map()).keys());
    sp.held = sum(seenHeld?.get(sp.key) ?? new Map());
    sp.covered = Math.max(0, sp.total - sp.held - sum(got));
    sp.five = new Map([...fv].filter(([, v]) => v >= 0.05));
    if (sp.coach) {
      sp.coach = new Map([...got].filter(([, v]) => v >= 0.05));
      continue;
    }
    sp.col = new Map([...sp.col.keys()].map((k) => [k, got.get(k) ?? 0]));
    sp.fiveTo = new Map([...sp.five].filter(([k]) => !sp.col.has(k)));
    sp.wide = Math.max(0, sp.total - sp.held - sp.covered - sum(sp.col) - sum(sp.fiveTo));
  }
}

/** What the predictor's run itself ran short of, added to its input's gaps for the team's notes and the foot (G62; carried by the blend until 12-04): positions missing, caps raised, whether it ran on
 *  the lineup pages' confirmed five, the men the depth chart lowered and the men the role input moved, by name. Pure. */
function runGaps(pred, notes, on, five, nameOf) {
  const conf = pred.confirmed_five ?? null,
    mine = (keys) => (keys ?? []).filter((k) => on.has(k)).map(nameOf);
  return {
    ...(pred.gaps ?? {}),
    pos_missing: notes?.posMissing ?? 0,
    cap_raised: notes?.capUsed ?? null,
    five: !conf
      ? "guess"
      : conf.length === five.size && conf.every((id) => five.has(id))
        ? "confirmed"
        : "not the confirmed five",
    chart_moved: mine(notes?.chartMoved),
    ...(notes?.roleMoved?.length ? { role_moved: mine(notes.roleMoved) } : {}),
    ...(notes?.unrotated?.length ? { unrotated: notes.unrotated.map(nameOf) } : {}), // R22's degrade (G62)
    ...(notes?.fiveKeptOut ? { five_kept: true } : {}),
  }; // Q76's edge: no bench man could take the five's cut of the Out minutes, so the five kept them (G62)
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

/** Each man's figure before rule 4 and its words: { v, source ("predictor" | "override" | "chart" (the predictor could not run) | "none"), words, flag, used, skipped, gate, limit }. */
function startOf(m, tier, P) {
  const role = tier === "starter" ? "starter" : "bench",
    used = [],
    skipped = [];
  const gate = (f) => {
    const v = m.ov?.[f];
    if (!isNum(v)) return null;
    const g = ovGate(v, m.ov.meta?.[f], role);
    if (g.ok) {
      used.push(f);
      return v;
    }
    skipped.push({ field: f, text: g.text });
    return null;
  };
  const usual = gate("usual"),
    limit = gate("cap"),
    mg = isNum(m.ov?.minutes) ? ovGate(m.ov.minutes, m.ov.meta?.minutes, role) : null;
  const known = !P.missing && P.known.has(m.id),
    pv = !P.missing ? P.byId.get(m.id) : null;
  if (isNum(usual))
    return {
      v: usual,
      source: "override",
      words: `your standing usual override, ${r1(usual)}`,
      used,
      skipped,
      limit,
      gate: mg,
    };
  // a man new to his team (traded or signed): the predictor's figure from his games this season for his old team (predictor-carry.js carryTraded; R25, Adam 1:17 PM 12-05), the flag a note of it
  const away = known && isNum(pv) ? (P.carried?.get(m.id) ?? null) : null;
  if (away)
    return {
      v: pv,
      source: "predictor",
      words: `predicted ${r1(pv)} from his games for ${away.team} this season, none here yet (${P.why.get(m.id)})`,
      used,
      skipped,
      limit,
      gate: mg,
      flag: {
        kind: "no_role_games",
        twogun: m.tg ?? null,
        own: r1(pv),
        other_team: away.team,
        text: `No games for this team this season: the predictor's ${r1(pv)} is from his ${away.games ?? ""}${away.games ? " " : ""}games for ${away.team}; check him`,
      },
    };
  if (known && isNum(pv))
    return {
      v: pv,
      source: "predictor",
      words: `predicted ${r1(pv)} (${P.why.get(m.id)})`,
      used,
      skipped,
      limit,
      gate: mg,
    };
  // the depth chart's usual minutes are never a stand-in for the predictor's figure (Adam 2:42-2:43 PM 12-04: not one of the five rules, R20-R24; the back-test, 30 nights, board 4.639 to 4.429
  // without it); only when the predictor could not run for the team, or has no game of the team's yet, does a man take his chart's usual, so the team is not left blank (G62: degrade before refusing)
  if ((P.missing || P.empty) && isNum(m.chart_usual) && m.chart_usual > 0)
    return {
      v: m.chart_usual,
      source: "chart",
      words: `no box-score games for the predictor: his depth chart's usual ${r1(m.chart_usual)}`,
      used,
      skipped,
      limit,
      gate: mg,
      flag: {
        kind: "no_games_chart",
        twogun: m.tg ?? null,
        own: r1(m.chart_usual),
        text: `No games for the predictor: his depth chart's usual ${r1(m.chart_usual)} is used`,
      },
    };
  if (isNum(pv))
    return {
      v: pv,
      source: "predictor",
      words: `predicted ${r1(pv)} with no box-score games of his for this team (${P.why.get(m.id)})`,
      used,
      skipped,
      limit,
      gate: mg,
      flag: {
        kind: "no_role_games",
        twogun: m.tg ?? null,
        own: r1(pv),
        text: `No games for this team this season: the predictor's ${r1(pv)} stands; check him`,
      },
    };
  const why = P.missing ? `the predictor could not run (${P.missing})` : "no box-score games for the predictor";
  return {
    v: null,
    source: "none",
    words: `${why}: his minutes are missing`,
    used,
    skipped,
    limit,
    gate: mg,
    flag: {
      kind: m.lid ? "no_figure" : "not_matched",
      twogun: m.tg ?? null,
      own: null,
      text: `No figure of ours: ${why}`,
    },
  };
}

/**
 * The board's fit with the bench rule on it (normal-minutes.js holdBench), for what a restriction, a cap override or a ramp sent back to the bench. normal: runPredictor's, with `men` only when the
 * rule is on. A man on Adam's own usual override is never held: that figure is his. Pure.
 */
function benchUnder(F, normal, starts, capOf) {
  if (!normal?.men) return F;
  const ids = (want) => [...starts.values()].filter((x) => (x.tier === "starter") === want && isNum(x.s.v)).map((x) => x.m.id),
    h = holdBench(F.fit, {
      five: ids(true),
      bench: ids(false),
      deep: new Set((normal.deep ?? []).map(([id]) => id)),
      levelOf: (id) => (starts.get(id).s.source === "override" ? { usual: F.fit.get(id), most: Infinity } : levelAfter(normal.men.get(id), starts.get(id).s.v)),
      capOf: (id) => capOf(starts.get(id)),
    });
  return h ? { ...F, fit: h.min } : F;
}

/**
 * The plan: { byId: Map id -> entry, notes, total (null when a man has no figure), pot: { gap, given }, blend (the foot's summary: { members, lacking, predictor_missing }), order }. men: the
 * Console's plan men ([{ id, key, name, tg, mr, ov, chart_usual, lid, tier_force }]); rowsOf(id) -> [{ min, started, date }]; five: Set ids; pred: the predictor's team input; places, outKeyOf:
 * runPredictor's; seats: its too; marks: { id: role }; typed: Set of the ids whose typed number stands, whom the idle-bench rule leaves alone (the number itself goes on after the plan). Each entry: { tier, auto, computed (his figure before rule 4), ceiling, computed_ceiling, raised_ceiling, why, label, flag, restriction, used, skipped, minutes_gate, models,
 * source }. Pure.
 */
export function minutesPlan({
  men,
  rowsOf,
  five,
  pred,
  places = null,
  outKeyOf = () => null,
  seats = null,
  marks = {},
  typed = new Set(),
  nameOf: nameOf0 = null,
}) {
  const names = new Map(men.map((m) => [m.id, m.name])),
    nameOf = (k) => names.get(k) ?? nameOf0?.(k) ?? String(k).replace(/^out:/, "");
  const P = runPredictor(pred, {
    playing: men.map((m) => ({ id: m.id, key: m.key })),
    five,
    places,
    outKeyOf,
    seats,
    marks,
    his: hisMinutes(men, five, typed),
    nameOf,
  });
  const rows = new Map(men.map((m) => [m.id, rowsOf(m.id)])),
    notes = [],
    starts = new Map();
  for (const m of men) {
    const tier = tierOf(m, five.has(m.id), rows.get(m.id)),
      s = startOf(m, tier, P);
    const mr = m.mr && isNum(m.mr.cap) ? m.mr : null;
    const personal = tier === "starter" && P.close ? personalCap(P.close.read.e.get(P.close.idOf.get(m.id))) : null; // close-game minutes on: a starter's own ceiling in place of the 36
    const capIn = {
      // his own starter mean as the predictor's figure counts it (startsHeld, R25), none with no start; the plain mean only when the predictor could not run
      starterMean: tier !== "starter" ? null : P.missing ? starterMean(rows.get(m.id)) : (P.starterMeans.get(m.id) ?? null),
      restriction: mr?.cap,
      limit: s.limit,
      personal,
    };
    starts.set(m.id, { m, tier, s, mr, cap: capOf(capIn), capRaised: capOf({ ...capIn, raised: true }), personal });
  }
  const hardOf = (x) => Math.min(isNum(x.mr?.cap) ? x.mr.cap : Infinity, isNum(x.s.limit) ? x.s.limit : Infinity); // a restriction or his cap override: never raised to 48 (R23)
  // the return ramp (return-ramp.js): a man on it is held at his ramp figure in this fit too, never raised past it; a lower restriction or cap override keeps the lower figure (Adam 10:00 PM 12-10)
  const rampHold = (x) =>
    x.s.source === "predictor" && isNum(P.ramp?.get(x.m.id)?.to) ? P.ramp.get(x.m.id).to : Infinity;
  const hardAll = (x) => Math.min(hardOf(x), rampHold(x));
  const F = benchUnder(
    fitTeam(
      [...starts.values()].map((x) => ({
        id: x.m.id,
        v: x.s.v,
        cap: Math.min(x.cap, rampHold(x)),
        starter: x.tier === "starter",
        ...(Number.isFinite(hardAll(x)) ? { hard: hardAll(x) } : {}),
      })),
      TEAM_MINUTES,
    ),
    P.normal,
    starts,
    (x) => Math.min(x.cap, rampHold(x)),
  );
  const colOf = new Map();
  const addCol = (id, x) => colOf.set(id, [...(colOf.get(id) ?? []), x]);
  for (const sp of P.split ?? []) {
    for (const [id, v] of sp.coach ?? sp.col)
      addCol(id, { from: sp.out, pos: sp.pos, v, coach: Boolean(sp.coach), five: sp.five?.get(id) ?? 0 });
    for (const [id, v] of sp.fiveTo ?? []) addCol(id, { from: sp.out, v, five: v }); // the column switch: a bench rotation man outside the column who took the five's part (Q76)
  }
  const byId = new Map();
  for (const { m, tier, s, mr, cap, capRaised } of starts.values()) {
    const auto = isNum(s.v) ? F.fit.get(m.id) : null,
      fit = isNum(auto) ? auto - s.v : 0,
      col = (colOf.get(m.id) ?? []).filter((x) => x.v >= 0.05);
    const why = [s.words[0].toUpperCase() + s.words.slice(1)];
    if (col.length)
      why.push(
        `of it ${col.map((x) => outPartWords(x, five.has(m.id) && !P.gaps?.five_kept)).join(", ")} before the predictor's own fit (rule 3)`,
      );
    if (isNum(auto) && Math.abs(fit) >= 0.05)
      why.push(
        `${signed(fit)} in the fit to 240 (rule 4)${auto >= cap - 1e-6 ? `, held at ${mr && cap === mr.cap ? `his minutes restriction (${r1(cap)})` : isNum(s.limit) && cap === s.limit ? `your cap override (${r1(cap)})` : `the ${r1(cap)} cap`}` : ""}`,
      );
    if (isNum(auto)) why.push(`= ${r1(auto)}`);
    const restriction = mr
      ? {
          ...mr,
          cut: isNum(s.v) && s.v > mr.cap ? r1(s.v - mr.cap) : 0,
          words: mr.words ?? `Minutes restriction (${mr.cap})`,
        }
      : null;
    // raised_ceiling: when the team's caps rose to 48 (planNotes says so), the cap the fit held him to instead (fitTeam's own: 48 or his own higher, never past a restriction or his cap override), for
    // the board's self-check (board-check.js minutes_ceiling); null when they did not rise
    const raised = F.raised ? capRaised : null;
    byId.set(m.id, {
      tier,
      auto,
      computed: s.v,
      ceiling: cap,
      computed_ceiling: cap,
      raised_ceiling: raised,
      why: why.join("; "),
      source: s.source,
      flag: s.flag ?? flagOf(m, auto),
      restriction,
      used: s.used,
      skipped: s.skipped,
      minutes_gate: s.gate,
      models: { predictor: !P.missing && P.known.has(m.id) ? P.byId.get(m.id) : null },
      blend_used: null,
      basis: s.source,
      label: {
        kind:
          s.source === "predictor"
            ? "predictor"
            : s.source === "override"
              ? "override"
              : s.source === "chart"
                ? "chart"
                : "none",
        value: isNum(s.v) ? r1(s.v) : null,
        out: col.reduce((a, x) => a + x.v, 0),
        fit: r1(fit),
        ...(isNum(s.limit) ? { limit: s.limit } : {}),
      },
    });
  }
  notes.push(...planNotes(P, F, starts, nameOf), ...(P.missing ? [] : gapNotes(P.gaps)));
  const total = F.none.length ? null : [...F.fit.values()].reduce((a, b) => a + b, 0);
  return {
    byId,
    notes,
    total,
    pot: { gap: 0, given: (P.split ?? []).reduce((a, x) => a + x.total - (x.covered ?? 0), 0) },
    blend: {
      members: [...BOARD_MEMBERS],
      lacking: { predictor: P.missing ? [] : men.filter((m) => !P.known.has(m.id)).map((m) => m.name) },
      predictor_missing: P.missing ?? null,
      predictor_gaps: P.missing ? null : P.gaps,
    },
  }; // the foot's summary (predictor-foot.js blendSummary); lacking: the men with no box-score games for the predictor (an override man with games is not one, fixed 12-04)
}
