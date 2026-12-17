// The starter figure (question M-15, Adam 7:50 PM 12-10: starters at full strength are projected too many minutes; test the starter figure itself). Today a starter's figure is the plain mean of all
// his starts this season (predictor-core.js starterUsual) and the fit to 240 scales it up with the bench. The parts this setting can turn on, each alone or together:
//  regulation: his mean over his regulation starts only (no overtime), every team's; all his starts when he has none.
//  context: on a full-strength night (close-minutes.js fullStrength: no regular Out), his mean over his starts here with every one of the team's regulars playing, held toward his all-starts mean at
//    CONTEXT_K starts' weight (a few such starts never set it alone); on a night with a regular Out, his figure as today.
//  both: context both ways: on a night with a regular Out, his mean over his starts here with at least one regular out, held the same way.
//  firm: the fit holds the five at their figures when the team is under 240: what the fit would add to a starter goes to the bench rotation first (never the deep bench), each held to his cap;
//    only what they cannot hold goes back to the five (R23 already holds them when over 240).
// A regular: a usual starter or REGULAR_MIN+ minutes a game here (close-minutes.js fullStrength's own rule), never a man carried from another team.
// Adam's guard: no part moves a starter whose all-starts mean is TOP_KEEP or more (keptTop); he keeps today's figure and today's fit.
// The setting (STARTER_FIGURE) is "context", since Adam's yes of 8:47 PM 12-10 after he saw the replay; the other parts are off. Pure, no file or environment reads (the page loads predictor-core.js, which imports this
// file); the server's reads are server/minutes/starter-inputs.js. Tests: tests/starter_figure.test.mjs.
import { REGULAR_MIN } from "./close-minutes.js";

export const STARTER_PARTS = Object.freeze(["regulation", "context", "both", "firm"]);
// The replay of 12-10 (R28: the predictor replayed at each night's first tip with that edition of the NBA's report; this season 46 nights, last season 104 from 12-22; average miss / 10+ misses
// of all men, the test bed's five / the real five): flat 5.02 / 1004, 4.75 / 860 this season and 5.74 / 3463, 5.36 / 3041 last; "context" at k 5 with the guard 5.01 / 1003, 4.75 / 858 and
// 5.72 / 3453, 5.34 / 3039 (starters at full strength, bias: +1.36 to +1.24, +0.50 to +0.38, +2.51 to +1.87, +1.29 to +0.64). "firm" moved the fit's minutes to a bench already projected
// high with the real five (10+ misses 860 to 869 this season); "regulation" and "both" gained nothing. Picked on the earlier half of the nights: "context", k 5, the guard at 35.
export const STARTER_FIGURE = Object.freeze(["context"]); // on: the replay's pick, Adam's yes 8:47 PM 12-10 (question M-16)
export const CONTEXT_K = 5; // starts' weight of his all-starts mean against his starts in tonight's context (set on the replay's earlier half of nights: 3, 5 and 8 within a 10+ miss of each other)
// Adam's standing guard (relayed with question M-15): an established big-minute starter is never dragged off his real level, and a fix that lowers starters must not lower the top-minute
// starters. A man whose all-starts mean is TOP_KEEP or more keeps today's figure and today's fit: no part moves him. Replay: last season such men at full strength lost average miss when
// lowered (35 to 37: 4.31 to 4.54) though their bias fell.
export const TOP_KEEP = 35;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** The parts named in a setting ("context,firm" or a list): the known ones in STARTER_PARTS' order; "off", "", null or none known: []. Pure. */
export function partsOf(v) {
  const named = new Set((Array.isArray(v) ? v : String(v ?? "").split(",")).map((x) => String(x).trim()));
  return STARTER_PARTS.filter((p) => named.has(p));
}

/**
 * Each man's starts this season from box scores (every team's): Map id -> [{ date, team, min (his minutes scaled so the team's add to 240, as the starter mean has them), ot (overtime played),
 * absent: [the box ids of his team's men inactive or listed did-not-play that game] }], oldest first. A team-game with no minutes played is skipped, as the predictor skips it. Pure.
 */
