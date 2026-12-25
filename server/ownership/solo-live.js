// AB% (AB-Own-Solo% until Adam renamed it 12-05) on tonight's board (Adam 1:10 PM 12-03: "AB-Own% is with twogun baked in. AB-Own-Solo% is without"; 1:08 PM: "why would twogun be
// a fucking input into our model"): our ownership model alone, read on our own figures only: the board's projection (our minutes x our DK/min, p.ours), the optimal-lineup share
// worked out on our projection, ESPN's game lines (a game whose line is TwoGun's fallback reads none, counted), his past from our box scores, and the men of each team's last game
// our engine has not playing; then the lineup-math step (constrain.js) on the field's spend from contest results, every night (Adam 12-05, item 6). Nothing of TwoGun's is read: no
// ownership, projection, minutes, starter flag, Out list or game line of his (Adam 12-05, item 2; no starter flag of any source since item 3). A man playing with no projection of
// ours is not modelled and named at the foot (G62). The optimizer reads Comb%, the plain average of this column and TG% (Adam 3:11 PM 12-05, live.js combOwn). Pure.
import { prepareNight, predictDetail, TOTAL, CAP } from "./model-core.js?v=05ee5b6cc8c2";
import { absentOf, lineOf, spreadUnknown } from "./features.js?v=05ee5b6cc8c2";
import { pastRow } from "./past.js?v=05ee5b6cc8c2";
import { PAST_OWN_FEATURES, SAID_MIN_NIGHTS, pastOwnInputs, manKey } from "./past-own.js?v=05ee5b6cc8c2";
import { shareKey } from "./opt-share.js?v=05ee5b6cc8c2";
import { constrainOwnership, SOLO_TILT } from "./constrain.js?v=05ee5b6cc8c2";
import { outFor } from "../../figures.js?v=05ee5b6cc8c2";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const f1 = (v) => `${v.toFixed(1)}%`;
const men = (n) => `${n} ${n === 1 ? "man" : "men"}`;

/** Out tonight on our own reads: his In or Out first, then our engine's not playing or 0 minutes (never TwoGun's minutes or Out word). Pure. */
export const soloOut = (p) => outFor(p, { engine: true }) || (p?.his !== "in" && p?.ours?.minutes === 0);
/** Our projection: the board's own (our minutes x our DK/min), never a typed number or TwoGun's. null when we have none. */
export const ourProjOf = (p) => (isNum(p?.ours?.projection) ? p.ours.projection : null);

/** What he lacks for the model, in words ([] with all). */
function soloMissing(p) {
  const w = [];
  if (!(isNum(p.salary) && p.salary > 0)) w.push("no salary");
  if (ourProjOf(p) === null) w.push("no projection of ours");
  if (!(typeof p.game === "string" && p.game)) w.push("no game");
  if (!(Array.isArray(p.roster_positions) && p.roster_positions.length)) w.push("no positions");
  return w;
}

/** The men AB%'s optimal-lineup share is drawn from and its key: every man playing with every figure, on our projection. Pure. */
export function soloPool(players) {
  const list = (players ?? [])
    .filter((p) => !soloOut(p) && !soloMissing(p).length)
    .map((p) => ({
      id: String(p.dk_id),
      name: p.name,
      team: p.team,
      game: p.game,
      salary: p.salary,
      roster_positions: p.roster_positions,
      proj: ourProjOf(p),
    }));
  return { men: list, key: shareKey(list) };
}

/** Each team's line from ESPN's games only: { lines: Map team -> lineOf's, not_ours: [game] (a line that is TwoGun's fallback or has no source, not read) }. Pure. */
export function espnLines(games) {
  const lines = new Map(),
    notOurs = [];
  for (const g of games ?? []) {
    if (g?.line_source !== "espn") {
      if (g?.game) notOurs.push(g.game);
      continue;
    }
    for (const t of [g.away, g.home]) lines.set(t, lineOf(g, t));
  }
  return { lines, not_ours: notOurs };
}

/**
 * A past game's line as AB% may read it (Adam 5:14 PM 12-22, question O-16: no TwoGun line anywhere in AB%, its training included): the game itself when its line is ESPN's,
 * else ESPN's line for it from the night's espn-lines.json (backfill: Map game -> that file's game, tools/ownership_backtest.mjs readEspnBackfill), else null. A TwoGun line is
 * never returned. Returns { game (lineOf's shape: favourite, spread, total, implied), from: "slate" | "backfill" } or null. Pure.
 */
