// The Constellation tab's pure logic (Adam 2:50 PM 12-11, direction D): an interactive optimizer where he makes the picks. Every constraint comes from slots.js, the optimizer's one copy
// (SLOTS, SALARY_CAP, slotMask, assign): which slot a man can fill, the DraftKings flex assignment and the $50,000 cap. No DOM, no network: the browser and the tests load it.
//
// A lineup is 8 entries in SLOTS order, each a dk_id or null (as worklineup.js keeps the working lineup). A man FITS when some open slot can take him (moving the locked men between the slots
// they may fill, the way DraftKings' own flex assignment does) AND what is left of the cap after him still pays the cheapest possible fill of the other open slots from the real pool
// (cheapestFill: a real assignment of distinct men, never a flat figure). A man who does not fit says why: "no spot left for a C" (slots), "over by $X" (cap), or both (G62: never silent).
import { SLOTS, SALARY_CAP, slotMask, assign } from "./slots.js?v=39d04319b672";
import { isNum } from "./figures.js?v=39d04319b672";

/** A lineup's total projection: the sum of its men's, or null when any man's projection is unknown (R1: unknown is never 0, so a total missing a man is not a total). Pure. */
export const lineupTotal = (men) =>
  men.every((p) => isNum(p?.projection)) ? men.reduce((t, p) => t + p.projection, 0) : null;

const N = SLOTS.length;
export const EMPTY = () => new Array(N).fill(null);
const at = (s) => SLOTS.indexOf(s);
/** Whether man p may fill slot `slot` (his roster_positions, slots.js slotMask). */
export const fitsSlot = (p, slot) => at(slot) >= 0 && (slotMask(p) & (1 << at(slot))) !== 0;
const sal = (p) => (Number.isInteger(p?.salary) ? p.salary : 0);
const byCost = (a, b) => a.salary - b.salary || (a.dk_id < b.dk_id ? -1 : a.dk_id > b.dk_id ? 1 : 0);
const AN = new Set(["SG", "SF", "F"]);
/** "no spot left for a C": the position he is listed at, with "a" or "an". */
export const noSpotWords = (p) => {
  const pos = p?.positions?.[0] ?? "man";
  return `no spot left for ${AN.has(pos) ? "an" : "a"} ${pos}`;
};

/** The men in a lineup (ids -> rows), open slots skipped. */
export const menOf = (slots, byId) =>
  slots
    .filter((id) => id != null)
    .map((id) => byId.get(id))
    .filter(Boolean);
export const spentOf = (slots, byId) => menOf(slots, byId).reduce((t, p) => t + sal(p), 0);
export const openOf = (slots) => SLOTS.filter((s, i) => slots[i] == null);

/**
 * The cheapest way to fill the open slots: makeFiller(pool, takenIds) -> { fill(openSlots, exceptId) -> the least total salary of distinct men, one for each slot, each able to fill it (null when
 * the pool cannot), any(k, exceptId) -> the k cheapest men's total (null when fewer) }. pool: the men who can be played (Out men never in it). Branch and bound over each slot's cheapest N+1 men
 * (enough, since at most N-1 others and `exceptId` can stand in the way). Pure.
 */
export function makeFiller(pool, taken) {
  const free = pool.filter((p) => !taken.has(p.dk_id) && Number.isInteger(p.salary) && slotMask(p));
  const bySlot = SLOTS.map((s, i) =>
    free
      .filter((p) => slotMask(p) & (1 << i))
      .sort(byCost)
      .slice(0, N + 1),
  );
  const cheapest = [...free].sort(byCost).slice(0, N + 1);
  return {
    fill(open, except = null) {
      if (!open.length) return 0;
      const lists = open
        .map((s) => bySlot[at(s)].filter((p) => p.dk_id !== except))
        .sort((a, b) => a.length - b.length);
      if (lists.some((l) => !l.length)) return null;
      const rest = new Array(lists.length + 1).fill(0);
      for (let i = lists.length - 1; i >= 0; i--) rest[i] = rest[i + 1] + lists[i][0].salary; // each slot's own cheapest, conflicts ignored: a bound
      let best = Infinity;
      const used = new Set();
      const go = (i, sum) => {
        if (i === lists.length) {
          if (sum < best) best = sum;
          return;
        }
        for (const p of lists[i]) {
          if (used.has(p.dk_id)) continue;
          if (sum + p.salary + rest[i + 1] >= best) break; // the list is cheapest first: nothing after fits better
          used.add(p.dk_id);
          go(i + 1, sum + p.salary);
          used.delete(p.dk_id);
        }
      };
      go(0, 0);
      return best === Infinity ? null : best;
    },
    any(k, except = null) {
      const l = cheapest.filter((p) => p.dk_id !== except);
      return l.length >= k ? l.slice(0, k).reduce((t, p) => t + p.salary, 0) : null;
    },
  };
}

