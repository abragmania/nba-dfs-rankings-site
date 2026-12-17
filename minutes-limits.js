// Step 4 of the projected minutes: the most each man may have and how far a bench man is lifted (RULES R21, R23, R45 and the return ramp). One entry a man, read by the Out men's split and by the one fit.
// Pure, no file or environment reads (the page loads this file); tests/minutes_limits.test.mjs.
import { capOf } from "./minutes-cap.js";

// Minutes off the bench at 240 a team, 15,492 bench games of 2025-26 and 4,799 of this season: 95% under 29.2 and 28.2, 97.5% under 31.1 and 30.3, 99% under 33.6 and 32.4.
export const BENCH_MOST = 30;
export const BENCH_TOP = 34;
// The part of a lift above his bench usual that really comes: projected 3.9 / 5.9 / 8.3 / 11.6 / 16.9 over it in 2025-26, such men played 2.2 / 3.3 / 4.6 / 6.3 / 8.3 over it (2,058 man-games; this season 444, the same).
export const LIFT = 0.55;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The most a man is projected for off the bench: BENCH_MOST, or his own third-highest game there to BENCH_TOP. bench: starter-minutes.js benchGames'. Pure. */
export const ceilingOf = (bench) => Math.min(BENCH_TOP, Math.max(BENCH_MOST, bench?.high ?? 0));

/** Where a bench man the team's minutes would put at v is held: LIFT of the way above his usual, never past `most`; under his usual, up to it (what he may take from the others). With no bench game of his (usual
 *  null) there is no usual to be above: v stands, and nothing more is handed to him. Pure. */
export const benchTop = ({ usual, most }, v) => Math.min(most, !isNum(usual) ? v : v > usual ? usual + LIFT * (v - usual) : usual);

/**
 * One man's limits. own: his figure; starter: he is in the five; mean: his own figure as a starter, his cap where it is above 36; personal: his close-game ceiling (close-minutes.js personalCap); restriction, limit: a
 * news restriction and Adam's cap override; ramp: where the return ramp holds him (return-ramp.js holdOf), or null; bench: his bench games (benchGames') with base, his
 * bench figure by his games alone (bench-minutes.js benchBase): the higher of the two is his bench usual, so what the learner, an absence or his role adds is a lift like any other; fixed: his figure is Adam's own usual override, which only a
 * restriction or his cap override goes below; no bench given: no bench limit. Returns { cap (as the board shows it), most he is held to in the fit as `hold`, raised (the same once 240 is out of reach: never past a restriction, his cap override or the ramp), usual and most (a bench
 * man's level; null for the five and a fixed man, usual also for one with no bench game), held (his figure within all of it), by ("ramp" | "restriction" | "limit" | "bench" | "cap" | null: what took something off it) }. Pure.
 */
export function limitsOf({ own, starter, mean = null, personal = null, restriction = null, limit = null, ramp = null, bench = null, fixed = false }) {
  const capIn = { starterMean: fixed ? own : starter ? mean : null, personal: starter ? personal : null, restriction, limit },
    cap = capOf(capIn),
    to = ramp?.to ?? Infinity,
    level = starter || fixed || !bench ? null : { usual: isNum(bench?.avg) ? Math.max(bench.avg, bench.base ?? 0) : null, most: ceilingOf(bench) },
    held = Math.min(own, cap, to, level?.most ?? Infinity);
  const by =
    !(held < own - 1e-9) ? null : held === to ? "ramp" : held === restriction ? "restriction" : held === limit ? "limit" : held === level?.most ? "bench" : "cap";
  return { cap, hold: Math.min(cap, to), raised: Math.min(capOf({ ...capIn, raised: true }), to), usual: level?.usual ?? null, most: level?.most ?? null, held, by };
}

/** The words for what a limit took off his figure (the return ramp has its own, return-ramp.js rampWords); "" with nothing taken. Pure. */
export function limitWords(l, own) {
  if (!l.by) return "";
  const d = (Number(l.held.toFixed(1)) - Number(own.toFixed(1))).toFixed(1);
  if (Number(d) === 0) return "";
  const at = l.held.toFixed(1);
  return `${d} ${{ restriction: `to his minutes restriction of ${at}`, limit: `to your cap override of ${at}`, bench: mostWords(l.held), cap: `to stay at his cap of ${at}` }[l.by]}`;
}

export const mostWords = (most) =>
  isNum(most) && most > BENCH_MOST ? `to his own high level off the bench, ${most.toFixed(1)}` : `to the most a bench man normally plays, ${BENCH_MOST.toFixed(1)}`;
