// Our projected ownership on tonight's board (Adam 9:58 AM 12-02, "Q17 ok"): a mix of TwoGun's ownership and our standalone per-slate model (server/ownership/model-core.js,
// fit by tools/ownership_fit.mjs), TwoGun's weight set by the fit's own grade (Adam 8:48 PM 12-02, Q25; 0.7 for a fit without one), normalized to 800% with nobody over 100%, an Out man 0. Read from what the board holds at that moment: TwoGun's own
// ownership and projection and the salary (never Adam's typed numbers), his positions, the implied points and the slate's game count; no minutes figure of any source (Adam 1:49 PM
// 12-02: "projections will drive ownership"; it also kept the public site apart from the app, which alone held the usual minutes). Who is Out is still read, an Out man being 0.
// A man missing a figure the model reads gets TwoGun's ownership, counted (G62); with no TwoGun ownership above 0 for any man playing, AB-Own is blank, with the reason. Since Adam
// 2:23 PM 12-02 ("let's use AB-Own% and put Twogun next to it", over his 9:58 AM two-weeks wait) AB-Own% is the ownership every reader uses, the optimizer's rules and totals
// included (asMainOwn below); TwoGun's stays beside it as TG Own%. Pure.
// The model reads each man's share of the optimal lineups on this board (opt-share.js; the lead 12-02: live, 200 runs). It is never worked out here, so a board build never waits
// for it: the app works it out in the background for the board's key (refit.js) and saves it (fit-file.js sharePath), and the public site carries the saved one. A board whose share
// is not saved for its figures reads the share saved for its earlier figures when that holds every man, else the fit's fallback model without the share; the foot line says which.
import { prepareNight, predictModel, normalize800, TOTAL, CAP, FEATURES, FEATURE_SETS } from "./model-core.js";
import { shareKey } from "./opt-share.js";
import { constrainOwnership, impliedSpend, outsideRange } from "./constrain.js";
import { PAST_FEATURES } from "./features.js";
import { pastRow } from "./past.js";

/** Adam 3:37 PM 12-02 (Q23): the blend is moved to obey what real lineups force (constrain.js); on, as it graded better than the blend alone (the lead's rule). */
export const CONSTRAIN = true;
const money = (v) => `$${Math.round(v).toLocaleString("en-US")}`;
import { outFor } from "../board/figures.js";

/**
 * TwoGun's weight in the blend when the fit carries none (a fit from before 12-02 evening): the shape graded best on 19 nights and approved by Adam 9:58 AM 12-02. Since Adam
 * 8:48 PM 12-02 (Q25) each refit sets it from its own grade (tools/ownership_fit.mjs blend_tg: the grid weight with the lowest held-out error); TwoGun leaves AB-Own% only through
 * AB-Own-Solo%'s drop rule (Adam 1:10 PM 12-03, solo-core.js soloDrop), never through this model's own grade. (Comment corrected 12-05; it had kept the 12-02 "0 once ours beats TwoGun" wording.)
 */
export const BLEND_TG = 0.7;
/**
 * TwoGun's weight for the fit's model (fallback: for its model without the share): { weight, source: "grade" (the fit's own, its grade's date) or "fixed" (BLEND_TG, why) }.
 * Never substitutes silently (code review 12-02): the why goes to the foot. Pure.
 */
export function tgWeightOf(fit, { fallback = false } = {}) {
  const src = fallback ? fit?.fallback : fit, g = src?.grade, w = src?.blend_tg;
  if (isNum(w) && w >= 0 && w <= 1) return { weight: w, source: "grade", date: typeof g?.date === "string" ? g.date : null };
  const why = g?.problem ? `this fit's grade could not set it: ${g.problem}` : w != null ? "this fit's weight is not a number from 0 to 1" : "this fit carries no weight of its own";
  return { weight: BLEND_TG, source: "fixed", why };
}
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const f1 = (v) => `${v.toFixed(1)}%`;

/**
 * Global rule (an empty or cold authoritative read is unknown, never zero; the lead 12-02): true when no man playing has a known ownership above 0 (his typed Own %, AB-Own%, or
 * TwoGun's where AB-Own% is blank), so a build's ownership cap and rules have nothing to read. players: as effectivePlayers gives them. Pure.
 */
