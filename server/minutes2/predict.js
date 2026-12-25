// The separate minutes model's team step (Adam's yes to question M-98, 4:36 PM 12-23; kept apart from the live engine and wired into nothing): starters' figures by the rule
// (features.js starterMinutes), the bench's from the learned model (gbm.js), then the position-need layer, then the team fitted to 240. Pure functions; tests/minutes2.test.mjs.
import { affinity, TEAM_MINUTES } from "./features.js?v=b206037f2f42";

export const NEED_TILT = 0.5; // how hard the layer leans: a bench man fully at the out men's spots gets up to half again his share before the fit; set once, not tuned on the backtest
export const NEED_FLOOR = 10; // an out man counts toward the need at his spot when he averaged this many or more
export const BENCH_STRETCH = [0.6, 1.6]; // the bench is scaled within this to meet 240; what is left after it moves the starters
export const BENCH_MAX = 38;
export const STARTER_MAX = 42;

/**
 * The position-need layer: when rotation men are out, bench minutes lean toward the healthy bench men who play their spots (full weight) or a spot beside them (half), and away from the rest;
 * the bench total is unchanged (the fit moves totals). bench: [{ key, minutes, spots }]; outs: [{ minutes (his recent average), spots }]. Returns a new bench list. Pure.
 */
export function needTilt(bench, outs, tilt = NEED_TILT) {
  const counted = outs.filter((o) => o.minutes >= NEED_FLOOR && o.spots.length),
    outMin = counted.reduce((a, o) => a + o.minutes, 0),
    total = bench.reduce((a, b) => a + b.minutes, 0);
  if (!outMin || total <= 0) return bench.map((b) => ({ ...b, need: 0 }));
  const withNeed = bench.map((b) => ({
    ...b,
    need: counted.reduce((a, o) => a + o.minutes * affinity(b.spots, o.spots), 0) / outMin,
  }));
  const avgNeed = withNeed.reduce((a, b) => a + b.minutes * b.need, 0) / total;
  const leaned = withNeed.map((b) => ({ ...b, minutes: Math.max(0, b.minutes * (1 + tilt * (b.need - avgNeed))) }));
  const after = leaned.reduce((a, b) => a + b.minutes, 0);
  return leaned.map((b) => ({ ...b, minutes: after > 0 ? (b.minutes * total) / after : b.minutes }));
}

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
