// A visitor's own role marks, his In on a man the news has Out, his typed minutes brought back and his drags on the depth chart, on the public site (Adam's yes 12-18: the site does everything the app does).
// In the app these are sent to the minutes engine (server/minutes/route.js), which works the team again. Here the same send is answered in the browser: what is kept is only his differences from Adam's published ones, per man,
// in this browser's storage (data/slates/<slate>/my-minutes.json), and the team is worked again from the Console inputs baked with the slate by the page's own pure core (server/board/console-tier.js,
// usage-rate.js: the functions the app's engine runs). Nothing is sent anywhere and no file of Adam's is touched.
//   kept     { schema, slate, teams: { TEAM: { marks: { chart key: mark | null }, status: { id: "in" | null }, min: { id: { value, at, role } }, depth: [his moves not as published] } } }; a null: the published one is taken off.
// A man he never touched follows the newest publish, a man he did touch keeps his (the rule of layers.js); a mark put back as published, or his own mark cleared, leaves no difference, so the man is on the
// published figure again. A team is worked again when it has a kept difference, or when his Console calls on it (who is In or Out, scenarios.json) are not the published ones.
import fs, { seed, peek, dropKept, readRaw } from "./shim/fs.js?v=c018a16c6527";
import { baselines } from "./layers.js?v=c018a16c6527";
import { isNum, isPlain, round2 } from "../figures.js?v=c018a16c6527";
import {
  badRoleMarks,
  boardNews,
  marksAtById,
  marksById,
  marksStamp,
  picksById,
  roleBodyProblem,
  rolesToSave,
} from "../role-marks.js?v=c018a16c6527";
import { STAMP_ROLES } from "../typed-stamp.js?v=c018a16c6527";
import { tierScenario } from "../console-tier.js?v=c018a16c6527";
import { scenario, teamFor, emptyPins } from "../console-engine.js?v=c018a16c6527";
import { ROLE_OF_TIER } from "../minutes-plan.js?v=c018a16c6527";
import {
  assemble,
  boostParts,
  linearRate,
  r4,
  rateAtFactor,
  scenarioRates,
  usageShares,
} from "../usage-rate.js?v=c018a16c6527";
import { rateEffects, OPP_PARTS } from "../rate-effects.js?v=c018a16c6527";
import { MIN_MAX, minutesPage, withMinutesPage } from "../server/slate/edits-shape.js?v=c018a16c6527";
import { teamCalls } from "../server/slate/out-pool.js?v=c018a16c6527";
import { heldTeams, readScenarios } from "../server/slate/scenarios.js?v=c018a16c6527";
import { valueFrom } from "../server/slate/overrides.js?v=c018a16c6527";
import { checkBody, applyEdit } from "../server/minutes/edits.js?v=c018a16c6527";
import { MinutesError, emptyTeamEdits } from "../server/minutes/store.js?v=c018a16c6527";
import { badMoves } from "../depth-cols.js?v=c018a16c6527";
import { layDepth } from "../depth-lay.js?v=c018a16c6527";
import { diffMoves, mergeMoves } from "./my-depth.js?v=c018a16c6527";

const SCHEMA = 1;
const at = (slate, name) => `/data/slates/${slate}/${name}`;
const mineFile = (slate) => at(slate, "my-minutes.json");
const has = (o, k) => Object.hasOwn(o ?? {}, k);
const ID = /^\d{1,12}$/,
  TEAM = /^[A-Z]{2,4}$/;
const noTeam = () => ({ marks: {}, status: {}, min: {}, depth: [] });
const emptyTeam = (m) => !["marks", "status", "min", "depth"].some((k) => Object.keys(m[k] ?? {}).length); // a file kept before the drags has no depth

// ---------- what this browser keeps ----------
/** Null when a kept file is well formed, else why not. Outside input: a browser's storage can hold anything. Pure. */
export function badMine(d, slate) {
  if (!isPlain(d) || d.schema !== SCHEMA || d.slate !== slate || !isPlain(d.teams))
    return "it is not this slate's file";
  for (const [t, m] of Object.entries(d.teams)) {
    if (!TEAM.test(t) || !isPlain(m) || !["marks", "status", "min"].every((k) => isPlain(m[k])))
      return `${t.slice(0, 8)} is not well formed`;
    if (m.depth !== undefined && badMoves(m.depth)) return `${t}: depth-chart moves are not well formed`;
    const marks = Object.entries(m.marks).filter(([, v]) => v !== null);
    const why = badRoleMarks(marks.map(([, v]) => v));
    if (why || marks.some(([k, v]) => v.key !== k)) return `${t}: ${why ?? "a mark is under another man's key"}`;
    if (!Object.entries(m.status).every(([id, v]) => ID.test(id) && (v === "in" || v === null)))
      return `${t}: an In is not well formed`;
    if (
      !Object.entries(m.min).every(
        ([id, v]) =>
          ID.test(id) &&
          isPlain(v) &&
          isNum(v.value) &&
          v.value >= 0 &&
          v.value <= MIN_MAX &&
          Number.isFinite(Date.parse(v.at)) &&
          (v.role === null || STAMP_ROLES.includes(v.role)),
      )
    )
      return `${t}: typed minutes are not well formed`;
  }
  return null;
}

