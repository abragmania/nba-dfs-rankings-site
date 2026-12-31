// The optimizer's exact search (server/lineup/optimize.js calls it): the run's search context, the start state, the rules a full lineup must meet and the
// branch and bound itself, and the logic rules' tests (12-24). Split from optimize.js.
// Pure (no file or network access) and browser-safe: the public site runs it (site-src/opt-worker.js). Cash and GPP both maximize total projection; the
// feed's ceiling is never read (optimizer standard A21); a man missing a figure never reaches the pool, so none is scored as zero (RULES R1).
import { isNum } from "../../is-num.js?v=21d7195c6cfe";
import { SLOTS, slotMask, pinnedMask } from "../../slots.js?v=21d7195c6cfe";
import { EPS, BOUND_SLACK, WIDTH, SLOT_BITS, REACH_MAX, extendReach } from "./bound.js?v=21d7195c6cfe";
import { ruleTables, ruleCounts, ruleMet, ruleReachable } from "../../own-rules.js?v=21d7195c6cfe";

const N = SLOTS.length;
/** Shared with optimize.js, which imports them from here (one copy of each helper). */
export { isNum };
export const byIdOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** For each suffix start i (0..n), the up-to-N best keys of men i..n-1 under `better`, as a flat array of n+1 rows of N (NaN pads). */
function suffixBest(keys, better) {
  const n = keys.length;
  const out = new Float64Array((n + 1) * N).fill(NaN);
  for (let i = n - 1; i >= 0; i--) {
    const prev = out.subarray((i + 1) * N, (i + 2) * N);
    const row = out.subarray(i * N, (i + 1) * N);
    const k = keys[i];
    let w = 0,
      placed = false;
    for (let r = 0; r < N && w < N; r++) {
      if (!placed && (Number.isNaN(prev[r]) || better(k, prev[r]))) {
        row[w++] = k;
        placed = true;
        r--;
        continue;
      }
      if (Number.isNaN(prev[r])) break;
      row[w++] = prev[r];
    }
    if (!placed && w < N) row[w++] = k;
  }
  return out;
}

function sumFirst(arr, i, k) {
  let t = 0;
  for (let r = 0; r < k; r++) t += arr[i * N + r];
  return t;
}

/*
 * The logic rules (Adam's if-then order, 2:13 PM 12-24): optimize.js readLogic checks them and logicPlan compiles the ones in force into s.lx =
 * { atoms: [{ key, test(man) }], rules: [{ x, cond, eff, fresh }] } (fresh: logicRows below). An atom is one set of men; cond is null for a group limit (it binds every lineup) or a
 * test tree of { op: "cnt", a, min, max } (at least min and at most max men of atom a), { op: "and" | "or", of: [tree] } and { op: "not", of: tree };
 * eff is a list of { a, min, max }. A lineup is legal only when, for every rule, its cond is false or every eff holds. Each test reads only how many
 * men of each atom the lineup holds, so the searches keep those counts as they go. With no rule in force s.lx is null and no search reads any of this.
 * A game stack is one rule too, with no cond and no eff but stack: { n, back, pairs, ts, os }, pairs[p] a team and its opponent, ts[p] and os[p] their atoms, one place per team it
 * binds: a team with n or more men needs back of its opponent. Kept as one rule because each man is in his own team's atom alone, however many teams it binds.
 */

/** How many men of their opponents the teams at n or more still need, over all of them; the teams share no man, so the needs add up. */
export function stackOwed({ n, back, ts, os }, cnt) {
  let owed = 0;
  for (let p = 0; p < ts.length; p++) if (cnt[ts[p]] >= n && cnt[os[p]] < back) owed += back - cnt[os[p]];
  return owed;
}

/**
 * A stack as the search reads it node by node: each team it names once (at[u] its atom), its places a (a team) and b (its opponent), and his team limits, since they
 * push a stack: hard[u] the men the team must have, soft[u] the men it must have once it has any (Team min). limitsOf(team) gives those two.
 */
