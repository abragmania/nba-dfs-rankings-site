// Half our main minutes model, half the second one, for every man the main model has playing (Adam's yes to question M-123, 12-28). Who plays is the main model's alone; what holds a man there (a return from
// injury, a minutes restriction, Adam's own cap or usual) still holds him here. The team is not fitted to 240 again after it. The second model's figures are second-minutes.js secondMinutes'; the step runs inside
// the one calculation (predictor-core.js projectTeam). Pure, no file or environment reads (the page loads this file); tests/minutes_blend.test.mjs.
import { isNum } from "./is-num.js?v=5b33ff6366c6";
import { noGamesWords } from "./second-minutes.js?v=5b33ff6366c6";

/** How much the second model's figure counts; the rest is the main model's. The words below say "half": change them with it. */
export const SECOND_SAY = 0.5;
/** A man the main model has under this is not playing: he shows as 0.0, and the second model never brings him in. */
export const PLAYS_FROM = 0.05;

const r3 = (v) => Math.round(v * 1000) / 1000;

const NO_FIGURE = "the second model has no figure for him";

/**
 * One man's blended minutes: { main, second (null: the second model has no figure for him), to (his minutes), held (what stopped the blend: "ramp" | "restriction" | "limit" | null), words }, or null for a man the
 * blend leaves alone: one the main model has under PLAYS_FROM, or at Adam's own usual. m: predictor-core.js manOf's; main: his minutes by the main model, everything of its own done; lacks: why he has no second
 * figure, in words. Pure.
 */
export function blendOf(m, main, second, lacks = NO_FIGURE) {
  // his seat is not asked: open minutes can reach a man outside the rotation, and those are blended as anyone's
  if (m.fixed || !(main >= PLAYS_FROM)) return null;
  if (!isNum(second))
    return {
      main,
      second: null,
      to: main,
      held: null,
      words: `${lacks}, so his minutes are ours alone`,
    };
  // the second model reads the seat alone: a man who was a starter on another team and comes off this bench would be given a bench man's minutes by it (Adam 1:31 PM 12-30: he gets a starter's)
  if (m.brought && m.seat !== "five")
    return {
      main,
      second,
      to: main,
      held: null,
      words: `the second model (${second.toFixed(1)}) goes by his seat on the bench here, and he comes as a starter, so his minutes are ours alone`,
    };
  const half = r3((1 - SECOND_SAY) * main + SECOND_SAY * second),
    limit = m.limitBy,
    tops = [
      ...(m.hold ? [{ held: "ramp", v: main, by: "ours, as he is on his return ramp" }] : []),
      ...(limit
        ? [
            {
              held: limit.kind,
              v: limit.v,
              by: `${limit.kind === "limit" ? "your cap override" : "his minutes restriction"} of ${limit.v.toFixed(1)}`,
            },
          ]
        : []),
    ]
      .filter((t) => t.v < half)
      .sort((a, b) => a.v - b.v),
    top = tops[0] ?? null;
  return {
    main,
    second,
    to: top ? top.v : half,
    held: top?.held ?? null,
    words: `half ours (${main.toFixed(1)}), half the second model (${second.toFixed(1)})${top ? `, held at ${top.by}` : ""}`,
  };
}

/**
 * The team's blend: { by: Map id -> blendOf's (the men it has something to say of), min: Map id -> minutes, `min` with the blended men's in it }. men: Map id -> manOf's; min: Map id -> what the settled team gives him;
 * starts: predictor-core.js startersOwn's, whose men stand off that fit: their blend is in `by` alone and `min` keeps the fit's figure for them; second: Map id -> the second model's minutes, or null with
 * nothing to blend, when `min` is given back as it came; lacks: Map id -> why the second model has no games of his (second-minutes.js secondLacks), a man in neither being one it has no figure for at all. Pure.
 */
export function blendTeam(men, min, starts, second, lacks = new Map()) {
  const by = new Map();
  if (!second) return { by, min };
  const now = new Map(min);
  for (const [id, fit] of min) {
    const why = lacks.has(id) ? noGamesWords(lacks.get(id)) : NO_FIGURE,
      b = blendOf(men.get(id), starts.get(id)?.to ?? fit, second.get(id), why);
    if (!b) continue;
    by.set(id, b);
    if (!starts.has(id)) now.set(id, b.to);
  }
  return { by, min: now };
}

/**
 * His moves with the blend's among them: after everything of the main model's own, before what Adam's drags passed. b: blendOf's, or null; reach: how far he goes by the main model when his minutes now stand past it,
 * else null, kept on the move for the board's self-check (slate/board-check.js). A note says why nothing moved. Pure.
 */
export function withBlend(moves, b, reach = null) {
  if (!b) return moves;
  const delta = b.to - b.main,
    drag = moves.findIndex((m) => m.step === "drag"),
    at = drag < 0 ? moves.length : drag,
    move = {
      step: "blend",
      delta,
      words: b.words,
      ...(Math.abs(delta) > 0.002 ? {} : { note: true }),
      ...(reach === null ? {} : { reach }),
    };
  return [...moves.slice(0, at), move, ...moves.slice(at)];
}

/** The blend's step among a man's moves, or null. Pure. */
export const blendMove = (moves) => (moves ?? []).find((m) => m.step === "blend") ?? null;
/**
 * What a man stands off his team's fit to 240, by the two steps that are never fitted again: { rose (a starter at his own high, predictor-core.js startersOwn's over_fit), half (the second model's half) }, each under
 * 0 when it takes minutes off. A team's shown total is 240 and the sum of these, which is what the board's self-check holds it to. Pure.
 */
export const offFit = (moves) => ({ rose: moves?.[0]?.over_fit ?? 0, half: blendMove(moves)?.delta ?? 0 });
