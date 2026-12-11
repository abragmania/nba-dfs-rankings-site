// One team's minutes plan (Adam 1:49 PM 12-03 and 10:42-10:55 AM 12-04): each man's figure is the minutes predictor's (predictor-core.js, run here on tonight's five and Outs with the board's
// rule 3 as its Out split), then minutes-rules.js's fit to 240 and the 36 cap. Replaces the tier engine (tiers.js and its floors, holds and guards) and the minutes blend (minutes-blend.js), 12-04.
// The board's engine (server/minutes/one-plan.js) and the Console (console-tier.js tierScenario, in the browser) both run this one function, so a man's minutes are the same on both.
// A man the predictor has no box-score games for keeps the predictor's own figure (in the five, a starter's level: predictor-core.js fewGames), named and flagged; never the depth chart's usual
// (Adam 2:42-2:43 PM 12-04) and never TwoGun's (Adam 1:36 PM 12-01; never a stand-in, R1). Only when the predictor could not run for the team does each man take his chart's usual; with no
// figure at all his minutes are missing, named.
// Every rule that moved a man is named on his why line with how much (G62). Pure; tests/minutes_rules.test.mjs.
import { predictTeamMinutes, profileFromJson, chartFromJson, isUsualStarter, STARTER_OUT_SHARE } from "./predictor-core.js";
import { columnSplit, fitTeam, capOf, belowIn, MINUTES_CAP, TEAM_MINUTES, GAME_MAX } from "./minutes-rules.js";
import { benchPlusBy } from "./bench-plus-rule.js";
import { gapNotes, BOARD_MEMBERS } from "./predictor-foot.js";
import { closeOf, personalCap } from "./close-minutes.js"; // close-game minutes (Adam 2:11-2:30 PM 12-10): the input rides on the predictor's (pred.close) only when its setting is on
import { rampOf } from "./return-ramp.js"; // the return ramp (Adam 10:00 PM 12-10): the input rides on the predictor's (pred.ramp) only when its setting is on
import { starterOf } from "./starter-figure.js"; // the starter figure (question M-15, Adam 7:50 PM 12-10): the input rides on the predictor's (pred.starter) only when its setting is on

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
const signed = (v) => `${v > 0 ? "+" : "−"}${r1(Math.abs(v))}`;
export const ROLE_OF_TIER = { starter: "starter", bench_plus: "B+", bench: "bench" };
// Rule 3's switch (Adam rules which ships, 12-04): "column" sends an Out man's minutes down his position chart column (minutes-rules.js columnSplit); "predictor" keeps the predictor's own split
// by this coach's history (learned absorption with its position prior), the column left to break nothing. The input may carry its own (predictor-inputs.js out_split, NBADFS_OUT_SPLIT for a replay).
export const OUT_SPLIT = "predictor"; // Adam 11:26 AM 12-04 ("ok"): the predictor's own split ships; "column" kept for the replay
export const FAR_BELOW = 0.4, FAR_BELOW_MIN = 8; // the TwoGun-far-lower flag (Adam 2:00 PM 11-17): a warning, never a limit

export const RECENT_GAMES = 10; // the Console's Avg Min (Last 10) column
/** A man's recent games: his own games dated on or after `since` (the date of the team's RECENT_GAMES-th last game; null: none): { n, total, avg (when he played) }. Pure. */
export function recentOf(rows, since) {
  const mine = since ? rows.filter((r) => r.date >= since) : [], total = mine.reduce((s, r) => s + r.min, 0);
  return { n: mine.length, total, avg: mine.length ? total / mine.length : null };
}

/** A man's mean over his starts this season (rows: [{ min, started }]), or null. */
export const starterMean = (rows) => { const s = (rows ?? []).filter((r) => r.started === true).map((r) => r.min); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; };

/**
 * The role a standing override applies in (Adam 11-12): its stored role, else the role he held before the set date (started at least half of his games then: starter, Adam 1:17 PM 12-05), else
 * null (any role). Pure.
 */