function stackPlan({ n, back, pairs, ts, os }, limitsOf) {
  const at = [...new Set([...ts, ...os])];
  const limits = at.map((atom) =>
    limitsOf(ts.includes(atom) ? pairs[ts.indexOf(atom)][0] : pairs[os.indexOf(atom)][1]),
  );
  return {
    n,
    back,
    at,
    a: ts.map((atom) => at.indexOf(atom)),
    b: os.map((atom) => at.indexOf(atom)),
    hard: limits.map((x) => x.hard),
    soft: limits.map((x) => x.soft),
    least: new Int32Array(at.length),
  };
}

/**
 * False when the k men left from pool index i on cannot finish the stack: each team's least final count (what it has, its team limits, and the bring-back of an opponent sure
 * to reach n) is worked out, and the men still missing, over teams that share none, must be there and fit in k. A valid cut, so the search stays exact.
 */
function stackReachable({ n, back, at, a, b, hard, soft, least }, cnt, suf, i, k) {
  for (let u = 0; u < at.length; u++) {
    const c = cnt[at[u]];
    least[u] = c > 0 ? Math.max(c, soft[u], hard[u]) : hard[u];
  }
  for (let moved = true; moved;) {
    moved = false;
    for (let p = 0; p < a.length; p++) {
      if (least[a[p]] < n) continue;
      const need = Math.max(back, soft[b[p]]);
      if (least[b[p]] < need) {
        least[b[p]] = need;
        moved = true;
      }
    }
  }
  let owed = 0;
  for (let u = 0; u < at.length; u++) {
    const need = least[u] - cnt[at[u]];
    if (need <= 0) continue;
    if (need > suf[at[u]][i]) return false;
    owed += need;
  }
  return owed <= k;
}

/** The per-run tables of the rules in force: which atoms each pool man is in, how many of each atom remain from each pool index on, and the held men's counts. */
function logicTables(lx, sorted, lockedMen) {
  const A = lx.atoms.length,
    n = sorted.length;
  const atomsOf = sorted.map((p) => lx.atoms.flatMap((atom, a) => (atom.test(p) ? [a] : [])));
  const suf = lx.atoms.map((_, a) => {
    const c = new Int32Array(n + 1);
    for (let i = n - 1; i >= 0; i--) c[i] = c[i + 1] + (atomsOf[i].includes(a) ? 1 : 0);
    return c;
  });
  const lockA = new Int32Array(A);
  for (const p of lockedMen) for (let a = 0; a < A; a++) if (lx.atoms[a].test(p)) lockA[a]++;
  return { rules: lx.rules, atoms: lx.atoms, atomsOf, suf, lockA };
}

/**
 * The rules in force as limits the bound can price (bound.js limitRows), rows coef*x <= rhs over who is picked, each true of every lineup that meets the rules. Without
 * them the bound knows only the cap and the team limits, and a rule that costs points leaves it a gap the search must walk. Made only when a rule in force has a shape marked
 * fresh (compileRule: salary and ownership sets, his teammates or opponents in a limit, stacks), then for every rule: a build with the older shapes alone is searched
 * exactly as before, so one under a step limit keeps its lineups.
 * limitsOf(team): the team's limits, as in stackPlan. open: the spots the held men leave.
 */
