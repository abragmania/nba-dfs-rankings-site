// Step 5 of the projected minutes: what each bench rotation man is handed of the Out men's minutes (RULES R22). An absence frees only what the men playing do not already cover: 240 less everyone's own figures. Each
// Out man's minutes are split the way his coach has split them, then by position, his chart backup weighing double; the five and the deep bench take none, and a man whose own figure already holds that absence is
// given none of it again. Pure, no file or environment reads (the page loads this file); tests/minutes_outs.test.mjs.
import { fewBench, seenOut } from "./bench-minutes.js";

const TEAM = 240;
/** The games of an absence that weigh as much as the split by position. */
export const ABSORB_K = 3;
/** How much more of the split by position his backup on the depth chart gets. */
export const CHART_BACKUP = 1;

const sumOf = (xs) => [...xs].reduce((s, x) => s + x, 0);

/** How one Out man's minutes fall over the men given, as weights: what each gained in the games he missed, blended with figure x position. figure(id); overlap(a, b); backup: his backup's id or null. Pure. */
export function splitWeights(profile, u, ids, { full, figure, overlap, backup = null }) {
  const place = ids.map((id) => figure(id) * overlap(u, id) * (id === backup ? 1 + CHART_BACKUP : 1)),
    all = sumOf(place),
    past = profile.absorb.get(u) ?? { m: 0, gains: new Map() };
  return ids.map((id, i) => (past.m * (past.gains.get(id) ?? 0) + ABSORB_K * (all > 0 ? (full * place[i]) / all : 0)) / (past.m + ABSORB_K));
}

/**
 * One Out man's minutes over the men who take them: { total, own: Map id -> his part as the coach has split them, five: Map id -> the part the five gave up, shared the same way }. With nobody on the bench to take
 * them (takers empty) the five keep them.
 */
function splitOne(profile, u, n) {
  const full = Math.max(0, n.usual(u)),
    w = splitWeights(profile, u, n.healthy, { full, figure: n.figure, overlap: n.overlap, backup: n.backup?.get(u) ?? null }),
    of = new Map(n.healthy.map((id, i) => [id, w[i]])),
    to = n.takers.length ? n.takers : n.five.filter((id) => !n.fixed?.(id)),
    wTo = sumOf(to.map((id) => of.get(id))),
    wFive = n.takers.length ? sumOf(n.five.map((id) => of.get(id))) : 0;
  if (!(wTo > 0)) return { u, total: full, own: new Map(), five: new Map() };
  const his = full / (wTo + wFive);
  return { u, total: full, own: new Map(to.map((id) => [id, of.get(id) * his])), five: new Map(to.map((id) => [id, (of.get(id) / wTo) * wFive * his])) };
}

/**
 * The split of all of them. n: { outs: the Out men whose place is open, deep: Map id -> the few deep-bench minutes of an Out man outside the rotation (bench-minutes.js outShare; their absence was taken out of every
 * figure, so nobody's holds it), healthy, five, takers: the bench rotation men who can take more, fixed(id): he plays Adam's own usual, so he takes none, figure(id): what each plays by his own games, usual(u): an Out man's minutes in
 * the role he usually has, overlap(a, b), backup: Map starter -> his chart backup, covered: the minutes everyone's own figures add to }. Returns { extra: Map id -> minutes handed to him, outs: [{ u, total, got: Map
 * id -> minutes, five: Map id -> the part of them the five gave up, held: minutes held back, covered: minutes already covered, deep: he was outside the rotation }], seen: Map id -> { n, min }: the Outs already in his figure, asked, given, kept: the five
 * kept them for want of a bench man }. Pure.
 */
export function outMinutes(profile, n) {
  const seen = new Map(),
    deep = n.deep ?? new Map(),
    usual = (u) => deep.get(u) ?? n.usual(u),
    inFigure = (id, u) => !deep.has(u) && !n.five.includes(id) && !fewBench(profile, id) && seenOut(profile, id, u);
  const parts = [...n.outs, ...deep.keys()].map((u) => {
    const p = splitOne(profile, u, { ...n, usual });
    let held = 0;
    for (const id of [...p.own.keys()].filter((x) => inFigure(x, u))) {
      const v = p.own.get(id) + p.five.get(id),
        s = seen.get(id) ?? { n: 0, min: 0 };
      seen.set(id, { n: s.n + 1, min: s.min + v });
      held += v;
      p.own.delete(id);
      p.five.delete(id);
    }
    return { ...p, held };
  });
  // the men outside the rotation hand out only what the others' minutes leave open, so one of them going Out never changes how the others' are shared
  const askOf = (ps) => sumOf(ps.flatMap((p) => [...p.own.values(), ...p.five.values()])),
    first = askOf(parts.filter((p) => !deep.has(p.u))),
    last = askOf(parts.filter((p) => deep.has(p.u))),
    open = Math.max(0, TEAM - n.covered),
    part = (ask, room) => (ask > room ? room / ask : 1),
    scales = [part(first, open), part(last, Math.max(0, open - first))],
    extra = new Map();
  const outs = parts.map((p) => {
    const scale = scales[deep.has(p.u) ? 1 : 0],
      five = new Map([...p.five].map(([id, v]) => [id, v * scale])),
      got = new Map([...p.own].map(([id, v]) => [id, v * scale + five.get(id)]));
    for (const [id, v] of got) extra.set(id, (extra.get(id) ?? 0) + v);
    return { u: p.u, total: p.total, got, five, held: p.held, covered: Math.max(0, p.total - p.held - sumOf(got.values())), deep: deep.has(p.u) };
  });
  return { extra, outs, seen, asked: first + last, given: first * scales[0] + last * scales[1], kept: !n.takers.length && first + last > 0 };
}

/** The why-line words for the absences already in his figure; "" for none. Pure. */
export const seenWords = (s) =>
  s
    ? `${s.n} of tonight's Outs already out in most of his recent games, in his figure: not given to him again${s.min >= 0.05 ? ` (${s.min.toFixed(1)} min held back)` : ""}`
    : "";