export function overrideRole(meta, rows) {
  if (meta?.role === "starter" || meta?.role === "bench") return meta.role;
  const before = meta?.set ? rows.filter((r) => r.date < meta.set) : [];
  return before.length ? (isUsualStarter(before.filter((r) => r.started).length, before.length) ? "starter" : "bench") : null;
}
/** Whether a standing override applies in tonight's role: { ok, for_role, text (when it does not) }. Pure. */
export function ovGate(value, meta, rows, role) {
  const forRole = overrideRole(meta, rows);
  if (!forRole || forRole === role) return { ok: true, for_role: forRole, text: null };
  return { ok: false, for_role: forRole, text: `your override of ${value} is for his ${forRole} role; tonight he ${role === "starter" ? "starts" : "is on the bench"}` };
}
/** A standing minutes override in force for his plan entry e (its role gate passed), else null. */
export const ovMinutesIn = (ov, e) => (isNum(ov) && e && e.minutes_gate?.ok !== false ? ov : null);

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
 * key -> { pos, idx } (depth-cols.js healthyPlaces), null with no chart; outKeyOf(predictor key) -> the Out man's chart key or null; marks: { id: role }. Pure.
 */
export function runPredictor(pred, { playing, five, places, outKeyOf, marks = {}, nameOf }) {
  if (!pred || pred.missing) return { missing: pred?.missing ?? "no predictor input was made" };
  const profile = profileFromJson(pred.profile), on = new Set(playing.map((x) => x.id));
  const out = new Set([...pred.men.filter((m) => !String(m.key).startsWith("out:") && !on.has(m.key)).map((m) => m.key), ...(pred.off_out ?? [])]);
  const split = [], unplaced = [], mode = pred.out_split === "predictor" || pred.out_split === "column" ? pred.out_split : OUT_SPLIT;
  const outSplit = (u, healthy, share, nowOf) => {
    const give = share.reduce((s, x) => s + x, 0);
    if (mode === "predictor") { // the coach's own split, as the predictor learned it, recorded for the notes and his teammates' rows; nothing moved
      split.push({ key: u, out: nameOf(u), pos: null, total: give, coach: new Map(healthy.map((k, i) => [k, share[i]]).filter(([, v]) => v >= 0.05)), col: new Map(), wide: 0 });
      return share;
    }
    const below = places ? belowIn(places, outKeyOf(u), playing) : null, w = new Map(healthy.map((k, i) => [k, share[i]]));
    if (!below) unplaced.push(nameOf(u));
    const r = columnSplit({ give, below: (below ?? []).filter((k) => w.has(k)), all: healthy, weight: (k) => w.get(k), now: nowOf, cap: MINUTES_CAP });
    const colIds = new Set(below ?? []);
    split.push({ key: u, out: nameOf(u), pos: places?.get(outKeyOf(u))?.pos ?? null, total: give, col: new Map([...r.add].filter(([k]) => colIds.has(k))), wide: r.wide });
    return healthy.map((k) => r.add.get(k) ?? 0);
  };
  const force = new Map(Object.entries(marks).filter(([, r]) => r === "bench_plus" || r === "bench").map(([id, r]) => [id, r === "bench_plus" ? "bp" : "b"]));
  const closeRead = closeOf(pred.close ?? null); // null with the setting off (no pred.close): the flat 36, as before
  const starterRead = starterOf(pred.starter ?? null); // null with the setting off (no pred.starter): the plain mean of all his starts and the fit, as before
  const rampRead = rampOf(pred.ramp ?? null); // null with the setting off (no pred.ramp): no return ramp, as before
  const res = predictTeamMinutes(profile, { men: pred.men.map((m) => ({ key: m.key, id: m.id })), five: [...five], out, pos: new Map(pred.pos ?? []), chart: chartFromJson(pred.chart ?? null), outSplit, forceRole: force, close: closeRead, starter: starterRead, ramp: rampRead });
  afterFiveCut(split, res.notes.outShares, res.notes.outFive);
  const close = closeRead ? { read: closeRead, input: pred.close, idOf: new Map(pred.men.map((m) => [m.key, m.id])), full: res.notes.close?.full ?? true, pulled: (res.notes.close?.pulled ?? []).filter((k) => on.has(k)) } : null;
  const byId = new Map(), why = new Map(), known = new Set(), carried = new Map();
  for (const m of pred.men) if (on.has(m.key)) {
    byId.set(m.key, res.byKey.get(m.key).minutes); why.set(m.key, res.byKey.get(m.key).why);
    const pm = profile.byId.get(m.id);
    if (pm) known.add(m.key);
    if (pm?.carried) carried.set(m.key, { team: pm.carried, games: pm.games ?? null }); // R25 (Adam 1:17 PM 12-05): his figure is from his games for another team this season, flagged (startOf)
  }
  const starter = starterRead ? { parts: [...starterRead.parts], ...res.notes.starter, moved: (res.notes.starter?.moved ?? []).filter((k) => on.has(k)) } : null; // the starter figure, only when on (M-15)
  const ramp = rampRead ? new Map([...(res.notes.ramp ?? [])].filter(([k]) => on.has(k))) : null; // the return ramp, only when on: key -> { missed, k, share, from, to }
  return { byId, why, known, carried, split, unplaced, empty: !(profile.games > 0), gaps: runGaps(pred, res.notes, on, five, nameOf), close, starter, ramp }; // empty: no box-score game of this team's yet
}

