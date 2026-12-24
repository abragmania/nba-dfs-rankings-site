// The slot-scarcity, raw-points, punt and past inputs of our ownership model (Adam 9:30-9:31 AM 12-03: "people are optimizzing for raw points", "use positional scarcity as an input",
// "EVERYONE has to play a SF, so you can't treat PG and SF the same? (SF is usually a more scarce position)"; the lead 12-03: punts, the stars they pay for, last games, names).
// Every DraftKings classic lineup fills PG, SG, SF, PF, C, G, F and UTIL, so each man is read against the men who could fill the same DraftKings slot (his roster eligibility,
// roster_positions: the slot rules, not the board's consensus positions) at his salary or less: how far his projection is ahead of the best of them, per slot, so an SF ahead of every
// cheaper SF reads apart from a PG ahead of every cheaper PG. Each input here was kept because it lowered the held-out error inside AB-Own% (the lead 12-03, 23 nights, strictly leave
// one night out); those graded and not kept (each slot's eligibility and thinness, projection bends, slate size times the share, the game total and spread, bends in the share, the salary
// change) are named in the 12-03 builder report. Pure functions only; server/ownership/model-core.js prepareNight reads them by name (EXTRA_FEATURES), the board, the site and the fit alike.

export const PRIMARY = Object.freeze(["PG", "SG", "SF", "PF", "C"]); // the slots one position fills; G, F and UTIL are their unions
const GAP_CLIP = 15; // fantasy points: a man with no cheaper option at a slot reads as this far ahead
const SUB_WITHIN = 3; // fantasy points: a cheaper man at the slot within this of his projection is a near substitute
const PUNT_SALARY = 4.5; // $K: a punt (the field's salary savers)
const STAR_SALARY = 8; // $K
const PAST_CLIP = 3; // tens of points: a past figure further from tonight's projection reads as this far
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * The inputs that read his past (server/ownership/past.js): the board reads the past table only when the live set names one. Newly starting (TwoGun's starter flag against his last
 * game) is cut from both models (Adam 1:23-1:38 PM 12-05, item 3; G96).
 */
export const PAST_FEATURES = Object.freeze([
  "recent_last",
  "recent_3",
  "star_avg",
  "avg_vs_proj",
  "proj_jump",
  "punt_jump",
]);

/** His DraftKings slot positions (PG, SG, SF, PF, C) from roster_positions only (G, F, UTIL dropped); [] with none. Pure. */
export const slotsOf = (m) => [
  ...new Set((Array.isArray(m?.roster_positions) ? m.roster_positions : []).filter((p) => PRIMARY.includes(p))),
];

/** The inputs this file adds, in the order extraFeatures gives them. */
export const EXTRA_FEATURES = Object.freeze([
  // slot scarcity: his lead in projection over the best cheaper man at each slot he can fill (/10, clipped to 15 points; 0 at a slot he cannot fill or where he is behind), the
  // largest of them (negative when he is behind at every slot), how many near substitutes he has at his thinnest slot, how many slots he can fill, and his projection's and value's
  // rank at his best slot
  "gap_PG",
  "gap_SG",
  "gap_SF",
  "gap_PF",
  "gap_C",
  "slot_gap",
  "slot_subs",
  "slot_flex",
  "slot_proj_rank",
  "slot_value_rank",
  // bends (hinges) in value and salary: where ownership turns
  "value_h45",
  "value_h55",
  "value_h65",
  "sal_h4",
  "sal_h6",
  "sal_h8",
  "sal_h10",
  // a punt's value, and a star's salary times the night's punt strength (strong punts free the cap for stars)
  "punt_value",
  "star_x_punt",
  ...PAST_FEATURES,
]);

/**
 * The inputs AB-Own-Solo% adds (Adam 1:10 PM 12-03: "test different coefficient of different variables? (1) Raw points (2) Value (3) Positional scarcity (4) Game totals (5) Injuries
 * (5a) Injury announcement timing"), in soloFeatures' order: bends in the projection (tens of points), the game total and his team's line (ESPN's on the live board), the injury inputs
 * (his projection against his last five games, his teammates Out tonight who played his team's last game and the minutes they free), and the timing inputs (those freed minutes when
 * the Out was known under LATE_MIN minutes before his game's tip, and that times his gain), and the usage his Out teammates free (Adam 1:23-1:38 PM 12-05, item 7: each one's usage
 * plays per minute, past.js usg, times his minutes in the team's last game, summed, over USAGE_SCALE; a teammate with no usage known adds 0). AB% reads inj_usage in place of
 * inj_freed (model-core.js SOLO_GROUPS injury): held out on 24 nights it was lower on both errors, in place and not alongside.
 */
