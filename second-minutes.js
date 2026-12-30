// The second minutes model's prediction: what one team's men get tonight from a model already fitted (server/minutes2/ fits it and is where every figure here comes from). Kept in this folder because the Console
// works its minutes in the browser, which is served server/board alone. Starters stand at their own figure, the bench at the learned model's, then the team is fitted to 240. Pure, no file or environment
// reads; tests/minutes2.test.mjs.
import { TEAM_MINUTES } from "./team-minutes.js?v=512d7f8b3916";
import { isNum } from "./is-num.js?v=512d7f8b3916";

/** A man's own figures the bench model reads, in the order it reads them: the first of features.js FEATURES, which says what each is. */
export const FORM_KEYS = Object.freeze([
  "avg10",
  "bench10",
  "play_share",
  "play10_share",
  "trend",
  "since_dnp",
  "season",
  "games",
  "start_share",
  "last",
  "out_streak",
]);
/** A man's form (features.js manForm) as plain numbers in FORM_KEYS order, and back. Pure. */
export const formRow = (form) => FORM_KEYS.map((k) => form[k]);
export const formOf = (row) => Object.fromEntries(FORM_KEYS.map((k, i) => [k, row[i]]));

export const ROTATION = 15; // an out man averaging this or more is a rotation man out

/** The team's side of tonight: { left, out_min, out_rot, supply } from its starters' figures, its available bench men's forms and its out men's forms. */
export function teamContext(starterFigures, benchForms, outForms) {
  return {
    left: TEAM_MINUTES - starterFigures.reduce((a, v) => a + v, 0),
    out_min: outForms.reduce((a, f) => a + f.avg10, 0),
    out_rot: outForms.filter((f) => f.avg10 >= ROTATION).length,
    supply: benchForms.reduce((a, f) => a + f.avg10, 0),
  };
}

/** One bench man's row for the model, in FEATURES order. */
export function benchRow(form, ctx) {
  const naive = ctx.supply > 0 ? (ctx.left * form.avg10) / ctx.supply : 0;
  return [...formRow(form), ctx.left, ctx.out_min, ctx.out_rot, ctx.supply, naive];
}

// A tree comes in two shapes: as gbm.js grows it, { f, thr, left, right } down to { leaf }, and as it is kept and sent (shortModel), [f, thr, left, right] down to a plain number.
const LEAF_DIGITS = 1e6;
const shortTree = (node) =>
  node.leaf === undefined
    ? [node.f, node.thr, shortTree(node.left), shortTree(node.right)]
    : Math.round(node.leaf * LEAF_DIGITS) / LEAF_DIGITS + 0; // + 0: never -0, which text would not keep

/**
 * The fitted model as it is kept on disk, sent to the browser and used for every figure: its trees as short arrays, each leaf rounded to 6 decimals. The thresholds stay whole: a rounded one could send a man who stands
 * right on it the other way. model: gbm.js fitGbm's. Pure.
 */
export const shortModel = (model) => ({ base: model.base, width: model.width, trees: model.trees.map(shortTree) });

/** Whether a tree, in either shape, can be walked for a row of `width` numbers. Pure. */
function treeStands(node, width) {
  if (isNum(node)) return true;
  if (node === null || typeof node !== "object") return false;
  if (!Array.isArray(node) && node.leaf !== undefined) return isNum(node.leaf);
  const [f, thr, left, right] = Array.isArray(node) ? node : [node.f, node.thr, node.left, node.right];
  return (
    Number.isInteger(f) && f >= 0 && f < width && isNum(thr) && treeStands(left, width) && treeStands(right, width)
  );
}
/** Whether a model read from a file is whole, every tree of it. Pure. */
export const modelStands = (model) =>
  isNum(model?.base) &&
  isNum(model.width) &&
  Array.isArray(model.trees) &&
  model.trees.every((t) => treeStands(t, model.width));

function walk(node, x) {
  while (Array.isArray(node)) node = x[node[0]] <= node[1] ? node[2] : node[3];
  if (typeof node === "number") return node;
  while (node.leaf === undefined) node = x[node.f] <= node.thr ? node.left : node.right;
  return node.leaf;
}

/** The fitted model's figure for one row (gbm.js fitGbm's model, or shortModel's). */
export function predictGbm(model, x) {
  if (x.length !== model.width) throw new Error(`predictGbm: ${x.length} features, the model takes ${model.width}`);
  let v = model.base;
  for (const t of model.trees) v += walk(t, x);
  return v;
}

export const BENCH_STRETCH = [0.6, 1.6]; // the bench is scaled within this to meet 240; what is left after it moves the starters
export const BENCH_MAX = 38;
export const STARTER_MAX = 42;

const scale = (list, f, max) => list.map((x) => ({ ...x, minutes: Math.min(max, x.minutes * f) }));
const sum = (list) => list.reduce((a, x) => a + x.minutes, 0);