export const noOwnershipKnown = (players) => !(players ?? []).some((p) => !outTonight(p) && isNum(p?.proj_own) && p.proj_own > 0);

/** TwoGun's ownership as pulled: tg_own once the row carries AB-Own% as its ownership (asMainOwn), else the base under a number Adam typed, else the row's own. */
export const tgOwnOf = (p) => (p && "tg_own" in p ? p.tg_own : p?.base ? p.base.proj_own : p?.proj_own);

/**
 * Adam 2:23 PM 12-02 ("let's use AB-Own% and put Twogun next to it (so, reversing current setup)"): the row with AB-Own% as its ownership, so every reader of proj_own (the Own %
 * column, the optimizer's low-owned rules and ownership sums, the lineups, late swap, the card) reads it: proj_own his typed number, else AB-Own% (own), else TwoGun's when AB-Own%
 * is blank for him; base.proj_own the figure under his typed one (AB-Own%, else TwoGun's); tg_own TwoGun's own, the TG Own% column. Each mode's part (board/mode-rows.js) alike.
 * Applying it twice gives the same row. Pure.
 */
export function asMainOwn(p, own) {
  const tg = tgOwnOf(p), main = isNum(own) ? own : isNum(tg) ? tg : null;
  const part = (r) => ({ ...r, proj_own: r.ovr?.proj_own ?? main, ...(r.base ? { base: { ...r.base, proj_own: main } } : {}) });
  const out = { ...part(p), tg_own: isNum(tg) ? tg : null };
  if (p.modes && typeof p.modes === "object") out.modes = Object.fromEntries(Object.entries(p.modes).map(([m, r]) => [m, r && typeof r === "object" ? part(r) : r]));
  return out;
}
/** TwoGun's projection: tg_projection under our engine, the base under a typed or sent number, else the row's own. */
export const tgProjOf = (p) => (p && "tg_projection" in p ? p.tg_projection : p?.base ? p.base.projection : p?.projection);
/** Out tonight for the model: his own In or Out first, then our engine's not playing or 0 minutes (the fit's rule: the engine's 0), else 0 minutes on the board. */
export const outTonight = (p) => (p?.his === "in" ? false : outFor(p, { engine: true }) || (p?.ours ? p.ours.minutes === 0 : p?.minutes === 0));
const NEEDS_OPT = FEATURES.includes("opt_share");
/** Whether the live set reads his past (past.js; the lead 12-03). */
export const NEEDS_PAST = FEATURES.some((f) => PAST_FEATURES.includes(f));

/** The figures the model cannot run without, each one he lacks in words ([] with all). */
function missingOf(p) {
  const w = [];
  if (!(isNum(p.salary) && p.salary > 0)) w.push("no salary");
  if (!isNum(tgProjOf(p))) w.push("no TwoGun projection");
  if (NEEDS_OPT && !(typeof p.game === "string" && p.game)) w.push("no game");
  if (NEEDS_OPT && !(Array.isArray(p.roster_positions) && p.roster_positions.length)) w.push("no positions");
  return w;
}

/**
 * The men the board's optimal lineups are drawn from, as opt-share.js takes them, and the board's share key: every man playing with a salary, TwoGun projection, game, roster slots
 * and TwoGun ownership: our model is fitted only on men TwoGun lists (the pool the fit's nights were worked on: tools/ownership_backtest.mjs boardMen), so it stays so even when
 * TwoGun's weight in the mix is 0 (code review 12-02). Pure.
 */
export function sharePool(players) {
  const men = (players ?? []).filter((p) => !outTonight(p) && !missingOf(p).length && isNum(tgOwnOf(p)))
    .map((p) => ({ id: String(p.dk_id), name: p.name, team: p.team, game: p.game, salary: p.salary, roster_positions: p.roster_positions, proj: tgProjOf(p) }));
  return { men, key: shareKey(men) };
}

/**
 * The share this build reads, from the saved one (fit-file.js readShare): { state: "fresh" (saved for these figures), "stale" (saved for this board's earlier figures, holding every
 * man of the pool), "failed" (the run for these figures failed, why: the earlier share when it holds every man, else none; code review 12-02), "none" or "problem" (why), byId: Map
 * dk_id -> share or null }. Pure.
 */
