// The separate minutes model's position-need layer (Adam's yes to question M-98, 4:36 PM 12-23), which only the backtests ask for. The rest of its team step, the fit to 240 among it, is in
// server/board/second-minutes.js, which the browser runs too. Pure functions; tests/minutes2.test.mjs.
import { affinity } from "./features.js?v=8b309df5d23e";
export { fitTeam, BENCH_STRETCH, BENCH_MAX, STARTER_MAX } from "../../second-minutes.js?v=8b309df5d23e";

export const NEED_TILT = 0.5; // how hard the layer leans: a bench man fully at the out men's spots gets up to half again his share before the fit; set once, not tuned on the backtest
export const NEED_FLOOR = 10; // an out man counts toward the need at his spot when he averaged this many or more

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