/** The lineup with `man` in slot i (a copy). */
const put = (slots, i, id) => slots.map((x, k) => (k === i ? id : x));

/**
 * Whether `man` fits, and where. { slots, byId, man, slot (the star he is wanted in, or null: any open slot), filler (makeFiller over the pool minus the locked men), cap }.
 * Returns { ok, slots (the lineup with him in, null when no slot takes him), over (dollars over what is left, 0 when none), noSpot (the words, or null) }. With no slot to take him, `over` is
 * measured against the cheapest fill of the open slots whatever their position, so a man who is both blocked and too dear says both. Pure.
 */
export function fitFor({ slots, byId, man, slot = null, filler, cap = SALARY_CAP }) {
  const locked = menOf(slots, byId),
    spent = locked.reduce((t, p) => t + sal(p), 0),
    options = [];
  if (slot) {
    const i = at(slot);
    if (i >= 0 && slots[i] == null && fitsSlot(man, slot)) options.push(put(slots, i, man.dk_id));
  } else {
    SLOTS.forEach((s, i) => {
      if (slots[i] == null && fitsSlot(man, s)) options.push(put(slots, i, man.dk_id));
    });
    const moved = assign([...locked, man]); // the locked men may move between the slots they can fill, DraftKings' own flex assignment
    if (moved.ok) options.push(moved.slots.map((p) => p?.dk_id ?? null));
  }
  let best = null;
  for (const opt of options) {
    const need = filler.fill(openOf(opt), man.dk_id);
    if (need === null) continue; // the pool cannot fill the rest: this seat leaves no lineup
    const over = spent + sal(man) + need - cap;
    if (!best || over < best.over) best = { slots: opt, over };
  }
  if (best) return { ok: best.over <= 0, slots: best.slots, over: Math.max(0, best.over), noSpot: null };
  const rest = filler.any(Math.max(0, N - locked.length - 1), man.dk_id);
  return {
    ok: false,
    slots: null,
    over: Math.max(0, rest === null ? 0 : spent + sal(man) + rest - cap),
    noSpot: noSpotWords(man),
  };
}

/** The lineup after taking `man` into `slot` (null: his best open seat), or null when no seat takes him. Cap is checked by fitFor, not here. */
export function lockMan({ slots, byId, man, slot = null }) {
  const locked = menOf(slots, byId);
  if (slot && slots[at(slot)] == null && fitsSlot(man, slot)) return put(slots, at(slot), man.dk_id);
  const direct = SLOTS.findIndex((s, i) => slots[i] == null && fitsSlot(man, s));
  if (direct >= 0) return put(slots, direct, man.dk_id);
  const moved = assign([...locked, man]);
  return moved.ok ? moved.slots.map((p) => p?.dk_id ?? null) : null;
}

/** The totals the rail shows: projection, salary spent and left, average value (points per $1K), men in, and the dollars an open slot averages. */
export function totalsOf(slots, byId, cap = SALARY_CAP) {
  const men = menOf(slots, byId),
    salary = men.reduce((t, p) => t + sal(p), 0),
    proj = men.reduce((t, p) => t + (Number.isFinite(p.projection) ? p.projection : 0), 0);
  return {
    n: men.length,
    proj,
    salary,
    left: cap - salary,
    value: salary ? (proj * 1000) / salary : null,
    avgOpen: men.length < N ? (cap - salary) / (N - men.length) : 0,
  };
}

export const STUD = 8500,
  SCRUB = 3800,
  BALANCED_FLOOR = 4500;
/** The lineup's shape: "stars and scrubs" (two or more men at $8,500 or more and one at $3,800 or less), "balanced" (nobody under $4,500), else "mixed"; null with no men. */
export function shapeOf(men) {
  if (!men.length) return null;
  const studs = men.filter((p) => sal(p) >= STUD).length,
    floor = Math.min(...men.map(sal));
  return studs >= 2 && floor <= SCRUB ? "stars and scrubs" : floor >= BALANCED_FLOOR ? "balanced" : "mixed";
}