export function pickShare(read, pool) {
  if (read?.problem) return { state: "problem", byId: null, why: read.problem };
  const s = read?.share, f = read?.failed;
  if (s && s.key === pool.key) return { state: "fresh", byId: new Map(Object.entries(s.share)) };
  const earlier = s && pool.men.every((m) => m.id in s.share) ? new Map(Object.entries(s.share)) : null;
  if (f && f.key === pool.key) return { state: "failed", byId: earlier, why: f.why, note: f };
  return earlier ? { state: "stale", byId: earlier } : { state: "none", byId: null };
}

/** Each team's implied points from the slate's game lines (a game with no number leaves its teams out). */
function impliedOf(games) {
  const m = new Map();
  for (const g of games ?? []) for (const t of [g?.away, g?.home]) if (isNum(g?.implied?.[t])) m.set(t, g.implied[t]);
  return m;
}

/**
 * Our ownership for every board man. model: the fit's { w, mu, sd }, or null with no fit; fallback: the fit's model without the share ({ features, w, mu, sd }); share: pickShare's.
 * Returns { state, byId: Map dk_id -> { own, note }, share_state, share_why, ...counts }: state "ok"; "no_fit"; "no_tg" (no man has TwoGun's ownership); "refused" (more than half
 * the men playing lack a figure, too few men hold 800%, or no share and no fallback: why).
 */
