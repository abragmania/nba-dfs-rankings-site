// Our projected-ownership model for DraftKings classic NBA, graded against TwoGun's projected ownership on the nights we hold actual ownership (Adam 5:04 PM 12-01: "Shouldn't we take
// some sort of shot at an ownership model? (Even if it's just better than twogun, taht wuould be helpful -- he's not very good at ownership)"; ruled it goes on the board only if it beats
// TwoGun). Pure functions only (features, fit, predict, leave-one-night-out, grade): tools/ownership_backtest.mjs reads the data and prints the grade, tools/ownership_fit.mjs fits the live model
// and server/ownership/live.js applies it to the board (Adam 9:58 AM 12-02, "Q17 ok": our own column beside TwoGun's Own %). The one copy; it lived in tools/ until the board needed it.
// The model: a conditional logit per slate (each man's share of the slate's 800% is a softmax of a linear score), fit by Newton's method on the multinomial log-loss with an L2 penalty
// toward a prior (zero for the standalone model; TwoGun's own ownership, coefficient 1, for the correction model), its penalty chosen by an inner leave-one-night-out on the training
// nights only. A man our feeds have Out at lock is predicted 0%. Every prediction is normalized to 800% with no man over 100%.
import { nameKey } from "../lib/names.js";
import { manOnTeam } from "../lib/on-team.js";
import {
  EXTRA_FEATURES,
  extraFeatures,
  SOLO_EXTRA,
  soloFeatures,
  TEAM_FEATURES,
  teamFeatures,
  FORM_FEATURES,
  formFeatures,
} from "./features.js";
import { LEFT_OUT } from "./inputs.js";
import { PAST_OWN_FEATURES, pastOwnFeatures } from "./past-own.js"; // sticky chalk and the chalky boom (Adam 10:49 AM 12-23, question O-17)
import { riseRows, riseRule, riseLoss, addRise } from "./rises.js";
import { zRange, clampRow, ceilingOf, ceilingFor, easeTop, easeEvenly } from "./guards.js"; // question O-7: the input clamp and the slate-size ceiling, each off unless the fit asks

export const TOTAL = 800; // 8 roster slots, each 100% of lineups
export const CAP = 100;
// Adam 1:47-1:49 PM 12-02: "i dont understand why our minutes or twoguns minutes would have ANYTHING to do with ownership; projections will drive ownership", "% of optimizations they
// land in", "position scarcity", "projections per salary, projections vs position": no minutes input; the optimal-lineup share (opt-share.js), the value and projection ranks on the
// slate, and his value and projection against the men at his positions (within his salary band, and his projection over all salaries).
/** The inputs featureRow gives, in its order. */
export const ROW_FEATURES = Object.freeze([
  "value",
  "proj",
  "salary",
  "implied",
  "value_x_games",
  "proj_x_games",
  "opt_share",
  "opt_log",
  "value_rank",
  "proj_rank",
  "pos_band_value_rank",
  "pos_band_value_gap",
  "pos_proj_rank",
  "pos_proj_gap",
  "pos_band_proj_rank",
  "pos_band_proj_gap",
]);
/** Every input a feature set may name: featureRow's, then the slot-scarcity and other inputs of features.js (Adam 9:30-9:31 AM 12-03), then AB-Own-Solo%'s (Adam 1:10 PM 12-03), then AB%'s team inputs (issue O-2, Adam 2:17 PM 12-08), then the rising model's recent games (inputs.js), then his last slate's ownership against ours and his boom there (past-own.js). */
export const ALL_FEATURES = Object.freeze([
  ...ROW_FEATURES,
  ...EXTRA_FEATURES,
  ...SOLO_EXTRA,
  ...TEAM_FEATURES,
  ...FORM_FEATURES,
  ...PAST_OWN_FEATURES,
]);
/**
 * The graded feature sets: base, the slate's own figures with no minutes input; field, base plus the optimal-lineup share and the ranks and gaps; scarcity, field plus the slot-scarcity
 * inputs by DraftKings slot, the value and salary bends, the punts and his past (features.js; Adam 9:30-9:31 AM 12-03, the lead 12-03).
 */
export const FEATURE_SETS = Object.freeze({
  base: Object.freeze(ROW_FEATURES.slice(0, 6)),
  field: ROW_FEATURES,
  scarcity: Object.freeze([...ROW_FEATURES, ...EXTRA_FEATURES]),
});
/**
 * AB-Own-Solo%'s input groups (Adam 1:10 PM 12-03, the six he named, then the optimal-lineup share and the recency and star inputs the lead asked to keep if they still help), each read
 * on our own projection, with salary always in (SOLO_CORE). Graded alone and dropped from the whole by tools/ownership_backtest.mjs --solo.
 */
export const SOLO_GROUPS = Object.freeze({
  raw: Object.freeze(["proj", "proj_x_games", "proj_rank", "slot_proj_rank", "proj_h3", "proj_h4", "proj_h5"]),
  value: Object.freeze([
    "value",
    "value_x_games",
    "value_rank",
    "slot_value_rank",
    "value_h45",
    "value_h55",
    "value_h65",
    "sal_h4",
    "sal_h6",
    "sal_h8",
    "sal_h10",
    "punt_value",
  ]),
  scarcity: Object.freeze([
    "gap_PG",
    "gap_SG",
    "gap_SF",
    "gap_PF",
    "gap_C",
    "slot_gap",
    "slot_subs",
    "slot_flex",
    "pos_band_value_rank",
    "pos_band_value_gap",
    "pos_proj_rank",
    "pos_proj_gap",
    "pos_band_proj_rank",
    "pos_band_proj_gap",
  ]),
  game: Object.freeze(["implied", "game_total", "team_fav"]),
  // Adam 1:23-1:38 PM 12-05: newly starting cut from both models (item 3); the usage Out teammates free in place of the plain minutes freed (item 7, kept on its held-out grade)
  injury: Object.freeze(["inj_gain", "inj_outs", "inj_usage"]),
  timing: Object.freeze(["inj_late", "inj_late_gain"]),
  share: Object.freeze(["opt_share", "opt_log"]),
  recency: Object.freeze(["recent_last", "recent_3"]),
  star: Object.freeze(["star_avg", "avg_vs_proj", "star_x_punt"]),
  // issue O-2 (Adam's yes 2:17 PM 12-08): the game's spread, the team's share of the slate's projection, the team's value bunched in its best one and two men (features.js teamFeatures)
  team: TEAM_FEATURES,
});
export const SOLO_CORE = Object.freeze(["salary"]);
/** A solo feature set from group names: salary, then each group's inputs in SOLO_GROUPS order. Pure. */
export const soloSet = (groups) =>
  Object.freeze([
    ...SOLO_CORE,
    ...Object.keys(SOLO_GROUPS)
      .filter((g) => groups.includes(g))
      .flatMap((g) => SOLO_GROUPS[g]),
  ]);