export function espnLineOf(game, backfill) {
  if (game?.line_source === "espn") return { game, from: "slate" };
  const b = typeof game?.game === "string" ? backfill?.get(game.game) : null;
  return b ? { game: b, from: "backfill" } : null;
}

/**
 * AB% for every board man. solo: the fit's solo part ({ features, w, mu, sd, fallback, past_own }), or null; share: pickShare's on soloPool; past: the past table; spend:
 * the field's average lineup spend; slate: the board's slate name, whose day picks each man's last earlier slate in past_own (question O-17). Returns { state: "ok" | "no_fit" | "refused", byId: Map dk_id -> { own, note }, counts, why }. A man with no projection of ours, or another figure,
 * gets none, named (no_proj). Refused when more than half the men playing lack a figure, too few men hold 800%, or the night has no games.
 */
export function applySolo(players, games, solo, { share = null, past = null, spend = null, slate = null } = {}) {
  const byId = new Map(),
    list = players ?? [];
  if (!solo) return { state: "no_fit", byId };
  const rows = list.map((p) => {
    const out = soloOut(p);
    return { p, out, miss: out ? [] : soloMissing(p) };
  });
  const playing = rows.filter((r) => !r.out),
    modelled = playing.filter((r) => !r.miss.length),
    lacking = playing.filter((r) => r.miss.length);
  const why = {};
  for (const r of lacking) for (const w of r.miss) why[w] = (why[w] ?? 0) + 1;
  const { lines, not_ours: notOurs } = espnLines(games);
  const counts = {
    men: list.length,
    out: rows.length - playing.length,
    modelled: modelled.length,
    lacking: lacking.map((r) => r.p.name),
    lacking_why: why,
    no_line: notOurs,
  };
  if (lacking.length * 2 > playing.length)
    return {
      state: "refused",
      byId,
      ...counts,
      why: `${lacking.length} of the ${playing.length} men playing lack a figure our model reads`,
    };
  if (modelled.length * CAP < TOTAL)
    return {
      state: "refused",
      byId,
      ...counts,
      why: `only ${modelled.length} men have every figure, too few to share ${TOTAL}%`,
    };
  if (!(games ?? []).length)
    return {
      state: "refused",
      byId,
      ...counts,
      why: "the slate's games are not on the board, so the model cannot read the night",
    };
  // the optimal-lineup share on our projection only when the live set reads it (model-core.js SOLO_SHIPPED); else the fit's model as it is
  const needsShare = solo.features.includes("opt_share"),
    useShare = needsShare && Boolean(share?.byId),
    model = !needsShare || useShare ? solo : solo.fallback;
  if (!model)
    return {
      state: "refused",
      byId,
      ...counts,
      share_state: share?.state ?? "none",
      why: "the optimal-lineup share on our projection is not worked out for this board and the fit has no model without it",
    };
  const pastTable = past && !past.problem ? past : null;
  const absent = pastTable
    ? absentOf(
        rows.map((r) => ({ team: r.p.team, out: r.out, box_key: pastRow(pastTable, r.p.dk_id).box_key })),
        pastTable.team_last,
      )
    : null;
  // question O-17: his last slate's ownership against what AB% said then, and his boom there as chalk, from the fit's table (past-own.js), keyed as the fit keys him (his box man by
  // the identity resolver: Basketball-Reference id, else his name on his team)
  const ownIn = model.features.some((f) => PAST_OWN_FEATURES.includes(f)),
    keyed = (r) => ({
      key: manKey({ box_id: pastRow(pastTable, r.p.dk_id).box_id, name: r.p.name, team: r.p.team }),
      out: false,
    });
  const ownGot = ownIn ? pastOwnInputs(solo.past_own ?? null, modelled.map(keyed), slate ?? "") : null;
  if (ownGot) counts.past_own = { ...ownGot.counts, men: modelled.length };
  // the Out men ride in the night as Out (0%, never read but for the slate's mean implied points), as the fit's nights hold them (tools/ownership_backtest.mjs modelInput)
  const row = (p, out, k) => {
    const l = lines.get(p.team) ?? {},
      h = pastRow(pastTable, p.dk_id),
      po = !out && ownGot ? ownGot.rows[k] : null;
    return {
      name: p.name,
      team: p.team,
      salary: p.salary,
      proj: out ? 0 : ourProjOf(p),
      implied: l.implied ?? null,
      game_total: l.total ?? null,
      team_spread: l.spread ?? null,
      avg_dk: h.avg_dk,
      last_dk: h.last_dk,
      last3_dk: h.last3_dk,
      last5_dk: h.last5_dk,
      positions: p.positions ?? null,
      roster_positions: p.roster_positions,
      opt_share: !out && useShare ? (share.byId.get(String(p.dk_id)) ?? 0) : null,
      out,
      ...(po ? { sticky_chalk: po[0], chalky_boom: po[1] } : {}),
    };
  };
  const nightMen = [
    ...modelled.map((r, k) => row(r.p, false, k)),
    ...rows.filter((r) => r.out).map((r) => row(r.p, true, -1)),
  ];
  const night = prepareNight(
    { night: "live", games: games.length, actual: [], absent, men: nightMen },
    { features: model.features },
  );
  counts.no_spread = model.features.includes("game_spread") ? spreadUnknown(nightMen) : []; // code review 12-08 (G20): read at the slate's average spread, named at the foot
  // question O-7: the input clamp and the slate-size ceiling act only when the fit carries them (guards.js GUARD_DEFAULT: the ceiling on, the clamp off), counted for the foot
  const { pred, clamped, eased, ceiling } = predictDetail({ ...model, useTg: false }, night);
  counts.guards = { clamp: Array.isArray(model.zlo), clamped, ceiling, eased };
  // the lineup-math step (constrain.js) every night: no range guard for AB% (Adam 1:23-1:38 PM 12-05, item 6), its salary tilt by log salary (Adam 2:43 PM 12-05)
  const keptMen = rows.map((r) => ({
      salary: r.p.salary,
      positions: r.p.positions,
      roster_positions: r.p.roster_positions,
      out: r.out || r.miss.length > 0,
    })),
    at = new Map(modelled.map((r, k) => [r, pred[k]]));
  const own0 = rows.map((r) => (at.has(r) ? at.get(r) : 0)),
    c = constrainOwnership(keptMen, own0, { spend, tilt: SOLO_TILT, cap: ceiling?.cap ?? CAP }); // question O-8: the ceiling caps the lineup-math step too
  const final = c.converged ? c.own : own0,
    how = c.converged
      ? `fitted to what real lineups hold (${TOTAL}% in all${spend ? ", the field's average lineup spend" : ""})`
      : `scaled with the slate to ${TOTAL}%`;
  rows.forEach((r, k) => {
    if (r.out) byId.set(String(r.p.dk_id), { own: 0, note: "Out tonight on our own reads: 0%" });
    else if (r.miss.length)
      byId.set(String(r.p.dk_id), { own: null, note: `our model could not run for him: ${r.miss.join(" and ")}` });
    else
      byId.set(String(r.p.dk_id), {
        own: r2(final[k]),
        note: `our model alone, on our projection ${ourProjOf(r.p).toFixed(1)}: ${f1(at.get(r))}, ${how}`,
      });
  });
  const constraint = { settled: c.converged, why: c.why ?? null };
  return {
    state: "ok",
    byId,
    ...counts,
    share_state: share?.state ?? "none",
    share_used: useShare,
    share_needed: needsShare,
    constraint,
    past_problem: past?.problem ?? (past ? null : "his past was not read"),
  };
}