function logicRows({ rules, atomsOf, suf, lockA }, limitsOf, open) {
  const rows = [];
  // terms: [atom, weight] pairs; the held men's share moves to the right side.
  const add = (terms, most) =>
    rows.push({
      coef: Float64Array.from(atomsOf, (list) => terms.reduce((t, [a, w]) => t + (list.includes(a) ? w : 0), 0)),
      rhs: terms.reduce((t, [a, w]) => t - w * lockA[a], most),
    });
  const sure = (rule) => !rule.stack && (!rule.cond || condRange(rule.cond, lockA, suf, 0, open) === 1);
  for (const rule of rules) {
    if (rule.stack) continue;
    const c = rule.cond;
    if (sure(rule)) {
      for (const e of rule.eff) {
        if (e.min > 0) add([[e.a, -1]], -e.min);
        if (e.max < N) add([[e.a, 1]], e.max);
      }
    } else if (c.op === "cnt" && c.min === 1 && c.max === N && suf[c.a][0] === 1) {
      // "If he is in": his being picked is 0 or 1, so the limit is written as binding by that much.
      for (const e of rule.eff) {
        const most = Math.min(N, lockA[e.a] + suf[e.a][0]);
        if (e.min > 0)
          add(
            [
              [c.a, e.min],
              [e.a, -1],
            ],
            0,
          );
        if (e.max < most)
          add(
            [
              [c.a, most - e.max],
              [e.a, 1],
            ],
            most,
          );
      }
    }
  }
  for (const { stack } of rules) {
    if (!stack) continue;
    const { n, pairs, ts, os } = stack;
    ts.forEach((t, p) => {
      const mine = limitsOf(pairs[p][0]),
        back = Math.max(stack.back, limitsOf(pairs[p][1]).soft);
      // The fewest men of the team any lineup holds: at n or more, its bring-back is owed in every lineup.
      const floor = Math.max(
        lockA[t],
        lockA[t] > 0 ? mine.soft : 0,
        mine.hard,
        ...rules.filter(sure).flatMap((r) => r.eff.filter((e) => e.a === t).map((e) => e.min)),
      );
      // The most men of the team with too few of its opponent: none when Team min alone takes it to n.
      const alone = mine.soft >= n ? 0 : n - 1;
      if (floor >= n) add([[os[p], -1]], -back);
      // Otherwise the line through (0 of the opponent, alone of the team) and (back, N - back), which every lineup meeting the stack is on or under.
      else
        add(
          [
            [t, 1],
            [os[p], -Math.max(0, (N - back - alone) / back)],
          ],
          alone,
        );
    });
  }
  return rows;
}

/** True when the test tree c holds for a lineup with cnt[a] men of each atom. */
function condNow(c, cnt) {
  if (c.op === "cnt") return cnt[c.a] >= c.min && cnt[c.a] <= c.max;
  if (c.op === "and") return c.of.every((x) => condNow(x, cnt));
  if (c.op === "or") return c.of.some((x) => condNow(x, cnt));
  return !condNow(c.of, cnt);
}

/** True when the rule's test tree holds (always, for a group limit; a team at n or more, for a stack): the rule then bound this lineup. */
export const ruleFires = (rule, cnt) =>
  rule.stack ? rule.stack.ts.some((a) => cnt[a] >= rule.stack.n) : !rule.cond || condNow(rule.cond, cnt);

/** True when one compiled rule holds for a full lineup with cnt[a] men of each atom. */
export function ruleHolds(rule, cnt) {
  if (rule.stack) return stackOwed(rule.stack, cnt) === 0;
  if (rule.cond && !condNow(rule.cond, cnt)) return true;
  for (const e of rule.eff) if (cnt[e.a] < e.min || cnt[e.a] > e.max) return false;
  return true;
}

/*
 * Raises and cuts (stage 2 of the logic rules, Adam's order of 2:13 PM 12-24): lx.boosts, in his list's order, is [{ x, id, cond, sets: [{ a, f }] }], f the factor
 * (1 + pct / 100) for the men of atom a. A lineup whose cond holds scores each such man of it at his figure times f; one man under several factors gets their
 * product, never below 0. Every search scores a lineup this way and nothing else: the men's own figures, the board and the ranks are never touched.
 */

/** A man's figure under the factors in the flat [rule, factor, ...] list `list` of the rules switched on in `on`. */
function boostedValue(on, list, v) {
  let f = 1,
    hit = false;
  for (let x = 0; x < list.length; x += 2)
    if (on[list[x]]) {
      f *= list[x + 1];
      hit = true;
    }
  return hit ? Math.max(0, v * f) : v;
}

/** The most a man's figure v can become under the raises that can reach him (list as in boostedValue): each rule's factors on him at most once, a cut never counted. */
export function boostCeiling(list, v) {
  if (!list.length) return v;
  if (v < 0) return 0;
  const per = new Map();
  for (let x = 0; x < list.length; x += 2) per.set(list[x], (per.get(list[x]) ?? 1) * list[x + 1]);
  let f = 1;
  for (const g of per.values()) if (g > 1) f *= g;
  return v * f;
}

/** The per-run tables of the raises and cuts in force, or null with none: for each pool man and held man the flat [rule, factor, ...] list of the sets he is in. */
function boostTables(lx, sorted, lockedMen, obj) {
  if (!lx.boosts?.length) return null;
  const listOf = (p) => {
    const out = [];
    lx.boosts.forEach((b, r) => {
      for (const e of b.sets) if (lx.atoms[e.a].test(p)) out.push(r, e.f);
    });
    return out;
  };
  const manOf = sorted.map(listOf),
    lockOf = lockedMen.map(listOf),
    lockVal = lockedMen.map(obj);
  return { rules: lx.boosts, on: new Uint8Array(lx.boosts.length), manOf, lockOf, lockVal };
}