/**
 * The groups AB-Own-Solo% reads live (the fit file records its inputs; fit-file.js checkSolo checks them): the groups whose drop raised the held-out error (tools/ownership_solo.mjs,
 * per-game reads, 23 nights, 12-03): value, game totals, injuries, recency and star; and, on Adam's ruling (2:50 PM 12-05: "that's what determines who optimizes well; it's optimizing
 * for total points"), raw projected points and the optimal-lineup share on our own projection (solo-live.js soloPool: no TwoGun figure), both in regardless of the 12-03 small-sample
 * grade, and positional scarcity (Adam 3:19 PM 12-05). Not shipped: injury timing (its drop moved the error by under 0.01, and its news log is on one machine only, so the public
 * site could not read it). The figures are in the 12-03 and 12-05 builder reports.
 * The game group is fitted on the line each night carried, ESPN's or TwoGun's (Adam 10:27 AM 12-04: "they're Vegas-issued lines"); the live board reads ESPN's only, and the fit
 * counts its nights by source (tools/ownership_fit.mjs gameLinesOf), named at the foot.
 */
// Adam 3:19 PM 12-05: positional scarcity in too (the slot-scarcity inputs, features.js), on its 25-night held-out grade of 12-05
// issue O-2 (Adam's yes 2:17 PM 12-08, G96): the team inputs, on 27 GPP nights held out (nestedFolds then the lineup-math step): mean per-night error per man 3.27 -> 3.09 (lower on
// 21 of 27 nights), mean team-night total miss 24.1 -> 20.6 (lower on 22 of 27); the 12-08 builder report
export const SOLO_SHIPPED = Object.freeze([
  "raw",
  "value",
  "scarcity",
  "game",
  "injury",
  "share",
  "recency",
  "star",
  "team",
]);
export const SOLO_FEATURES = soloSet(SOLO_SHIPPED);
/** AB-Own-Solo%'s model while the board's share on our projection is not worked out: the same groups without the share. */
export const SOLO_FALLBACK = soloSet(SOLO_SHIPPED.filter((g) => g !== "share"));
// Adam 10:49 AM 12-23 (question O-17, "both"): the rising model also reads his last slate's real ownership against what AB% said then, and whether he boomed there as chalk (past-own.js)
const risingOf = (features) =>
  Object.freeze([...features.filter((f) => !Object.hasOwn(LEFT_OUT, f)), ...FORM_FEATURES, ...PAST_OWN_FEATURES]);
/**
 * AB%'s models by the NBADFS_OWN_INPUTS setting (inputs.js): "today", the inputs in use to 12-18; "rising", the live one, no salary input and the fit held to the condition that more projection never lowers a
 * man's AB% (rises, fitModel's). Each with its fallback while the optimal-lineup share is not worked out.
 */
export const SOLO_MODELS = Object.freeze({
  today: Object.freeze({ features: SOLO_FEATURES, fallback: SOLO_FALLBACK, rises: false }),
  rising: Object.freeze({ features: risingOf(SOLO_FEATURES), fallback: risingOf(SOLO_FALLBACK), rises: true }),
});
/**
 * Input lists of fits made before the newest change of inputs, still read as they are (fit-file.js checkSolo marks them stale) while the app fits again, so a change of inputs never
 * blanks AB% (code review 12-23): the rising model as it stood 12-18 to 12-23, before its last-slate inputs. Never fitted: inputsSetting names only SOLO_MODELS.
 */
const risingBefore = (features) =>
  Object.freeze([...features.filter((f) => !Object.hasOwn(LEFT_OUT, f)), ...FORM_FEATURES]);
export const SOLO_OLD = Object.freeze({
  rising_12_18: Object.freeze({
    features: risingBefore(SOLO_FEATURES),
    fallback: risingBefore(SOLO_FALLBACK),
    rises: true,
  }),
});
/** Which of SOLO_MODELS a fit's input list is, or null. Pure. */
export const soloModelOf = (features) =>
  Object.keys(SOLO_MODELS).find(
    (k) => Array.isArray(features) && SOLO_MODELS[k].features.join(",") === features.join(","),
  ) ?? null;
/**
 * The old Comb% model's set, read now only by the lab tools (tools/ownership_backtest.mjs, tools/ownership_solo.mjs): Comb% has no model since Adam 3:11 PM 12-05. It was scarcity (the lead 12-03: chosen among the graded sets on the nights' own leave-one-
 * night-out error, as the fit chooses its penalty; held out inside AB-Own% on 23 nights, per-game reads, it beat field's 2.18 / 7.33, figures in the 12-03 builder report).
 */