/** The foot's words for AB% (the Player list's notes; G62, G64): its fit and grade, and what it could not use. result: applySolo's; solo: the fit's solo part; problem: why the fit's part could not be used. Pure. */
export function soloFoot(result, solo, problem = null, settingProblems = [], staleNote = null) {
  if (!solo)
    return {
      line: `AB%: blank: ${problem ?? "no fit of it on this machine yet (it is fitted when contest results land)"}`,
      warn: true,
    };
  if (result.state === "refused") return { line: `AB%: blank tonight: ${result.why}`, warn: true };
  if (result.state === "error") return { line: `AB%: blank: it could not be worked out (${result.why})`, warn: true };
  const parts = [];
  if (result.lacking?.length)
    parts.push(
      `${men(result.lacking.length)} playing with no AB% (${Object.entries(result.lacking_why)
        .map(([w, n]) => `${w} ${n}`)
        .join(
          ", ",
        )}: ${result.lacking.slice(0, 8).join(", ")}${result.lacking.length > 8 ? ` and ${result.lacking.length - 8} more` : ""})`,
    );
  // only while the model reads a game line (model-core.js SOLO_SHIPPED carries the game group since e90a203b 12-04, Adam 10:27 AM 12-04; the earlier 15-night gate is gone)
  if (result.no_line?.length && (solo.features?.includes("game_total") || solo.features?.includes("game_spread")))
    parts.push(`no ESPN line for ${result.no_line.join(", ")}, so those games read no game line`);
  // code review 12-08 (G20): the men whose game has no spread, read at the slate's average spread, whatever else the model reads
  if (result.no_spread?.length)
    parts.push(
      `${men(result.no_spread.length)} with no game spread, read at the slate's average spread (${result.no_spread.slice(0, 8).join(", ")}${result.no_spread.length > 8 ? ` and ${result.no_spread.length - 8} more` : ""})`,
    );
  if (result.share_needed && !result.share_used)
    parts.push(
      "the optimal-lineup share on our projection is not worked out for this board yet, so this read uses our model without it",
    );
  if (result.constraint && !result.constraint.settled)
    parts.push(`the lineup-math step could not settle (${result.constraint.why ?? "its bounds could not all be met"})`);
  if (result.past_problem) parts.push(`${result.past_problem}: every man's last games read as no change`);
  const po = pastOwnWords(result.past_own); // question O-17 (G62): who read 0 tonight for sticky chalk or the chalky boom, and why
  if (po) parts.push(po);
  for (const p of settingProblems ?? []) parts.push(`ownership setting not used: ${p}`); // question O-7 (G62): a guard setting that is neither on nor off
  if (staleNote) parts.push(staleNote); // a fit on the earlier inputs, read while the refit runs (board-own.js)
  return {
    line: `AB%: our model alone on our own figures (nothing of TwoGun's); ${soloGradeWords(solo)}${guardWords(result.guards)}${parts.map((t) => `; ${t}`).join("")}`,
    warn: parts.length > 0,
  };
}