/** How much the raises and cuts in force move a full lineup's score: chosen are its pool indexes scored at vals, cnt its men of each atom (held men in). */
export function boostDelta(bt, cnt, chosen, vals) {
  const { rules, on } = bt;
  let any = false;
  for (let r = 0; r < rules.length; r++) {
    on[r] = condNow(rules[r].cond, cnt) ? 1 : 0;
    if (on[r]) any = true;
  }
  if (!any) return 0;
  let d = 0;
  for (let k = 0; k < chosen.length; k++) {
    const i = chosen[k];
    if (bt.manOf[i].length) d += boostedValue(on, bt.manOf[i], vals[i]) - vals[i];
  }
  for (let k = 0; k < bt.lockOf.length; k++)
    if (bt.lockOf[k].length) d += boostedValue(on, bt.lockOf[k], bt.lockVal[k]) - bt.lockVal[k];
  return d;
}

/**
 * A lineup's scores from its men alone, recounted from scratch (the result's lineups and the tests read it): { plain, adjusted, fired } where plain is the sum of
 * valOf(man), adjusted the same under the raises and cuts whose condition holds, fired the places (x) in his list of those rules. lx as logicPlan makes it.
 */
export function boostedTotal(lx, men, valOf) {
  const plain = men.reduce((t, p) => t + valOf(p), 0);
  if (!lx?.boosts?.length) return { plain, adjusted: plain, fired: [] };
  const cnt = lx.atoms.map((atom) => men.filter((p) => atom.test(p)).length);
  const on = lx.boosts.map((b) => (condNow(b.cond, cnt) ? 1 : 0));
  let adjusted = 0;
  for (const p of men) {
    const list = [];
    lx.boosts.forEach((b, r) => {
      for (const e of b.sets) if (lx.atoms[e.a].test(p)) list.push(r, e.f);
    });
    adjusted += boostedValue(on, list, valOf(p));
  }
  return { plain, adjusted, fired: lx.boosts.filter((_, r) => on[r]).map((b) => b.x) };
}

/** True when every compiled rule holds for a full lineup. */
export function logicHolds(rules, cnt) {
  for (let r = 0; r < rules.length; r++) if (!ruleHolds(rules[r], cnt)) return false;
  return true;
}

/** How far a full lineup is from meeting the rules, for the fast search's repair: 0 when it meets them all, else one per broken rule plus the men its effects are off by. */
export function logicGap(rules, cnt) {
  let v = 0;
  for (let r = 0; r < rules.length; r++) {
    const rule = rules[r];
    if (ruleHolds(rule, cnt)) continue;
    v += 1;
    if (rule.stack) v += stackOwed(rule.stack, cnt);
    for (const e of rule.eff) v += Math.max(0, e.min - cnt[e.a]) + Math.max(0, cnt[e.a] - e.max);
  }
  return v;
}

// A node's three-valued test: 1 when the tree holds for every way of finishing the lineup, 0 when it holds for none, 2 when that is still open.
// Each atom's final count lies between its count now and that plus the most the k men left (all from pool index i on) can add.
export function condRange(c, cnt, suf, i, k) {
  if (c.op === "cnt") {
    const lo = cnt[c.a],
      hi = lo + Math.min(k, suf[c.a][i]);
    if (lo >= c.min && hi <= c.max) return 1;
    return hi < c.min || lo > c.max ? 0 : 2;
  }
  if (c.op === "not") {
    const v = condRange(c.of, cnt, suf, i, k);
    return v === 2 ? 2 : 1 - v;
  }
  const and = c.op === "and";
  let open = false;
  for (const x of c.of) {
    const v = condRange(x, cnt, suf, i, k);
    if (v === 2) open = true;
    else if (and ? v === 0 : v === 1) return v;
  }
  return open ? 2 : and ? 1 : 0;
}