/** How many finishes are shown, and so asked of the optimizer. */
export const FINISHES = 3;

/** The optimizer's ask for the finishes: the Cash optimizer with the locked men hand-picked (server/lineup/build-route.js handPicks). count: lineups to read.
 *  buildOn: the Cash optimizer's own Build on setting ("projection" or "floor"), null when it cannot be used. */
export const finishRequest = (slots, count = FINISHES, buildOn = null) => ({
  mode: "Cash",
  settings: { count, ...(buildOn ? { buildOn } : {}) },
  handPicks: [...slots],
  holdSlots: true,
}); // holdSlots: the route holds each locked man in his own star (build-route.js), so every lineup back can be applied

/**
 * The finishes out of the optimizer's lineups (best first, each { slots: 8 men }): the first 3. Each finish carries
 * its men seated in the OPEN stars (the locked men stay where he put them: slots.js assign with them pinned) as `seat` (8 ids, open stars only) and its total projection and salary left. Pure.
 */
export function pickFinishes(lineups, { slots, byId }) {
  const pinned = Object.fromEntries(slots.map((id, i) => (id == null ? null : [id, SLOTS[i]])).filter(Boolean));
  const locked = slots.filter(Boolean);
  // A finish is kept only when it can be seated around the men he locked, each in the star he put him: 8 different men, every locked man among them, and a legal seat for all (slots.js assign with the
  // locked men pinned). One that cannot is dropped, never shown with a man in two slots (visual QA 12-11, item 1); the optimizer's own seating is never used in its place.
  const seatOf = (l) => {
    const men = (l.slots ?? []).filter(Boolean),
      ids = men.map((p) => p.dk_id);
    if (men.length !== N || new Set(ids).size !== N || !locked.every((id) => ids.includes(id))) return null;
    const placed = assign(men, { pinned });
    if (!placed.ok) return null;
    const seat = SLOTS.map((s, i) => (slots[i] == null ? (placed.slots[i]?.dk_id ?? null) : null)),
      seated = seat.filter(Boolean);
    if (seated.length !== N - locked.length || seated.some((id) => locked.includes(id))) return null;
    const salary = men.reduce((t, p) => t + sal(p), 0);
    return salary > SALARY_CAP ? null : { seat, men, salary };
  };
  const key = slots.join(".");
  const made = (l, kind) => {
    const s = seatOf(l);
    return s
      ? {
          kind,
          for: key,
          seat: s.seat,
          total: isNum(l.projection) ? l.projection : lineupTotal(s.men), // null (shown as a dash) when a man's projection is unknown, never counted as 0
          left: SALARY_CAP - s.salary,
          men: s.men,
          shape: shapeOf(s.men),
        }
      : null;
  };
  const ok = (lineups ?? []).filter((l) => seatOf(l));
  const top = ok.slice(0, FINISHES).map((l, i) => made(l, ["Best fit", "Second fit", "Third fit"][i]));
  return { top, for: key, came: (lineups ?? []).length }; // for: the lineup these were made for; came: how many the optimizer gave back (so "none fit" can say how many and why)
}

/**
 * Moves boxes apart until none overlaps another or a fixed one, each kept inside a frame centred on 0, 0. A box: { x, y, hw, up, down }: its anchor, its half width and how far it reaches above and below.
 * Returns new boxes in the same order; the fixed ones never move. A push blocked by the frame is made on the other axis. Pure.
 */