export function applyOwnership(players, games, model, { fallback = null, share = null, past = null, spend = null, spendRange = null, constrain = CONSTRAIN, blendTg = BLEND_TG, fallbackBlendTg = BLEND_TG } = {}) {
  // TwoGun's weight in the mix (Q25: the fit's own grade sets one for each model; 0: TwoGun's number no longer used): the fallback's wherever the share is not used (code review 12-02)
  const usesShare = !NEEDS_OPT || Boolean(share?.byId), valid = (w) => (isNum(w) && w >= 0 && w <= 1 ? w : BLEND_TG), W = valid(usesShare ? blendTg : fallbackBlendTg);
  const byId = new Map(), list = players ?? [], weightInfo = { weight_used: W, weight_model: usesShare ? "main" : "fallback" };
  if (!model) return { state: "no_fit", byId };
  const out = list.map(outTonight), implied = impliedOf(games);
  const rows = list.map((p, i) => ({ p, out: out[i], tg: tgOwnOf(p), miss: out[i] ? [] : missingOf(p) }));
  const playing = rows.filter((r) => !r.out), noTg = playing.filter((r) => !isNum(r.tg)), back = playing.filter((r) => isNum(r.tg) && r.miss.length), modelled = playing.filter((r) => isNum(r.tg) && !r.miss.length);
  // code review 12-02 (rounds 1 and 2): with no modelled man whose TwoGun ownership is above 0 there is nothing to blend from; blank with its reason, never an even spread
  if (!modelled.some((r) => r.tg > 0)) return { state: "no_tg", byId, men: list.length, ...weightInfo };
  const why = {};
  for (const r of back) for (const w of r.miss) why[w] = (why[w] ?? 0) + 1;
  const counts = { men: list.length, out: list.length - playing.length, fell_back: back.length, fell_back_why: why, no_tg: noTg.length, modelled: modelled.length,
    no_implied: modelled.filter((r) => !implied.has(r.p.team)).length, ...weightInfo };
  // at TwoGun's weight 0 the gates stay (our model is fitted only on men TwoGun lists; code review 12-02), said in those words
  if ((back.length + noTg.length) * 2 > playing.length) return { state: "refused", byId, ...counts, why: W === 0 ? `${back.length + noTg.length} of the ${playing.length} men playing are not listed by TwoGun with every figure, and our model is fitted only on men TwoGun lists` : `${back.length + noTg.length} of the ${playing.length} men playing lack a figure the model reads` };
  if (modelled.length * CAP < TOTAL) return { state: "refused", byId, ...counts, why: `only ${modelled.length} men have every figure, too few to share ${TOTAL}%` };
  // code review 12-02: the model reads the night's game count; with none on the board it would give NaN, so the column is refused, said
  if (!(games ?? []).length) return { state: "refused", byId, ...counts, why: "the slate's games are not on the board, so the model cannot read the night" };
  const byShare = NEEDS_OPT && share?.byId ? share.byId : null, shareState = NEEDS_OPT ? share?.state ?? "none" : null;
  if (NEEDS_OPT && !byShare && !fallback) return { state: "refused", byId, ...counts, share_state: shareState, why: "the optimal-lineup share is not worked out for this board and the fit has no model without it" };
  const use = !NEEDS_OPT || byShare ? { model, features: FEATURES } : { model: fallback, features: FEATURE_SETS.base };
  const pastTable = NEEDS_PAST && !past?.problem ? past : null; // his past (past.js); none or a problem: every past figure reads as no change, said at the foot
  const night = prepareNight({ night: "live", games: (games ?? []).length, actual: [], men: modelled.map(({ p, tg }) => ({ name: p.name, team: p.team, salary: p.salary, proj: tgProjOf(p), tg_own: tg,
    implied: implied.get(p.team) ?? null, starter: typeof p.starter === "boolean" ? p.starter : null, ...pastRow(pastTable, p.dk_id), positions: p.positions ?? null, roster_positions: p.roster_positions ?? null, opt_share: byShare ? byShare.get(String(p.dk_id)) ?? 0 : null, out: false })) }, { features: use.features });
  // code review 12-02: our model's figures scaled to TwoGun's total over the same men before the mix, so TwoGun's weight weighs the two shapes alike, never the two totals
  const ours0 = predictModel({ ...use.model, useTg: false }, night), sumOurs = ours0.reduce((s, v) => s + (isNum(v) ? v : 0), 0), sumTg = modelled.reduce((s, r) => s + r.tg, 0);
  const ours = sumOurs > 0 ? ours0.map((v) => (isNum(v) ? (v * sumTg) / sumOurs : v)) : ours0, oursOf = new Map(modelled.map((r, k) => [r, ours[k]]));
  const kept = rows.filter((r) => r.out || isNum(r.tg)), live = kept.filter((r) => !r.out);
  // code review 12-02: only the men playing share the 800%; an Out man is set to 0 after, so no spread can reach him; and with fewer than 8 values above 0 the 800% would be
  // spread evenly over men at 0 (normalize800's leftover), so the column is refused, said (round 2)
  const liveVals = live.map((r) => (oursOf.has(r) ? W * r.tg + (1 - W) * oursOf.get(r) : r.tg)), above = liveVals.filter((v) => isNum(v) && v > 0).length;
  if (above * CAP < TOTAL) return { state: "refused", byId: new Map(), ...counts, share_state: shareState, why: `only ${above} ${above === 1 ? "man has" : "men have"} an ownership above 0, too few to share ${TOTAL}%` };
  const liveShare = normalize800(liveVals), at = new Map(live.map((r, k) => [r, liveShare[k]]));
  const blended = kept.map((r) => (r.out ? 0 : at.get(r)));
  // Adam 3:37 PM 12-02 (Q23): then moved the least it can to obey what real lineups force: 800%, the field's average lineup spend (the fit's nights), each position group's bounds
  // the lead's guard 12-02: only when the blend's implied spend lies inside the range the fit was graded on (spendRange); outside it the blend stands, said at the foot
  const keptMen = kept.map((r) => ({ salary: r.p.salary, positions: r.p.positions, roster_positions: r.p.roster_positions, out: r.out }));
  const outside = constrain && spend != null ? outsideRange(impliedSpend(keptMen, blended), spendRange) : null;
  const c = constrain && !outside ? constrainOwnership(keptMen, blended, { spend }) : null;
  const shared = c?.converged ? c.own : blended, fitWords = c?.converged ? `fitted to what real lineups hold (${TOTAL}% in all${spend ? `, the field's ${money(spend)} average lineup` : ""})` : `scaled with the slate to ${TOTAL}%`;
  kept.forEach((r, k) => {
    const note = r.out ? "Out tonight: 0%" : oursOf.has(r) ? `${W === 0 ? `our model's ${f1(oursOf.get(r))} (TwoGun's ${f1(r.tg)} is no longer used)` : `${Math.round(W * 100)}% of TwoGun's ${f1(r.tg)} and ${Math.round((1 - W) * 100)}% of our model's ${f1(oursOf.get(r))}`}, ${fitWords}`
      : `TwoGun's ${f1(r.tg)}, ${c?.converged ? fitWords : "scaled with the slate"}: ${r.miss.join(" and ")} for him, so our model could not run`;
    byId.set(String(r.p.dk_id), { own: r2(shared[k]), note });
  });
  for (const r of noTg) byId.set(String(r.p.dk_id), { own: null, note: W === 0 ? "TwoGun does not list him, and our model is fitted only on men TwoGun lists" : "TwoGun gave no ownership for him, and AB-Own starts from TwoGun's" });
  const constraint = outside ? { settled: true, skipped: outside, spend, bound: [] } : c ? { settled: c.converged, spend: spend ?? null, bound: c.bound, why: c.why ?? null, no_salary: c.no_salary ?? 0 } : null;
  const pastRead = use.features.some((f) => PAST_FEATURES.includes(f)) ? pastReadOf(past, modelled.map((r) => r.p)) : null;
  return { state: "ok", byId, ...counts, share_state: shareState, share_why: share?.why ?? null, share_used: Boolean(byShare), constraint, past: pastRead };
}