/** This browser's own differences on the slate, or none. A file that fails its check is removed, as every damaged kept file here is, with a line in the console. */
export function readMine(slate) {
  const none = { schema: SCHEMA, slate, teams: {} };
  const raw = readRaw(mineFile(slate));
  if (raw !== null) {
    try {
      JSON.parse(raw);
    } catch (e) {
      return lose(slate, `it is not readable text: ${e.message}`, null, none);
    } // the shim would drop it unseen
  }
  let d;
  try {
    d = JSON.parse(fs.readFileSync(mineFile(slate)));
  } catch (e) {
    if (e?.code === "ENOENT") return none;
    throw e;
  }
  const why = badMine(d, slate);
  if (!why) return d;
  return lose(slate, why, isPlain(d?.teams) ? Object.keys(d.teams).length : null, none);
}

// slate -> { why, teams }: a kept file removed in this page's life, named at the board's foot until his next saved change (ownLines)
const lost = new Map();
function lose(slate, why, teams, none) {
  console.warn(`This browser's own role marks and minutes for ${slate} could not be read and were removed (${why}).`);
  lost.set(slate, { why, teams });
  dropKept(mineFile(slate));
  return none;
}

function writeMine(slate, team, m) {
  const d = readMine(slate),
    teams = { ...d.teams };
  if (emptyTeam(m)) delete teams[team];
  else teams[team] = m;
  fs.writeFileSync(mineFile(slate), JSON.stringify({ ...d, teams }));
  lost.delete(slate);
}

// ---------- role marks: the published list with his differences on top ----------
const sameMark = (a, b) => a.role === b.role && (a.replaces ?? null) === (b.replaces ?? null);
/** The published marks of a team, read back from the stamp its inputs carry (role-marks.js marksStamp: key, role, time, whom he replaces, when that was picked). Pure. */
const publishedMarks = (tier, slate) =>
  JSON.parse(tier?.role_marks_stamp ?? "[]").map(([key, role, when, replaces, picked]) => ({
    key,
    role,
    ...(when ? { at: when } : {}),
    slate,
    ...(replaces !== undefined ? { replaces, ...(picked ? { picked_at: picked } : {}) } : {}),
  }));
/** The marks in force: each man of his own differences as he has him, every other as published. Pure. */
export function mergeMarks(published, mine) {
  const out = new Map(published.map((m) => [m.key, m]));
  for (const [k, m] of Object.entries(mine ?? {})) {
    if (m === null) out.delete(k);
    else out.set(k, m);
  }
  return [...out.values()];
}
/** What to keep after a send: { key: mark | null }. A mark as published is no difference; his own mark cleared puts the man back on the published one, and a published mark he clears with none of his own on it is off (null). Pure. */
export function diffMarks(next, published, mine = {}) {
  const now = new Map(next.map((m) => [m.key, m])),
    pub = new Map(published.map((m) => [m.key, m])),
    out = {};
  for (const [k, m] of now) if (!pub.has(k) || !sameMark(m, pub.get(k))) out[k] = m;
  for (const k of pub.keys()) if (!now.has(k) && !(has(mine, k) && mine[k] !== null)) out[k] = null;
  return out;
}