export function spreadBoxes(boxes, { halfW, halfH, fixed = [], rounds = 400 }) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const inside = (b) => {
    b.x = clamp(b.x, -halfW + b.hw, halfW - b.hw);
    b.y = clamp(b.y, -halfH + b.up, halfH - b.down);
  };
  const out = boxes.map((b) => ({ ...b }));
  out.forEach(inside);
  const span = (a, b) => ({
    x: Math.min(a.x + a.hw, b.x + b.hw) - Math.max(a.x - a.hw, b.x - b.hw),
    y: Math.min(a.y + a.down, b.y + b.down) - Math.max(a.y - a.up, b.y - b.up),
  });
  const mid = (b, axis) => (axis === "x" ? b.x : b.y + (b.down - b.up) / 2);
  const part = (a, b, pinned) => {
    const o = span(a, b);
    if (o.x <= 0.01 || o.y <= 0.01) return false;
    for (const axis of o.x < o.y ? ["x", "y"] : ["y", "x"]) {
      const was = [a.x, a.y, b.x, b.y],
        d = (mid(a, axis) >= mid(b, axis) ? 1 : -1) * o[axis] * (pinned ? 1 : 0.5);
      a[axis] += d;
      inside(a);
      if (!pinned) {
        b[axis] -= d;
        inside(b);
      }
      if ([a.x, a.y, b.x, b.y].some((v, k) => Math.abs(v - was[k]) > 0.001)) break;
    }
    return true;
  };
  for (let n = 0; n < rounds; n++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) moved = part(out[i], out[j], false) || moved;
      for (const f of fixed) moved = part(out[i], f, true) || moved;
    }
    if (!moved) break;
  }
  return out;
}

/**
 * Whether a finished lineup (8 ids in SLOTS order) is a legal DraftKings lineup, and holds every man in `locked`: 8 different men, each able to fill the slot he is in, within the cap. null when it is, else the
 * reason in words. byId: id -> his row. Pure.
 */
export function lineupProblem(slots, byId, { locked = [], cap = SALARY_CAP, partial = false } = {}) {
  // partial: a lineup still being built (empty slots allowed): the same checks on the men in it
  if (!Array.isArray(slots) || slots.length !== N) return "the lineup does not have 8 slots";
  const ids = slots.filter((id) => id != null);
  if (ids.length !== N && !partial) return "a slot is empty";
  if (new Set(ids).size !== ids.length) return "a man is in two slots";
  if (locked.some((id) => !ids.includes(id))) return "a man you locked is not in it";
  for (let i = 0; i < N; i++) {
    if (slots[i] == null) continue;
    const p = byId.get(slots[i]);
    if (!p) return "a man is not on the board";
    if (!fitsSlot(p, SLOTS[i])) return `${p.name ?? p.dk_id} cannot play ${SLOTS[i]}`;
  }
  const salary = ids.reduce((t, id) => t + sal(byId.get(id)), 0);
  return salary > cap ? `over the cap by $${(salary - cap).toLocaleString("en-US")}` : null;
}

/**
 * Fills the open stars with a finish: { slots } (the merged lineup) or { error } (words). Refused when the finish was made for another lineup than the one on show now (finish.for, the lineup's key when it was
 * asked for: a man locked since changes it), or when the merged lineup is not a legal one (lineupProblem: 8 different men, every locked man in, each in a slot he can play, within the cap). Pure.
 */
export function applyFinish(finish, slots, byId, cap = SALARY_CAP) {
  if (!finish || finish.for !== slots.join("."))
    return { error: "this finish was made for an earlier lineup: wait for the new ones" };
  const merged = slots.map((id, i) => id ?? finish.seat[i] ?? null),
    problem = lineupProblem(merged, byId, { locked: slots.filter(Boolean), cap });
  return problem ? { error: `this finish cannot be applied: ${problem}` } : { slots: merged };
}

// ---- tiers (Adam 3:37 PM 12-11): who the top options are, cut at the natural gaps in the cash score ----
export const CORE_MAX = 3,
  STRONG_MIN = 3,
  STRONG_MAX = 5;
export const TIER_NAMES = Object.freeze({ 1: "Core", 2: "Strong", 3: "Fallback" });
/**
 * Tier 1 (Core), 2 (Strong) or 3 (Fallback) for each man of a pool, by his score: `scores` is the pool's cash scores in the pool's order, best first (null for a man with none: he is never above Fallback).
 * Core is the first 1 to CORE_MAX men, cut where the score drops most; Strong the next STRONG_MIN to STRONG_MAX, cut where it drops most after Core; everyone else Fallback. Not fixed counts: the largest drop
 * wins, the smaller group on a tie; a pool that runs out first ends the tier there. Pure.
 */