/** Rule 3's recorded split (the why lines and the team's notes) set to what each man is given after the five's cut (Adam 12:18 PM 12-07, his yes to question Q76; Adam 8:58 AM 12-09, issue M-5:
 *  the five keep none; predictor-core.js starterOutShare), so the figures shown are the ones used; each Out man's total is unchanged. five: Map key -> the part of a man's figure that is the five's given up minutes (0.05 and up),
 *  never credited to the coach or the column (code review 12-07). The column switch: its column men take theirs the same way; the bench rotation men outside the column who took the five's
 *  part are named (fiveTo), and the team-wide part is what is left, so the note's figures add to the Out man's total. */
function afterFiveCut(split, shares, fives) {
  for (const sp of split) {
    const got = shares?.get(sp.key), fv = fives?.get(sp.key) ?? new Map();
    if (!got) continue;
    sp.five = new Map([...fv].filter(([, v]) => v >= 0.05));
    if (sp.coach) { sp.coach = new Map([...got].filter(([, v]) => v >= 0.05)); continue; }
    sp.col = new Map([...sp.col.keys()].map((k) => [k, got.get(k) ?? 0]));
    sp.fiveTo = new Map([...sp.five].filter(([k]) => !sp.col.has(k)));
    const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
    sp.wide = Math.max(0, sp.total - sum(sp.col) - sum(sp.fiveTo));
  }
}

/** What the predictor's run itself ran short of, added to its input's gaps for the team's notes and the foot (G62; carried by the blend until 12-04): positions missing, caps raised, whether it ran on
 *  the lineup pages' confirmed five, the men the depth chart lowered and the men the role input moved, by name. Pure. */
function runGaps(pred, notes, on, five, nameOf) {
  const conf = pred.confirmed_five ?? null, mine = (keys) => (keys ?? []).filter((k) => on.has(k)).map(nameOf);
  return { ...(pred.gaps ?? {}), pos_missing: notes?.posMissing ?? 0, cap_raised: notes?.capUsed ?? null,
    five: !conf ? "guess" : conf.length === five.size && conf.every((id) => five.has(id)) ? "confirmed" : "not the confirmed five", chart_moved: mine(notes?.chartMoved),
    ...(notes?.roleMoved?.length ? { role_moved: mine(notes.roleMoved) } : {}), ...(notes?.unrotated?.length ? { unrotated: notes.unrotated.map(nameOf) } : {}), // R22's degrade (G62)
    ...(notes?.fiveKeptOut ? { five_kept: true } : {}) }; // Q76's edge: no bench man could take the five's cut of the Out minutes, so the five kept them (G62)
}

