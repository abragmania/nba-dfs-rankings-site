// What real lineups force on ownership (Adam 3:37 PM 12-02, his yes to Q23: "is there some sense somewhere of 'here's what total, actual, mathematical ownership will be' and solving
// from there"). Every DraftKings classic lineup holds 8 men, spends what it spends, and fills PG, SG, SF, PF, C, G, F and UTIL; so the field's ownership, summed, is 800%, its
// salary-weighted sum is 100 x the field's average lineup spend, and the men eligible at each position hold between that position's fewest and most slots, x 100. constrainOwnership
// rescales a predicted ownership in turns (a salary tilt, a rescale to 800%, a group rescale when its bound is broken, the 100% cap) until it obeys them, nobody over 100%, an Out
// man (or a man at 0) left at 0; each step multiplies men by a factor, so men no step tells apart keep their ratio. A bound is enforced only when it is broken. Pure.
import { positionsOf, POSITIONS, TOTAL, CAP } from "./model-core.js?v=a4effc2c9e01";
/** DraftKings classic NBA: each slot and the positions that can fill it (UTIL: any). */
export const SLOT_POSITIONS = Object.freeze({
  PG: ["PG"],
  SG: ["SG"],
  SF: ["SF"],
  PF: ["PF"],
  C: ["C"],
  G: ["PG", "SG"],
  F: ["SF", "PF"],
  UTIL: [...POSITIONS],
});
/** The position groups bounded: each position, and the guard and forward groups. */
export const GROUPS = Object.freeze({
  PG: ["PG"],
  SG: ["SG"],
  SF: ["SF"],
  PF: ["PF"],
  C: ["C"],
  G: ["PG", "SG"],
  F: ["SF", "PF"],
});
const MAX_ITERS = 400;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const meets = (pos, set) => pos.some((p) => set.includes(p));

/**
 * Each group's members and its bounds in ownership points on this board: lower = 100 x the slots only its members can fill (every man playing who could fill the slot is one), upper
 * = 100 x the slots any member can fill. men: [{ positions | roster_positions }]; live: the indexes of the men playing. Returns [{ name, members: [index], lower, upper }]. Pure.
 */
export function groupBounds(men, live) {
  const pos = new Map(live.map((i) => [i, positionsOf(men[i])]));
  return Object.entries(GROUPS).map(([name, set]) => {
    const members = live.filter((i) => meets(pos.get(i), set)),
      inGroup = new Set(members);
    let lower = 0,
      upper = 0;
    for (const slotSet of Object.values(SLOT_POSITIONS)) {
      const able = live.filter((i) => meets(pos.get(i), slotSet));
      if (able.length && able.every((i) => inGroup.has(i))) lower++;
      if (members.some((i) => meets(pos.get(i), slotSet))) upper++;
    }
    return { name, members, lower: lower * CAP, upper: upper * CAP };
  });
}

/** The field's average lineup spend in dollars from one contest export (its lineups and men, as tools/ownership_backtest.mjs reads the -lab.json): { spend, lineups, unusable }. Pure. */
export function fieldSpend(lab) {
  let n = 0,
    sum = 0,
    unusable = 0;
  for (const l of lab?.lineups ?? []) {
    const c = isNum(l?.copies) && l.copies > 0 ? l.copies : 1,
      sal = (l?.slots ?? []).map((i) => lab.men?.[i]?.salary);
    if (sal.length !== 8 || sal.some((v) => !isNum(v))) {
      unusable += c;
      continue;
    } // a lineup with a man the export lists without a salary: counted, not guessed
    n += c;
    sum += c * sal.reduce((a, b) => a + b, 0);
  }
  return { spend: n ? sum / n : null, lineups: n, unusable };
}

/**
 * The average lineup spend an ownership implies, in dollars: 8 slots x the ownership-weighted mean salary of the men not Out who have a salary (a man without one is left out, not
 * read as $0; code review 12-02). null when none holds any. Pure.
 */
export function impliedSpend(men, own) {
  let w = 0,
    ws = 0;
  men.forEach((m, i) => {
    if (!m?.out && isNum(own[i]) && own[i] > 0 && isNum(m?.salary)) {
      w += own[i];
      ws += own[i] * m.salary;
    }
  });
  return w > 0 ? (8 * ws) / w : null;
}

/**
 * The lead's guard 12-02: the spend step runs only when the blend's implied spend lies inside the range of implied spends the fit was graded on (range: [min, max] in dollars);
 * outside it the board is unlike every graded night. Returns null when inside (or no range), else { implied, min, max }. Pure.
 */
export function outsideRange(implied, range) {
  if (!range || !isNum(range[0]) || !isNum(range[1]) || !isNum(implied)) return null;
  return implied < range[0] || implied > range[1] ? { implied, min: range[0], max: range[1] } : null;
}