/**
 * His past as the modelled men read it, counted for the foot (G62; code review 12-03): the table's problem (none passed is one), or { unread, shared_name, no_game: [names] (no game
 * this season), name_miss: [names] (of those, on an earlier slate: likely a name the boxes spell differently), not_in_table: [names] (not in the slate's file), no_box_before }. Pure.
 */
function pastReadOf(past, modelled) {
  if (past?.problem || !past) return { problem: past?.problem ?? "his past was not read" };
  const ids = new Set(modelled.map((p) => String(p.dk_id))), names = new Set(modelled.map((p) => p.name)), pick = (list) => (list ?? []).filter((x) => ids.has(x.id)).map((x) => x.name);
  return { unread: past.unread ?? [], shared_name: (past.shared_name ?? []).filter((n) => names.has(n)).length, no_game: pick(past.no_game), name_miss: pick(past.name_miss),
    not_in_table: modelled.filter((p) => !past.byId?.[String(p.dk_id)]).map((p) => p.name), no_box_before: Boolean(past.no_box_before) };
}

const listed = (names, max) => (names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`);
/** The foot's words for his past (past.js): what of it could not be used, and the men read with none; "" when every modelled man has his. Pure. */
function pastWords(p) {
  if (!p) return "";
  if (p.problem) return `${p.problem}: every man's last games and usual projection read as no change`;
  const parts = [];
  if (p.no_box_before) parts.push("the season's box scores hold no game before tonight, so no man has a past game");
  else if (p.no_game.length) parts.push(`${men(p.no_game.length)} with no game this season read with no past${p.no_game.length <= 5 ? ` (${p.no_game.join(", ")})` : ""}`);
  if (!p.no_box_before && p.name_miss.length) parts.push(`${listed(p.name_miss, 8)} ${p.name_miss.length === 1 ? "is" : "are"} on earlier slates but in no box score this season, likely a name the box scores spell differently`);
  if (p.not_in_table.length) parts.push(`${men(p.not_in_table.length)} not in the slate's file read with no past`);
  if (p.shared_name) parts.push(`${men(p.shared_name)} whose name two players share read with no past`);
  if (p.unread.length) parts.push(`his past leaves out ${p.unread.join("; ")}`);
  return parts.join("; ");
}

/**
 * Adam 8:48 PM 12-02 (Q25): the grade and weight in one clause (the foot's and the fit tool's sentence's own words), for the fit's model or its fallback: "graded Dec 3: ours 2.31
 * vs TwoGun 2.36 (10%+: 7.90 vs 8.02); TwoGun's weight 60% (from the Dec 3 grade)", the mix's error when the weight is 0, the nights the grade left out with why, and TwoGun's
 * fixed 70% with why when the fit sets none. Code review 12-02: the weight is always named; a grade whose date is not YYYY-MM-DD or whose figures are not numbers is not shown. Pure.
 */