/** The TwoGun-far-lower flag (Adam 2:00 PM 11-17): a warning on his row, both figures shown, ours stands. */
const flagOf = (m, v) => (isNum(m.tg) && isNum(v) && m.tg < v * (1 - FAR_BELOW) && v - m.tg >= FAR_BELOW_MIN ? { kind: "twogun_far_below", twogun: m.tg, own: r1(v), text: `TwoGun far lower: TwoGun has ${m.tg}, ours ${r1(v)}` } : null);

/** Each man's figure before rule 4 and its words: { v, source ("predictor" | "override" | "chart" (the predictor could not run) | "none"), words, flag, used, skipped, gate, limit }. */
function startOf(m, tier, rows, P) {
  const role = tier === "starter" ? "starter" : "bench", used = [], skipped = [];
  const gate = (f) => { const v = m.ov?.[f]; if (!isNum(v)) return null; const g = ovGate(v, m.ov.meta?.[f], rows, role); if (g.ok) { used.push(f); return v; } skipped.push({ field: f, text: g.text }); return null; };
  const usual = gate("usual"), limit = gate("cap"), mg = isNum(m.ov?.minutes) ? ovGate(m.ov.minutes, m.ov.meta?.minutes, rows, role) : null;
  const known = !P.missing && P.known.has(m.id), pv = !P.missing ? P.byId.get(m.id) : null;
  if (isNum(usual)) return { v: usual, source: "override", words: `your standing usual override, ${r1(usual)}`, used, skipped, limit, gate: mg };
  // a man new to his team (traded or signed): the predictor's figure from his games this season for his old team (predictor-carry.js carryTraded; R25, Adam 1:17 PM 12-05), the flag a note of it
  const away = known && isNum(pv) ? P.carried?.get(m.id) ?? null : null;
  if (away) return { v: pv, source: "predictor", words: `predicted ${r1(pv)} from his games for ${away.team} this season, none here yet (${P.why.get(m.id)})`, used, skipped, limit, gate: mg,
    flag: { kind: "no_role_games", twogun: m.tg ?? null, own: r1(pv), other_team: away.team, text: `No games for this team this season: the predictor's ${r1(pv)} is from his ${away.games ?? ""}${away.games ? " " : ""}games for ${away.team}; check him` } };
  if (known && isNum(pv)) return { v: pv, source: "predictor", words: `predicted ${r1(pv)} (${P.why.get(m.id)})`, used, skipped, limit, gate: mg };
  // the depth chart's usual minutes are never a stand-in for the predictor's figure (Adam 2:42-2:43 PM 12-04: not one of the five rules, R20-R24; the back-test, 30 nights, board 4.639 to 4.429
  // without it); only when the predictor could not run for the team, or has no game of the team's yet, does a man take his chart's usual, so the team is not left blank (G62: degrade before refusing)
  if ((P.missing || P.empty) && isNum(m.chart_usual) && m.chart_usual > 0) return { v: m.chart_usual, source: "chart", words: `no box-score games for the predictor: his depth chart's usual ${r1(m.chart_usual)}`, used, skipped, limit, gate: mg,
    flag: { kind: "no_games_chart", twogun: m.tg ?? null, own: r1(m.chart_usual), text: `No games for the predictor: his depth chart's usual ${r1(m.chart_usual)} is used` } };
  if (isNum(pv)) return { v: pv, source: "predictor", words: `predicted ${r1(pv)} with no box-score games of his for this team (${P.why.get(m.id)})`, used, skipped, limit, gate: mg,
    flag: { kind: "no_role_games", twogun: m.tg ?? null, own: r1(pv), text: `No games for this team this season: the predictor's ${r1(pv)} stands; check him` } };
  const why = P.missing ? `the predictor could not run (${P.missing})` : "no box-score games for the predictor";
  return { v: null, source: "none", words: `${why}: his minutes are missing`, used, skipped, limit, gate: mg, flag: { kind: m.lid ? "no_figure" : "not_matched", twogun: m.tg ?? null, own: null, text: `No figure of ours: ${why}` } };
}

