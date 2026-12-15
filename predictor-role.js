// The minutes predictor's role input (Adam's yes to question Q20, 11:54 AM 12-02: "the predictor should learn from tonight's roles"). Before it the predictor saw the five, the Out men, its own
// starter and bench means and the depth chart's out-of-rotation list, but not a man's role among the bench: Bench+ or plain bench, his bench spot, or that tonight's Out men moved him up it. This
// file gives every healthy man his role tonight and the predictor a learned correction for it:
//  1. His role (roleGroups), each part the app's one rule for it, answered on the profile (minutes-predictor.js): Starter (in tonight's five; "new" when he is not one of the team's usual five,
//     server/minutes/usual-role.js), one of the usual five on the bench ("down"), Bench+ (bench-plus-rule.js benchPlusBy), out of the rotation (rotation-gate.js rotationGate), else plain bench
//     (12-15: this file judged the last two by tests of its own before). His bench spot: his place by his all-games mean among tonight's healthy men off the bench who are not usual starters; his usual spot: the same place
//     with every man of the team back (tonight's Out men included) and nobody promoted into the five. Up = usual spot minus spot (men ahead of him Out, or promoted into the five). A man with no
//     real games here (carried from another team, or filled from last season alone) has no role, so nothing moves him. His Bench and Bench+ marks on a man off the five force that man's group
//     (minutes-plan.js passes them as forceRole, rule R21: his marks win); depth-chart drags are not read. (Comment corrected 12-05: it said no marks were read, from before the plan passed them.)
//  2. What each role plays (learned in server/minutes/predictor-roles-learn.js): over every team's past games, each predicted from the games before it by the learner's own chain with the did-not-play
//     men on the roster as tonight (a regular who sat counted Out, as tonight's injury report has him), each man's miss (actual - predicted) is listed by role group; the group's correction is its
//     median miss (cfg.mid: the median's share, the mean the rest) times games / (games + cfg.k), league-wide (roleBias).
//  3. Tonight (applyRoles, after the fit to 240 in projectTeam): each man's figure moves by cfg.w x his group's correction, held between 0 and the cap the fit itself used for him
//     (minutes-cap.js capOf); the corrections are medians and do not sum to 0 over a team, so the team is then fitted back to its total
//     under the same caps: what the moves took goes to the bench rotation first (backToBench), what they added comes off the bench first (R23). His why line names his role, his own correction and what the refit took or gave (G62).
// Pure, no file or environment reads (the page loads this file); tests/predictor_role.test.mjs.

// k: games' weight shrinking a group's correction toward 0; w: the share of the correction applied; say: minutes moved before his
// why line names it; reg: in the learning view, a did-not-play man averaging this or more when he plays counts Out (tonight such a man sitting is on the injury report: the replay of 12-02 had 0.11
// healthy men a team-night who sat after a 15+ figure, the boxes 0.29 did-not-play men a team-game averaging 15+); mid: the median's share of a group's correction, the mean the rest (roleBias).
// Set on the replay of 12-02 (predictor-roles-learn.js's header note has the grade, the held-out check and every value tried).
export const ROLE_LEARN = Object.freeze({ k: 150, w: 1, say: 0.3, reg: 15, mid: 1 });

/** His role group's key from his tier and spot move (the learned table's rows). Pure. */
export function roleKey(tier, up) {
  if (tier === "s" || tier === "sn" || tier === "down" || tier === "oor") return tier; // out of the rotation he has no place in the order, so an Out man ahead of him moves him up none (12-15, PJ Hall)
  return `${tier}.${up >= 2 ? "up2" : up === 1 ? "up1" : up <= -1 ? "dn" : "same"}`;
}

const WORDS = {
  s: "usual starter",
  sn: "new in the five",
  down: "usual starter on the bench",
  bp: "Bench+",
  b: "plain bench",
  oor: "out of the rotation",
};
/** A man with real games for this team: not carried from another team (minutes-predictor.js carryTraded). Pure. */
const ownHere = (m) => Boolean(m) && !m.carried && (m.games ?? 0) > 0;

/**
 * Each healthy man's role tonight: Map id -> { tier, spot, usual, up, key }. profile: the team's profile (byId with pref, games, carried and the two rules' answers, bench_plus (bench-plus-rule.js) and
 * gate (rotation-gate.js); usual, the team's five, usual-role.js); five: Set of ids; healthy: ids playing; team: ids on the team tonight (healthy and Out). A man without real games here has no role
 * (not in the map) and holds no bench spot. Pure.
 */
export function roleGroups(profile, { five, healthy, team = healthy, force = null }) {
  // force: Map id -> "bp" | "b", his Bench+ or Bench mark on a man off the five (the board's rule 2)
  const out = new Map(),
    mine = (id) => ownHere(profile.byId.get(id)),
    pref = (id) => profile.byId.get(id).pref;
  const byPref = (ids) => [...ids].sort((a, b) => pref(b) - pref(a) || (a < b ? -1 : 1));
  const notUsual = (id) => mine(id) && !profile.usual.has(id);
  const benchNow = byPref(healthy.filter((id) => !five.has(id) && notUsual(id))),
    benchAll = byPref([...new Set(team)].filter(notUsual));
  for (const id of healthy) {
    if (!mine(id)) continue;
    const m = profile.byId.get(id),
      spot = benchNow.indexOf(id) + 1 || null,
      usual = benchAll.indexOf(id) + 1 || null,
      up = spot && usual ? usual - spot : 0;
    const sits = m.gate?.rotation === false; // too few games to judge (null): plain bench, as everywhere the gate is read
    let tier;
    if (five.has(id)) tier = profile.usual.has(id) ? "s" : "sn";
    else if (force?.get(id) === "bp") tier = "bp";
    else if (profile.usual.has(id)) tier = "down";
    else if (m.bench_plus === true && force?.get(id) !== "b") tier = "bp";
    else tier = sits ? "oor" : "b";
    out.set(id, tier === "oor" ? { tier, spot: null, usual: null, up: 0, key: tier } : { tier, spot, usual, up, key: roleKey(tier, up) });
  }
  return out;
}