export const FEATURES = FEATURE_SETS.scarcity;
export const POSITIONS = Object.freeze(["PG", "SG", "SF", "PF", "C"]); // DraftKings' own positions; G, F and UTIL are slots, not positions
export const BAND_EDGES = Object.freeze([4000, 6000, 8000]); // salary bands: under $4K, $4K-6K, $6K-8K, $8K and up
const VALUE_GAP_CLIP = 3; // value points per $1K; a man alone at his position in his band reads as this far ahead
const PROJ_GAP_CLIP = 15; // fantasy points
const OPT_FLOOR = 0.02; // log(share + this): a man in no optimal lineup stays finite
export const LAMBDAS = Object.freeze([0.0001, 0.001, 0.01, 0.1, 1, 10]); // the first grade (12-02) chose the grid's ends on every fold, so it spans further
export const ALPHAS = Object.freeze([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
export const SHAPES = Object.freeze(["twogun", "standalone", "correction", "blend"]);
export const TG_OFFSET = 0.5; // log(TwoGun's own + 0.5): a man TwoGun has at 0% stays finite
const BIG = 10; // the grade's "owned 10%+" line
const BASE_GAMES = 6;

/** Water-fill to `total` with no value over `cap`: negatives and non-numbers count 0; all zero spreads evenly. Pure. */
export function normalize800(vals, { total = TOTAL, cap = CAP } = {}) {
  const v = vals.map((x) => (Number.isFinite(x) && x > 0 ? x : 0)),
    out = new Array(v.length).fill(0);
  if (!v.length) return out;
  if (cap * v.length < total) throw new Error(`${v.length} men cannot hold ${total}% at ${cap}% each`);
  let free = v.map((_, i) => i),
    rest = total;
  while (free.length) {
    const s = free.reduce((a, i) => a + v[i], 0);
    const k = s > 0 ? rest / s : null;
    const share = (i) => (k == null ? rest / free.length : v[i] * k);
    const over = free.filter((i) => share(i) > cap);
    if (!over.length) {
      for (const i of free) out[i] = share(i);
      return out;
    }
    for (const i of over) out[i] = cap;
    rest -= cap * over.length;
    const gone = new Set(over);
    free = free.filter((i) => !gone.has(i));
  }
  return out;
}

/**
 * The actual ownership joined to the board men: exact name key (names.js nameKey, one board man only), else the near-name rule over the whole board (soleNear: exactly one unjoined man
 * fits; the ownership file carries no team, so the team step of the rule cannot run and each near join is listed), else unmatched with why. A board man no row joins is 0% (no lineup had him).
 * rows: [{ name, pct }]. Returns { actual: [pct per board man], exact, near: [{ name, board }], unmatched: [{ name, pct, why }], unmatched_pct, shared: [board indexes whose name key
 * another board man shares: no row joins them, so the caller leaves them ungraded and counts them] }. Pure.
 */
export function matchOwnership(boardNames, rows) {
  const byKey = new Map();
  boardNames.forEach((n, i) => {
    const k = nameKey(n);
    byKey.set(k, byKey.has(k) ? -1 : i);
  });
  const shared = boardNames.map((n, i) => (byKey.get(nameKey(n)) === -1 ? i : -1)).filter((i) => i >= 0);
  const actual = new Array(boardNames.length).fill(0),
    hit = new Array(boardNames.length).fill(false),
    rest = [],
    unmatched = [],
    near = [];
  let exact = 0;
  for (const r of rows) {
    const i = byKey.get(nameKey(r.name));
    if (i === -1) unmatched.push({ name: r.name, pct: r.pct, why: "two board men share his name" });
    else if (i != null && hit[i])
      unmatched.push({ name: r.name, pct: r.pct, why: "a second ownership row with the same name" });
    else if (i != null) {
      actual[i] = r.pct;
      hit[i] = true;
      exact++;
    } else rest.push(r);
  }
  const taken = new Set(rows.map((r) => nameKey(r.name)));
  for (const r of rest) {
    const cands = boardNames.map((name, i) => ({ name, i })).filter((c) => !hit[c.i]);
    // the one identity resolver (server/lib/on-team.js): the alias book, a nickname spelling, then one near name. The ownership file names no team, so the whole board is asked as one list
    const s = manOnTeam(cands, r.name, null, {
      idOf: (c) => c.i,
      taken: new Set([...taken].filter((k) => k !== nameKey(r.name))),
    });
    if (s?.hit) {
      actual[s.hit.i] = r.pct;
      hit[s.hit.i] = true;
      near.push({ name: r.name, board: s.hit.name });
      continue;
    }
    unmatched.push({
      name: r.name,
      pct: r.pct,
      why: s?.refused
        ? `more than one board man has a near name (${s.refused.ambiguous.join(", ")})`
        : "not on TwoGun's board as of the pre-lock read",
    });
  }
  return {
    actual,
    exact,
    near,
    unmatched,
    unmatched_pct: Math.round(unmatched.reduce((a, u) => a + u.pct, 0) * 100) / 100,
    shared,
  };
}

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

/** His salary band: 0 under $4K, 1 for $4K-6K, 2 for $6K-8K, 3 for $8K and up. Pure. */
export const bandOf = (salary) => BAND_EDGES.filter((e) => salary >= e).length;
/** His DraftKings positions (PG, SG, SF, PF, C) from the row's positions, else from his roster slots; [] with none. Pure. */
export const positionsOf = (m) => [
  ...new Set(
    [...(Array.isArray(m?.positions) && m.positions.length ? m.positions : (m?.roster_positions ?? []))].filter((p) =>
      POSITIONS.includes(p),
    ),
  ),
];

/**
 * Each value's rank in its group, 1 the highest (tied values share the better rank), and how far it is above the best other value at or below it (a tie: 0; the last of several: 0;
 * a man alone in his group: `alone`). vals: numbers. Returns [{ rank, gap }]. Pure.
 */
export function rankGap(vals, alone = 0) {
  const sorted = [...vals].sort((a, b) => b - a),
    at = new Map(); // value -> { first: its first place high to low, count }: one sort, so a board build stays quick
  sorted.forEach((v, k) => {
    const e = at.get(v);
    if (e) e.count++;
    else at.set(v, { first: k, count: 1 });
  });
  return vals.map((v) => {
    const e = at.get(v),
      next = sorted[e.first + e.count];
    return { rank: e.first + 1, gap: vals.length === 1 ? alone : e.count > 1 || next === undefined ? 0 : v - next };
  });
}

/**
 * The slate-relative inputs of the men playing (Out men: null), each { value_rank, proj_rank, pos_band_value, pos_proj, pos_band_proj } with the last three { rank, gap } at the
 * position where his rank is best (then the larger gap): value per $1K among the men at his position in his salary band (the scarcity Adam named), and projection among the men at
 * his position over all salaries and within his band. men: [{ salary, proj, positions, out }]. Pure.
 */
export function slateRanks(men) {
  const live = men.map((m, i) => (m.out ? -1 : i)).filter((i) => i >= 0),
    val = (m) => m.proj / (m.salary / 1000);
  const vr = rankGap(live.map((i) => val(men[i]))),
    pr = rankGap(live.map((i) => men[i].proj));
  const out = men.map(() => null);
  live.forEach((i, k) => {
    out[i] = {
      value_rank: vr[k].rank,
      proj_rank: pr[k].rank,
      pos_band_value: null,
      pos_proj: null,
      pos_band_proj: null,
    };
  });
  const pos = new Map(live.map((i) => [i, positionsOf(men[i])]));
  const group = (key, figure, alone, field) => {
    const groups = new Map();
    for (const i of live)
      for (const p of pos.get(i)) {
        const g = key(p, men[i]);
        groups.set(g, [...(groups.get(g) ?? []), i]);
      }
    for (const ids of groups.values()) {
      const rg = rankGap(
        ids.map((i) => figure(men[i])),
        alone,
      );
      ids.forEach((i, k) => {
        const cur = out[i][field];
        if (!cur || rg[k].rank < cur.rank || (rg[k].rank === cur.rank && rg[k].gap > cur.gap)) out[i][field] = rg[k];
      });
    }
  };
  group((p, m) => `${p}|${bandOf(m.salary)}`, val, VALUE_GAP_CLIP, "pos_band_value");
  group(
    (p) => p,
    (m) => m.proj,
    PROJ_GAP_CLIP,
    "pos_proj",
  );
  group(
    (p, m) => `${p}|${bandOf(m.salary)}`,
    (m) => m.proj,
    PROJ_GAP_CLIP,
    "pos_band_proj",
  );
  return out;
}

/**
 * One man's feature row (ALL_FEATURES order): value (TwoGun's projection per $1K), projection /10, salary /1000, his team's implied points less the slate's mean /10 (0 when none), value and
 * projection times log(games / 6) (slate size), his optimal-lineup share and log(share + 0.02) (0 when the night has none), then log of each rank (1 the best: 0) and each gap
 * (value gaps clipped to 3, projection gaps to 15 and /10). A man at no known position reads rank 1 with no gap at his position. m: { salary, proj, implied, opt_share };
 * r: slateRanks' entry; ctx: { games, impliedMean }. Pure.
 */
export function featureRow(m, r, ctx) {
  const value = m.proj / (m.salary / 1000),
    proj = m.proj / 10,
    lg = Math.log(ctx.games / BASE_GAMES);
  const implied =
    Number.isFinite(m.implied) && Number.isFinite(ctx.impliedMean) ? (m.implied - ctx.impliedMean) / 10 : 0;
  const share = Number.isFinite(m.opt_share) ? m.opt_share : 0,
    lr = (x) => Math.log(x?.rank ?? 1),
    gap = (x, clip, scale) => Math.min(clip, Math.max(0, x?.gap ?? 0)) / scale;
  return [
    value,
    proj,
    m.salary / 1000,
    implied,
    value * lg,
    proj * lg,
    share,
    Math.log(share + OPT_FLOOR),
    Math.log(r.value_rank),
    Math.log(r.proj_rank),
    lr(r.pos_band_value),
    gap(r.pos_band_value, VALUE_GAP_CLIP, 1),
    lr(r.pos_proj),
    gap(r.pos_proj, PROJ_GAP_CLIP, 10),
    lr(r.pos_band_proj),
    gap(r.pos_band_proj, PROJ_GAP_CLIP, 10),
  ];
}

/**
 * A night ready to fit: { night, games, men: [{ ...man, x: the features named (an Out man: zeros, never read), lt: log(tg_own + 0.5) }], actual }. input: { night, games, men: [{ name,
 * team, salary, proj, tg_own, implied, positions, opt_share, out }], actual: [pct per man] (the graded contest), secondary }; features: names from ALL_FEATURES (default the live set). rises: also the rows
 * of the more-projection condition (rises.js), for a night that is fitted on under it. Pure.
 */
export function prepareNight(input, { features = FEATURES, rises = false } = {}) {
  const at = features.map((f) => ALL_FEATURES.indexOf(f));
  if (at.some((j) => j < 0))
    throw new Error(`unknown ownership feature: ${features.filter((f, k) => at[k] < 0).join(", ")}`);
  const imp = input.men.map((m) => m.implied).filter(Number.isFinite),
    ctx = { games: input.games, impliedMean: imp.length ? mean(imp) : null },
    rk = slateRanks(input.men);
  const exAt = ROW_FEATURES.length,
    soloAt = exAt + EXTRA_FEATURES.length,
    teamAt = soloAt + SOLO_EXTRA.length,
    formAt = teamAt + TEAM_FEATURES.length,
    ownAt = formAt + FORM_FEATURES.length; // features.js blocks, each worked out only when the set names one of its inputs
  const named = (a, b) => at.some((j) => j >= a && j < b),
    zeros = (n) => new Array(n).fill(0);
  const ex = named(exAt, soloAt) ? extraFeatures(input.men) : null,
    so = named(soloAt, teamAt) ? soloFeatures(input.men, input.absent ?? null) : null,
    tm = named(teamAt, formAt) ? teamFeatures(input.men) : null,
    fm = named(formAt, ownAt) ? formFeatures(input.men) : null;
  const po = named(ownAt, Infinity) ? pastOwnFeatures(input.men) : null; // laid on each man by the caller (past-own.js pastOwnInputs), never worked out from tonight's figures
  const night = {
    ...input,
    men: input.men.map((m, i) => {
      const x = rk[i] ? featureRow(m, rk[i], ctx) : null;
      const full = x
        ? [
            ...x,
            ...(ex ? ex[i] : zeros(EXTRA_FEATURES.length)),
            ...(so ? so[i] : zeros(SOLO_EXTRA.length)),
            ...(tm ? tm[i] : zeros(TEAM_FEATURES.length)),
            ...(fm ? fm[i] : zeros(FORM_FEATURES.length)),
            ...(po ? po[i] : zeros(PAST_OWN_FEATURES.length)),
          ]
        : null;
      return { ...m, x: at.map((j) => (full ? full[j] : 0)), lt: Math.log(m.tg_own + TG_OFFSET) };
    }),
  };
  if (!rises) return night;
  const raised = (i, points) => input.men.map((m, k) => (k === i ? { ...m, proj: m.proj + points } : m));
  return {
    ...night,
    rises: riseRows(night, (i, points) =>
      prepareNight({ ...input, men: raised(i, points) }, { features }).men.map((m) => m.x),
    ),
  };
}

const designOf = (m, useTg) => (useTg ? [m.lt, ...m.x] : m.x);
/** Column means and spreads over the training rows of men not Out; column 0 of the correction model (TwoGun's log ownership) is left as is (mean 0, spread 1), so its prior of 1 means TwoGun. */
function scaling(nights, useTg) {
  const rows = nights.flatMap((n) => n.men.filter((m) => !m.out).map((m) => designOf(m, useTg))),
    d = rows[0]?.length ?? 0,
    mu = [],
    sd = [];
  for (let j = 0; j < d; j++) {
    if (useTg && j === 0) {
      mu.push(0);
      sd.push(1);
      continue;
    }
    const c = rows.map((r) => r[j]),
      m = mean(c),
      s = Math.sqrt(mean(c.map((x) => (x - m) ** 2)));
    mu.push(m);
    sd.push(s > 1e-9 ? s : 1);
  }
  return { mu, sd };
}

/** Solve A x = b by Gaussian elimination with partial pivoting (A small and positive definite here). Pure. */
export function solve(A, b) {
  const n = b.length,
    M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) throw new Error("singular system in the ownership fit");
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Each night's design rows (scaled) and target shares over the men not Out (the actual normalized to sum 1); a night whose men not Out hold no ownership is left out. */
function fitData(nights, useTg, sc) {
  return nights
    .map((n) => {
      const keep = n.men.map((m, i) => (m.out ? -1 : i)).filter((i) => i >= 0),
        tot = keep.reduce((s, i) => s + n.actual[i], 0);
      return {
        X: keep.map((i) => Float64Array.from(designOf(n.men[i], useTg), (v, j) => (v - sc.mu[j]) / sc.sd[j])),
        t: keep.map((i) => n.actual[i] / (tot || 1)),
        ok: tot > 0,
      };
    })
    .filter((d) => d.ok);
}

const softmax = (f) => {
  const mx = Math.max(...f),
    e = f.map((v) => Math.exp(v - mx)),
    s = e.reduce((a, v) => a + v, 0);
  return e.map((v) => v / s);
};
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

/** The penalized loss, gradient and Hessian at w: mean over nights of -sum t log s, plus lambda * |w - prior|^2, plus what the more-projection condition adds (rule: rises.js riseRule's, or null). */
function lossGradHess(data, w, prior, lambda, rule) {
  // code review 12-03 (the refit's 30-minute limit): plain loops over typed rows; each night's sums are made whole, then divided by the night count once (the same sums, rounded
  // in another order: weights agree to about 1e-13; with the warm starts the grade took 133 s against 499 s on 23 nights, the same TwoGun weight and errors)
  const d = w.length,
    g = new Array(d).fill(0),
    H = Array.from({ length: d }, () => new Float64Array(d)),
    N = data.length || 1;
  const gn = new Float64Array(d),
    hn = Array.from({ length: d }, () => new Float64Array(d)),
    m = new Float64Array(d);
  let loss = 0;
  for (const { X, t } of data) {
    const s = softmax(X.map((x) => dot(x, w)));
    gn.fill(0);
    m.fill(0);
    for (const r of hn) r.fill(0);
    for (let i = 0; i < X.length; i++) {
      const x = X[i],
        si = s[i],
        di = si - t[i];
      loss -= t[i] * Math.log(Math.max(si, 1e-300));
      for (let j = 0; j < d; j++) {
        gn[j] += di * x[j];
        m[j] += si * x[j];
      }
      for (let a = 0; a < d; a++) {
        const Ha = hn[a],
          sa = si * x[a];
        for (let b = a; b < d; b++) Ha[b] += sa * x[b];
      }
    }
    for (let a = 0; a < d; a++) {
      const Ha = hn[a],
        Ho = H[a],
        ma = m[a];
      g[a] += gn[a] / N;
      for (let b = a; b < d; b++) Ho[b] += (Ha[b] - ma * m[b]) / N;
    }
  }
  if (rule) addRise(rule, w, g, H);
  for (let a = 0; a < d; a++) {
    for (let b = 0; b < a; b++) H[a][b] = H[b][a];
    H[a][a] += 2 * lambda;
    g[a] += 2 * lambda * (w[a] - prior[a]);
    loss += lambda * (w[a] - prior[a]) ** 2 * N;
  }
  return { loss: loss / N + (rule ? riseLoss(rule, w) : 0), g, H };
}

/** The penalized loss alone at w (lossGradHess's loss without the gradient and Hessian: the step halving reads only this, so a fit with many inputs stays quick). */
function lossAt(data, w, prior, lambda, rule) {
  const N = data.length || 1;
  let loss = 0;
  for (const { X, t } of data) {
    const f = X.map((x) => dot(x, w)),
      mx = Math.max(...f),
      lse = mx + Math.log(f.reduce((a, v) => a + Math.exp(v - mx), 0));
    f.forEach((v, i) => {
      if (t[i] > 0) loss -= t[i] * Math.max(v - lse, Math.log(1e-300));
    });
  }
  for (let a = 0; a < w.length; a++) loss += lambda * (w[a] - prior[a]) ** 2 * N;
  return loss / N + (rule ? riseLoss(rule, w) : 0);
}

/**
 * Fit on the training nights only: { useTg, lambda, w, mu, sd, iters }. useTg: the correction model (TwoGun's log ownership first, prior coefficient 1, the rest 0), else the standalone
 * model (prior 0). Newton steps with step halving while the loss rises; stops when a step moves no weight by 1e-7. clamp and ceiling (question O-7, guards.js): the model also carries
 * the range of its training rows' standardized inputs (zlo, zhi) and the slate-size ceiling from its training nights' real top men, which predictModel then applies; the weights are
 * the same either way. rises (standalone model only): the fit is held to the more-projection condition of rises.js, its rows on each training night (prepareNight rises); every
 * weight may still have either sign; its ceiling is the even one (guards.js easeEvenly). Pure.
 */
export function fitModel(
  train,
  { useTg = false, lambda = 0.01, maxIter = 60, start = null, clamp = false, ceiling = false, rises = false } = {},
) {
  if (!train.length) throw new Error("no training night");
  const sc = scaling(train, useTg),
    data = fitData(train, useTg, sc),
    d = sc.mu.length;
  if (rises && (useTg || !train.every((n) => Array.isArray(n.rises))))
    throw new Error("the ownership fit's nights were not prepared for the more-projection condition");
  const rule = rises ? riseRule(train, sc.sd) : null;
  const prior = new Array(d).fill(0);
  if (useTg) prior[0] = 1;
  // start: the weights of the same nights' fit at a nearby penalty (nestedFolds), so Newton starts close and needs fewer steps; the loss is convex, so it ends at the same weights
  let w = Array.isArray(start) && start.length === d && start.every(Number.isFinite) ? [...start] : [...prior],
    cur = lossGradHess(data, w, prior, lambda, rule),
    iters = 0;
  for (; iters < maxIter; iters++) {
    const step = solve(cur.H, cur.g);
    let k = 1,
      wn = null;
    for (let h = 0; h < 30; h++, k /= 2) {
      wn = w.map((v, j) => v - k * step[j]);
      if (lossAt(data, wn, prior, lambda, rule) <= cur.loss + 1e-12) break;
    }
    const moved = Math.max(...step.map((s) => Math.abs(k * s)));
    w = wn;
    cur = lossGradHess(data, w, prior, lambda, rule);
    if (moved < 1e-7) break;
  }
  const ceil = ceiling ? ceilingOf(train) : null;
  return {
    useTg,
    lambda,
    w,
    mu: sc.mu,
    sd: sc.sd,
    iters,
    ...(clamp ? zRange(data.flatMap((n) => n.X)) : {}),
    ...(ceil ? { ceiling: rises ? { ...ceil, even: true } : ceil } : {}),
  };
}

/** The model's ownership for every man of a night: softmax of the scaled score over the men not Out, an Out man 0, normalized to 800% with none over 100%. Pure. */
export function predictModel(model, night) {
  return predictDetail(model, night).pred;
}

/**
 * predictModel with what the guards did (question O-7, guards.js; each only when the model carries it): { pred, clamped (men with an input held to the training range), eased (men
 * eased under the ceiling), ceiling (ceilingFor's for the night, or null) }. Pure.
 */
export function predictDetail(model, night) {
  const live = night.men.map((m, i) => (m.out ? -1 : i)).filter((i) => i >= 0),
    hold = Array.isArray(model.zlo) && Array.isArray(model.zhi);
  let clamped = 0;
  const f = live.map((i) => {
    const z = designOf(night.men[i], model.useTg).map((v, j) => (v - model.mu[j]) / model.sd[j]);
    if (!hold) return dot(z, model.w);
    const c = clampRow(z, model.zlo, model.zhi);
    if (c.moved) clamped++;
    return dot(c.z, model.w);
  });
  const sm = softmax(f),
    ceil = model.ceiling && Number.isFinite(night.games) ? ceilingFor(model.ceiling, night.games) : null;
  const ease = ceil?.even
    ? easeEvenly(
        sm.map((s) => s * TOTAL),
        ceil,
        { total: TOTAL },
      )
    : null;
  const eased =
    ceil && !ceil.even
      ? easeTop(
          sm.map((s) => s * TOTAL),
          ceil,
          normalize800,
          { total: TOTAL, max: CAP },
        )
      : ease;
  const out = new Array(night.men.length).fill(0),
    shared = eased ? eased.out : normalize800(sm); // code review 12-02: only the men playing share the 800%; an Out man stays 0
  live.forEach((i, k) => {
    out[i] = shared[k];
  });
  return { pred: out, clamped, eased: eased ? eased.eased.length : 0, ceiling: ceil };
}

/** Leave one night out: for each night, predictHeldOut(train, test) with train every other night (never the test night). [{ night, pred }]. Pure. */
export function leaveOneOut(nights, predictHeldOut) {
  return nights.map((test) => ({
    night: test.night,
    pred: predictHeldOut(
      nights.filter((n) => n !== test),
      test,
    ),
  }));
}

/** Pooled mean absolute error over every man of the given nights (preds: [pred arrays] in the same order). Pure. */
export function pooledMae(nights, preds) {
  let s = 0,
    n = 0;
  nights.forEach((night, k) =>
    night.actual.forEach((a, i) => {
      s += Math.abs(preds[k][i] - a);
      n++;
    }),
  );
  return n ? s / n : null;
}

/** TwoGun's blend weight applied: alpha * TwoGun + (1 - alpha) * ours, an Out man 0, normalized to 800. Pure. */
export function blendPred(night, ours, alpha) {
  return normalize800(night.men.map((m, i) => (m.out ? 0 : alpha * m.tg_own + (1 - alpha) * ours[i])));
}

/**
 * The penalty chosen by leave-one-out inside the training nights (the held-out night never seen): { lambda, mae, oof: [pred per training night], ceilings: [each night's ceiling from its
 * own leave-one-out fit, null with the guard off] }. guards: { clamp, ceiling } (fitModel's). lambda, mae and oof are as predictModel gives them (predictDetail's pred is the same number).
 */
export function tuneLambda(train, useTg, lambdas = LAMBDAS, guards = {}) {
  let best = null;
  for (const lambda of lambdas) {
    const detail = leaveOneOut(train, (tr, te) =>
        predictDetail(fitModel(tr, { useTg, lambda, ...guardOpts(guards) }), te),
      ).map((r) => r.pred),
      oof = detail.map((d) => d.pred),
      mae = pooledMae(train, oof);
    if (!best || mae < best.mae) best = { lambda, mae, oof, ceilings: detail.map((d) => d.ceiling) };
  }
  return best;
}

/**
 * The grade's folds from the one penalty search the fit already made (tuneLambda's answer): [{ pred, ceiling, lambda }] per night. Each night's prediction and ceiling come from a model
 * fitted on the other nights alone, never seeing that night; only the single penalty was chosen on all nights, so the grade can read very slightly low against nestedFolds, which
 * chooses the penalty again inside every fold (3,000 more fits; tools/ownership_solo.mjs and the back-tests still use it by hand). Pure.
 */
export function singleFolds(tuned) {
  return tuned.oof.map((pred, k) => ({ pred, ceiling: tuned.ceilings[k], lambda: tuned.lambda }));
}

/** The standalone model's prediction for one held-out night from its training nights alone, the penalty chosen by leave one night out inside them: { pred, ts (tuneLambda's) }. Pure. */
export function standaloneFor(train, test, lambdas = LAMBDAS) {
  const ts = tuneLambda(train, false, lambdas);
  return { pred: predictModel(fitModel(train, { useTg: false, lambda: ts.lambda }), test), ts };
}

/**
 * Every shape's prediction for one held-out night from the training nights alone: twogun (as published), standalone, correction, blend (TwoGun and the standalone model, its weight
 * chosen on the standalone model's inner out-of-fold predictions). Returns { preds: { shape: [pct] }, info: { lambda_standalone, lambda_correction, alpha } }. Pure.
 */
export function foldPredict(train, test, { lambdas = LAMBDAS, alphas = ALPHAS } = {}) {
  const { pred: standalone, ts } = standaloneFor(train, test, lambdas),
    tc = tuneLambda(train, true, lambdas);
  let alpha = null,
    am = Infinity;
  for (const a of alphas) {
    const m = pooledMae(
      train,
      train.map((n, k) => blendPred(n, ts.oof[k], a)),
    );
    if (m < am) {
      am = m;
      alpha = a;
    }
  }
  const correction = predictModel(fitModel(train, { useTg: true, lambda: tc.lambda }), test);
  // trainBlend: each training night's blend from its inner out-of-fold model, so a later step can read the range the training nights span (tools/ownership_backtest.mjs constrainedFold)
  return {
    preds: { twogun: test.men.map((m) => m.tg_own), standalone, correction, blend: blendPred(test, standalone, alpha) },
    info: { lambda_standalone: ts.lambda, lambda_correction: tc.lambda, alpha },
    trainBlend: train.map((n, k) => blendPred(n, ts.oof[k], alpha)),
  };
}

/** Average ranks (ties share their mean rank), 1-based. Pure. */
export function ranks(v) {
  const idx = v.map((x, i) => i).sort((a, b) => v[a] - v[b]),
    r = new Array(v.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
    for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

/** Spearman's rank correlation (Pearson on average ranks); null under 3 men or with no spread. Pure. */
export function spearman(a, b) {
  if (a.length < 3) return null;
  const ra = ranks(a),
    rb = ranks(b),
    ma = mean(ra),
    mb = mean(rb);
  let sab = 0,
    saa = 0,
    sbb = 0;
  for (let i = 0; i < ra.length; i++) {
    sab += (ra[i] - ma) * (rb[i] - mb);
    saa += (ra[i] - ma) ** 2;
    sbb += (rb[i] - mb) ** 2;
  }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
}

const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
/** One night graded: { n, mae, n10 (men owned 10%+), mae10, rho, sumAbs, sumAbs10 } for pred against actual. Pure. */
export function gradeNight(pred, actual) {
  let s = 0,
    s10 = 0,
    n10 = 0;
  actual.forEach((a, i) => {
    const e = Math.abs(pred[i] - a);
    s += e;
    if (a >= BIG) {
      s10 += e;
      n10++;
    }
  });
  return {
    n: actual.length,
    mae: actual.length ? s / actual.length : null,
    n10,
    mae10: n10 ? s10 / n10 : null,
    rho: spearman(pred, actual),
    sumAbs: s,
    sumAbs10: s10,
  };
}

/** The 10 worst misses over every night: [{ night, name, team, pred, actual, miss (pred - actual) }]. results: [{ night, men, actual, preds }]. Pure. */
export function worstMisses(results, shape, k = 10) {
  return results
    .flatMap((r) =>
      r.men.map((m, i) => ({
        night: r.night,
        name: m.name,
        team: m.team,
        pred: r2(r.preds[shape][i]),
        actual: r2(r.actual[i]),
        miss: r2(r.preds[shape][i] - r.actual[i]),
      })),
    )
    .sort((a, b) => Math.abs(b.miss) - Math.abs(a.miss) || a.name.localeCompare(b.name))
    .slice(0, k);
}

/** Pooled grade of one shape over the results' main contests (key "actual") or their secondary contests. Pure. */
function pooled(results, shape, pick) {
  let s = 0,
    n = 0,
    s10 = 0,
    n10 = 0;
  for (const r of results)
    for (const actual of pick(r)) {
      const g = gradeNight(r.preds[shape], actual);
      s += g.sumAbs;
      n += g.n;
      s10 += g.sumAbs10;
      n10 += g.n10;
    }
  return { n, mae: n ? r2(s / n) : null, n10, mae10: n10 ? r2(s10 / n10) : null };
}

/**
 * The whole grade: per shape the pooled error over all men and over men owned 10%+, the mean nightly rank correlation, the nights it beat TwoGun (lower error, all men and 10%+), the
 * 10 worst misses, and the secondary contests' pooled error; per night every shape's error. results: [{ night, men, actual, secondary: [[pct]], preds: { shape: [pct] } }]. Pure.
 */
export function gradeAll(results, shapes = SHAPES) {
  const byNight = results.map((r) => ({
    night: r.night,
    ...Object.fromEntries(
      shapes.map((s) => {
        const g = gradeNight(r.preds[s], r.actual);
        return [s, { mae: r2(g.mae), mae10: r2(g.mae10), n10: g.n10, rho: r2(g.rho) }];
      }),
    ),
  }));
  const summary = {};
  for (const s of shapes) {
    const rhos = byNight.map((b) => b[s].rho).filter((x) => x != null);
    const wins = byNight.filter((b) => b[s].mae < b.twogun.mae).length,
      wins10 = byNight.filter(
        (b) => b[s].mae10 != null && b.twogun.mae10 != null && b[s].mae10 < b.twogun.mae10,
      ).length;
    summary[s] = {
      ...pooled(results, s, (r) => [r.actual]),
      rho: r2(mean(rhos)),
      nights: byNight.length,
      wins_vs_twogun: wins,
      wins10_vs_twogun: wins10,
      secondary: pooled(results, s, (r) => r.secondary ?? []),
      worst: worstMisses(results, s),
    };
  }
  return { by_night: byNight, summary };
}

/**
 * Each night's standalone prediction strictly leave one night out, the penalty chosen again inside each outer fold on its training nights only: foldPredict's standalone path
 * (standaloneFor), without its correction model, which the grade does not read. features: the set the nights were prepared with. Returns [pred per night]. Pure.
 */
export function nestedStandalone(nights, { lambdas = LAMBDAS, warm = true } = {}) {
  return nestedFolds(nights, { lambdas, warm }).map((f) => f.pred);
}

/**
 * nestedStandalone with each fold's workings: [{ pred, lambda, mae, oof }] per night, as standaloneFor gives them for that night held out (lambda its chosen penalty, mae and oof its inner
 * leave-one-out grade and predictions over the other nights in their order). The same fits, each made once: the model on every night but j and k is the inner fit of outer fold k for
 * night j and of outer fold j for night k (the same nights in the same order, so the same numbers), which halves the refit's work (its 30-minute limit, refit.js). guards: { clamp,
 * ceiling } (question O-7): every fit, inner and outer, carries them from its own training nights only, so the held-out night never sets its own range or ceiling. Pure.
 */
export function nestedFolds(nights, { lambdas = LAMBDAS, warm = true, guards = {} } = {}) {
  const pair = new Map(),
    key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`),
    g = guardOpts(guards);
  // warm (code review 12-03, the refit's time): a pair's fit at each penalty starts from its fit at the penalty before it in the grid, the same nights; off, every fit starts at 0
  // under the more-projection condition (rises) a fit from 0 takes about 40 steps, so the first penalty's starts from the fit on every night: only a place to start, the loss being convex
  // with one lowest point, which each fit still reaches on its own nights alone
  const first = warm && g.rises ? fitModel(nights, { lambda: lambdas[0], ...g }) : null;
  const fitPair = (a, b, lambda) => {
    const k = `${key(a, b)}|${lambda}`,
      at = lambdas.indexOf(lambda),
      before = warm && at > 0 ? pair.get(`${key(a, b)}|${lambdas[at - 1]}`) : first;
    if (!pair.has(k))
      pair.set(
        k,
        fitModel(
          nights.filter((_, i) => i !== a && i !== b),
          { useTg: false, lambda, start: before?.w ?? null, ...g },
        ),
      );
    return pair.get(k);
  };
  return nights.map((test, k) => {
    const others = nights.map((_, i) => i).filter((i) => i !== k),
      train = others.map((i) => nights[i]);
    let best = null;
    for (const lambda of lambdas) {
      const oof = others.map((j) => predictModel(fitPair(j, k, lambda), nights[j])),
        mae = pooledMae(train, oof);
      if (!best || mae < best.mae) best = { lambda, mae, oof };
    }
    for (const j of others) if (j < k) for (const lambda of lambdas) pair.delete(`${key(j, k)}|${lambda}`); // fold k is the last to read the pairs of the nights before it
    // ceiling: the held-out night's slate-size ceiling from this fold's training nights (null with the guard off), the lineup-math step's per-man cap (solo-core.js soloHeldOut, question O-8)
    const d = predictDetail(fitModel(train, { useTg: false, lambda: best.lambda, ...g }), test);
    return { pred: d.pred, ceiling: d.ceiling, ...best };
  });
}

/** fitModel's options every fit of a grade carries, from { clamp, ceiling, rises } (anything but true is off). Pure. */
const guardOpts = (guards) => ({
  clamp: guards?.clamp === true,
  ceiling: guards?.ceiling === true,
  rises: guards?.rises === true,
});

/** Why a night cannot grade TwoGun (an empty or cold read is unknown, never zero; code review 12-02), or null: fewer than 8 men playing with TwoGun above 0, or TwoGun's total over them under 400%. Pure. */
export function emptyTgRead(night) {
  const tg = night.men
    .filter((m) => !m.out)
    .map((m) => m.tg_own)
    .filter((v) => Number.isFinite(v));
  const above = tg.filter((v) => v > 0).length,
    total = tg.reduce((a, v) => a + v, 0);
  if (above < 8) return `only ${above} men playing have TwoGun's ownership above 0`;
  if (total < 400) return `TwoGun's ownership over the men playing totals ${Math.round(total)}%, under 400%`;
  return null;
}

export const DROP_MIN_NIGHTS = 19; // the lead's threshold after the 12-02 code review: TwoGun is dropped only on at least this many graded nights
export const DROP_MARGIN = 0.01; // ... and only when ours is at least 1% lower on both errors

/**
 * Each refit's own grade (Adam 8:48 PM 12-02, Q25: "re-grade daily"; when TwoGun's number is dropped is the lead's rule after the 12-02 code review). preds: each night's standalone
 * prediction strictly out of sample (nestedStandalone). Over the nights whose TwoGun read is usable (emptyTgRead; the others left out, counted with why), pooled over all men and
 * over men owned 10%+: TwoGun as the board uses it (twogun: weight 1, Out men 0, scaled to 800%; twogun_raw as published), ours alone (weight 0) and the mix at each weight of the
 * grid. The weight on TwoGun: 0 when TwoGun is dropped (at least DROP_MIN_NIGHTS nights graded and ours at least DROP_MARGIN lower on both errors), else the grid's best mix
 * with TwoGun in it (a weight above 0; all men, then 10%+), with why it was not dropped. A figure that is not a finite number gives weight null and a problem. Errors to hundredths. Pure.
 */
export function gradeMix(nights, preds, { alphas = ALPHAS, minNights = DROP_MIN_NIGHTS, margin = DROP_MARGIN } = {}) {
  const leftOut = [],
    used = [];
  nights.forEach((n, k) => {
    const why = emptyTgRead(n);
    if (why) leftOut.push({ night: n.night, why });
    else used.push(k);
  });
  const score = (pick) => {
    let s = 0,
      n = 0,
      s10 = 0,
      n10 = 0;
    for (const k of used) {
      const g = gradeNight(pick(k), nights[k].actual);
      s += g.sumAbs;
      n += g.n;
      s10 += g.sumAbs10;
      n10 += g.n10;
    }
    return { mae: n ? s / n : null, mae10: n10 ? s10 / n10 : null, n, n10 };
  };
  const round = (x) => ({ ...x, mae: r2(x.mae), mae10: r2(x.mae10) });
  const twogun = score((k) => blendPred(nights[k], preds[k], 1)),
    twogunRaw = score((k) => nights[k].men.map((m) => m.tg_own)),
    ours = score((k) => blendPred(nights[k], preds[k], 0));
  // the mix kept when TwoGun is not dropped is the grid's best with TwoGun in it (a weight above 0): a 0 is reached only through the drop rule below (code review 12-02)
  let mix = null;
  for (const a of alphas.filter((x) => x > 0)) {
    const m = { ...score((k) => blendPred(nights[k], preds[k], a)), alpha: a };
    if (!mix || m.mae < mix.mae || (m.mae === mix.mae && m.mae10 < mix.mae10)) mix = m;
  }
  const base = {
    nights: used.length,
    left_out: leftOut,
    twogun: round(twogun),
    twogun_raw: round(twogunRaw),
    ours: round(ours),
    mix: round(mix),
  };
  // a prediction or actual that is not a number would be read as 0 by the 800% scaling, so it is caught here, never graded
  const unreadable = used.some((k) =>
    nights[k].men.some((m, i) => !m.out && (!Number.isFinite(preds[k]?.[i]) || !Number.isFinite(nights[k].actual[i]))),
  );
  const figures = unreadable ? [NaN] : [twogun.mae, twogun.mae10, ours.mae, ours.mae10, mix.mae, mix.mae10];
  if (!used.length || !figures.every(Number.isFinite))
    return {
      ...base,
      alpha: null,
      dropped: false,
      problem: !used.length
        ? "no night had a usable TwoGun read to grade"
        : unreadable
          ? "the grade has a figure that is not a number"
          : !Number.isFinite(twogun.mae10) || !Number.isFinite(ours.mae10)
            ? "no man was owned 10%+ on the graded nights, so the 10%+ error is unknown"
            : "the grade has a figure that is not a number",
    };
  const lower = (a, b) => a <= (1 - margin) * b;
  const why =
    used.length < minNights
      ? `only ${used.length} nights graded, under ${minNights}`
      : !lower(ours.mae, twogun.mae)
        ? "ours is not 1% lower than TwoGun on all men"
        : !lower(ours.mae10, twogun.mae10)
          ? "ours is not 1% lower than TwoGun on men owned 10%+"
          : null;
  return { ...base, alpha: why ? mix.alpha : 0, dropped: !why, why };
}

/** The best of our shapes by the grade: the lowest pooled error over all men (then over men owned 10%+), and whether it beats TwoGun on both. Pure. */
export function pickBest(summary, shapes = SHAPES.filter((s) => s !== "twogun")) {
  const best = [...shapes].sort((a, b) => summary[a].mae - summary[b].mae || summary[a].mae10 - summary[b].mae10)[0],
    tg = summary.twogun;
  return {
    best,
    beats_twogun_all: summary[best].mae < tg.mae,
    beats_twogun_10: summary[best].mae10 < tg.mae10,
    all_gain_pct: r2((100 * (tg.mae - summary[best].mae)) / tg.mae),
    ten_gain_pct: r2((100 * (tg.mae10 - summary[best].mae10)) / tg.mae10),
  };
}
