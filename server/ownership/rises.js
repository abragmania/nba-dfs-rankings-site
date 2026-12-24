// AB% never falls when a man's projection rises (Adam 12-18): the condition the "rising" model is fitted under
// (model-core.js SOLO_MODELS, fitModel rises). It is on the final number, not on any weight: a weight may have either
// sign, since overlapping inputs correct each other. For every man playing on every training night, his projection is
// raised 1 and 3 points with everything else as it was, every input of every man is worked out again, and the change in
// his share against all the others, after the spend step's salary tilt, must be up. To first order that change is a
// plain sum of the weights times one row of figures, so the condition costs the fit no new parameter and keeps it convex.
// Pure.

/** The raises checked, in projected points. */
export const RISE_STEPS = Object.freeze([1, 3]);
/** The least a raise must lift his share, per projected point: 1% of what it is (40% reads 40.4%). */
export const RISE_LEAST = 0.01;
/** How hard the fit holds it: the loss added per training night for each squared unit a man falls short. */
const RISE_WEIGHT = 1000;

/**
 * The condition's rows of one night: [{ row: [per input], least }]. The fit asks row . w >= least, w the weights per
 * unit of each input. night: prepareNight's, with its real ownership; inputsWith(i, points): every man's inputs with man
 * i's projection that much higher. A row is the change in the log of his share over everybody else's, weighted by the
 * real ownership, with the tilt by log salary that keeps the field's spend where it was (constrain.js SOLO_TILT). Pure.
 */
export function riseRows(night, inputsWith) {
  const live = night.men.map((m, i) => (m.out ? -1 : i)).filter((i) => i >= 0),
    total = live.reduce((s, i) => s + night.actual[i], 0);
  if (!(total > 0)) return [];
  const q = live.map((i) => night.actual[i] / total),
    pay = live.map((i) => night.men[i].salary / 1000),
    mean = (v) => v.reduce((s, x, k) => s + q[k] * x, 0),
    payMean = mean(pay),
    log = pay.map(Math.log),
    logMean = mean(log),
    tilt = log.map((v) => v - logMean),
    spread = mean(tilt.map((v, k) => v * (pay[k] - payMean))),
    d = night.men[live[0]].x.length,
    rows = [];
  live.forEach((i, at) => {
    for (const points of RISE_STEPS) {
      const raised = inputsWith(i, points),
        row = new Float64Array(d);
      for (let j = 0; j < d; j++) {
        const change = live.map((k) => raised[k][j] - night.men[k].x[j]),
          pull = spread > 1e-9 ? -mean(change.map((v, k) => v * (pay[k] - payMean))) / spread : 0,
          after = change.map((v, k) => v + pull * tilt[k]),
          rest = (mean(after) - q[at] * after[at]) / Math.max(1 - q[at], 1e-9);
        row[j] = after[at] - rest;
      }
      rows.push({ row, least: RISE_LEAST * points });
    }
  });
  return rows;
}

/** The condition ready for one fit: the training nights' rows per standard deviation of each input. Pure. */
export function riseRule(nights, sd) {
  const all = nights.flatMap((n) => n.rises);
  return {
    rows: all.map((r) => r.row.map((v, j) => v / sd[j])),
    least: all.map((r) => r.least),
    weight: RISE_WEIGHT / nights.length,
  };
}

/** How far row i falls short at w (under 0: met). */
function shortOf(rule, w, i) {
  const r = rule.rows[i];
  let sum = rule.least[i];
  for (let j = 0; j < r.length; j++) sum -= r[j] * w[j];
  return sum;
}

/** What the condition adds to the fit's loss at w: its weight times the squares of what each row falls short. Pure. */
export function riseLoss(rule, w) {
  let sum = 0;
  for (let i = 0; i < rule.rows.length; i++) sum += Math.max(0, shortOf(rule, w, i)) ** 2;
  return rule.weight * sum;
}

/** riseLoss's gradient and curvature at w added into g and H's upper half (the rows that fall short only). */
export function addRise(rule, w, g, H) {
  const d = w.length;
  for (let i = 0; i < rule.rows.length; i++) {
    const short = shortOf(rule, w, i);
    if (short <= 0) continue;
    const r = rule.rows[i];
    for (let a = 0; a < d; a++) {
      const ra = 2 * rule.weight * r[a];
      g[a] -= ra * short;
      for (let b = a; b < d; b++) H[a][b] += ra * r[b];
    }
  }
}