/**
 * A held-out night's prediction moved to obey 800%, the field's spend and the position bounds (Adam 3:37 PM 12-02): the spend target is the training nights' mean measured spend, never
 * the held-out night's. trainBlend: each training night's out-of-fold prediction, whose implied spends give the range the step runs inside (the lead's guard 12-02; live: the fit's).
 * Returns { pred, info: { spend, converged, iters, bound } }; a step that does not settle keeps the prediction, said. tilt and cap: constrainOwnership's. Pure. (Moved here from
 * tools/ownership_backtest.mjs 12-03.)
 */
export function constrainedFold(train, test, blend, trainBlend = null, { tilt = "plain", cap = CAP } = {}) {
  const spends = train.map((n) => n.spend).filter((v) => typeof v === "number"),
    spend = spends.length ? spends.reduce((a, b) => a + b, 0) / spends.length : null;
  const implied = trainBlend ? trainBlend.map((b, k) => impliedSpend(train[k].men, b)) : [],
    range = implied.length ? [Math.min(...implied), Math.max(...implied)] : null;
  const outside = outsideRange(impliedSpend(test.men, blend), range);
  if (outside)
    return {
      pred: blend,
      info: {
        spend: spend == null ? null : Math.round(spend),
        skipped: `implied ${Math.round(outside.implied)} outside ${Math.round(outside.min)}-${Math.round(outside.max)}`,
        converged: true,
        iters: 0,
        bound: [],
      },
    };
  const c = constrainOwnership(test.men, blend, { spend, tilt, cap });
  return {
    pred: c.converged ? c.own : blend,
    info: {
      spend: spend == null ? null : Math.round(spend),
      converged: c.converged,
      iters: c.iters,
      bound: c.bound,
      before_spend: c.before.spend == null ? null : Math.round(c.before.spend),
    },
  };
}

/** The average lineup spend x implies over the men idx (each with a salary), in dollars: 8 slots x their ownership-weighted mean salary ($K). Pure. */
const spendOf = (x, s, idx) => {
  const w = sumOf(x, idx);
  return w > 0 ? (8000 * idx.reduce((a, i) => a + x[i] * s[i], 0)) / w : null;
};
const sumOf = (x, idx) => idx.reduce((a, i) => a + x[i], 0);

/**
 * The tilt kinds (Adam 2:43 PM 12-05: AB%'s every-night spend step tilts by log salary): "plain" tilts each man by e^(lambda x salary), so a $11.7K star moves as far again past a
 * $9K man as a $9K man past a $6.3K one; "log" by salary^lambda (e^(lambda x ln salary)), the same move for the same salary ratio, so on a small slate whose model spends too much the
 * top salaries are not pushed down hardest (12-04: Wembanyama 49.3% before the step, 24.3% after a plain tilt, 41.95% real). Comb% keeps the plain tilt.
 */
export const TILTS = Object.freeze({ plain: (s) => s, log: (s) => Math.log(s) });
export const SOLO_TILT = "log"; // AB%'s kind (solo-core.js soloHeldOut, solo-live.js applySolo)
const TILT_SPAN = Object.freeze({ plain: 20, log: 60 }); // the bisection's lambda range, each way: a log salary spans about a seventh of a plain one ($K), so its lambda runs further

/**
 * The tilt by salary that makes the weighted mean salary of x over idx equal target ($K a slot): x_i x e^(lambda (f(s_i) - mean f)), f the kind's (TILTS), lambda by bisection
 * (the weighted mean rises with lambda for either kind, f rising with salary). Returns false, x untouched, when the target lies outside the men's salaries.
 */
export function tiltTo(x, s, idx, target, kind = "plain") {
  const lo0 = Math.min(...idx.map((i) => s[i])),
    hi0 = Math.max(...idx.map((i) => s[i])),
    f = TILTS[kind];
  if (!f) throw new Error(`unknown salary tilt: ${kind}`);
  if (!(target > lo0 && target < hi0)) return false;
  const fs = new Map(idx.map((i) => [i, f(s[i])])),
    centre = idx.reduce((a, i) => a + fs.get(i), 0) / idx.length;
  const meanAt = (l) => {
    let w = 0,
      ws = 0;
    for (const i of idx) {
      const e = x[i] * Math.exp(l * (fs.get(i) - centre));
      w += e;
      ws += e * s[i];
    }
    return ws / w;
  };
  let lo = -TILT_SPAN[kind],
    hi = TILT_SPAN[kind];
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (meanAt(mid) < target) lo = mid;
    else hi = mid;
  }
  const l = (lo + hi) / 2;
  for (const i of idx) x[i] *= Math.exp(l * (fs.get(i) - centre));
  return true;
}