export function tierPool(scores) {
  const n = scores.length,
    s = scores.map((v) => (Number.isFinite(v) ? v : null)),
    tiers = new Array(n).fill(3);
  const drop = (i) => (i + 1 >= n || s[i] === null ? 0 : s[i + 1] === null ? 1e9 : s[i] - s[i + 1]); // a cut at the last scored man is the clearest cut there is
  const cut = (from, lo, hi) => {
    // the group size in lo..hi from `from` whose last man has the largest drop after him
    const room = Math.min(hi, n - from);
    if (room < 1 || s[from] === null) return 0;
    const scored = s.slice(from, from + room).filter((v) => v !== null).length;
    if (scored < lo) return Math.min(scored, room);
    let best = lo,
      bestDrop = -1;
    for (let k = lo; k <= Math.min(room, scored); k++) {
      const d = drop(from + k - 1);
      if (d > bestDrop) {
        best = k;
        bestDrop = d;
      }
    }
    return best;
  };
  const core = cut(0, 1, CORE_MAX),
    strong = cut(core, STRONG_MIN, STRONG_MAX);
  for (let i = 0; i < core; i++) tiers[i] = 1;
  for (let i = core; i < core + strong; i++) tiers[i] = 2;
  return tiers;
}

// ---- the sort and the list's columns ----
/** Sorts rows by figure `key` (row.v[key]); a row with no figure sorts last either way; ties keep their order (the cash order). dir: "desc" or "asc". Returns a new list. Pure. */
export function sortRows(rows, key, dir = "desc") {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => [r, i])
    .sort(([a, i], [b, j]) => {
      const x = a.v?.[key],
        y = b.v?.[key],
        nx = !Number.isFinite(x),
        ny = !Number.isFinite(y);
      if (nx || ny) return nx === ny ? i - j : nx ? 1 : -1;
      return x === y ? i - j : sign * (x - y);
    })
    .map(([r]) => r);
}

/** The panel's list columns. sort: the figure it sorts on (row.v). Numbers start high to low except salary and rank. */
export const LIST_COLUMNS = Object.freeze([
  { key: "name", label: "Player", required: true },
  { key: "tier", label: "Tier", sort: "tier", first: "asc" },
  { key: "sal", label: "Salary", sort: "sal", first: "asc" },
  { key: "proj", label: "Proj", sort: "proj" },
  { key: "val", label: "Value", sort: "val" },
  { key: "min", label: "Min", sort: "min" },
  { key: "cash", label: "Cash", sort: "cash" },
  { key: "own", label: "Own", sort: "own" },
  { key: "total", label: "Total", sort: "total" },
  { key: "role", label: "Role" },
  { key: "game", label: "Game" },
  { key: "def", label: "Defense", sort: "def" },
  { key: "tag", label: "Notes" },
]);
const BY = new Map(LIST_COLUMNS.map((c) => [c.key, c]));
export const COLS_VERSION = 1;
export const defaultCols = () => ({ v: COLS_VERSION, order: LIST_COLUMNS.map((c) => c.key), hidden: ["total", "tag"] }); // Total and Notes are off to start (visual QA 12-11, item 6): the list fits its sheet at 1920
/** A remembered column choice made safe (the Player list's way, columns.js cleanColumns): unknown and repeated keys dropped, new ones appended, the player column never hidden. */
export function cleanCols(saved) {
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.order)) return defaultCols();
  const order = [...new Set(saved.order)].filter((k) => BY.has(k));
  for (const c of LIST_COLUMNS) if (!order.includes(c.key)) order.push(c.key);
  const hidden = Array.isArray(saved.hidden)
    ? [...new Set(saved.hidden)].filter((k) => BY.has(k) && !BY.get(k).required)
    : [];
  return { v: COLS_VERSION, order, hidden };
}
export function parseCols(text) {
  try {
    return typeof text === "string" ? cleanCols(JSON.parse(text)) : defaultCols();
  } catch {
    return defaultCols();
  }
}
export const shownCols = (st) => st.order.filter((k) => !st.hidden.includes(k));
export const toggleCol = (st, key) =>
  !BY.has(key) || BY.get(key).required
    ? st
    : { ...st, hidden: st.hidden.includes(key) ? st.hidden.filter((k) => k !== key) : [...st.hidden, key] };
/** Moves a column one place (dir -1 up, 1 down). */
export function stepCol(st, key, dir) {
  const i = st.order.indexOf(key),
    j = i + dir;
  if (i < 0 || j < 0 || j >= st.order.length) return st;
  const order = [...st.order];
  [order[i], order[j]] = [order[j], order[i]];
  return { ...st, order };
}
export const colOf = (key) => BY.get(key) ?? null;