// ---------- his In and his typed minutes: the published Minutes-page record with his differences on top ----------
const publishedEdits = new Map(); // slate -> the baked minutes-edits.json text, or null
/** The team's Minutes-page record as the engine reads it, his own differences on it. Pure. */
export function mergeEdits(published, mine) {
  const rec = structuredClone(published ?? emptyTeamEdits());
  for (const [id, v] of Object.entries(mine?.status ?? {})) {
    rec.out = rec.out.filter((x) => x !== id);
    rec.in = [...rec.in.filter((x) => x !== id), ...(v === "in" ? [id] : [])];
  }
  for (const [id, t] of Object.entries(mine?.min ?? {})) {
    rec.min[id] = t.value;
    rec.log.push({
      at: t.at,
      n: 1 + Math.max(0, ...rec.log.map((e) => e.n ?? 0)),
      kind: "min",
      id,
      prev: null,
      ...(t.role ? { role: t.role } : {}),
    });
  }
  return rec;
}
const editsOf = (slate) => {
  const text = publishedEdits.get(slate) ?? null;
  try {
    return (text === null ? null : JSON.parse(text)?.teams) ?? {};
  } catch {
    return {};
  } // text that is not JSON is the app's own reader's to name (slate/out-pool.js minutesEdits)
};
/** The slate's Minutes-page file put where the app's code reads it: as published, his own In and typed minutes on it. `text`: the baked file's text or null, given when it was read; without it the one held is laid again. */
export function layEdits(slate, text) {
  if (text !== undefined) publishedEdits.set(slate, text);
  const pub = publishedEdits.get(slate) ?? null,
    file = at(slate, "minutes-edits.json"),
    mine = readMine(slate).teams;
  const own = Object.keys(mine).filter((t) => Object.keys(mine[t].status).length || Object.keys(mine[t].min).length);
  if (!own.length) {
    if (pub !== null) seed(file, pub);
    else dropKept(file);
    return;
  }
  const teams = { ...editsOf(slate) };
  for (const t of own) teams[t] = mergeEdits(teams[t], mine[t]);
  seed(file, JSON.stringify({ schema: 1, slate, teams }));
}

// ---------- which teams are his to work again ----------
const callsText = (c) =>
  JSON.stringify(c ? [[...c.ins].sort(), [...c.outs].sort(), [...c.roles].sort()] : [[], [], []]);
const NO_CALLS = { ins: [], outs: [], roles: new Map() };
/**
 * The teams whose figures are his own: Map team -> { mine, calls (teamCalls' for the team) }. A team he has changed on the Console counts as soon as it is saved, before its send, so the send is planned on
 * figures that already have his call, as the app's second read does.
 */
function touchedTeams(slate) {
  const out = new Map(),
    mine = readMine(slate).teams,
    pub = baselines.get(slate)?.scenarios ?? null;
  const file = readScenarios(slate),
    held = heldTeams(file);
  for (const [t, rec] of Object.entries(file.teams ?? {}))
    if (JSON.stringify(rec?.mine ?? null) !== JSON.stringify(pub?.teams?.[t]?.mine ?? null)) held.add(t);
  const now = teamCalls(file, held),
    was = pub ? teamCalls(pub) : new Map();
  for (const t of new Set([...Object.keys(mine), ...now.keys(), ...was.keys()]))
    if (has(mine, t) || callsText(now.get(t)) !== callsText(was.get(t)))
      out.set(t, { mine: mine[t] ?? noTeam(), calls: now.get(t) ?? NO_CALLS });
  return out;
}
/** Whether any team must be worked again, so the Console's baked inputs are needed (static-api.js loads them then). A scenarios file that cannot be read says no: its own reader names it. */
export function worksAgain(slate) {
  try {
    return touchedTeams(slate).size > 0;
  } catch (e) {
    if (e?.code !== "SCENARIOS_UNREADABLE") throw e;
    return false;
  }
}

// ---------- one team's inputs with his differences laid on, as the app's next read has them ----------
/** The team's marks laid on its tier, in every form tier-core.js tierCore gives them. Changes the tier. */
function layMarks(t, marks) {
  const tier = t.tier,
    board = t.men.filter((p) => p.board && tier.men[p.id]?.key).map((p) => ({ id: p.id, key: tier.men[p.id].key })),
    on = new Set(board.map((b) => b.key));
  tier.role_marks = marksById(marks, board);
  tier.role_marks_at = marksAtById(marks, board);
  tier.role_marks_stamp = marksStamp(marks);
  tier.role_picks = picksById(marks, board);
  tier.role_picks_at = marksAtById(
    marks.filter((m) => m.replaces !== undefined && m.picked_at).map((m) => ({ key: m.key, at: m.picked_at })),
    board,
  );
  tier.role_pick_names = Object.fromEntries(
    marks
      .filter((m) => m.replaces !== undefined && !on.has(m.replaces))
      .map((m) => [m.replaces, tier.depth?.names?.[m.replaces] ?? tier.role_pick_names?.[m.replaces]])
      .filter(([, n]) => n),
  );
}
/** Who is Out on the team's Tonight with his Minutes page as `rec`, and each man's baseline and usage share with it (console-inputs.js buildInputs' own steps). Changes the team. */
function layTonight(t, rec) {
  const was = [...t.tonight].sort().join("+");
  t.tier.minutes_page = minutesPage(rec);
  t.tonight = [...(t.feed_outs ?? t.tonight)];
  withMinutesPage(t);
  if ([...t.tonight].sort().join("+") === was) return;
  const out = new Set(t.tonight);
  t.tier.engine_outs = t.men.filter((p) => p.board && out.has(p.id)).map((p) => p.id);
  for (const p of t.men) {
    p.missing = { ...p.missing };
    if (p.out !== out.has(p.id)) {
      p.out = out.has(p.id);
      p.min = p.out ? 0 : (p.tg_min ?? null);
    }
    if (p.out || p.min !== null) delete p.missing.min;
    else p.missing.min ??= "TwoGun's board gives him no minutes";
  }
  shareAgain(t);
}