/**
 * The ownership rescaled in turns until it obeys 800% in all, the field's average lineup spend (spend, dollars; null: not bound) and each position group's bounds, nobody over 100%:
 * each pass tilts the men with a salary by salary (each x e^(lambda x salary), one lambda) to the spend, rescales everyone to 800%, rescales a group only when its bound is broken,
 * and caps a man at 100%. Every step multiplies men by a factor, so the ratio of two men no step tells apart is kept. A man without a salary is held out of the tilt (counted,
 * no_salary). Stops when all hold, when two passes in a row change nothing, or after 400 passes. men: [{ salary, positions | roster_positions, out }]; own: [pct] in the same
 * order. Returns { own, converged, iters, before, after, bound: [what was enforced], no_salary }; a step that cannot settle (converged false) leaves the caller to keep the
 * ownership it had, said. tilt: the salary tilt's kind (TILTS; Comb% plain, AB% SOLO_TILT). cap: the most one man may hold (100%, or the night's slate-size ceiling when AB%'s
 * ceiling guard is on: question O-8). Pure.
 */
export function constrainOwnership(men, own, { spend = null, tol = 0.01, tilt = "plain", cap = CAP } = {}) {
  if (!TILTS[tilt]) throw new Error(`unknown salary tilt: ${tilt}`);
  // question O-8 (Adam's go 2:44 PM 12-09): cap, the night's slate-size ceiling when AB%'s ceiling guard is on (guards.js), so the spend tilt never lifts a man past it; else 100%
  if (!(typeof cap === "number" && cap > 0 && cap <= CAP))
    throw new Error(`a per-man cap must be above 0 and at most ${CAP}%`);
  const capWords = cap === CAP ? "100% cap" : `${Math.round(cap * 10) / 10}% slate-size ceiling`;
  const x = own.map((v, i) => (men[i]?.out || !isNum(v) || v <= 0 ? 0 : v)),
    idx = x.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
  const s = men.map((m) => (isNum(m?.salary) ? m.salary / 1000 : null)),
    paid = idx.filter((i) => s[i] != null),
    noSalary = idx.length - paid.length;
  const groups = groupBounds(
    men,
    men.map((m, i) => (m?.out ? -1 : i)).filter((i) => i >= 0),
  ).map((g) => ({ ...g, members: g.members.filter((i) => x[i] > 0) }));
  const measure = () => ({
    total: sumOf(x, idx),
    spend: spend == null ? null : spendOf(x, s, paid),
    groups: Object.fromEntries(groups.map((g) => [g.name, sumOf(x, g.members)])),
  });
  const before = measure(),
    bound = new Set();
  if (idx.length * cap < TOTAL)
    return {
      own: x,
      converged: false,
      iters: 0,
      before,
      after: before,
      bound: [],
      no_salary: noSalary,
      why: `only ${idx.length} men hold any ownership`,
    };
  const ok = () => {
    if (!x.every(Number.isFinite)) return false; // code review 12-02: a figure that is not a number is never settled
    const t = sumOf(x, idx);
    if (Math.abs(t - TOTAL) > tol || idx.some((i) => x[i] > cap + tol)) return false;
    if (spend != null && !(Math.abs(spendOf(x, s, paid) - spend) <= 1)) return false; // within a dollar of the field's average lineup
    return groups.every((g) => {
      const v = sumOf(x, g.members);
      return v >= g.lower - tol && v <= g.upper + tol;
    });
  };
  let iters = 0,
    still = 0;
  for (; iters < MAX_ITERS && !(iters > 0 && ok()) && still < 2; iters++) {
    const was = x.slice();
    if (spend != null && paid.length && Math.abs(spendOf(x, s, paid) - spend) > 0.5) {
      if (tiltTo(x, s, paid, spend / 1000 / 8, tilt)) bound.add("spend");
    }
    const t = sumOf(x, idx);
    for (const i of idx) x[i] *= TOTAL / t;
    for (const g of groups) {
      const v = sumOf(x, g.members);
      if (v > 0 && v < g.lower - tol) {
        for (const i of g.members) x[i] *= g.lower / v;
        bound.add(`${g.name} at least ${g.lower}%`);
      } else if (v > g.upper + tol) {
        for (const i of g.members) x[i] *= g.upper / v;
        bound.add(`${g.name} at most ${g.upper}%`);
      }
    }
    for (const i of idx)
      if (x[i] > cap) {
        x[i] = cap;
        bound.add(capWords);
      }
    still = x.every((v, i) => Math.abs(v - was[i]) < 1e-9) ? still + 1 : 0; // code review 12-02: two passes that change nothing end it
  }
  const converged = ok();
  return { own: x, converged, iters, before, after: measure(), bound: [...bound], no_salary: noSalary };
}