export const SOLO_EXTRA = Object.freeze([
  "proj_h3",
  "proj_h4",
  "proj_h5",
  "game_total",
  "team_fav",
  "inj_gain",
  "inj_outs",
  "inj_freed",
  "inj_late",
  "inj_late_gain",
  "inj_usage",
]);
export const LATE_MIN = 180; // minutes before his game's tip: an Out known later than this is late news
const ROTATION_MIN = 15; // minutes in the team's last game: a man Out tonight who played this many counts among inj_outs
const TOTAL_MID = 225; // points: the game total read as its distance from this, in tens
const USAGE_SCALE = 20; // usage plays (shots + 0.44 free throws + turnovers): a star's night freed reads about 1

/** His team's game line from a slate's game: { implied, total, spread (his team's: negative when favoured) }, each null unknown. Pure. */
export function lineOf(g, team) {
  const spread =
    isNum(g?.spread) && typeof g?.favourite === "string" ? (g.favourite === team ? g.spread : -g.spread) : null;
  return {
    implied: isNum(g?.implied?.[team]) ? g.implied[team] : null,
    total: isNum(g?.total) ? g.total : null,
    spread,
  };
}

/**
 * The men of each team's newest game (past.js team_last) who are not playing tonight: { team: [{ name, min, usg (usage plays per minute, null unknown), known_min }] }. Not playing: no man of tonight's board playing for the team
 * has his box name key (an Out man on the board, or a man off it; our engine decides who plays, so no TwoGun list is read). known: (team, name) -> minutes before his game's tip his Out
 * was known, or null (out-timing.js; null when not given). men: [{ team, out, box_key }]. Pure.
 */
export function absentOf(men, teamLast, known = null) {
  const playing = new Map(),
    out = {};
  for (const m of men)
    if (!m.out && m.box_key) playing.set(m.team, new Set([...(playing.get(m.team) ?? []), m.box_key]));
  for (const t of new Set(men.map((m) => m.team))) {
    const here = playing.get(t) ?? new Set();
    out[t] = (teamLast?.[t] ?? [])
      .filter((r) => isNum(r.min) && r.min > 0 && !here.has(r.key))
      .map((r) => ({
        name: r.name,
        min: r.min,
        usg: isNum(r.usg) ? r.usg : null,
        known_min: known ? known(t, r.name) : null,
      }));
  }
  return out;
}

/**
 * Each man's SOLO_EXTRA row (Out men: null). men: [{ team, salary, proj, out, game_total, team_spread (his team's, negative when favoured), last5_dk }]; absent: absentOf's (none: no
 * man is read as freeing minutes). A figure unknown reads as no change (0). Pure.
 */
export function soloFeatures(men, absent = null) {
  return men.map((m) => {
    if (m.out) return null;
    const P = m.proj,
      h = (x, k) => Math.max(0, x - k),
      outs = absent?.[m.team] ?? [];
    const freed = outs.reduce((a, o) => a + o.min, 0) / 48,
      late = outs.filter((o) => isNum(o.known_min) && o.known_min < LATE_MIN).reduce((a, o) => a + o.min, 0) / 48;
    const gain = isNum(m.last5_dk) ? clip((P - m.last5_dk) / 10) : 0,
      usage = outs.reduce((a, o) => a + (isNum(o.usg) ? o.usg * o.min : 0), 0) / USAGE_SCALE;
    return [
      h(P / 10, 3),
      h(P / 10, 4),
      h(P / 10, 5),
      isNum(m.game_total) ? (m.game_total - TOTAL_MID) / 10 : 0,
      isNum(m.team_spread) ? -m.team_spread / 10 : 0,
      gain,
      outs.filter((o) => o.min >= ROTATION_MIN).length,
      freed,
      late,
      late * Math.max(0, gain),
      usage,
    ];
  });
}