/** What the team's DK/min is worked from: the board's usage inputs, or a started team's set beside them (console-inputs.js liveUsage); null in inputs baked before they were carried. */
const usageOf = (t) => (t.rate_usage?.men ? t.rate_usage : t.edit_usage?.men ? t.edit_usage : null);
/**
 * Tonight's figures of a laid team, as the app's engine works them (server/minutes/one-plan.js scenarioOf, personal-view.js attachRates): { outs, byYou: Set of ids Out on his own call, plan (tierScenario's
 * whole answer), factor, factorWhy, rates: Map id -> DK/min }.
 */
function workTeam(t, calls) {
  const page = t.tier.minutes_page,
    byYou = new Set([...calls.outs, ...page.out]),
    ins = new Set([...calls.ins, ...page.in].filter((id) => !byYou.has(id)));
  const outs = new Set([...t.tonight, ...byYou].filter((id) => !ins.has(id) && t.men.some((p) => p.id === id)));
  const nw = boardNews(
    [...calls.roles].map(([id, r]) => ({
      dk_id: id,
      team: t.code,
      name: t.men.find((p) => p.id === id)?.name ?? id,
      news_role: r.role,
      news_role_at: r.at,
    })),
    t.code,
  );
  const tm = teamFor(t, { news: Object.keys(nw.news).length ? nw.news : null });
  const plan = tierScenario(tm, outs, nw.flips, {}, false, null, { full: true }),
    minOf = (id) => plan.minutes[id]?.min ?? null;
  const U = usageOf(t),
    on = new Set(t.men.map((p) => p.id));
  const s = U
    ? scenarioRates(U, (id) =>
        outs.has(id) || (!on.has(id) && id.startsWith("out:"))
          ? { out: true }
          : on.has(id)
            ? { min: minOf(id), typed: plan.minutes[id]?.basis === "typed" }
            : null,
      )
    : null;
  const rows = U
    ? null
    : new Map(scenario(tm, [...outs], { ...emptyPins(), r: nw.flips }).rows.map((r) => [r.id, r.rate])); // no usage inputs: the Console's own usage shares move the rate, as on its page
  const rates = new Map(
    t.men.map((p) => [p.id, p.rate_source === "typed" ? p.rate : ((U ? s.rates.get(p.id) : rows.get(p.id)) ?? null)]),
  );
  return { outs, byYou, plan, factor: s?.factor ?? null, factorWhy: s?.missing ?? null, rates };
}

/** His minutes in the plan, as the board shows them: his typed number or a standing override as given, the engine's to hundredths; null with none. */
const shownMin = (m) =>
  !isNum(m?.min) ? null : m.basis === "typed" || m.label?.kind === "ov_minutes" ? m.min : round2(m.min);
/**
 * The board's own figures put back on the laid team's men, as the app's next read of its inputs has them: the team's usage factor, each man's DK/min and minutes of ours, and, on a night with no TwoGun
 * minutes, the baseline that stands on ours (console-inputs.js ownBaseline) with the usage shares on it. Changes the team.
 */
function layWork(t, w) {
  const U = usageOf(t);
  let moved = false;
  if (t.rate_usage?.men) t.rate_usage = { ...t.rate_usage, tonight: w.factor };
  for (const p of t.men) {
    const out = w.outs.has(p.id),
      man = U?.men?.[p.id],
      min = out ? null : shownMin(w.plan.minutes[p.id]);
    p.ours_min = p.out ? 0 : min;
    if (!p.out && !isNum(p.tg_min)) {
      moved = true;
      p.missing = { ...p.missing };
      p.min = min;
      if (min === null) p.missing.min = "the slate file has no minutes for him";
      else delete p.missing.min;
    }
    if (p.rate_source === "typed") continue;
    const rate = out ? (man?.parts ? rateAtFactor(man, 1, U, 1) : p.rate) : w.rates.get(p.id);
    if (isNum(rate)) p.rate = rate;
  }
  if (moved) shareAgain(t);
}
/** Every man's usage share worked again on who is Out and the minutes as they stand. Changes the men. */
function shareAgain(t) {
  for (const p of t.men) {
    if (!isNum(p.usg_pct)) continue;
    p.missing = { ...p.missing };
    p.usg = null;
    p.usg_usual = null;
    delete p.missing.usg;
  }
  usageShares(t.men);
}

