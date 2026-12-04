// AB-Own-Solo% on tonight's board (Adam 1:10 PM 12-03: "AB-Own% is with twogun baked in. AB-Own-Solo% is without"; 1:08 PM: "why would twogun be a fucking input into our model"):
// our ownership model alone, read on our own figures only: the board's projection (our minutes x our DK/min, p.ours), our engine's five as the starter flag, the optimal-lineup share
// worked out on our projection, ESPN's game lines (a game whose line is TwoGun's fallback reads none, counted), his past from our box scores, and the men of each team's last game
// our engine has not playing; then the lineup-math step (constrain.js) on the field's spend from contest results. Nothing of TwoGun's is read: no ownership, projection, minutes,
// starter flag, Out list or game line of his. A man playing with no projection of ours is not modelled and named at the foot (G62). The optimizer keeps reading AB-Own% (Adam 1:10 PM
// 12-03) unless the drop rule has made AB-Own% this column (solo-core.js soloDrop, board-own.js). Pure.
import { prepareNight, predictModel, TOTAL, CAP } from "./model-core.js";
import { absentOf, lineOf } from "./features.js";
import { pastRow } from "./past.js";
import { shareKey } from "./opt-share.js";
import { constrainOwnership, impliedSpend, outsideRange } from "./constrain.js";
import { outFor } from "../board/figures.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const f1 = (v) => `${v.toFixed(1)}%`;
const men = (n) => `${n} ${n === 1 ? "man" : "men"}`;

/** Out tonight on our own reads: his In or Out first, then our engine's not playing or 0 minutes (never TwoGun's minutes or Out word). Pure. */
export const soloOut = (p) => outFor(p, { engine: true }) || (p?.his !== "in" && p?.ours?.minutes === 0);
/** Our projection: the board's own (our minutes x our DK/min), never a typed number or TwoGun's. null when we have none. */
export const ourProjOf = (p) => (isNum(p?.ours?.projection) ? p.ours.projection : null);
/** In our engine's five tonight (slots 1-5 of the men playing), or null when the engine has no row for him. */
const ourFive = (p) => (p?.ours && isNum(p.ours.slot) ? p.ours.slot <= 5 : null);

/** What he lacks for the model, in words ([] with all). */
function soloMissing(p) {
  const w = [];
  if (!(isNum(p.salary) && p.salary > 0)) w.push("no salary");
  if (ourProjOf(p) === null) w.push("no projection of ours");
  if (!(typeof p.game === "string" && p.game)) w.push("no game");
  if (!(Array.isArray(p.roster_positions) && p.roster_positions.length)) w.push("no positions");
  return w;
}

/** The men AB-Own-Solo%'s optimal-lineup share is drawn from and its key: every man playing with every figure, on our projection. Pure. */
export function soloPool(players) {
  const list = (players ?? []).filter((p) => !soloOut(p) && !soloMissing(p).length)
    .map((p) => ({ id: String(p.dk_id), name: p.name, team: p.team, game: p.game, salary: p.salary, roster_positions: p.roster_positions, proj: ourProjOf(p) }));
  return { men: list, key: shareKey(list) };
}

/** Each team's line from ESPN's games only: { lines: Map team -> lineOf's, not_ours: [game] (a line that is TwoGun's fallback or has no source, not read) }. Pure. */
export function espnLines(games) {
  const lines = new Map(), notOurs = [];
  for (const g of games ?? []) {
    if (g?.line_source !== "espn") { if (g?.game) notOurs.push(g.game); continue; }
    for (const t of [g.away, g.home]) lines.set(t, lineOf(g, t));
  }
  return { lines, not_ours: notOurs };
}

/**
 * AB-Own-Solo% for every board man. solo: the fit's solo part ({ features, w, mu, sd, fallback, spend_range }), or null; share: pickShare's on soloPool; past: the past table; spend:
 * the field's average lineup spend. Returns { state: "ok" | "no_fit" | "refused", byId: Map dk_id -> { own, note }, counts, why }. A man with no projection of ours, or another figure,
 * gets none, named (no_proj). Refused when more than half the men playing lack a figure, too few men hold 800%, or the night has no games.
 */
