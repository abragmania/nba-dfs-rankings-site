// AB%'s two guards against one man near 100% on a small slate (question O-7, Adam's yes 2:00 PM 12-09): on the 2-game 2026-12-08 slate AB% gave Cam Spencer 98.7% (73.2% real), his
// softmax share already 101% because several standardized inputs sat 3 to 6 spreads outside anything the fit was trained on (only 5 of its 27 nights had 3 or fewer games). Each guard
// sits behind its own setting, its default in the code (GUARD_DEFAULT) so both machines, the refit and the site bake agree (question O-8, Adam's go 2:44 PM 12-09):
//   NBADFS_OWN_CLAMP ("on" or "off", default off: graded held out on 27 nights 12-09 it moved no 12-08 input and the error by 0.01 at most): the clamp. Each standardized input is held inside the
//     range the fit's training nights span (zRange, stored with the weights as zlo and zhi).
//   NBADFS_OWN_CEILING ("on" or "off", default on since question O-8): the soft ceiling by slate size, also the lineup-math step's per-man cap for the night (constrain.js
//     constrainOwnership cap), so the spend tilt cannot lift an eased man past it. The form and constants were set before any scoring (the builder 12-09): the ceiling of a slate-size group
//     (SIZE_GROUPS) is the highest top man's real ownership over the training nights in that group plus CEIL_MARGIN points (at most 100; a group with fewer than CEIL_MIN_NIGHTS
//     training nights takes the highest over all of them); the knee sits CEIL_KNEE points below it. A man's softmax share (x 800, before the 100% cap) above the knee is eased to
//     knee + span x (1 - e^(-(share - knee) / span)), span = ceiling - knee: slope 1 at the knee, never reaching the ceiling; the 800% the eased men give up is shared by the 800% water-fill.
// The settings are read where the fit is made (tools/ownership_fit.mjs) and the fit carries what it was fitted with, so the board and the public site read one model; the app's
// board starts a refit when the settings and the saved fit differ (board-own.js). Both guards draw only on the nights a model is fitted on, so the held-out grade has no leakage. Pure.

/** On or off by default (question O-8, Adam's go 2:44 PM 12-09): the ceiling on, the clamp off. */
export const GUARD_DEFAULT = Object.freeze({ clamp: false, ceiling: true });
/** Each guard's environment setting and its words. */
const SETTING = {
  clamp: ["NBADFS_OWN_CLAMP", "the input clamp"],
  ceiling: ["NBADFS_OWN_CEILING", "the slate-size ceiling"],
};
/** The slate-size groups, by games on the slate (the scout's groups of 12-09). */
export const SIZE_GROUPS = Object.freeze([
  { name: "2-3", min: 1, max: 3 },
  { name: "4-5", min: 4, max: 5 },
  { name: "6-8", min: 6, max: 8 },
  { name: "9+", min: 9, max: Infinity },
]);
export const CEIL_MARGIN = 5; // ownership points above the group's highest real top man
export const CEIL_KNEE = 20; // the knee, this many points under the ceiling
export const CEIL_MIN_NIGHTS = 2; // a group with fewer training nights reads the ceiling over all of them

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The guards' settings from the environment: { clamp, ceiling, problems } (each "on" or "off"; anything else keeps the default and is named in problems, G62). */
export function guardSettings(env = process.env) {
  const out = { ...GUARD_DEFAULT, problems: [] };
  for (const [key, [name, words]] of Object.entries(SETTING)) {
    const v = env?.[name];
    if (v === undefined || v === "") continue;
    if (v === "on" || v === "off") out[key] = v === "on";
    else
      out.problems.push(
        `${name} is "${String(v).slice(0, 20)}", not on or off, so ${words} stays ${out[key] ? "on" : "off"}`,
      );
  }
  return out;
}

/** Which guards a fitted model carries: { clamp, ceiling }. model: fitModel's, or the fit file's solo part. Pure. */
export const guardsOf = (model) => ({
  clamp: Array.isArray(model?.zlo) && Array.isArray(model?.zhi),
  ceiling: Boolean(model?.ceiling),
});

/** Whether a saved fit's guards differ from the settings (the app refits then). Pure. */
export const guardsDiffer = (model, settings) => {
  const g = guardsOf(model);
  return g.clamp !== Boolean(settings?.clamp) || g.ceiling !== Boolean(settings?.ceiling);
};

/** Each column's lowest and highest value over the rows: { zlo, zhi }. rows: arrays of one length (standardized inputs). Pure. */
export function zRange(rows) {
  const d = rows[0]?.length ?? 0,
    zlo = new Array(d).fill(Infinity),
    zhi = new Array(d).fill(-Infinity);
  for (const r of rows)
    for (let j = 0; j < d; j++) {
      if (r[j] < zlo[j]) zlo[j] = r[j];
      if (r[j] > zhi[j]) zhi[j] = r[j];
    }
  return { zlo: zlo.map((v) => (Number.isFinite(v) ? v : 0)), zhi: zhi.map((v) => (Number.isFinite(v) ? v : 0)) };
}

/** A row held inside the range, and whether any input moved: { z, moved }. Pure. */
export function clampRow(z, zlo, zhi) {
  let moved = false;
  const out = z.map((v, j) => {
    const c = Math.min(zhi[j], Math.max(zlo[j], v));
    if (c !== v) moved = true;
    return c;
  });
  return { z: out, moved };
}