const copyTeam = (t) => ({ ...t, men: t.men.map((p) => ({ ...p })), tier: { ...t.tier } });
const kept = { text: null, key: null, value: null }; // the last inputs laid: a request asks for them several times
/** The slate's Console inputs with his differences on the teams that are his: { inputs, work: Map team -> { t, w }, problems: [why a team could not be worked] }, or null with none baked. Read only. */
function laid(slate) {
  const text = peek(at(slate, "console-inputs.json"));
  if (text === null) return null;
  const teams = touchedTeams(slate);
  const key = JSON.stringify([
    slate,
    publishedEdits.get(slate) ?? null,
    [...teams].map(([t, x]) => [t, x.mine, callsText(x.calls)]),
  ]);
  if (kept.text === text && kept.key === key) return kept.value;
  const inputs = JSON.parse(text),
    work = new Map(),
    problems = [];
  for (const [code, { mine, calls }] of teams) {
    const base = inputs.teams?.[code];
    if (!base) continue; // no game of his on this slate: there is nothing of the team's to work
    if (!base.tier || base.tier.missing) {
      problems.push(`${code}: ${base.tier?.missing ?? "its minutes inputs were not published"}`);
      continue;
    }
    const t = copyTeam(base);
    if (mine.depth?.length) {
      if (base.tier.depth) layDepth(t, mergeMoves(base.tier.depth.moves, mine.depth));
      else problems.push(`${code}: its depth chart was not published, so your moves on it are not in the figures`);
    }
    layMarks(t, mergeMarks(publishedMarks(base.tier, slate), mine.marks));
    if (Object.keys(mine.status).length || Object.keys(mine.min).length)
      layTonight(t, mergeEdits(editsOf(slate)[code], mine));
    const w = workTeam(t, calls);
    layWork(t, w);
    inputs.teams[code] = t;
    work.set(code, { t, w });
  }
  const own = [...teams].filter(([, x]) => !emptyTeam(x.mine)).map(([t, x]) => [t, x.mine]);
  if (own.length && inputs.basis)
    inputs.basis = { ...inputs.basis, tier: `${inputs.basis.tier ?? ""}|${JSON.stringify(own)}` }; // the app's inputs move their stamp on a mark too, so another tab reads again before it sends
  Object.assign(kept, { text, key, value: { inputs, work, problems } });
  return kept.value;
}
/** The Console's inputs with his differences laid on, a copy of the caller's own; null when none were baked. */
export function laidInputs(slate) {
  const l = laid(slate);
  return l ? structuredClone(l.inputs) : null;
}

// ---------- the board's rows on the worked figures (the fields server/minutes/board.js applyOurs puts on a man) ----------
const RANK = { starter: 3, "B+": 2, bench: 1 };
const you = (text, undo = true) => ({ by: "you", undo, text });
/** The role-change fields with `tonight` (server/minutes/roles.js roleChange with no news behind the move): his usual role is the published one. */
function roleFields(p, tonight) {
  const usual = p.role_usual ?? null,
    words = p.role_change
      ? usual === "starter"
        ? "Usually starts"
        : "Usually off the bench"
      : (p.role_reason ?? null);
  const moved = tonight !== null && usual !== null && tonight !== usual;
  return {
    role_tonight: tonight,
    role_usual: usual,
    role_change: moved ? (RANK[tonight] > RANK[usual] ? "up" : "down") : null,
    role_reason: words,
  };
}
/** His DK/min's own facts with the team's usage factor as worked: each step's effect made again by the board's own arithmetic (rate-effects.js), so they still add up to the rate shown. minutes: his own; null for a man Out, whose rate takes no usage step. */
function rateFacts(p, t, w, minutes) {
  const e = p.our_rate?.effects,
    U = usageOf(t),
    man = U?.men?.[String(p.dk_id)],
    out = minutes === null && w.outs.has(String(p.dk_id));
  if (!e || !man?.parts) return p.our_rate;
  const base = assemble(boostParts(man.parts, out ? 1 : w.factor)),
    on = (x) => (x?.state === "on" ? { factor: x.factor, why: x.why } : null),
    part = (k) => e.opp.parts.find((x) => x.key === k);
  const outs = Object.entries(U.men).filter(([id]) => w.outs.has(id) || id.startsWith("out:")),
    bonus = isNum(man.bonus) && (out || minutes > 0) ? man.bonus : null;
  const effects = rateEffects(
    {
      base,
      season_dot: e.season,
      linear: linearRate(base, U.factors, U.weights) * (isNum(man.adjust) ? man.adjust : 1),
      opp_factors: Object.fromEntries(
        OPP_PARTS.filter(([k]) => k !== "def" && part(k)?.state === "on").map(([k]) => [k, part(k).factor]),
      ),
      opp_note: e.opp.parts.find((x) => x.state === "missing")?.why,
      def: on(part("def")),
      pace: on(e.pace),
      adjust: on(e.adjust),
      bonus_per_min: bonus,
      bonus_why: e.bonus?.why,
      usage_boost: out
        ? { factor: 1, outs: [], missing: "he is not playing tonight, so no usage step" }
        : { factor: r4(w.factor), outs: outs.map(([, m]) => m.name), missing: w.factorWhy },
    },
    U.weights,
  );
  if (!effects) return p.our_rate;
  if (effects.usage.outs?.length) effects.usage.out_ids = outs.map(([id]) => (id.startsWith("out:") ? null : id));
  return { ...p.our_rate, effects };
}