/** Tonight's men who read 0 for sticky chalk or the chalky boom (question O-17), in words, or "" with none. c: pastOwnInputs's counts. Pure. */
function pastOwnWords(c) {
  if (!c) return "";
  const parts = [
    c.no_slate > 0 && `${men(c.no_slate)} with no earlier slate in the fit`,
    c.said_unknown > 0 && `${men(c.said_unknown)} with no AB% known for their last slate`,
  ].filter(Boolean);
  const boom =
    c.boom_unknown > 0
      ? `${men(c.boom_unknown)} chalky on their last slate with no box points then read as no boom`
      : "";
  return [parts.length ? `${parts.join(" and ")} read 0 for last slate's ownership against AB%` : "", boom]
    .filter(Boolean)
    .join("; ");
}

/** What the guards did tonight, in words (question O-7; only those the fit carries): "" with neither. g: applySolo's guards. Pure. */
function guardWords(g) {
  if (!g) return "";
  const parts = [];
  if (g.clamp) parts.push(`inputs held inside the fit's range (${men(g.clamped)} moved)`);
  if (g.ceiling)
    parts.push(
      `top men eased under the ${g.ceiling.group ?? "slate"}-game ceiling of ${f1(g.ceiling.cap)} (${men(g.eased)} eased)`,
    );
  return parts.map((t) => `; ${t}`).join("");
}