/** The slate-size group of a night with this many games, or null. Pure. */
export const sizeGroupOf = (games) => SIZE_GROUPS.find((g) => games >= g.min && games <= g.max)?.name ?? null;

/**
 * The ceiling learned from training nights: { margin, knee, min_nights, all: { top, nights }, groups: { name: { top, nights } } }, top the highest real top man (the night's largest
 * ownership) over the nights. nights: [{ games, actual: [pct] }]; a night with no ownership above 0 is not read. null when none is read. Pure.
 */
export function ceilingOf(nights) {
  const tops = nights
    .map((n) => ({ games: n.games, top: Math.max(0, ...(n.actual ?? []).filter(isNum)) }))
    .filter((t) => t.top > 0 && isNum(t.games));
  if (!tops.length) return null;
  const sum = (list) => ({ top: Math.round(Math.max(...list.map((t) => t.top)) * 100) / 100, nights: list.length });
  const groups = {};
  for (const g of SIZE_GROUPS) {
    const list = tops.filter((t) => sizeGroupOf(t.games) === g.name);
    if (list.length) groups[g.name] = sum(list);
  }
  return { margin: CEIL_MARGIN, knee: CEIL_KNEE, min_nights: CEIL_MIN_NIGHTS, all: sum(tops), groups };
}

/** The ceiling and knee for a night with this many games: { group, cap, knee, from ("group" or "all") }. ceiling: ceilingOf's. Pure. */
export function ceilingFor(ceiling, games) {
  const group = sizeGroupOf(games),
    own = group ? ceiling.groups?.[group] : null,
    use = own && own.nights >= ceiling.min_nights ? own : ceiling.all;
  const cap = Math.min(100, use.top + ceiling.margin);
  return {
    group,
    cap,
    knee: cap - ceiling.knee,
    from: use === own ? "group" : "all",
    ...(ceiling.even === true ? { even: true } : {}),
  }; // even: the rising model's (easeEvenly)
}

/** One share eased above the knee toward the cap (never reaching it); at or under the knee, as it was. Pure. */
export function softTop(x, cap, knee) {
  if (!(x > knee)) return x;
  const span = cap - knee;
  return knee + span * (1 - Math.exp(-(x - knee) / span));
}

/**
 * Shares (x 800, before the 100% cap) with the men above the knee eased (softTop) and the rest water-filled to what they leave of total: a man the refill lifts past the knee is
 * eased too, in turns. fill: the 800% water-fill (model-core.js normalize800). Returns { out, eased: [index] }, or null when nobody passes the knee or the rest cannot hold what is
 * left at the cap (the caller keeps its plain water-fill). Pure.
 */
export function easeTop(raw, { cap, knee }, fill, { total, max }) {
  const eased = new Set(),
    out = raw.slice();
  for (let turn = 0; turn < raw.length; turn++) {
    const more = raw.map((_, i) => i).filter((i) => !eased.has(i) && out[i] > knee);
    if (!more.length) break;
    for (const i of more) {
      eased.add(i);
      out[i] = softTop(out[i], cap, knee);
    }
    const rest = raw.map((_, i) => i).filter((i) => !eased.has(i)),
      left = total - [...eased].reduce((a, i) => a + out[i], 0);
    if (rest.length * max < left || left <= 0) return null;
    const filled = fill(
      rest.map((i) => raw[i]),
      { total: left, cap: max },
    );
    rest.forEach((i, k) => {
      out[i] = filled[k];
    });
  }
  return eased.size ? { out, eased: [...eased] } : null;
}

/**
 * easeTop on one scale for everybody (12-18; the rising model's, a ceiling marked even): each man softTop(scale x his
 * share), the one scale that brings the sum to total, so more share before this step is always more after it. easeTop
 * lifts the men under the knee by what the eased ones give up, but a man who starts just above the knee gets no lift,
 * so a little more share can end lower. Returns { out, eased: [index] }, or null when nobody passes the knee or the men
 * cannot hold total under the cap. Pure.
 */
export function easeEvenly(raw, { cap, knee }, { total }) {
  if (!raw.some((v) => v > knee) || raw.filter((v) => v > 0).length * cap <= total) return null;
  const at = (k) => raw.map((v) => softTop(k * v, cap, knee)),
    sumAt = (k) => at(k).reduce((a, b) => a + b, 0);
  let lo = 0,
    hi = 1;
  for (let turn = 0; turn < 60 && sumAt(hi) < total; turn++) hi *= 2;
  if (sumAt(hi) < total) return null;
  for (let turn = 0; turn < 80; turn++) {
    const mid = (lo + hi) / 2;
    if (sumAt(mid) < total) lo = mid;
    else hi = mid;
  }
  return { out: at(hi), eased: raw.map((_, i) => i).filter((i) => hi * raw[i] > knee) };
}

/** A fit file's ceiling part checked: true when usable. Pure. */
export function ceilingUsable(c) {
  const part = (p) => p && isNum(p.top) && p.top > 0 && Number.isInteger(p.nights) && p.nights > 0;
  return Boolean(
    c &&
    isNum(c.margin) &&
    isNum(c.knee) &&
    c.knee > 0 &&
    Number.isInteger(c.min_nights) &&
    (c.even === undefined || c.even === true) &&
    part(c.all) &&
    c.groups &&
    typeof c.groups === "object" &&
    Object.entries(c.groups).every(([k, p]) => SIZE_GROUPS.some((g) => g.name === k) && part(p)),
  );
}