/** A man Out on the worked figures: the board's own Out row (server/minutes/figures.js outRow). */
function outRow(p, t, w) {
  const id = String(p.dk_id),
    his = w.byYou.has(id);
  if (p.ours?.playing === false && his === (p.ours.marks?.status?.by === "you")) return p; // Out already, on the same word
  const words = his ? "You marked him Out tonight" : (t.feed_why?.[id] ?? "Out on our own injury feeds"),
    mark = his ? you(words) : { by: "news", undo: false, text: words };
  const ours = {
    playing: false,
    minutes: 0,
    main_minutes: 0,
    rate: null,
    projection: 0,
    value: valueFrom(0, p.salary),
    slot: null,
    tier: null,
    ceiling: null,
    raised_ceiling: null,
    standing_min: false,
    basis: null,
    flag: null,
    mr: null,
    min_aside: null,
    marks: { status: mark, minutes: mark },
    why: [`Not playing tonight: ${words}`, "0 minutes, 0 DK points"],
    missing: null,
  };
  return {
    ...p,
    ours,
    our_rate: rateFacts(p, t, w, null),
    ...roleFields(p, null),
    projection: 0,
    minutes: 0,
    value: ours.value,
    proj_note: null,
  };
}

/** A man playing on the worked figures: the board's own row (server/minutes/figures.js teamFigures, board.js applyOurs). slot: his place, the five first. */
function playRow(p, t, w, slot) {
  const id = String(p.dk_id),
    m = w.plan.minutes[id],
    e = w.plan.plan.byId.get(id) ?? null,
    typed = m?.basis === "typed",
    standing = m?.label?.kind === "ov_minutes",
    was = p.ours ?? {};
  const minutes = shownMin(m),
    rate = w.rates.get(id) ?? null;
  const projection = minutes === 0 ? 0 : isNum(minutes) && isNum(rate) ? round2(minutes * rate) : null,
    minWhy = e?.why ?? "No minutes planned for him",
    mr = e?.restriction ?? null;
  const missing =
    projection !== null
      ? null
      : minutes === null
        ? minWhy
        : (t.men.find((x) => x.id === id)?.missing?.rate ?? "no DK/min of ours was published for him");
  const marks = Object.fromEntries(
      ["order", "rate"].filter((k) => was.marks?.[k]?.by === "you").map((k) => [k, was.marks[k]]),
    ),
    old = was.why ?? [],
    keep = (head) => old.filter((x) => x.startsWith(head));
  const mv = (t.tier.depth?.moves ?? []).find((m) => m.key === t.tier.men[id]?.key); // his drag, in the app's own words (server/minutes/figures.js)
  if (mv)
    marks.order = you(
      `You placed him on the depth chart at ${mv.pos}${mv.at ? ` (${mv.at.slice(0, 10)})` : ""}`,
      false,
    );
  if (typed) marks.minutes = you(`You typed ${minutes} minutes`);
  else if (standing)
    marks.minutes =
      was.marks?.minutes?.undo === false ? was.marks.minutes : you(`Your standing override: ${minutes} minutes`, false);
  else if (mr?.cut > 0) marks.minutes = { by: "news", undo: false, text: mr.words };
  // the news's published word on who moved up for whom is left off: it was written of the team as published, and his change may have undone it
  const why = [
    ...keep("Depth chart:"),
    ...(marks.order ? [marks.order.text] : []),
    minWhy,
    ...(e?.flag ? [e.flag.text] : []),
    ...(marks.minutes ? [marks.minutes.text] : []),
    ...keep("TwoGun:"),
    projection === null
      ? `No projection: ${missing}`
      : `DK/min ${rate} x ${minutes} minutes = ${projection} DK points (worked again in this browser from your own change)`,
  ];
  const ours = {
    playing: true,
    minutes,
    main_minutes: isNum(e?.main_minutes) ? Math.round(e.main_minutes * 100) / 100 : null,
    rate,
    projection,
    value: valueFrom(projection, p.salary),
    slot,
    tier: e?.tier ?? null,
    ceiling: isNum(e?.ceiling) ? e.ceiling : null,
    raised_ceiling: isNum(e?.raised_ceiling) ? e.raised_ceiling : null,
    // the steps of his minutes, as server/minutes/board.js puts them on a man: the board's self-check judges a starter by his spot, fill-in and room
    // (board-check.js checkStarters), so a team worked again here without them would drop out of that check while the app still judges it
    normal: e?.normal ?? null,
    upper: e?.upper ?? null,
    moves: e?.moves ?? [],
    spot: e?.spot ?? null,
    minutes_at: e?.minutes_at ?? null,
    fill_in: e?.fill_in === true,
    held: e?.held ?? null,
    standing_min: standing,
    basis: e?.basis ?? null,
    flag: e?.flag ?? null,
    mr: mr ? { ...mr, typed } : null,
    min_aside: null,
    marks,
    why,
    missing,
  };
  const { play_unknown: _was, ...row } = p;
  return {
    ...row,
    ours,
    our_rate: rateFacts(p, t, w, minutes),
    ...roleFields(p, ROLE_OF_TIER[e?.tier] ?? "bench"),
    projection,
    minutes,
    value: ours.value,
    ...(e ? {} : { play_unknown: true }),
    proj_note: projection === null ? `Our projection is missing: ${missing}` : null,
  };
}