/**
 * The plan: { byId: Map id -> entry, notes, total (null when a man has no figure), pot: { gap, given }, blend (the foot's summary: { members, lacking, predictor_missing }), order }. men: the
 * Console's plan men ([{ id, key, name, tg, mr, ov, chart_usual, lid, tier_force }]); rowsOf(id) -> [{ min, started, date }]; five: Set ids; pred: the predictor's team input; places, outKeyOf:
 * runPredictor's; marks: { id: role }. Each entry: { tier, auto, computed (his figure before rule 4), ceiling, computed_ceiling, raised_ceiling, why, label, flag, restriction, used, skipped, minutes_gate, models,
 * source }. Pure.
 */
export function minutesPlan({ men, rowsOf, five, pred, places = null, outKeyOf = () => null, marks = {}, nameOf: nameOf0 = null }) {
  const names = new Map(men.map((m) => [m.id, m.name])), nameOf = (k) => names.get(k) ?? nameOf0?.(k) ?? String(k).replace(/^out:/, "");
  const P = runPredictor(pred, { playing: men.map((m) => ({ id: m.id, key: m.key })), five, places, outKeyOf, marks, nameOf });
  const rows = new Map(men.map((m) => [m.id, rowsOf(m.id)])), notes = [], starts = new Map();
  for (const m of men) {
    const tier = tierOf(m, five.has(m.id), rows.get(m.id)), s = startOf(m, tier, rows.get(m.id), P);
    const mr = m.mr && isNum(m.mr.cap) ? m.mr : null;
    const personal = tier === "starter" && P.close ? personalCap(P.close.read.e.get(P.close.idOf.get(m.id))) : null; // close-game minutes on: a starter's own ceiling in place of the 36
    starts.set(m.id, { m, tier, s, mr, cap: capOf({ starterMean: tier === "starter" ? starterMean(rows.get(m.id)) : null, restriction: mr?.cap, limit: s.limit, personal }), personal });
  }
  const hardOf = (x) => Math.min(isNum(x.mr?.cap) ? x.mr.cap : Infinity, isNum(x.s.limit) ? x.s.limit : Infinity); // a restriction or his cap override: never raised to 48 (R23)
  // the return ramp (return-ramp.js): a man on it is held at his ramp figure in this fit too, never raised past it; a lower restriction or cap override keeps the lower figure (Adam 10:00 PM 12-10)
  const rampHold = (x) => (x.s.source === "predictor" && isNum(P.ramp?.get(x.m.id)?.to) ? P.ramp.get(x.m.id).to : Infinity);
  const hardAll = (x) => Math.min(hardOf(x), rampHold(x));
  const F = fitTeam([...starts.values()].map((x) => ({ id: x.m.id, v: x.s.v, cap: Math.min(x.cap, rampHold(x)), starter: x.tier === "starter", ...(Number.isFinite(hardAll(x)) ? { hard: hardAll(x) } : {}) })), TEAM_MINUTES);
  const colOf = new Map();
  const addCol = (id, x) => colOf.set(id, [...(colOf.get(id) ?? []), x]);
  for (const sp of P.split ?? []) {
    for (const [id, v] of sp.coach ?? sp.col) addCol(id, { from: sp.out, pos: sp.pos, v, coach: Boolean(sp.coach), five: sp.five?.get(id) ?? 0 });
    for (const [id, v] of sp.fiveTo ?? []) addCol(id, { from: sp.out, v, five: v }); // the column switch: a bench rotation man outside the column who took the five's part (Q76)
  }
  const byId = new Map();
  for (const { m, tier, s, mr, cap } of starts.values()) {
    const auto = isNum(s.v) ? F.fit.get(m.id) : null, fit = isNum(auto) ? auto - s.v : 0, col = (colOf.get(m.id) ?? []).filter((x) => x.v >= 0.05);
    const why = [s.words[0].toUpperCase() + s.words.slice(1)];
    if (col.length) why.push(`of it ${col.map((x) => outPartWords(x, five.has(m.id) && !P.gaps?.five_kept)).join(", ")} before the predictor's own fit (rule 3)`);
    if (isNum(auto) && Math.abs(fit) >= 0.05) why.push(`${signed(fit)} in the fit to 240 (rule 4)${auto >= cap - 1e-6 ? `, held at ${mr && cap === mr.cap ? `his minutes restriction (${r1(cap)})` : isNum(s.limit) && cap === s.limit ? `your cap override (${r1(cap)})` : `the ${r1(cap)} cap`}` : ""}`);
    if (isNum(auto)) why.push(`= ${r1(auto)}`);
    const restriction = mr ? { ...mr, cut: isNum(s.v) && s.v > mr.cap ? r1(s.v - mr.cap) : 0, words: mr.words ?? `Minutes restriction (${mr.cap})` } : null;
    // raised_ceiling: when the team's caps rose to 48 (planNotes says so), the cap the fit held him to instead (fitTeam's own: 48 or his own higher, never past a restriction or his cap override), for
    // the board's self-check (board-check.js minutes_ceiling); null when they did not rise
    const raised = F.raised ? Math.min(Math.max(cap, GAME_MAX), hardOf({ mr, s })) : null;
    byId.set(m.id, { tier, auto, computed: s.v, ceiling: cap, computed_ceiling: cap, raised_ceiling: raised, why: why.join("; "), source: s.source, flag: s.flag ?? flagOf(m, auto), restriction, used: s.used, skipped: s.skipped,
      minutes_gate: s.gate, models: { predictor: !P.missing && P.known.has(m.id) ? P.byId.get(m.id) : null }, blend_used: null, basis: s.source,
      label: { kind: s.source === "predictor" ? "predictor" : s.source === "override" ? "override" : s.source === "chart" ? "chart" : "none", value: isNum(s.v) ? r1(s.v) : null, out: col.reduce((a, x) => a + x.v, 0), fit: r1(fit), ...(isNum(s.limit) ? { limit: s.limit } : {}) } });
  }
  notes.push(...planNotes(P, F, starts, nameOf), ...(P.missing ? [] : gapNotes(P.gaps)));
  const total = F.none.length ? null : [...F.fit.values()].reduce((a, b) => a + b, 0);
  return { byId, notes, total, pot: { gap: 0, given: (P.split ?? []).reduce((a, x) => a + x.total, 0) },
    blend: { members: [...BOARD_MEMBERS], lacking: { predictor: P.missing ? [] : men.filter((m) => !P.known.has(m.id)).map((m) => m.name) }, predictor_missing: P.missing ?? null, predictor_gaps: P.missing ? null : P.gaps } }; // the foot's summary (predictor-foot.js blendSummary); lacking: the men with no box-score games for the predictor (an override man with games is not one, fixed 12-04)
}