/** The grade in words: "graded Dec 5 held out on 25 nights, error in ownership points: AB% 3.03 (10%+: 10.62), Comb% 2.34 (7.87), TG% 2.57 (8.58)". Comb%: the average (Adam 3:11 PM 12-05). Pure. */
export function soloGradeWords(solo) {
  const g = solo?.grade,
    m = g?.models,
    f2 = (v) => (isNum(v) ? v.toFixed(2) : "?");
  if (!m?.solo || !m?.twogun || !m?.comb)
    return `${g?.problem ? `its grade could not be made (${g.problem})` : "not graded yet"}${soloLeftWords(solo)}`;
  const day = /^\d{4}-(\d{2})-(\d{2})$/.exec(g.date ?? ""),
    when = day
      ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(day[1]) - 1]} ${Number(day[2])}`
      : "?";
  const one = (name, x) => `${name} ${f2(x.mae)} (10%+: ${f2(x.mae10)})`;
  return `graded ${when} held out on ${g.nights} nights, error in ownership points: ${one("AB%", m.solo)}, ${one("Comb%", m.comb)}, ${one("TG%", m.twogun)}${soloLeftWords(solo)}`;
}

/**
 * What the fit and grade left out, in words (code review 12-04; G62): the nights with too few men carrying our projection (left out of AB%'s fit and grade), the nights whose
 * TwoGun read was empty or cold (left out of the grade), the fit's nights by game-line source (Adam 10:27 AM 12-04), and the Out teammates
 * with no usage known (Adam 12-05, item 7). "" with none. Pure.
 */
function soloLeftWords(solo) {
  const parts = [],
    s = (n) => (n === 1 ? "" : "s"),
    list = (a) => `${a.slice(0, 5).join(", ")}${a.length > 5 ? ` and ${a.length - 5} more` : ""}`;
  const thin = Array.isArray(solo?.left_out) ? solo.left_out : [],
    cold = Array.isArray(solo?.grade?.left_out) ? solo.grade.left_out : [],
    gl = solo?.game_lines;
  const notGpp = Array.isArray(solo?.not_gpp) ? solo.not_gpp : []; // R29, issue O-3: a night with no GPP contest is never fitted on
  if (notGpp.length)
    parts.push(
      `${notGpp.length} night${s(notGpp.length)} skipped with no GPP contest (${list(notGpp.map((l) => `${l.slate}: ${l.why}`))})`,
    );
  if (thin.length)
    parts.push(
      `${thin.length} night${s(thin.length)} left out of AB%'s fit and grade, too few men with our projection (${list(thin.map((l) => l.slate))})`,
    );
  if (cold.length)
    parts.push(
      `${cold.length} night${s(cold.length)} left out of the grade, TwoGun's read empty or cold (${list(cold.map((l) => `${l.night}: ${l.why}`))})`,
    );
  // question O-16: the fit reads ESPN's lines only; a fit made before it counted its nights by source and says so until the next fit
  if (Number.isInteger(gl?.espn_games) && Number.isInteger(gl?.no_line_games)) {
    const back =
      Number.isInteger(gl.backfill_games) && gl.backfill_games > 0
        ? ` (${gl.backfill_games} from ESPN's game summaries for past nights)`
        : "";
    const none =
      gl.no_line_games > 0
        ? `; ${gl.no_line_games} game${s(gl.no_line_games)} with no ESPN line on ${gl.no_line_nights?.length ?? "?"} night${s(gl.no_line_nights?.length ?? 0)}, read with no game line`
        : "";
    parts.push(`game lines ESPN's only: ${gl.espn_games} game${s(gl.espn_games)}${back}${none}`);
  } else if (Number.isInteger(gl?.espn_nights) && Number.isInteger(gl?.twogun_nights))
    parts.push(`game lines: ${gl.espn_nights} night${s(gl.espn_nights)} ESPN, ${gl.twogun_nights} TwoGun`);
  const su = solo?.spread_unknown; // code review 12-08 (G20): a man with no game spread is read at his slate's average, counted
  if (Number.isInteger(su?.men) && su.men > 0)
    parts.push(
      `${men(su.men)} in the fit with no game spread on ${su.nights.length} night${s(su.nights.length)}, read at the slate's average spread`,
    );
  const nu = solo?.usage_unknown; // Adam 12-05, item 7: an Out teammate with no usage in the boxes frees none in the fit (G62)
  if (Number.isInteger(nu) && nu > 0)
    parts.push(`${nu} Out teammate${s(nu)} in the fit with no usage in the box scores, read as freeing none`);
  const pc = solo?.past_own_counts; // question O-17 (G62): where "what AB% said then" came from, and what read 0 in the fit
  if (pc && typeof pc === "object") {
    const n = (v) => (Number.isInteger(v) ? v : 0),
      none = Array.isArray(pc.said_none_nights) ? pc.said_none_nights : [];
    const from = `last slate's ownership against AB% then: AB% saved at lock on ${n(pc.said_saved_nights)} night${s(n(pc.said_saved_nights))}, from a fit on earlier nights on ${n(pc.said_fit_nights)}${n(pc.said_mixed_nights) ? `, both on ${n(pc.said_mixed_nights)}` : ""}${none.length ? `, none on ${none.length} (under ${SAID_MIN_NIGHTS} nights before them: ${list(none)})` : ""}`;
    const zero = [
      n(pc.no_slate) && `${n(pc.no_slate)} man-night${s(n(pc.no_slate))} with no earlier slate`,
      n(pc.said_unknown) && `${n(pc.said_unknown)} with no AB% then`,
    ].filter(Boolean);
    const extra = [
      zero.length ? `${zero.join(" and ")} read 0` : "",
      n(pc.boom_unknown) ? `${n(pc.boom_unknown)} chalky with no box points then read as no boom` : "",
      n(pc.shared_box_names)
        ? `${n(pc.shared_box_names)} box m${n(pc.shared_box_names) === 1 ? "an" : "en"} met twice on one day left out of the box points`
        : "",
      ...(Array.isArray(pc.said_unread) ? pc.said_unread : []),
      ...(Array.isArray(pc.box_unread) ? pc.box_unread : []),
    ].filter(Boolean);
    parts.push([from, ...extra].join("; "));
  }
  return parts.map((t) => `; ${t}`).join("");
}