/**
 * The slate with the figures of each team that is his own worked again and laid on its men (static-api.js's ourProjection, after the published ones): every other team is as published. A team that cannot be
 * worked keeps the published figures and is named at the board's foot (ownLines).
 */
export function workedAgain(slate, data) {
  if (data?.proj_source !== "ours" || !Array.isArray(data.players) || !worksAgain(slate)) return data;
  const l = laid(slate);
  if (!l?.work.size) return data;
  const places = new Map();
  for (const { t, w } of l.work.values()) {
    const on = t.tier.order.filter((id) => !w.outs.has(id) && w.plan.plan.byId.has(id)),
      five = new Set(w.plan.five);
    [...on.filter((id) => five.has(id)), ...on.filter((id) => !five.has(id))].forEach((id, i) => places.set(id, i + 1));
  }
  const players = data.players.map((p) => {
    const x = l.work.get(p.team),
      id = String(p.dk_id);
    if (!x || !x.t.men.some((m) => m.id === id) || (p.play_unknown && p.his !== "in" && p.ours?.playing !== false))
      return p; // a man whose published row says it is not known whether he plays stays so
    return x.w.outs.has(id) ? outRow(p, x.t, x.w) : playRow(p, x.t, x.w, places.get(id) ?? null);
  });
  return { ...data, players };
}

/** The board foot's lines: where his own marks stand, and any team his change could not be worked on. */
export function ownLines(slate) {
  const out = [],
    own = Object.keys(readMine(slate).teams).sort(),
    gone = lost.get(slate);
  if (gone)
    out.push(
      `Public site: your own role marks and minutes for this slate could not be read and were removed (${gone.why}${gone.teams === null ? "" : `; ${gone.teams} team${gone.teams === 1 ? "" : "s"} lost`}).`,
    );
  if (!worksAgain(slate)) return out;
  const l = laid(slate);
  if (own.length)
    out.push(
      `Public site: your own role marks, In calls, minutes and depth-chart moves on ${own.join(", ")} are kept in this browser only, on top of Adam's published ones; every man you did not change follows his.`,
    );
  const bad = l ? l.problems : ["the Console's inputs were not published with this slate"];
  if (bad.length)
    out.push(
      `Public site: your own changes could not be worked into the minutes, so the published figures are shown (${bad.join("; ")}).`,
    );
  return out;
}

// ---------- the page's send, answered here ----------
const refuse = (status, code, message) => ({ status, body: { error: { code, message } } });
/** POST /api/minutes/<slate>/team/<TEAM> as the page sends it: { action: "depth", moves }, { action: "role", marks, base }, { action: "in", id } or { action: "minutes", id, value }, judged by the app's own checks: { status, body }. Kept in this browser only. */
export function answerMinutes(slate, team, text, nowMs) {
  let b;
  try {
    b = JSON.parse(text ?? "");
  } catch {
    return refuse(400, "BAD_JSON", "Body is not valid JSON.");
  }
  const l = laid(slate);
  if (!l)
    return refuse(
      409,
      "SITE_NO_INPUTS",
      "The Console's inputs were not published with this slate, so his role and minutes cannot be worked here.",
    );
  if (!l.inputs.teams?.[team]) return refuse(404, "NO_TEAM", `${team} is not on this slate.`);
  const published = JSON.parse(kept.text).teams[team];
  if (!published.tier || published.tier.missing)
    return refuse(
      409,
      "SITE_NO_INPUTS",
      `${team}'s minutes inputs were not published (${published.tier?.missing ?? "no reason given"}), so his role and minutes cannot be worked here.`,
    );
  const when = new Date(nowMs).toISOString(),
    mine = readMine(slate).teams[team] ?? noTeam(),
    t = l.work.get(team)?.t ?? published;
  if (b?.action === "depth") return saveDrags({ slate, team, when, mine, t, published }, b);
  if (b?.action === "role") return saveRole({ slate, team, when, mine, t, published }, b);
  if (!["in", "minutes"].includes(b?.action))
    return refuse(
      400,
      "SITE_APP_ONLY",
      "That change is made in the app; the public site keeps your depth chart, role marks, your In and your typed minutes.",
    );
  try {
    return saveEdit({ slate, team, when, mine, t, published }, b);
  } catch (e) {
    if (!(e instanceof MinutesError)) throw e;
    return refuse(e.code === "MINUTES_REFUSED" ? 409 : 400, e.code, e.message);
  }
}