export function gradeClause(fit, { fallback = false } = {}) {
  const t = tgWeightOf(fit, { fallback }), g = (fallback ? fit?.fallback : fit)?.grade, f2 = (v) => v.toFixed(2);
  const ok = g && /^\d{4}-\d{2}-\d{2}$/.test(g.date ?? "") && [g.ours?.mae, g.twogun?.mae, g.ours?.mae10, g.twogun?.mae10].every(isNum);
  const left = g?.left_out?.length ? `, ${g.left_out.length} night${g.left_out.length === 1 ? "" : "s"} left out of it (${g.left_out.map((n) => `${dayWords(n.night)}: ${n.why}`).join("; ")})` : "";
  const graded = ok ? `graded ${dayWords(g.date)}: ours ${f2(g.ours.mae)} vs TwoGun ${f2(g.twogun.mae)} (10%+: ${f2(g.ours.mae10)} vs ${f2(g.twogun.mae10)})${t.weight === 0 && isNum(g.mix?.mae) ? `, mix ${f2(g.mix.mae)}` : ""}${left}; `
    : g?.problem && /^\d{4}-\d{2}-\d{2}$/.test(g.date ?? "") ? `the ${dayWords(g.date)} grade could not be used${left}; ` : "";
  const weight = t.source === "grade" ? `TwoGun's weight ${Math.round(t.weight * 100)}%${t.date && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? ` (from the ${dayWords(t.date)} grade)` : ""}${t.weight === 0 ? ": TwoGun's number is no longer used" : ""}`
    : `TwoGun's fixed ${Math.round(t.weight * 100)}% (${t.why})`;
  return `${graded}${weight}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-23" -> "Nov 23". Pure. */
export const dayWords = (ymd) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(ymd ?? ""); return m ? `${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}` : String(ymd); };
const men = (n) => `${n} ${n === 1 ? "man" : "men"}`;
/** The foot's words for the step that fits the blend to what real lineups hold (constrain.js), when it did not settle or ran without the field's spend; "" when it did all it does. Pure. */
function constraintWords(c, fit = null) {
  if (!c) return "";
  if (c.skipped) return `tonight's board implies ${money(c.skipped.implied)} a lineup, outside the ${money(c.skipped.min)}-${money(c.skipped.max)} the fit was graded on, so AB-Own% is not adjusted to the field's spend`;
  if (!c.settled) return `the step that fits it to what real lineups hold could not settle (${c.why ?? "its bounds could not all be met"}), so it is the model's blend scaled to ${TOTAL}%`;
  // code review 12-02: what the step could not use, counted (G62)
  const parts = [];
  if (c.spend == null) parts.push(fit?.spend_problem ? `the field's average lineup spend could not be used (${fit.spend_problem}), so only 800% and the position bounds were applied` : "the field's average lineup spend is not known on this machine (no contest export was read), so only 800% and the position bounds were applied");
  const without = fit?.spend?.nights_without?.length ?? 0;
  if (c.spend != null && without) parts.push(`the field's spend leaves out ${without} night${without === 1 ? "" : "s"} with no usable contest export (${fit.spend.nights_without.map((n) => n.slate).join(", ")})`);
  if (c.no_salary) parts.push(`${men(c.no_salary)} without a salary held out of the spend step`);
  return parts.join("; ");
}

/** The foot's words for the optimal-lineup share this build read (the same in the app and on the site: from the saved share alone, never from whether a run is going). Pure. */
function shareWords(result) {
  if (result.share_state === "stale") return "the optimal-lineup share is from this board's earlier figures (the app works it out again for the new ones)";
  if (result.share_state === "none") return "the optimal-lineup share is not worked out for this board's figures yet, so this read uses our model without it";
  if (result.share_state === "problem") return `${result.share_why}, so this read uses our model without the optimal-lineup share`;
  if (result.share_state === "failed") return `the optimal-lineup share could not be worked out for this board's figures (${result.share_why}), so this read uses ${result.share_used ? "the share from its earlier figures" : "our model without it"}`;
  return "";
}