/** One Out man's part of a man's figure for his why line (rule 3, G62): what the coach's split (or his column) gave him, and apart from it what he took of the five's given up minutes (Q76,
 *  Adam 12:18 PM 12-07; issue M-5, Adam 8:58 AM 12-09; code review 12-07: the five's part is never credited to the coach); a man in the five is told what share of his he keeps (cut: the cut
 *  ran; with STARTER_OUT_SHARE 0 he keeps none, so no line of his reaches here unless the five kept their share, which passes cut false). Pure. */
export function outPartWords(x, cut) {
  const own = x.v - x.five, how = x.coach ? "as his coach has split such minutes" : x.pos ? `the next down his ${x.pos} column` : "";
  const fivePart = x.five >= 0.05 ? `${signed(x.five)} ${FIVE_PART_WORDS}` : "";
  const ownPart = own >= 0.05 || !fivePart ? `${how}${cut ? `${how ? ", " : ""}${FIVE_OWN_WORDS}` : ""}` : "";
  if (!fivePart) return `${signed(x.v)} from ${x.from} Out, ${ownPart}`;
  return ownPart ? `${signed(own)} from ${x.from} Out, ${ownPart}, ${fivePart}` : `${signed(x.five)} from ${x.from} Out, ${FIVE_PART_WORDS}`;
}
// The five's cut in words (Q76 at 0.25; issue M-5, Adam 8:58 AM 12-09, at 0: the five get none of an Out man's minutes, the bench rotation all of them)
const FIVE_PART_WORDS = STARTER_OUT_SHARE > 0 ? "the five's part (Q76)" : "the five's share, all to the bench rotation (M-5)"; // a bench man's part that the five gave up
const FIVE_OWN_WORDS = STARTER_OUT_SHARE > 0 ? `${STARTER_OUT_SHARE * 100}% of his share as one of the five (Q76)` : "none of it as one of the five (M-5)";
// the team's note when the five's cut moved anything (code review 12-07), after the list of who took the Out man's minutes
const FIVE_KEEP_WORDS = STARTER_OUT_SHARE > 0 ? ` (the five keep ${STARTER_OUT_SHARE * 100}%, Q76; the rest to the bench rotation)` : " (none to the five: their share to the bench rotation, M-5)";