/**
 * Fits the team to `total`: the bench is scaled first, within BENCH_STRETCH (each man capped at BENCH_MAX), and what that leaves moves the starters (capped at STARTER_MAX). With no bench minutes
 * the starters take it all. starters, bench: [{ key, minutes }]. Returns { starters, bench, total } where total is what was reached (below `total` only when every cap is hit). Pure.
 */
export function fitTeam(starters, bench, total = TEAM_MINUTES) {
  const s = sum(starters),
    b = sum(bench);
  let fitBench = bench;
  if (b > 0) {
    const f = Math.min(BENCH_STRETCH[1], Math.max(BENCH_STRETCH[0], (total - s) / b));
    fitBench = scale(bench, f, BENCH_MAX);
  }
  let fitStarters = starters;
  for (let pass = 0; pass < 3; pass++) {
    const room = total - sum(fitBench),
      now = sum(fitStarters);
    if (now <= 0 || Math.abs(room - now) < 1e-6) break;
    fitStarters = scale(fitStarters, room / now, STARTER_MAX);
  }
  const short = total - sum(fitBench) - sum(fitStarters);
  if (short > 1e-6 && sum(fitBench) > 0) {
    const open = fitBench.filter((x) => x.minutes < BENCH_MAX).reduce((a, x) => a + x.minutes, 0);
    if (open > 0)
      fitBench = fitBench.map((x) =>
        x.minutes < BENCH_MAX ? { ...x, minutes: Math.min(BENCH_MAX, x.minutes * (1 + short / open)) } : x,
      );
  }
  return { starters: fitStarters, bench: fitBench, total: sum(fitBench) + sum(fitStarters) };
}

/**
 * One team's figures: Map key -> minutes, 0 for a man out. men: [{ key, start (what he gets if he starts), form (features.js manForm), starter, playing }], in the board's order, which the sums follow; model:
 * the fitted model; lean: (bench, outs) -> bench, a change to the bench before the fit (the backtest's position layer; bench: [{ key, spots, minutes }]), or null. Pure.
 */
export function secondFigures(men, model, lean = null) {
  const starters = men.filter((m) => m.playing && m.starter),
    bench = men.filter((m) => m.playing && !m.starter),
    outs = men.filter((m) => !m.playing);
  const ctx = teamContext(
    starters.map((m) => m.start),
    bench.map((m) => m.form),
    outs.map((m) => m.form),
  );
  const learned = bench.map((m) => ({
    key: m.key,
    spots: m.spots,
    minutes: Math.max(0, predictGbm(model, benchRow(m.form, ctx))),
  }));
  const fit = fitTeam(
    starters.map((m) => ({ key: m.key, minutes: m.start })),
    lean ? lean(learned, outs) : learned,
  );
  return new Map([...[...fit.starters, ...fit.bench].map((x) => [x.key, x.minutes]), ...outs.map((m) => [m.key, 0])]);
}

const NO_GAMES = "the second model has no games of his";
/** Why it has none, by a pack man's no_games: two different things to look into, a name to mend or a man who has not played. */
const NO_GAMES_WHY = {
  name: "his name could not be matched to this season's box scores",
  season: "he has no game this season",
};
/** The reason alone, for the foot's line. A pack saved before the two were told apart has no_games true: said without the cause. Pure. */
export const noGamesWhy = (cause) => NO_GAMES_WHY[cause] ?? "it has no games of his";
/** The same as a whole clause, for his why line and the column's hover. Pure. */
export const noGamesWords = (cause) => (NO_GAMES_WHY[cause] ? `${NO_GAMES} (${NO_GAMES_WHY[cause]})` : NO_GAMES);
/** The men of a team's pack the model has no games of: Map id -> no_games ("name", "season", or true in an older pack); empty with no pack or no model. Pure. */
export const secondLacks = (pack) =>
  new Map((pack?.men ?? []).filter((m) => m.no_games).map((m) => [m.id, m.no_games]));

/**
 * The same from a team's pack, for tonight's five and who plays: Map id -> minutes. pack: { model, men: [{ id, start, form (formRow's numbers), no_games }] }, the men in the board's order; a man of it who is not in
 * `playing` is out. A man with no_games (secondLacks) counts in his teammates' figures and is left out of the Map: what the model works from no games is no figure of his. A pack that is { missing: why } gives an empty Map: nobody
 * has a figure. No pack at all (inputs saved before there was one) gives null. five, playing: ids. Pure.
 */
export function secondMinutes(pack, { five, playing }) {
  if (!pack) return null;
  if (pack.missing) return new Map();
  const starts = new Set(five),
    on = new Set(playing),
    figures = secondFigures(
      pack.men.map((m) => ({
        key: m.id,
        start: m.start,
        form: formOf(m.form),
        starter: starts.has(m.id),
        playing: on.has(m.id),
      })),
      pack.model,
    );
  for (const m of pack.men) if (m.no_games) figures.delete(m.id);
  return figures;
}