/**
 * AB%'s team inputs (issue O-2, Adam's yes 2:17 PM 12-08, on a scout's held-out test of 12:49 PM 12-08), all from our own board (no TwoGun figure), in teamFeatures' order: the game's
 * spread (how close the game is, either side, against the slate's average game, in tens of points), his team's share of the slate's projected points (times the teams playing, so 1 is an average team on any slate
 * size), and how bunched his team's value is in its best one and best two men (their share of the team's summed value, points per $1K).
 */
export const TEAM_FEATURES = Object.freeze(["game_spread", "team_share", "team_top1", "team_top2"]);

/**
 * Each man's TEAM_FEATURES row (Out men: null). men: [{ team, salary, proj, out, team_spread (his team's line; null unknown) }]; the team figures are over the men playing. The game's
 * spread is read against the slate's mean of the known ones (as featureRow reads implied points), so 0 is the slate's average game: code review 12-08 (G20, unknown is never zero), a
 * spread unknown reads 0, the slate's average, never a pick'em (callers count those men: spreadUnknown). A team whose men project nothing reads 0 share and 0 bunching. Pure.
 */
export function teamFeatures(men) {
  const live = men.filter((m) => !m.out),
    total = live.reduce((a, m) => a + Math.max(0, m.proj), 0),
    teams = new Map();
  const known = live.filter((m) => isNum(m.team_spread)).map((m) => Math.abs(m.team_spread)),
    spreadMean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;
  for (const m of live) teams.set(m.team, [...(teams.get(m.team) ?? []), m]);
  const by = new Map(
    [...teams].map(([t, tm]) => {
      const pts = tm.reduce((a, m) => a + Math.max(0, m.proj), 0),
        vals = tm.map((m) => Math.max(0, m.proj) / (m.salary / 1000)).sort((a, b) => b - a),
        sum = vals.reduce((a, b) => a + b, 0);
      return [
        t,
        [
          total > 0 ? (pts / total) * teams.size : 0,
          sum > 0 ? vals[0] / sum : 0,
          sum > 0 ? (vals[0] + (vals[1] ?? 0)) / sum : 0,
        ],
      ];
    }),
  );
  return men.map((m) =>
    m.out ? null : [isNum(m.team_spread) ? (Math.abs(m.team_spread) - spreadMean) / 10 : 0, ...by.get(m.team)],
  );
}

/** The rising model's reads of his recent games against his own season average (inputs.js), in formFeatures' order. */
export const FORM_FEATURES = Object.freeze(["last_vs_avg", "last3_vs_avg", "last5_vs_avg"]);

/**
 * Each man's FORM_FEATURES row (Out men: null): his last game, last three and last five less his season average, in tens
 * of DraftKings points, clipped as the past inputs are. No read of tonight's projection, so more of it moves none of
 * them. A figure unknown reads as no change (0). men: [{ out, avg_dk, last_dk, last3_dk, last5_dk }]. Pure.
 */
export function formFeatures(men) {
  const less = (v, avg) => (isNum(v) && isNum(avg) ? clip((v - avg) / 10) : 0);
  return men.map((m) => (m.out ? null : [m.last_dk, m.last3_dk, m.last5_dk].map((v) => less(v, m.avg_dk))));
}

/** The men playing whose game's spread is unknown (teamFeatures reads them at the slate's average): their names. men: as teamFeatures'. Pure. */
export const spreadUnknown = (men) => men.filter((m) => !m.out && !isNum(m.team_spread)).map((m) => m.name);

/** Each value's rank among vals, 1 the highest (ties share the better rank). Pure. */
function rankOf(vals) {
  const sorted = [...vals].sort((a, b) => b - a),
    first = new Map();
  sorted.forEach((v, k) => {
    if (!first.has(v)) first.set(v, k);
  });
  return vals.map((v) => first.get(v) + 1);
}

/**
 * The slot reads of the men playing (Out men: null): per slot he can fill, { gap, subs, proj_rank, value_rank }, with gap his projection less the best projection of another man
 * eligible there at his salary or less (none: GAP_CLIP), subs the cheaper-or-equal men there within SUB_WITHIN points of him, and his projection's and value's rank at the slot.
 * men: [{ salary, proj, roster_positions, out }]. Returns [ { [slot]: read } | null ]. Pure.
 */