/** The team's notes on the rules (G62): each Out man's minutes and where they went, men the predictor lacks, the caps raised, a man with no figure. */
function planNotes(P, F, starts, nameOf) {
  const notes = [];
  if (P.missing) notes.push(`The minutes predictor could not run for this team (${P.missing}): each man takes his depth chart's usual where it has one, else his minutes are missing`);
  else if (P.empty) notes.push("The minutes predictor has no box-score game of this team's yet: each man takes his depth chart's usual where it has one");
  for (const sp of P.split ?? []) {
    if (sp.total < 0.05) continue;
    const keep = sp.five?.size ? FIVE_KEEP_WORDS : ""; // the five's cut moved minutes (Q76)
    if (sp.coach) { notes.push(`${sp.out} Out: his ${r1(sp.total)} minutes split as his coach has split them (${[...sp.coach].sort((a, b) => b[1] - a[1]).map(([id, v]) => `${nameOf(id)} ${signed(v)}`).join(", ")})${keep} (rule 3)`); continue; }
    const col = [...sp.col].filter(([, v]) => v >= 0.05).map(([id, v]) => `${nameOf(id)} ${signed(v)}`), fiveTo = [...(sp.fiveTo ?? [])].map(([id, v]) => `${nameOf(id)} ${signed(v)}`);
    notes.push(`${sp.out} Out: his ${r1(sp.total)} minutes ${col.length ? `go down his ${sp.pos} column (${col.join(", ")})` : sp.pos ? `find nobody healthy under 36 in his ${sp.pos} column` : "have no column on our chart"}${sp.wide >= 0.05 ? `; ${r1(sp.wide)} spread team-wide by the predictor's shares` : ""}${fiveTo.length ? `; the five's part to the bench rotation outside the column (${fiveTo.join(", ")})` : ""}${keep} (rule 3)`);
  }
  if (P.unplaced?.length) notes.push(`${P.unplaced.length} Out ${P.unplaced.length === 1 ? "man has" : "men have"} no place on our depth chart, so ${P.unplaced.length === 1 ? "his minutes go" : "their minutes go"} team-wide by the predictor's shares: ${P.unplaced.join(", ")}`);
  const noGames = [...starts.values()].filter((x) => x.s.flag?.kind === "no_role_games"), awayOf = (x) => x.s.flag.other_team ?? null;
  const thin = noGames.filter((x) => !awayOf(x)).map((x) => `${x.m.name} ${r1(x.s.v)}`), moved = noGames.filter(awayOf).map((x) => `${x.m.name} ${r1(x.s.v)} (${awayOf(x)})`);
  if (thin.length) notes.push(`No games for this team this season, so the predictor's figure stands (a starter's level in the five), to check: ${thin.join(", ")}`);
  if (moved.length) notes.push(`No games for this team yet, so the predictor's figure is from his games this season for his old team (R25), to check: ${moved.join(", ")}`);
  const none = [...starts.values()].filter((x) => x.s.source === "none").map((x) => x.m.name);
  if (none.length) notes.push(`No figure of ours, so the team is fitted to 240 without ${none.length === 1 ? "him" : "them"} and its total is not worked: ${none.join(", ")}`);
  if (F.raised) notes.push(`The caps could not hold 240, so they rose to 48 for this team: ${[...starts.values()].filter((x) => (F.fit.get(x.m.id) ?? 0) > x.cap + 0.05).map((x) => `${x.m.name} ${r1(F.fit.get(x.m.id))}`).join(", ")}`);
  if (F.short >= 0.05) notes.push(`This team is short of 240 by ${r1(F.short)}: nobody can take more under the caps`);
  if (P.close) notes.push(closeNote(P.close, starts, nameOf));
  if (P.ramp?.size) notes.push(`Return ramp (Adam 10:00 PM 12-10): ${[...P.ramp].map(([k, h]) => `${nameOf(k)} back from ${h.missed} games out, game ${h.k}, ${Math.round(h.share * 100)}% of his usual (${r1(h.from)} to ${r1(h.to)})`).join("; ")}; the minutes he gives up go to his teammates in the fit to 240`);
  if (P.starter) notes.push(`Starter figure (setting ${P.starter.parts.join(", ")}; question M-15): ${P.starter.full ? "a full-strength night" : "a regular is Out"}; figure moved for ${P.starter.moved.map(nameOf).join(", ") || "nobody"}${P.starter.held >= 0.05 ? `; ${r1(P.starter.held)} minutes the fit would have added to the five went to the bench rotation` : ""}`);
  return notes;
}