export function applySolo(players, games, solo, { share = null, past = null, spend = null } = {}) {
  const byId = new Map(), list = players ?? [];
  if (!solo) return { state: "no_fit", byId };
  const rows = list.map((p) => { const out = soloOut(p); return { p, out, miss: out ? [] : soloMissing(p) }; });
  const playing = rows.filter((r) => !r.out), modelled = playing.filter((r) => !r.miss.length), lacking = playing.filter((r) => r.miss.length);
  const why = {};
  for (const r of lacking) for (const w of r.miss) why[w] = (why[w] ?? 0) + 1;
  const { lines, not_ours: notOurs } = espnLines(games);
  const counts = { men: list.length, out: rows.length - playing.length, modelled: modelled.length, lacking: lacking.map((r) => r.p.name), lacking_why: why, no_line: notOurs };
  if (lacking.length * 2 > playing.length) return { state: "refused", byId, ...counts, why: `${lacking.length} of the ${playing.length} men playing lack a figure our model reads` };
  if (modelled.length * CAP < TOTAL) return { state: "refused", byId, ...counts, why: `only ${modelled.length} men have every figure, too few to share ${TOTAL}%` };
  if (!(games ?? []).length) return { state: "refused", byId, ...counts, why: "the slate's games are not on the board, so the model cannot read the night" };
  // the optimal-lineup share on our projection only when the live set reads it (model-core.js SOLO_SHIPPED); else the fit's model as it is
  const needsShare = solo.features.includes("opt_share"), useShare = needsShare && Boolean(share?.byId), model = !needsShare || useShare ? solo : solo.fallback;
  if (!model) return { state: "refused", byId, ...counts, share_state: share?.state ?? "none", why: "the optimal-lineup share on our projection is not worked out for this board and the fit has no model without it" };
  const pastTable = past && !past.problem ? past : null;
  const absent = pastTable ? absentOf(rows.map((r) => ({ team: r.p.team, out: r.out, box_key: pastRow(pastTable, r.p.dk_id).box_key })), pastTable.team_last) : null;
  // the Out men ride in the night as Out (0%, never read but for the slate's mean implied points), as the fit's nights hold them (tools/ownership_backtest.mjs modelInput)
  const row = (p, out) => {
    const l = lines.get(p.team) ?? {}, h = pastRow(pastTable, p.dk_id);
    return { name: p.name, team: p.team, salary: p.salary, proj: out ? 0 : ourProjOf(p), implied: l.implied ?? null, game_total: l.total ?? null, team_spread: l.spread ?? null, starter: out ? null : ourFive(p),
      avg_dk: h.avg_dk, last_dk: h.last_dk, last3_dk: h.last3_dk, last5_dk: h.last5_dk, started_last: h.started_last, positions: p.positions ?? null, roster_positions: p.roster_positions,
      opt_share: !out && useShare ? share.byId.get(String(p.dk_id)) ?? 0 : null, out };
  };
  const night = prepareNight({ night: "live", games: games.length, actual: [], absent, men: [...modelled.map((r) => row(r.p, false)), ...rows.filter((r) => r.out).map((r) => row(r.p, true))] }, { features: model.features });
  const pred = predictModel({ ...model, useTg: false }, night);
  // the lineup-math step (constrain.js), only inside the range of spends the fit was graded on (the lead's guard 12-02)
  const keptMen = rows.map((r) => ({ salary: r.p.salary, positions: r.p.positions, roster_positions: r.p.roster_positions, out: r.out || r.miss.length > 0 })), at = new Map(modelled.map((r, k) => [r, pred[k]]));
  const own0 = rows.map((r) => (at.has(r) ? at.get(r) : 0)), outside = spend != null ? outsideRange(impliedSpend(keptMen, own0), solo.spend_range ?? null) : null;
  const c = outside ? null : constrainOwnership(keptMen, own0, { spend });
  const final = c?.converged ? c.own : own0, how = c?.converged ? `fitted to what real lineups hold (${TOTAL}% in all${spend ? ", the field's average lineup spend" : ""})` : `scaled with the slate to ${TOTAL}%`;
  rows.forEach((r, k) => {
    if (r.out) byId.set(String(r.p.dk_id), { own: 0, note: "Out tonight on our own reads: 0%" });
    else if (r.miss.length) byId.set(String(r.p.dk_id), { own: null, note: `our model could not run for him: ${r.miss.join(" and ")}` });
    else byId.set(String(r.p.dk_id), { own: r2(final[k]), note: `our model alone, on our projection ${ourProjOf(r.p).toFixed(1)}: ${f1(at.get(r))}, ${how}` });
  });
  const constraint = outside ? { skipped: outside } : c ? { settled: c.converged, why: c.why ?? null } : null;
  return { state: "ok", byId, ...counts, share_state: share?.state ?? "none", share_used: useShare, share_needed: needsShare, constraint, past_problem: past?.problem ?? (past ? null : "his past was not read") };
}

