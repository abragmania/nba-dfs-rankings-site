// What men in a role play against their own figures (Adam's yes to question Q20, 11:54 AM 12-02: "the predictor should learn from tonight's roles"). Each healthy man has one role tonight (roleGroups); the league's
// table (roleBias, learned in server/minutes/predictor-roles-learn.js over every team's past games) says how far such men's real minutes were from the same projection; bench-minutes.js adds it to his figure. A
// man in the five takes none. His Bench and Bench+ marks set his role (R21). Pure, no file or environment reads (the page loads this file); tests/predictor_role.test.mjs.

/** k: the games that weigh as much as no correction at all. say: a correction of this size is named in the team's notes. reg: in the learning, a man who did not play counts Out when he averages this or more (such
 *  a man sitting is on the injury report). Set on the replay of 12-02. */
export const ROLE_LEARN = Object.freeze({ k: 150, say: 0.3, reg: 15 });

/** His role group's key from his tier and spot move (the learned table's rows). Pure. */
export function roleKey(tier, up) {
  if (tier === "s" || tier === "sn" || tier === "down" || tier === "oor") return tier; // out of the rotation he has no place in the order, so an Out man ahead of him moves him up none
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
 * Each healthy man's role tonight: Map id -> { tier, spot, usual, up, key }. A starter (new or usual), a usual starter on the bench, Bench+, out of the rotation (he fails the rotation test), else plain bench. His bench
 * spot is his place by all-games mean among the healthy bench men who are not usual starters; his usual spot the same with every man of the team back; up: how many places tonight's Outs and fill-ins move him.
 * five: Set; healthy, team: ids; force: Map id -> "bp" | "b", his marks. A man without real games here has no role. Pure.
 */
export function roleGroups(profile, { five, healthy, team = healthy, force = null }) {
  const out = new Map(),
    mine = (id) => ownHere(profile.byId.get(id)),
    pref = (id) => profile.byId.get(id).pref;
  const byPref = (ids) => [...ids].sort((a, b) => pref(b) - pref(a) || (a < b ? -1 : 1)),
    notUsual = (id) => mine(id) && !profile.usual.has(id);
  const benchNow = byPref(healthy.filter((id) => !five.has(id) && notUsual(id))),
    benchAll = byPref([...new Set(team)].filter(notUsual));
  for (const id of healthy) {
    if (!mine(id)) continue;
    const spot = benchNow.indexOf(id) + 1 || null,
      usual = benchAll.indexOf(id) + 1 || null,
      up = spot && usual ? usual - spot : 0;
    let tier;
    if (five.has(id)) tier = profile.usual.has(id) ? "s" : "sn";
    else if (force?.get(id) === "bp") tier = "bp";
    else if (profile.usual.has(id)) tier = "down";
    else if (profile.byId.get(id).bench_plus === true && force?.get(id) !== "b") tier = "bp";
    else tier = profile.byId.get(id).gate?.rotation === false ? "oor" : "b"; // too few games to judge (null): plain bench, as everywhere the test is read
    out.set(id, tier === "oor" ? { tier, spot: null, usual: null, up: 0, key: tier } : { tier, spot, usual, up, key: roleKey(tier, up) });
  }
  return out;
}

/** The learned table from each group's misses: { key: [misses] } -> { key: correction }, the group's median miss times games / (games + cfg.k). The median, not the mean: the deep bench's misses are skewed, most
 *  play a few minutes and a few play many. Pure. */
export function roleBias(misses, cfg = ROLE_LEARN) {
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b),
      h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  };
  return Object.fromEntries(
    Object.entries(misses)
      .filter(([, xs]) => xs.length)
      .map(([k, xs]) => [k, Math.round(((median(xs) * xs.length) / (xs.length + cfg.k)) * 1000) / 1000]),
  );
}

/** His why-line words: his role tonight and its correction (moved, in minutes). Pure. */
export function roleWords(g, moved) {
  const spot = g.spot ? ` (bench spot ${g.spot}${g.up ? `, usually ${g.usual}` : ""})` : "";
  return `${moved > 0 ? "+" : ""}${moved.toFixed(1)} as ${WORDS[g.tier] ?? g.tier}${spot}: such men play ${moved > 0 ? "more" : "less"} than predicted here`;
}