/** The team's note on close-game minutes, only with its setting on (close-minutes.js; G62): the odds and where they came from, each starter's ceiling by game closeness, the men the pull moved. */
function closeNote(c, starts, nameOf) {
  const i = c.input, pct = (v) => `${Math.round(v * 100)}%`, odds = `close ${pct(i.odds.close)}, blowout ${pct(i.odds.blow)}`;
  const from = i.from === "line" ? `line ${i.line > 0 ? "+" : ""}${r1(i.line)}, spread ${r1(i.sd)}: ${odds}` : `no line for this game, so the season's share of games: ${odds}`;
  const caps = [...starts.values()].filter((x) => x.personal !== null && x.personal !== undefined).map((x) => `${x.m.name} ${r1(x.cap)}`); // the ceiling the fit holds him to (his starter mean the floor)
  const kept = [...starts.values()].filter((x) => x.tier === "starter" && (x.personal === null || x.personal === undefined)).map((x) => x.m.name);
  return `Close-game minutes (setting ${i.mode}; ${from}): starters' ceilings ${caps.join(", ") || "none"}${kept.length ? `; too few close starts, so 36: ${kept.join(", ")}` : ""}${i.mode === "pull" ? (c.full ? `; pulled toward them at full strength: ${c.pulled.map(nameOf).join(", ") || "nobody"}` : "; a regular is Out, so no pull") : ""}${i.problem ? `; ${i.problem}` : ""}`;
}

/** A man's predictor key for an Out man's chart key (rule 3): board men by DraftKings id, off-board men ("out:<name key>") by name against the Out list. outs: [{ lid, name, name_key, key }];
 *  name_key is the server's (tier-core.js), as this module runs in the browser too and never loads server/lib (code review of 12-04). An Out man with none has no column: his minutes go team-wide, named. */
export function outKeys(outs, keyOfId) {
  const byName = new Map(outs.filter((o) => o.key && o.name_key).map((o) => [`out:${o.name_key}`, o.key]));
  return (k) => (String(k).startsWith("out:") ? byName.get(k) ?? null : keyOfId(k));
}