export function seasonStarts(boxes) {
  const out = new Map();
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? []) {
      const players = t.players ?? [],
        played = players.filter((p) => p?.bbr_id && !p.did_not_play && p.seconds > 0),
        total = played.reduce((s, p) => s + p.seconds / 60, 0);
      if (!(total > 0)) continue;
      const absent = [
        ...(t.inactive ?? []).map((x) => x?.bbr_id),
        ...players.filter((p) => p?.bbr_id && (p.did_not_play || !(p.seconds > 0))).map((p) => p.bbr_id),
      ].filter(Boolean);
      for (const p of played)
        if (p.starter === true) {
          if (!out.has(p.bbr_id)) out.set(p.bbr_id, []);
          out.get(p.bbr_id).push({
            date: b.date,
            team: t.code,
            min: (p.seconds / 60) * (240 / total),
            ot: !(b.overtime === 0),
            absent,
          });
        }
    }
  for (const list of out.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

/** The team's regulars from the predictor's profile: usual starters and men with REGULAR_MIN+ minutes a game here, never a carried man. Set of ids. Pure. */
export function regularsOf(profile) {
  return new Set(
    [...(profile?.byId?.values() ?? [])]
      .filter((m) => m && !m.carried && (profile.usual?.has(m.id) || (m.pref ?? 0) >= REGULAR_MIN))
      .map((m) => m.id),
  );
}

/**
 * One man's figures from his starts (seasonStarts' list): { all, n (his starts counted: regulation only with `regulation` when he has any), full, nFull (his starts here with every regular but
 * himself playing), short, nShort (his starts here with a regular out) }, each mean null with none. team: tonight's team; regulars: regularsOf. Pure.
 */
export function startFigures(starts, { team, regulars, regulation = false }) {
  const reg = (starts ?? []).filter((s) => !s.ot),
    used = regulation && reg.length ? reg : (starts ?? []);
  const here = used.filter((s) => s.team === team),
    anyOut = (s) => s.absent.some((a) => regulars.has(a)); // he started, so he is never among his own game's absent men
  const full = here.filter((s) => !anyOut(s)),
    short = here.filter(anyOut);
  return {
    all: mean(used.map((s) => s.min)),
    n: used.length,
    full: mean(full.map((s) => s.min)),
    nFull: full.length,
    short: mean(short.map((s) => s.min)),
    nShort: short.length,
  };
}

/** The team's starter-figure input for the predictor's (predictor-inputs.js), as plain JSON: { parts, k, top, men: [[id, startFigures']] }; null with no part on. starts: seasonStarts'. Pure. */
export function starterInput({ parts, k = CONTEXT_K, top = TOP_KEEP, starts, team, profile, ids }) {
  const on = partsOf(parts);
  if (!on.length) return null;
  const regulars = regularsOf(profile),
    regulation = on.includes("regulation");
  const men = (ids ?? [])
    .filter(Boolean)
    .filter((id) => starts.has(id))
    .map((id) => [id, startFigures(starts.get(id), { team, regulars, regulation })]);
  return { parts: on, k, top, men };
}

/** The input read back for projectTeam: { parts: Set, k, top (null: no guard), men: Map id -> figures } or null (off, or none given). Pure. */
export function starterOf(input) {
  const parts = partsOf(input?.parts);
  if (!parts.length || !Array.isArray(input?.men)) return null;
  return {
    parts: new Set(parts),
    k: isNum(input.k) && input.k >= 0 ? input.k : CONTEXT_K,
    top: input.top === null ? null : isNum(input.top) ? input.top : TOP_KEEP,
    men: new Map(input.men.filter(([id, f]) => id && f && typeof f === "object")),
  };
}

/** Whether Adam's guard keeps him as today (TOP_KEEP): his figure today (the plain mean of all his starts) at the guard's level or above. Pure. */
export const keptTop = (read, usual) => isNum(read?.top) && isNum(usual) && usual >= read.top;

/**
 * His starter figure under the parts on (read: starterOf's), or null when nothing changes it (today's starterUsual stands; the guard's top-minute men always). usual: his figure today (the plain
 * mean of all his starts); full: tonight is a full-strength night. Returns { v, from (words), n }. Pure.
 */
export function starterFigure(read, id, { usual, full }) {
  const f = read?.men.get(id);
  if (!f || !isNum(usual) || !isNum(f.all) || keptTop(read, usual)) return null;
  const regulation = read.parts.has("regulation"),
    all = regulation ? f.all : usual;
  const ctx =
    read.parts.has("context") || read.parts.has("both")
      ? full
        ? ["full", f.full, f.nFull]
        : read.parts.has("both")
          ? ["short", f.short, f.nShort]
          : null
      : null;
  if (ctx && isNum(ctx[1]) && ctx[2] > 0) {
    const v = (ctx[2] * ctx[1] + read.k * all) / (ctx[2] + read.k);
    return {
      v,
      n: ctx[2],
      from: `${ctx[2]} start${ctx[2] === 1 ? "" : "s"} here ${ctx[0] === "full" ? "with every regular playing" : "with a regular out"} (${ctx[1].toFixed(1)}) against all ${f.n}${regulation ? " regulation" : ""} (${all.toFixed(1)}), half weight at ${read.k}`,
    };
  }
  return regulation && Math.abs(all - usual) >= 1e-9
    ? { v: all, n: f.n, from: `his ${f.n} regulation starts (${all.toFixed(1)}; all starts ${usual.toFixed(1)})` }
    : null;
}

/** His why-line words for a moved figure (G62). Pure. */
export const starterWords = (s) => `starter figure ${s.v.toFixed(1)}: ${s.from} (M-15)`;

/**
 * Part "firm": the fit under 240 holds the five. fit: Map id -> minutes after the fit; own: Map id -> each man's figure going in (with his Out share); five: the men of the five it holds (the caller
 * leaves out the guard's top-minute men, keptTop, who take the fit as today); takers: the bench men who may take
 * (the rotation, never the deep bench); capOf(id): his cap in the fit. What the fit added to a man of the five above his figure goes to the takers in proportion to their minutes, each to his cap;
 * what they cannot hold goes back to the five in proportion to what each gave. Returns { fit: Map, moved (minutes moved to the bench) }. The team's total is unchanged. Pure.
 */
export function holdFive(fit, own, five, takers, capOf) {
  const out = new Map(fit);
  let pool = 0;
  const gave = new Map();
  for (const id of five) {
    const v = out.get(id),
      o = own.get(id);
    if (isNum(v) && isNum(o) && v > o + 1e-9) {
      gave.set(id, v - o);
      pool += v - o;
      out.set(id, o);
    }
  }
  if (!(pool > 1e-9)) return { fit, moved: 0 };
  const left = giveOut(out, takers, pool, capOf);
  if (left > 1e-9) for (const [id, g] of gave) out.set(id, out.get(id) + (left * g) / pool);
  return { fit: out, moved: pool - Math.max(0, left) };
}

/** Hands `minutes` to the takers who play, in proportion to their minutes, each to capOf(id) (one already past it takes none): min (Map id -> minutes) is changed in place, what nobody could take returned. */
export function giveOut(min, takers, minutes, capOf) {
  let left = minutes;
  for (let round = 0; round < 20 && left > 1e-9; round++) {
    const room = takers.filter((id) => (min.get(id) ?? 0) > 0 && min.get(id) < capOf(id) - 1e-9),
      w = room.reduce((s, id) => s + min.get(id), 0);
    if (!room.length || !(w > 0)) break;
    let took = 0;
    for (const id of room) {
      const t = Math.min((left * min.get(id)) / w, capOf(id) - min.get(id));
      min.set(id, min.get(id) + t);
      took += t;
    }
    left -= took;
    if (took < 1e-9) break;
  }
  return left;
}