/** False when some rule is sure to fire and one of its effects can no longer hold, whatever the k men left from pool index i on are: a valid cut, so the search stays exact. */
export function logicReachable(lx, cnt, i, k) {
  for (let r = 0; r < lx.rules.length; r++) {
    const rule = lx.rules[r];
    if (rule.stack) {
      if (!stackReachable(lx.stacks[r], cnt, lx.suf, i, k)) return false;
      continue;
    }
    if (rule.cond && condRange(rule.cond, cnt, lx.suf, i, k) !== 1) continue;
    for (const e of rule.eff) {
      const lo = cnt[e.a];
      if (lo > e.max || lo + Math.min(k, lx.suf[e.a][i]) < e.min) return false;
    }
  }
  return true;
}

/**
 * Builds the run's search context: pool sorted by objective (ties by salary, then dk_id), locked base state,
 * and the suffix tables the bounds read.
 */
export function buildContext(pool, lockedMen, mode, s) {
  const obj = s.buildOn === "floor" ? (p) => p.floor : (p) => p.projection; // the floor in a Cash run that asks for it (optimize.js readSettings)
  const sorted = [...pool].sort((a, b) => obj(b) - obj(a) || a.salary - b.salary || byIdOrder(a.dk_id, b.dk_id));
  const n = sorted.length;
  const all = [...lockedMen, ...sorted];
  const teams = [...new Set(all.map((p) => p.team))].sort();
  const games = [...new Set(all.map((p) => p.game))].sort();
  const tIdx = new Map(teams.map((t, i) => [t, i]));
  const gIdx = new Map(games.map((g, i) => [g, i]));
  const rules = s.ownRules,
    { hit, suffix } = ruleTables(rules, sorted); // own-rules.js: the men each ownership rule counts
  const ctx = {
    n,
    sorted,
    lockedMen,
    obj,
    rules,
    hit,
    hitSuffix: suffix,
    lockMask: lockedMen.map((p) => pinnedMask(p, s.pinned)),
    val: sorted.map(obj),
    sal: sorted.map((p) => p.salary),
    own: sorted.map((p) => (isNum(p.proj_own) ? p.proj_own : 0)),
    mask: sorted.map(slotMask),
    team: sorted.map((p) => tIdx.get(p.team)),
    game: sorted.map((p) => gIdx.get(p.game)),
    teamMax: teams.map((t) => s.teamOverrides[t]?.max ?? s.teamMax),
    // A team override min is a hard requirement; the overall teamMin binds only teams the lineup uses (absent, or at least teamMin men).
    hardMin: teams.map((t) => s.teamOverrides[t]?.min ?? 0),
    softMin: teams.map((t) => (s.teamOverrides[t]?.min != null ? 0 : s.teamMin)),
    gameMax: games.map((g) => s.gameOverrides[g]?.max ?? N),
    gameMin: games.map((g) => s.gameOverrides[g]?.min ?? 0),
    nTeams: teams.length,
    nGames: games.length,
    teams,
    tIdx,
    gIdx,
  };
  ctx.lx = s.lx ? logicTables(s.lx, sorted, lockedMen) : null;
  ctx.logicRows = [];
  if (s.lx?.rules.some((rule) => rule.fresh)) {
    const limitsOf = (t) => ({ hard: ctx.hardMin[tIdx.get(t)] ?? 0, soft: ctx.softMin[tIdx.get(t)] ?? 0 });
    ctx.lx.stacks = s.lx.rules.map((rule) => (rule.stack ? stackPlan(rule.stack, limitsOf) : null));
    ctx.logicRows = logicRows(ctx.lx, limitsOf, N - lockedMen.length);
  }
  // With raises or cuts in force the bound reads each man at the most a raise can make him (bound.js), so it never closes a node a raise could win: still exact.
  ctx.bx = s.lx ? boostTables(s.lx, sorted, lockedMen, obj) : null;
  ctx.boundVal = ctx.bx ? Float64Array.from(ctx.val, (v, i) => boostCeiling(ctx.bx.manOf[i], v)) : ctx.val;
  ctx.lockCeiling = ctx.bx ? ctx.bx.lockVal.reduce((t, v, k) => t + boostCeiling(ctx.bx.lockOf[k], v) - v, 0) : 0;
  ctx.minTeams = teams.map((_, t) => t).filter((t) => ctx.hardMin[t] > 0 || ctx.softMin[t] > 0);
  ctx.gamesWithMin = games.map((_, g) => g).filter((g) => ctx.gameMin[g] > 0);
  // Suffix tables: cheapest and dearest salaries, smallest ownerships, per-team counts.
  ctx.smallSal = suffixBest(ctx.sal, (a, b) => a < b);
  ctx.largeSal = suffixBest(ctx.sal, (a, b) => a > b);
  ctx.smallOwn = suffixBest(ctx.own, (a, b) => a < b);
  ctx.teamSuffix = ctx.minTeams.map((t) => {
    const c = new Int32Array(n + 1);
    for (let i = n - 1; i >= 0; i--) c[i] = c[i + 1] + (ctx.team[i] === t ? 1 : 0);
    return c;
  });
  ctx.gameSuffix = ctx.gamesWithMin.map((g) => {
    const c = new Int32Array(n + 1);
    for (let i = n - 1; i >= 0; i--) c[i] = c[i + 1] + (ctx.game[i] === g ? 1 : 0);
    return c;
  });
  return ctx;
}