/**
 * The learned table from each group's misses: { key: [misses] } -> { key: correction }, the group's median miss times games / (games + cfg.k), rounded to 0.001. The median, not the mean: the graded
 * figure is the average miss, which a group's median minimizes, and the deep bench's misses are skewed (most play a few minutes, a few play many: the mean moved every such man up and raised the
 * average miss, replay of 12-02). cfg.mid below 1 mixes in the mean. Pure.
 */
export function roleBias(misses, cfg = ROLE_LEARN) {
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b),
      h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  };
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length,
    mid = cfg.mid ?? 1; // mid: the median's share, the mean the rest (the mean's tail guards the 10+ misses)
  return Object.fromEntries(
    Object.entries(misses)
      .filter(([, xs]) => xs.length)
      .map(([k, xs]) => [
        k,
        Math.round((((mid * median(xs) + (1 - mid) * mean(xs)) * xs.length) / (xs.length + cfg.k)) * 1000) / 1000,
      ]),
  );
}

/**
 * Tonight's move (step 3): fit Map id -> minutes (the fit to 240), groups (roleGroups), bias ({ key: correction }), capOf(id) -> the cap the fit used for him (projectTeam: minutes-cap.js capOf, raised or
 * not as the fit stepped). Returns { fit: Map id -> minutes, moved: Map id -> { key, own (his correction as held by his cap and 0), refit (what the fit back to the total added or took),
 * by (the two together) } }: each man held to [0, his cap] (a man already past it, by the fit's last top-up, keeps his figure as his cap), the team back at its total in proportion under the same caps.
 * With no bias, or cfg null, the fit as given. fitTo: predictor-alloc.js's (one copy). seat(id): "five", "bench" (the bench rotation) or "deep", for whom the minutes the moves took go back to
 * (backToBench); none: everyone in proportion. Pure.
 */
export function applyRoles(fit, groups, bias, cfg, capOf, fitTo, seat = null) {
  const moved = new Map();
  if (!cfg || !bias || !(cfg.w > 0)) return { fit, moved };
  const total = [...fit.values()].reduce((s, v) => s + v, 0),
    items = [];
  for (const [id, v] of fit) {
    const g = groups.get(id),
      b = g && v > 0 ? (bias[g.key] ?? 0) : 0,
      cap = Math.max(capOf(id), v);
    items.push({ id, min: Math.max(0, Math.min(cap, v + cfg.w * b)), raw: v, cap });
  }
  if (!items.some((x) => x.min !== x.raw)) return { fit, moved };
  const next = (seat && backToBench(items, total, fitTo, seat)) ?? fitTo(items, (x) => x.cap, total);
  for (const x of items) if (!next.has(x.id)) next.set(x.id, 0);
  for (const x of items) {
    const own = x.min - x.raw,
      refit = next.get(x.id) - x.min;
    if (Math.abs(own) >= cfg.say || Math.abs(own + refit) >= cfg.say)
      moved.set(x.id, { key: groups.get(x.id)?.key ?? null, own, refit, by: own + refit });
  }
  return { fit: next, moved };
}

/**
 * What the role moves took from the bench goes back to the bench rotation, in proportion and each man within his cap, and to the five only for what it cannot hold (12-15: the refit in proportion over
 * the whole team gave each of TOR's five 1.1 of the minutes taken from the men out of the rotation, though a starter takes no role move). The deep bench keeps what the moves left it. items: [{ id,
 * min, cap }]; seat(id): applyRoles'. Returns Map id -> minutes, or null when the moves took nothing or the five and the bench rotation cannot hold it (the caller's fit then runs). Pure.
 */
function backToBench(items, total, fitTo, seat) {
  const sumOf = (xs) => xs.reduce((s, v) => s + v, 0),
    next = new Map(items.map((x) => [x.id, x.min]));
  for (const who of ["bench", "five"]) {
    const left = total - sumOf([...next.values()]),
      men = items.filter((x) => seat(x.id) === who && x.min > 0);
    if (who === "bench" && left <= 1e-9) return null;
    if (left <= 1e-9 || !men.length) continue;
    for (const [id, v] of fitTo(men, (x) => x.cap, sumOf(men.map((x) => x.min)) + left)) next.set(id, v);
  }
  return Math.abs(total - sumOf([...next.values()])) < 1e-6 ? next : null;
}

const signed = (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
/** His why-line words for the role input (G62): his role tonight, his own correction and what the refit to the team's total added or took; "" when it moved him less than cfg.say. Pure. */
export function roleWords(g, mv) {
  if (!g || !mv) return "";
  const spot =
    g.tier === "s" || g.tier === "sn"
      ? ""
      : g.spot
        ? ` (bench spot ${g.spot}${g.up ? `, usually ${g.usual}` : ""})`
        : "";
  const own =
    Math.abs(mv.own) >= 0.05
      ? `such men played ${mv.own > 0 ? "more" : "less"} than predicted here, ${signed(mv.own)} min`
      : "his own role's correction held by his cap";
  return `${WORDS[g.tier] ?? g.tier}${spot}: ${own}${Math.abs(mv.refit) >= 0.05 ? `, ${signed(mv.refit)} in the refit to the team's total` : ""}`;
}
