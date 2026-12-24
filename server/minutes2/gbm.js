// A small gradient-boosted regression-tree model in plain JS, for the separate minutes model's bench step (Adam's yes to question M-98, 4:36 PM 12-23: kept apart from the live engine).
// Squared loss, shallow trees, a fixed learning rate and a minimum leaf size: shallow trees with shrinkage pick up the few interactions that matter (a man's usual minutes against how many
// minutes his team has left tonight) without the hand-built cross terms a linear model would need, and the leaf floor keeps a tree from chasing one odd night. Splits are searched on
// quantile bins of each feature (histogram boosting): one fit over a season's bench rows takes about half a second, over four seasons' (64k rows) about 3.5 s, nearly all of it the histogram
// sums, which keep the plain row order so the model is the same to the last bit as the first version's (tests/minutes2.test.mjs). Pure: no reads, no clock, no randomness.

export const GBM_DEFAULTS = Object.freeze({ trees: 250, depth: 3, rate: 0.05, minLeaf: 25, bins: 32 });

/** Quantile cut points of one feature column: ascending, distinct; a value at or below cuts[b] falls in bin b, above every cut in the last bin. */
function cutsOf(col, bins) {
  const sorted = Float64Array.from(col).sort(),
    cuts = [];
  for (let b = 1; b < bins; b++) {
    const v = sorted[Math.min(sorted.length - 1, Math.floor((b * sorted.length) / bins))];
    if (!cuts.length || v > cuts[cuts.length - 1]) cuts.push(v);
  }
  if (cuts.length && cuts[cuts.length - 1] >= sorted[sorted.length - 1]) cuts.pop();
  return cuts;
}

function binOf(cuts, v) {
  let lo = 0,
    hi = cuts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (v <= cuts[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** A leaf: its value is added to the running prediction of each of its rows here, which is what walking the tree on those rows would give (a row's bin <= b exactly when its value <= cuts[b]). */
function leafOf(sum, n, idx, lo, hi, pred, opt) {
  const leaf = (sum / n) * opt.rate;
  for (let k = lo; k < hi; k++) pred[idx[k]] += leaf;
  return { leaf };
}

/**
 * One tree grown on the residuals `r` of the rows idx[lo..hi); nodes are { leaf: value } or { f, thr, left, right } (x[f] <= thr goes left). The rows are split in place, each side keeping
 * its order, so every sum adds the same numbers in the same order as a plain list would and the trees come out the same to the last bit; `tmp` is scratch of idx's length. Each leaf adds its value
 * to `pred` for its rows. g: { bins (each row's bin of every feature, row after row), width, off (each feature's first slot in a node's histogram), slots, cuts }. Every feature's histogram is
 * filled in one pass over the rows, each bin still adding its rows in their order.
 */
function grow(g, r, idx, lo, hi, tmp, depth, pred, opt) {
  let sum = 0;
  for (let k = lo; k < hi; k++) sum += r[idx[k]];
  const n = hi - lo;
  if (depth === 0 || n < 2 * opt.minLeaf) return leafOf(sum, n, idx, lo, hi, pred, opt);
  let best = null;
  const parent = (sum * sum) / n;
  const { bins, width, off, cuts } = g,
    hsAll = new Float64Array(g.slots),
    hcAll = new Int32Array(g.slots);
  for (let k = lo; k < hi; k++) {
    const i = idx[k],
      ri = r[i],
      at = i * width;
    for (let f = 0; f < width; f++) {
      const s = off[f] + bins[at + f];
      hsAll[s] += ri;
      hcAll[s]++;
    }
  }
  for (let f = 0; f < cuts.length; f++) {
    const nb = cuts[f].length + 1;
    if (nb < 2) continue;
    const hs = hsAll.subarray(off[f], off[f] + nb),
      hc = hcAll.subarray(off[f], off[f] + nb);
    let ls = 0,
      lc = 0;
    for (let b = 0; b < nb - 1; b++) {
      ls += hs[b];
      lc += hc[b];
      const rc = n - lc;
      if (lc < opt.minLeaf || rc < opt.minLeaf) continue;
      const gain = (ls * ls) / lc + ((sum - ls) * (sum - ls)) / rc - parent;
      if (gain > 1e-9 && (!best || gain > best.gain)) best = { gain, f, b };
    }
  }
  if (!best) return leafOf(sum, n, idx, lo, hi, pred, opt);
  let nl = 0,
    nr = 0;
  for (let k = lo; k < hi; k++) {
    const i = idx[k];
    if (bins[i * width + best.f] <= best.b) idx[lo + nl++] = i;
    else tmp[nr++] = i;
  }
  for (let k = 0; k < nr; k++) idx[lo + nl + k] = tmp[k];
  const mid = lo + nl;
  const left = grow(g, r, idx, lo, mid, tmp, depth - 1, pred, opt);
  const right = grow(g, r, idx, mid, hi, tmp, depth - 1, pred, opt);
  return { f: best.f, thr: cuts[best.f][best.b], left, right };
}

function walk(node, x) {
  while (node.leaf === undefined) node = x[node.f] <= node.thr ? node.left : node.right;
  return node.leaf;
}

/** Fits the model: X an array of equal-length numeric rows, y their targets. Returns { base, trees, width }. Throws on empty or ragged input or a non-finite value (a fault upstream, never silently zeroed). */
export function fitGbm(X, y, options = {}) {
  const opt = { ...GBM_DEFAULTS, ...options };
  if (!Array.isArray(X) || !X.length || X.length !== y.length)
    throw new Error(`fitGbm: ${X?.length ?? 0} rows against ${y?.length ?? 0} targets`);
  const width = X[0].length;
  for (let i = 0; i < X.length; i++) {
    if (X[i].length !== width) throw new Error(`fitGbm: row ${i} has ${X[i].length} features, not ${width}`);
    if (!Number.isFinite(y[i]) || X[i].some((v) => !Number.isFinite(v)))
      throw new Error(`fitGbm: row ${i} holds a value that is not a finite number`);
  }
  const n = y.length,
    cuts = [],
    bins = new Uint8Array(n * width),
    off = new Int32Array(width);
  let slots = 0;
  for (let f = 0; f < width; f++) {
    const col = X.map((x) => x[f]);
    cuts.push(cutsOf(col, opt.bins));
    off[f] = slots;
    slots += cuts[f].length + 1;
    for (let i = 0; i < n; i++) bins[i * width + f] = binOf(cuts[f], col[i]);
  }
  const g = { bins, width, off, slots, cuts };
  const base = y.reduce((a, v) => a + v, 0) / n,
    pred = new Float64Array(n).fill(base),
    r = new Float64Array(n),
    trees = [];
  const idx = new Int32Array(n),
    tmp = new Int32Array(n);
  for (let t = 0; t < opt.trees; t++) {
    for (let i = 0; i < n; i++) r[i] = y[i] - pred[i];
    // every tree starts from the rows in their first order, so its sums run in the same order as the first tree's
    for (let i = 0; i < n; i++) idx[i] = i;
    trees.push(grow(g, r, idx, 0, n, tmp, opt.depth, pred, opt));
  }
  return { base, trees, width };
}

/** The model's figure for one row. */
export function predictGbm(model, x) {
  if (x.length !== model.width) throw new Error(`predictGbm: ${x.length} features, the model takes ${model.width}`);
  let v = model.base;
  for (const t of model.trees) v += walk(t, x);
  return v;
}