/** The search's starting state with only the locked men placed: the slot sets they can fill, team and game counts, base totals. */
export function baseState(ctx) {
  const st = {
    reach: [0],
    teamCount: new Int32Array(ctx.nTeams),
    gameCount: new Int32Array(ctx.nGames),
    distinctGames: 0,
    base: 0,
    baseSal: 0,
    baseOwn: 0,
    hitCount: ruleCounts(ctx.rules, ctx.lockedMen),
    atomCount: ctx.lx ? Int32Array.from(ctx.lx.lockA) : null,
  };
  ctx.lockedMen.forEach((p, k) => {
    const next = new Set();
    for (const m of st.reach) for (const bit of SLOT_BITS[ctx.lockMask[k]]) if (!(m & bit)) next.add(m | bit); // a pinned man's mask is his one slot
    st.reach = [...next];
    st.teamCount[ctx.tIdx.get(p.team)]++;
    if (st.gameCount[ctx.gIdx.get(p.game)]++ === 0) st.distinctGames++;
    st.base += ctx.obj(p);
    st.baseSal += p.salary;
    st.baseOwn += isNum(p.proj_own) ? p.proj_own : 0;
  });
  st.boundBase = st.base + (ctx.lockCeiling ?? 0); // the held men at the most a raise can make them, for the bound alone
  return st;
}

/** The last rules a full lineup must meet, on the search state st. */
function leafOk(ctx, s, st, salary) {
  if (st.distinctGames < s.minGames) return false;
  if (s.minSalary != null && salary < s.minSalary) return false;
  for (let r = 0; r < ctx.rules.length; r++) if (!ruleMet(ctx.rules[r], st.hitCount[r])) return false;
  for (const t of ctx.minTeams)
    if (st.teamCount[t] < ctx.hardMin[t] || (st.teamCount[t] > 0 && st.teamCount[t] < ctx.softMin[t])) return false;
  for (const g of ctx.gamesWithMin) if (st.gameCount[g] < ctx.gameMin[g]) return false;
  return !ctx.lx || logicHolds(ctx.lx.rules, st.atomCount);
}

/** False when the k men still to pick from i on cannot meet some rule, whatever they score. */
export function canFinish(ctx, s, st, i, k, salary, ow) {
  if (ctx.n - i < k) return false;
  if (salary + sumFirst(ctx.smallSal, i, k) > s.cap) return false;
  if (s.minSalary != null && salary + sumFirst(ctx.largeSal, i, k) < s.minSalary) return false;
  if (s.maxTotalOwn != null && ow + sumFirst(ctx.smallOwn, i, k) > s.maxTotalOwn + EPS) return false;
  // Every ownership rule must still be reachable with the k men left, all from men i on (each rule on its own: a valid bound, so still exact).
  for (let r = 0; r < ctx.rules.length; r++) {
    const hit = ctx.hitSuffix[r][i];
    if (!ruleReachable(ctx.rules[r], st.hitCount[r], k, hit, ctx.n - i - hit)) return false;
  }
  if (st.distinctGames + k < s.minGames) return false;
  if (ctx.lx && !logicReachable(ctx.lx, st.atomCount, i, k)) return false;
  let deficit = 0;
  for (let m = 0; m < ctx.minTeams.length; m++) {
    const t = ctx.minTeams[m];
    const c = st.teamCount[t];
    const d = Math.max(ctx.hardMin[t] - c, c > 0 ? ctx.softMin[t] - c : 0);
    if (d > 0) {
      if (d > ctx.teamSuffix[m][i]) return false;
      deficit += d;
    }
  }
  if (deficit > k) return false;
  // Games are disjoint, so their deficits add; a man can serve a team and its game at once, so they are not added to the teams'.
  let gameDeficit = 0;
  for (let m = 0; m < ctx.gamesWithMin.length; m++) {
    const g = ctx.gamesWithMin[m];
    const d = ctx.gameMin[g] - st.gameCount[g];
    if (d > 0) {
      if (d > ctx.gameSuffix[m][i]) return false;
      gameDeficit += d;
    }
  }
  return gameDeficit <= k;
}