/** The foot's words for AB-Own-Solo% (the Player list's notes; G62, G64): its fit and grade, and what it could not use. result: applySolo's; solo: the fit's solo part; problem: why the fit's part could not be used. Pure. */
export function soloFoot(result, solo, problem = null) {
  if (!solo) return { line: `AB-Own-Solo%: blank: ${problem ?? "no fit of it on this machine yet (it is fitted with AB-Own% when contest results land)"}`, warn: true };
  if (result.state === "refused") return { line: `AB-Own-Solo%: blank tonight: ${result.why}`, warn: true };
  if (result.state === "error") return { line: `AB-Own-Solo%: blank: it could not be worked out (${result.why})`, warn: true };
  const parts = [];
  if (result.lacking?.length) parts.push(`${men(result.lacking.length)} playing with no AB-Own-Solo% (${Object.entries(result.lacking_why).map(([w, n]) => `${w} ${n}`).join(", ")}: ${result.lacking.slice(0, 8).join(", ")}${result.lacking.length > 8 ? ` and ${result.lacking.length - 8} more` : ""})`);
  // only while the model reads a game line (model-core.js SOLO_SHIPPED leaves the group out until enough nights carry ESPN's lines, code review 12-04)
  if (result.no_line?.length && solo.features?.includes("game_total")) parts.push(`no ESPN line for ${result.no_line.join(", ")}, so those games read no game line`);
  if (result.share_needed && !result.share_used) parts.push("the optimal-lineup share on our projection is not worked out for this board yet, so this read uses our model without it");
  if (result.constraint?.skipped) parts.push("tonight's board is outside the spends the fit was graded on, so it is not moved to the field's spend");
  else if (result.constraint && !result.constraint.settled) parts.push(`the lineup-math step could not settle (${result.constraint.why ?? "its bounds could not all be met"})`);
  if (result.past_problem) parts.push(`${result.past_problem}: every man's last games read as no change`);
  return { line: `AB-Own-Solo%: our model alone on our own figures (nothing of TwoGun's); ${soloGradeWords(solo)}${parts.map((t) => `; ${t}`).join("")}`, warn: parts.length > 0 };
}

/** The grade in words: "graded Dec 3 on 23 nights: AB-Own-Solo% 2.10 (10%+: 7.20), AB-Own% 1.99 (6.95), TwoGun 2.54 (8.72); AB-Own% keeps TwoGun: why" or with the drop. Pure. */
export function soloGradeWords(solo) {
  const g = solo?.grade, m = g?.models, f2 = (v) => (isNum(v) ? v.toFixed(2) : "?");
  if (!m?.solo || !m?.twogun || !m?.ab_own) return `${g?.problem ? `its grade could not be made (${g.problem})` : "not graded yet"}${soloLeftWords(solo)}`;
  const day = /^\d{4}-(\d{2})-(\d{2})$/.exec(g.date ?? ""), when = day ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(day[1]) - 1]} ${Number(day[2])}` : "?";
  const one = (name, x) => `${name} ${f2(x.mae)} (10%+: ${f2(x.mae10)})`;
  return `graded ${when} held out on ${g.nights} nights, error in ownership points: ${one("AB-Own-Solo%", m.solo)}, ${one("AB-Own%", m.ab_own)}, ${one("TwoGun", m.twogun)}; ${g.drop?.dropped ? "AB-Own-Solo% beats TwoGun by 1% on both, so AB-Own% drops TwoGun and is AB-Own-Solo%" : `AB-Own% keeps TwoGun (${g.drop?.why ?? "no drop rule read"})`}${soloLeftWords(solo)}`;
}

/**
 * What the fit and grade left out, in words (code review 12-04; G62): the nights with too few men carrying our projection (left out of AB-Own-Solo%'s fit and grade), the nights whose
 * TwoGun read was empty or cold (left out of the grade, so never counted toward the drop rule), and the game lines while too few nights have ESPN's. "" with none. Pure.
 */
function soloLeftWords(solo) {
  const parts = [], s = (n) => (n === 1 ? "" : "s"), list = (a) => `${a.slice(0, 5).join(", ")}${a.length > 5 ? ` and ${a.length - 5} more` : ""}`;
  const thin = Array.isArray(solo?.left_out) ? solo.left_out : [], cold = Array.isArray(solo?.grade?.left_out) ? solo.grade.left_out : [], gl = solo?.game_lines;
  if (thin.length) parts.push(`${thin.length} night${s(thin.length)} left out of AB-Own-Solo%'s fit and grade, too few men with our projection (${list(thin.map((l) => l.slate))})`);
  if (cold.length) parts.push(`${cold.length} night${s(cold.length)} left out of the grade, TwoGun's read empty or cold (${list(cold.map((l) => `${l.night}: ${l.why}`))})`);
  if (gl && gl.read === false) parts.push(gl.espn_nights >= gl.needed ? `game lines are not read yet, and ${gl.espn_nights} nights now have ESPN's lines, enough to add them back`
    : `game lines are not read yet: ${gl.espn_nights} of ${gl.nights} nights have ESPN's lines (TwoGun's are never used), and they come in at ${gl.needed}`);
  return parts.map((t) => `; ${t}`).join("");
}