export function slotReads(men) {
  const live = men.map((m, i) => (m.out ? -1 : i)).filter((i) => i >= 0),
    val = (i) => men[i].proj / (men[i].salary / 1000);
  const bySlot = men.map((m) => (m.out ? null : {}));
  for (const s of PRIMARY) {
    const ids = live.filter((i) => slotsOf(men[i]).includes(s));
    if (!ids.length) continue;
    const pr = rankOf(ids.map((i) => men[i].proj)),
      vr = rankOf(ids.map(val));
    // in salary order, so "at his salary or less" is a running best: men of one salary see each other
    const order = [...ids].sort((a, b) => men[a].salary - men[b].salary);
    ids.forEach((i, k) => {
      let best = -Infinity,
        subs = 0;
      for (const j of order) {
        if (men[j].salary > men[i].salary) break;
        if (j === i) continue;
        if (men[j].proj > best) best = men[j].proj;
        if (men[j].proj >= men[i].proj - SUB_WITHIN) subs++;
      }
      bySlot[i][s] = {
        gap: best === -Infinity ? GAP_CLIP : Math.max(-GAP_CLIP, Math.min(GAP_CLIP, men[i].proj - best)),
        subs,
        proj_rank: pr[k],
        value_rank: vr[k],
      };
    });
  }
  return bySlot;
}

/** The night's punt strength: the mean value (points per $1K) of the three best-valued men playing under PUNT_SALARY ($K), 0 with none. Pure. */
export function puntStrength(men) {
  const v = men
    .filter((m) => !m.out && m.salary / 1000 < PUNT_SALARY)
    .map((m) => m.proj / (m.salary / 1000))
    .sort((a, b) => b - a)
    .slice(0, 3);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}

const clip = (x) => Math.max(-PAST_CLIP, Math.min(PAST_CLIP, x));
/**
 * His past inputs in PAST_FEATURES order: last game's and last three games' DraftKings points less tonight's projection, his season average (tonight's projection when he has none:
 * no name to chase), it less tonight's projection, tonight's projection less his usual one, and that jump again for a punt. A figure unknown reads as no change (0).
 * m: { last_dk, last3_dk, avg_dk, usual_proj }; P his projection, s his salary in $K. Pure.
 */
function pastOf(m, P, s) {
  const jump = isNum(m.usual_proj) ? clip((P - m.usual_proj) / 10) : 0;
  return [
    isNum(m.last_dk) ? clip((m.last_dk - P) / 10) : 0,
    isNum(m.last3_dk) ? clip((m.last3_dk - P) / 10) : 0,
    (isNum(m.avg_dk) ? m.avg_dk : P) / 10,
    isNum(m.avg_dk) ? clip((m.avg_dk - P) / 10) : 0,
    jump,
    s < PUNT_SALARY ? Math.max(0, jump) : 0,
  ];
}

/**
 * Each man's EXTRA_FEATURES row (Out men: null). men: [{ salary, proj, roster_positions, out, and his past (past.js pastRow) }]. A man with no DraftKings slot reads 0 at
 * every slot input (the caller counts him: live.js missingOf, tools/ownership_backtest.mjs boardMen). Pure.
 */
export function extraFeatures(men) {
  const bySlot = slotReads(men),
    punt = puntStrength(men);
  return men.map((m, i) => {
    const r = bySlot[i];
    if (!r) return null;
    const slots = Object.keys(r),
      s = m.salary / 1000,
      v = m.proj / s,
      P = m.proj,
      h = (x, k) => Math.max(0, x - k);
    const gapAt = (p) => (r[p] ? Math.max(0, r[p].gap) / 10 : 0),
      best = (f) => Math.min(...slots.map((p) => r[p][f]));
    return [
      gapAt("PG"),
      gapAt("SG"),
      gapAt("SF"),
      gapAt("PF"),
      gapAt("C"),
      slots.length ? Math.max(...slots.map((p) => r[p].gap)) / 10 : 0,
      slots.length ? Math.log(1 + best("subs")) : 0,
      Math.max(0, slots.length - 1),
      slots.length ? Math.log(best("proj_rank")) : 0,
      slots.length ? Math.log(best("value_rank")) : 0,
      h(v, 4.5),
      h(v, 5.5),
      h(v, 6.5),
      h(s, 4),
      h(s, 6),
      h(s, 8),
      h(s, 10),
      s < PUNT_SALARY ? h(v, 4.5) : 0,
      (h(s, STAR_SALARY) * punt) / 10,
      ...pastOf(m, P, s),
    ];
  });
}