/**
 * The foot line and the blank cell's reason: { line, warn, blank }. result: applyOwnership's; read: readFit's; refit: the app's refit state ({ running } | { failed } | null). The line
 * Adam asked for (named AB-Own by Adam 10:24 AM 12-02): "AB-Own: fit on N nights of contest results (newest <date>); M men fell back to TwoGun's", with what else could not be used after it,
 * and the grade and TwoGun's weight of the model this read used (gradeClause; Q25). Pure.
 */
export function ownFoot(result, read, refit = null) {
  const fit = read?.fit, after = refit?.running ? "; it is being fitted again on new contest results now" : refit?.failed ? `; fitting it again on new contest results failed (${refit.failed})` : "";
  const warnRefit = Boolean(refit?.failed);
  if (read?.problem) return { line: `AB-Own: blank: ${read.problem}${after}`, warn: true, blank: `AB-Own is blank: ${read.problem}` };
  if (!fit) return { line: `AB-Own: blank: no fit on this machine yet${refit?.running ? "; it is being fitted on the contest results now and shows on a later read" : refit?.failed ? `; fitting it on the contest results failed (${refit.failed})` : " (it is fitted when contest results land)"}`, warn: true, blank: "AB-Own is blank: no fit on this machine yet" };
  const fallbackUsed = result.weight_model === "fallback", weight = tgWeightOf(fit, { fallback: fallbackUsed }), zero = result.weight_used === 0;
  const fitWords = `fit on ${fit.nights.length} night${fit.nights.length === 1 ? "" : "s"} of contest results (newest ${dayWords(fit.nights.map((x) => x.date).sort().at(-1))}); ${gradeClause(fit, { fallback: fallbackUsed })}`;
  const older = Array.isArray(fit.older) && fit.older.length ? `; ${fit.older.length} older night${fit.older.length === 1 ? "" : "s"} of contest results left out (the fit reads the newest ${fit.nights.length}, code review 12-03)` : "";
  const unread = `${older}${fit.failed_count ? `; ${fit.failed_count} night${fit.failed_count === 1 ? "" : "s"} of contest results could not be read for the fit` : ""}`;
  const gradeWarn = weight.source === "fixed" && Boolean((fallbackUsed ? fit.fallback : fit)?.grade?.problem);
  if (result.state === "no_tg") {
    const reason = zero ? "TwoGun lists no man playing with ownership above 0, and our model is fitted only on men TwoGun lists" : "TwoGun's ownership is missing or 0 for every man playing, and AB-Own starts from it";
    return { line: `AB-Own: blank tonight: ${reason} (${fitWords})${after}`, warn: true, blank: reason };
  }
  if (result.state === "refused") return { line: `AB-Own: blank tonight: ${result.why} (${fitWords})${after}`, warn: true, blank: `AB-Own is blank tonight: ${result.why}` };
  if (result.state === "error") return { line: `AB-Own: blank: it could not be worked out (${result.why})`, warn: true, blank: "AB-Own could not be worked out" };
  const why = Object.entries(result.fell_back_why ?? {}).map(([w, n]) => `${w} ${n}`).join(", ");
  const extra = [result.no_tg ? (zero ? `${men(result.no_tg)} TwoGun does not list, so none is shown (our model is fitted only on men TwoGun lists)` : `${men(result.no_tg)} had no TwoGun ownership, so none is shown`) : "",
    result.no_implied ? `read as no change, as in the fit: no implied points ${result.no_implied}` : "", shareWords(result), constraintWords(result.constraint, fit), pastWords(result.past)].filter(Boolean).map((t) => `; ${t}`).join("");
  return { line: `AB-Own: ${fitWords}; ${men(result.fell_back)} fell back to TwoGun's${why ? ` (${why})` : ""}${extra}${unread}${after}`, warn: Boolean(fit.failed_count) || warnRefit || result.share_state === "problem" || result.share_state === "failed" || result.constraint?.settled === false || Boolean(result.constraint?.skipped) || Boolean(fit.spend_problem) || gradeWarn || Boolean(result.past?.problem) || Boolean(result.past?.no_box_before) || Boolean(result.past?.name_miss?.length), blank: zero ? "TwoGun does not list him, and our model is fitted only on men TwoGun lists" : "TwoGun gave no ownership for him" };
}