/** His whole list of depth-chart moves, checked as the app's route checks it (server/minutes/route.js). */
function saveDrags({ slate, team, when, mine, t, published }, b) {
  const D = published.tier.depth;
  if (!D) return refuse(409, "SITE_NO_INPUTS", `${team}'s depth chart was not published, so it cannot be moved here.`);
  const why = badMoves(b.moves);
  if (why) return refuse(400, "MINUTES_BAD_BODY", `The depth-chart moves are not well formed: ${why}.`);
  const known = new Set([...Object.keys(D.names ?? {}), ...Object.values(t.tier.men).map((m) => m.key)]),
    stranger = b.moves.find((m) => !known.has(m.key));
  if (stranger) return refuse(400, "MINUTES_BAD_BODY", `${stranger.key.slice(0, 40)} is not a man of ${team}'s chart.`);
  const moves = b.moves.map((m) => (m.at ? m : { ...m, at: when }));
  writeMine(slate, team, { ...mine, depth: diffMoves(moves, D.moves) });
  return { status: 200, body: { team, depth_moves: moves, saved_at: when } };
}

function saveRole({ slate, team, when, mine, t, published }, b) {
  const why = roleBodyProblem(b);
  if (why) return refuse(400, "MINUTES_BAD_BODY", why);
  const was = publishedMarks(published.tier, slate),
    live = mergeMarks(was, mine.marks),
    names = t.tier.depth?.names ?? {},
    keys = new Set(Object.values(t.tier.men).map((m) => m.key));
  const tonight = new Set(
    t.men
      .filter((p) => p.board)
      .map((p) => t.tier.men[p.id]?.key)
      .filter(Boolean),
  );
  const next = rolesToSave(b, { team, slate, at: when, live, tonight, knows: (k) => keys.has(k) || has(names, k) });
  if (!next.marks) return refuse(next.status, next.code, next.why);
  const marks = diffMarks(next.marks, was, mine.marks),
    now = mergeMarks(was, marks);
  writeMine(slate, team, { ...mine, marks });
  return { status: 200, body: { team, role_marks: now, stamp: marksStamp(now), saved_at: when } };
}

function saveEdit({ slate, team, when, mine, t, published }, b) {
  const edit = checkBody(b, new Set(t.men.filter((p) => p.board).map((p) => p.id))),
    pub = editsOf(slate)[team] ?? emptyTeamEdits(),
    w = workTeam(t, touchedTeams(slate).get(team)?.calls ?? NO_CALLS);
  const men = Object.fromEntries(Object.values(t.tier.men).map((m) => [m.key, { name: m.name }])),
    keyOf = new Map(Object.entries(t.tier.men).map(([id, m]) => [id, m.key]));
  const { rec } = applyEdit(
    {
      chart: { men },
      rec: mergeEdits(pub, mine),
      keyOf,
      newsOut: new Set(published.feed_outs ?? published.tonight),
      outIds: w.outs,
      roleOf: (id) => w.plan.plan.byId.get(id)?.tier ?? null,
    },
    edit,
    when,
  );
  const id = edit.id,
    next = { ...mine, status: { ...mine.status }, min: { ...mine.min } };
  if (edit.action === "in") {
    const state = (r) => (r.in.includes(id) ? "in" : r.out.includes(id) ? "out" : null);
    if (state(rec) === state(pub)) delete next.status[id];
    else next.status[id] = state(rec);
  } else if (edit.value === null) delete next.min[id];
  else next.min[id] = { value: edit.value, at: when, role: w.plan.plan.byId.get(id)?.tier ?? null };
  writeMine(slate, team, next);
  layEdits(slate);
  return { status: 200, body: { team, saved_at: when } };
}