/**
 * Exact search for the best lineup under every constraint plus the min-unique cuts (each a Set of pool indexes,
 * shared with the new lineup by at most maxShared[its index] pool men). Returns { set, proven }: set is the chosen pool
 * indexes or null; proven is false when the step limit stopped the search (set is then the best found so far, not proven best).
 * The men are tried in pool order, and a lineup replaces the best only by beating it by more than EPS, so among equal
 * scores the first in that order wins. A bound only closes a node holding no such lineup, so it never changes the pick.
 * firstFit ends the search at the first legal lineup: only whether one exists is being asked.
 * seed (the fast GPP build, and an exact build under the newer logic rules) is a legal lineup, pool indexes, to start from as the best so far. seedUnder starts the best
 * that much below its score, so of the lineups tying it the first in pool order still wins, as in a search with no seed.
 * near (the cash ranks' near-optimal lineups, nearCollector below; Adam's question Q90, 12-08): every legal lineup scoring at least near.floor is handed to near.add
 * instead of only the best being kept, and a node is closed only when no completion can reach near.floor (the same bound tables, so still exact). set is then null.
 */
export function solve(
  ctx,
  s,
  cuts,
  maxShared,
  firstFit = false,
  seed = null,
  maxSteps = s.maxSteps,
  near = null,
  seedUnder = 0,
) {
  const { n, val, sal, own, mask, team, game, hit } = ctx;
  const L = ctx.lockedMen.length;
  const st = baseState(ctx);
  const { teamCount, gameCount, hitCount, atomCount } = st;
  const R = ctx.rules.length;
  const atomsOf = ctx.lx ? ctx.lx.atomsOf : null; // the logic rules' sets each man is in; null with no rule on, so that search runs as before
  const cutOf = Array.from({ length: n }, () => []);
  cuts.forEach((c, ci) => c.forEach((i) => cutOf[i].push(ci)));
  const shared = new Int32Array(cuts.length);
  const chosen = [];
  let best = -Infinity,
    bestSet = null,
    steps = 0,
    stopped = false;
  const bt = ctx.bx; // the raises and cuts in force; null leaves a lineup's score its plain sum
  if (seed) {
    best = seed.reduce((t, i) => t + val[i], st.base);
    if (bt) {
      const cnt = Int32Array.from(atomCount);
      for (const i of seed) for (const a of atomsOf[i]) cnt[a]++;
      best += boostDelta(bt, cnt, seed, val);
    }
    best -= seedUnder;
    bestSet = [...seed];
  }
  // Per depth: the slot sets the men so far can fill (none left means they cannot all be seated), and each table's constant plus their weights.
  const { tables, weights, constants } = ctx.bound;
  const P = tables.length;
  const reach = new Uint8Array((N + 1) * REACH_MAX),
    reachN = new Int32Array(N + 1),
    seen = new Uint8Array(WIDTH);
  const acc = new Float64Array((N + 1) * P);
  st.reach.forEach((m, x) => {
    reach[L * REACH_MAX + x] = m;
  });
  reachN[L] = st.reach.length;
  acc.set(constants, L * P);
  let lastTable = 0;

  /** True when table p shows no completion of this node beats `limit`. Written so that a NaN never closes a node. */
  function closedBy(p, i, d, limit) {
    const T = tables[p],
      row = i * WIDTH,
      a = acc[d * P + p],
      off = d * REACH_MAX,
      count = reachN[d];
    for (let x = 0; x < count; x++) if (!(a + T[row + reach[off + x]] <= limit)) return false;
    return true;
  }

  function dfs(i, k, v, salary, ow) {
    if (stopped || (firstFit && bestSet)) return;
    if (++steps > maxSteps) {
      stopped = true;
      return;
    }
    if (k === 0) {
      // The lineup's true score: its plain sum, moved by the raises and cuts whose condition it meets.
      const score = bt ? v + boostDelta(bt, atomCount, chosen, val) : v;
      if (near) {
        if (score >= near.floor - EPS && leafOk(ctx, s, st, salary)) near.add(score, chosen);
      } else if (score > best + EPS && leafOk(ctx, s, st, salary)) {
        best = score;
        bestSet = [...chosen];
      }
      return;
    }
    if (!canFinish(ctx, s, st, i, k, salary, ow)) return;
    const d = N - k,
      limit = near ? near.floor - EPS - BOUND_SLACK : best + EPS - BOUND_SLACK;
    if (closedBy(lastTable, i, d, limit)) return;
    for (let p = 0; p < P; p++)
      if (p !== lastTable && closedBy(p, i, d, limit)) {
        lastTable = p;
        return;
      }

    // Include man i.
    const t = team[i];
    let fits =
      teamCount[t] < ctx.teamMax[t] &&
      gameCount[game[i]] < ctx.gameMax[game[i]] &&
      salary + sal[i] <= s.cap &&
      (s.maxTotalOwn == null || ow + own[i] <= s.maxTotalOwn + EPS);
    if (fits)
      for (const ci of cutOf[i])
        if (shared[ci] >= maxShared[ci]) {
          fits = false;
          break;
        }
    if (fits && (reachN[d + 1] = extendReach(reach, reachN[d], d, SLOT_BITS[mask[i]], seen)) > 0) {
      for (let p = 0; p < P; p++) acc[(d + 1) * P + p] = acc[d * P + p] + weights[p][i];
      teamCount[t]++;
      if (gameCount[game[i]]++ === 0) st.distinctGames++;
      for (const ci of cutOf[i]) shared[ci]++;
      for (let r = 0; r < R; r++) if (hit[r][i]) hitCount[r]++;
      if (atomsOf) for (const a of atomsOf[i]) atomCount[a]++;
      chosen.push(i);
      dfs(i + 1, k - 1, v + val[i], salary + sal[i], ow + own[i]);
      chosen.pop();
      if (atomsOf) for (const a of atomsOf[i]) atomCount[a]--;
      for (let r = 0; r < R; r++) if (hit[r][i]) hitCount[r]--;
      for (const ci of cutOf[i]) shared[ci]--;
      if (--gameCount[game[i]] === 0) st.distinctGames--;
      teamCount[t]--;
    }
    // Leave man i out.
    dfs(i + 1, k, v, salary, ow);
  }

  dfs(0, N - L, st.base, st.baseSal, st.baseOwn);
  return { set: bestSet, proven: !stopped, steps };
}

/**
 * The near-optimal lineups' collector for solve (Adam's question Q90, 12-08: every distinct lineup within a percent of the best, a sensible cap on how many): keeps the `cap` best lineups scoring at
 * least `floor`, pool indexes with their totals. Once more than `cap` are held, the list is cut back to the best `cap` (ties: the one found first stays, the search's own order) and the floor rises
 * to the last one kept, so the search closes every node that could only add a worse one. Deterministic: no random draw anywhere. list() -> [{ set, v }] best first; capped: some lineup at or above
 * the first floor was dropped for the cap. Pure.
 */
export function nearCollector(floor, cap) {
  let held = [],
    found = 0,
    capped = false;
  const trim = () => {
    held.sort((a, b) => b.v - a.v || a.at - b.at);
    if (held.length > cap) {
      held = held.slice(0, cap);
      capped = true;
    }
  };
  const c = {
    floor,
    add(v, chosen) {
      held.push({ set: [...chosen], v, at: found++ });
      if (held.length >= 2 * cap) {
        trim();
        c.floor = Math.max(c.floor, held[held.length - 1].v);
      }
    },
    list() {
      trim();
      return held.map(({ set, v }) => ({ set, v }));
    },
    get capped() {
      return capped;
    },
  };
  return c;
}
