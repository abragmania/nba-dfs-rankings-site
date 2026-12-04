// The board checks itself before Adam sees it (global rule G65). A pure function over the built slate (the object /api/slate returns), that slate's overrides.json and the lineup read:
// it returns every figure that does not follow from its inputs, each as { check, dk_id, name, team, shown, expected, why } in plain English, and counts and names what it could not check or left out (G62).
//  1. projection_math: a playing man's projection = effectiveProjection(minutes x the engine's DK/min (ours.rate), no typed number, his bump steps), within PROJ_TOL. Exempt only a number typed on the board:
//     in overrides.proj and in neither auto.proj nor auto.pin (the test hisNumbers uses in overrides.js). A bump is checked, never exempt. A file with no auto flags is from before them: its stored figures are
//     exempt but named "stored before the auto flags existed", never "typed by you".
//  2. minutes_ceiling: the engine's minutes are no higher than his role ceiling (ours.ceiling, structured, from tiers.js). The Out men's pot is NEVER allowed past it: tiers.js shareOut gives each man
//     room = ceiling - figure - already added, so what nobody can take is left unassigned. Exempt only typed minutes (marks.minutes by "you", undo true) and a standing minutes override in use (ours.standing_min);
//     a look-back override line is checked.
//  3. stored_override: a number a send wrote (listed in auto.proj / auto.min) must equal what the engine computes now; Adam's own number passes. A man Out has his stored minutes set aside, said.
//  4. hidden_by_lower_source / conflict: board-check-sources.js.
//  5. team_240: each team's playing minutes, as shown, add to TEAM_MINUTES within TEAM_TOL. A team off only by his own marks (the Console's "Without your marks" total is within TEAM_TOL) is exempt, named with what they add (Adam 10:16 AM 12-04); marksOf supplies it (board-check-marks.js).
//  6. Adam 9:29 AM 12-02 (minutes by role): the shown minutes against the role rules, after the blend: bench_above_starter (rule R15: no plain bench man above the team's lowest
//     starter by minutes added on top of his own role figure, ours.role_check.own; his own figure may put him there, Adam 11:41 AM 12-02), start_cap (a benched man with starts never above his own starter figure) and role_floor (every man at or above his role floor: a man moved into the five's
//     starter figure, a moved plain bench man's spot figure or a put-back man's bar; no floor for a man in his own role since Adam's yes to Q26, 8:53 PM 12-02), the last two from ours.role_check (minutes-blend.js roleBreaches). Exempt, named: minutes typed by you and a standing minutes override of yours (R15's own exception), and a plain bench
//     man our engine itself had above its lowest starter (its team note names him). A view saved at a tip before Adam dropped the Out floor (12:44 PM 12-03) may carry role_check.lifted or .gave: those
//     men stay exempt as they were. A man with no role_check (a view saved before 12-02) is counted not checked (G62).
import { isNum, round2 } from "../board/figures.js";
import { effectiveProjection, PROJ_TOL, MIN_TOL } from "./overrides.js";
import { marksOrNone } from "./mode-marks.js";
import { checkHiddenByLowerSource } from "./board-check-sources.js";

export { PROJ_TOL, MIN_TOL }; // one copy, in overrides.js (the board's own stale test uses them too)
export const TEAM_MINUTES = 240; // regulation; overtime is never counted (the engine's box minutes are overtime-scaled to 240)
export const TEAM_TOL = 5; // the engine lands within 0.02 of 240 unless nobody can take the pot; 5 minutes (about 2%) leaves room for a typed whole-minute number and still catches a missing starter (about 20)
export const CHECKS = ["projection_math", "minutes_ceiling", "stored_override", "hidden_by_lower_source", "team_240", "bench_above_starter", "start_cap", "role_floor"];

const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const fail = (check, p, shown, expected, why) => ({ check, dk_id: String(p.dk_id), name: p.name, team: p.team, shown, expected, why });

/** A collector of named groups, one per check and reason: { check, why, count, names }. cap: names kept (default 4). Used for what was not checked and what was exempt. */
export function makeGroups() {
  const map = new Map();
  return {
    add(check, why, name, n = 1, cap = 4) { const k = `${check}|${why}`; const e = map.get(k) ?? { check, why, count: 0, names: [] }; e.count += n; if (name && e.names.length < cap) e.names.push(name); map.set(k, e); },
    list: () => [...map.values()],
  };
}

/** Check 1. */
function checkProjection(players, c) {
  const { o, bad, un, ex, auto, flagged, held } = c;
  for (const p of players) {
    const ours = p.ours, id = String(p.dk_id), steps = o.bump?.[id] ?? 0;
    if (has(o.proj, id) && !auto.proj.has(id) && !auto.pin.has(id)) { ex.add("projection_math", flagged ? "typed by you on the board" : "stored before the auto flags existed (cannot be told from typed)", p.name); continue; }
    if (has(o.proj, id) && held.has(p.team) && !p.stale_auto?.proj) { ex.add("projection_math", HELD_WHY, p.name); continue; } // the console's scenario maths, not minutes x the engine's rate: the resend keeps it current, checkResend says when it did not
    if (!ours) { un.add("projection_math", "the engine has no figures for him", p.name); continue; }
    if (ours.playing === false) {
      if (p.his === "in") { ex.add("projection_math", "you put him In against our minutes engine, so his figure is yours or TwoGun's", p.name); continue; }
      if (isNum(p.projection) && p.projection !== 0) bad.push(fail("projection_math", p, p.projection, 0, `${p.name} is not playing tonight but shows ${f2(p.projection)} DK points`));
      continue;
    }
    if (!isNum(p.minutes)) { un.add("projection_math", "he has no minutes", p.name); continue; }
    if (!isNum(ours.rate)) { un.add("projection_math", "he has no DK/min rate", p.name); continue; }
    if (!isNum(p.projection)) { un.add("projection_math", "he shows no projection", p.name); continue; }
    const base = round2(p.minutes * ours.rate), expected = effectiveProjection(base, null, steps);
    if (Math.abs(p.projection - expected) > PROJ_TOL) bad.push(fail("projection_math", p, p.projection, expected, `${p.name} shows ${f2(p.projection)} DK points, but ${f1(p.minutes)} minutes x ${ours.rate} DK/min${steps ? ` with his ${steps > 0 ? "+" : ""}${steps} bump` : ""} is ${f2(expected)}`));
  }
}

/** Check 2. */
function checkCeiling(players, c) {
  const { bad, un, ex } = c;
  for (const p of players) {
    const ours = p.ours;
    if (!ours || ours.playing === false || !isNum(ours.minutes)) continue; // no minutes: check 1 counts him
    if (ours.marks?.minutes?.by === "you" && ours.marks.minutes.undo === true) { ex.add("minutes_ceiling", "minutes typed by you", p.name); continue; }
    if (ours.standing_min === true) { ex.add("minutes_ceiling", "a standing minutes override of yours is in use", p.name); continue; }
    if (!isNum(ours.ceiling)) { un.add("minutes_ceiling", "no role ceiling is on file for him (a man with no games in his role, or a view saved before ceilings were kept)", p.name); continue; }
    if (ours.minutes > ours.ceiling + MIN_TOL) bad.push(fail("minutes_ceiling", p, ours.minutes, ours.ceiling, `${p.name} has ${f1(ours.minutes)} minutes, above his role ceiling of ${f1(ours.ceiling)} (${ours.tier ?? "no tier"})`));
  }
}

/** Check 3. A file with no `auto` key is from before the flags: its differing numbers cannot be told from Adam's, so they are counted. */
function checkStored(players, c) {
  const { o, bad, un, ex, auto, flagged, nameOf } = c, byId = new Map(players.map((p) => [String(p.dk_id), p])), gone = new Set();
  const sections = [["proj", "projection", f2, PROJ_TOL, "DK points"], ["min", "minutes", f1, MIN_TOL, "minutes"]];
  for (const [sec, noun, fmt, tol, unit] of sections) {
    for (const [id, stored] of Object.entries(o[sec] ?? {})) {
      if ((flagged && !auto[sec].has(id)) || auto.pin.has(id)) continue; // Adam's own number passes
      const p = byId.get(id);
      if (p?.stale_auto?.[sec]) { ex.add("stored_override", p.stale_auto.no_figure ? `a send's ${noun} number is not used: the engine has no figure for him` : `a stored ${noun} number a send wrote no longer equals the engine's, so it is ignored and the engine's figure shows`, p.name); continue; } // overrides.js staleSendOf, applied by the board
      if (p && c.held.has(p.team)) { ex.add("stored_override", HELD_WHY, p.name); continue; }
      if (!p) { if (!gone.has(id)) un.add("stored_override", "a stored projection or minutes number for a man no longer on the board", nameOf(id), 1, 99); gone.add(id); continue; } // once a man, whichever numbers he holds
      if (sec === "min" && p.ours?.playing === false) { ex.add("stored_override", "stored minutes set aside while he is Out", p.name); continue; }
      const ours = p.ours?.[noun];
      if (p.proj_source !== "ours" || !isNum(ours)) { un.add("stored_override", `the engine has no ${noun} for him to compare with`, p.name); continue; }
      if (Math.abs(stored - ours) <= tol) continue;
      if (!flagged) { un.add("stored_override", "the overrides file has no auto flags (written before they existed), so a stored number that differs from the engine's cannot be told from Adam's", p.name); continue; }
      bad.push(fail("stored_override", p, stored, ours, `${p.name}'s stored ${noun} is ${fmt(stored)} ${unit}, a number a send wrote, but the engine computes ${fmt(ours)} now`));
    }
  }
}

/** Who plays, for check 5: the engine's word (our own injury feeds); under TwoGun's projections also minutes above 0 shown. TwoGun's Out word and Out list are never read (Adam 11-19). */
function playsOf(p, slate) {
  if (p.his) return p.his === "in"; // his own call (out-pool.js) decides who plays
  if (slate.proj_source === "ours") return p.ours?.playing !== false;
  return isNum(p.minutes) ? p.minutes > 0 && p.ours?.playing !== false : null; // null: no minutes shown, cannot tell
}

/**
 * Check 5's decision for a team whose shown total is off TEAM_MINUTES by more than TEAM_TOL (Adam 10:16 AM 12-04: his own minutes and marks are not an alert).
 * m: the Console's team figures for the team, { without } (the "Without your marks" total) or { problem }, or null when no source of them is wired. Pure.
 * Returns { kind: "fail" } (the team is off even without his marks, or no source is wired: as before), { kind: "unknown", why } (G62: said as unchecked) or { kind: "exempt", add, without, line }.
 */
export function teamMarksVerdict(team, sum, m) {
  if (m == null) return { kind: "fail" };
  if (!isNum(m.without)) return { kind: "unknown", why: `${team}'s total is ${f1(sum)} minutes, not ${TEAM_MINUTES}, and what his marks add could not be worked out (${m.problem ?? "the Console's figure for the team is missing"})` };
  if (Math.abs(m.without - TEAM_MINUTES) > TEAM_TOL) return { kind: "fail" };
  const add = sum - m.without;
  return { kind: "exempt", add, without: m.without, line: `${team}: your marks add ${add >= 0 ? "+" : "-"}${f1(Math.abs(add))} minutes (${f1(sum)} shown; ${f1(m.without)} without them)` };
}

/** Check 5: each team's playing minutes, as shown, add to 240 within TEAM_TOL; a team off only by his own marks is left out, named (c.marksOf: team -> { without } | { problem }, asked only for a team off 240). */
function checkTeams(players, slate, c) {
  const teams = new Map();
  for (const p of players) {
    const t = teams.get(p.team) ?? { sum: 0, missing: [] }, plays = playsOf(p, slate);
    if (plays === null || (plays && !isNum(p.minutes))) t.missing.push(p.name); else if (plays) t.sum += p.minutes;
    teams.set(p.team, t);
  }
  for (const [team, t] of teams) {
    if (t.missing.length) { c.un.add("team_240", `${team}'s total cannot be added: ${t.missing.length} playing ${t.missing.length === 1 ? "man has" : "men have"} no minutes`, team); continue; }
    if (Math.abs(t.sum - TEAM_MINUTES) <= TEAM_TOL) continue;
    const v = teamMarksVerdict(team, t.sum, c.marksOf ? c.marksOf(team) : null);
    if (v.kind === "exempt") { c.ex.add("team_240", v.line); continue; } // the line names the team: "1 left out of team 240: CHI: your marks add +7.6 minutes (...)"
    if (v.kind === "unknown") { c.un.add("team_240", v.why); continue; }
    c.bad.push({ check: "team_240", dk_id: null, name: null, team, shown: round2(t.sum), expected: TEAM_MINUTES, why: `${team}'s playing men add to ${f1(t.sum)} minutes, not ${TEAM_MINUTES} (allowed: within ${TEAM_TOL})` });
  }
}

const TYPED_WHY = "minutes typed by you or a standing minutes override of yours (rule R15's own exception)";
/** Check 6 (Adam 9:29 AM 12-02): the shown minutes against the role rules, per team; a breach on a man with his own typed or standing minutes is exempt, named. */
function checkRoles(players, c) {
  const { bad, un, ex } = c, teams = new Map(), own = (o) => (o.marks?.minutes?.by === "you" && o.marks.minutes.undo === true) || o.standing_min === true;
  for (const p of players) if (p.ours && p.ours.playing !== false && isNum(p.ours.minutes)) teams.set(p.team, [...(teams.get(p.team) ?? []), p]); // no minutes: check 1 counts him
  const breach = (check, p, shown, expected, why) => (own(p.ours) ? ex.add(check, TYPED_WHY, p.name) : bad.push(fail(check, p, shown, expected, why)));
  for (const men of teams.values()) {
    const starters = men.filter((p) => p.ours.tier === "starter" && !own(p.ours)), low = starters.length ? starters.reduce((a, p) => (p.ours.minutes < a.ours.minutes ? p : a)) : null;
    for (const p of men) {
      const o = p.ours, rc = o.role_check;
      // Adam 11:41 AM 12-02 (R15 read again): his own role figure (rc.own, before the fill) may put him above the lowest starter; only minutes added on top of it fail
      const ownFig = isNum(rc?.own) ? rc.own : null;
      if (o.tier === "bench" && low && o.minutes > low.ours.minutes + MIN_TOL && ownFig !== null && o.minutes <= ownFig + MIN_TOL) ex.add("bench_above_starter", "his own role figure puts him above the lowest starter (Adam 11:41 AM 12-02: R15 holds only the minutes added on top)", p.name);
      else if (o.tier === "bench" && low && o.minutes > low.ours.minutes + MIN_TOL) {
        if (rc?.lifted === true && !own(o)) ex.add("bench_above_starter", "the Out floor lifted him to his figure with a recent Out man playing (Adam's no-loss rule), named in the team's notes", p.name);
        else if (rc?.engine_above_low === true && !own(o)) ex.add("bench_above_starter", "our engine's own figure for him was already above its lowest starter's (240 could not be reached otherwise, or his own figure was), named in the team's notes", p.name);
        else breach("bench_above_starter", p, o.minutes, Math.max(low.ours.minutes, ownFig ?? -Infinity), `${f1(o.minutes)} min on the plain bench, over his team's lowest starter (${low.name} ${f1(low.ours.minutes)}${ownFig !== null ? `) and his own role figure (${f1(ownFig)}` : ""}; rule R15)`);
      }
      if (!rc) { un.add("role_floor", "no role check is on file for him (a view saved before the role checks of 12-02), so his start cap and role floor are not checked", p.name); continue; }
      if (isNum(rc.start_cap) && o.minutes > rc.start_cap + MIN_TOL) breach("start_cap", p, o.minutes, rc.start_cap, `${f1(o.minutes)} min on the bench, over his starter figure ${f1(rc.start_cap)}`);
      if (isNum(rc.floor) && o.minutes < rc.floor - MIN_TOL && rc.gave === true) ex.add("role_floor", "gave to the Out floor below his new spot's figure (the lead's ruling of 12-02: Adam's rule first, no healthy teammate loses minutes when a man goes Out), named in the team's notes", p.name);
      else if (isNum(rc.floor) && o.minutes < rc.floor - MIN_TOL) breach("role_floor", p, o.minutes, rc.floor, `${f1(o.minutes)} min, under his ${isNum(rc.put_in_bar) && Math.abs(rc.floor - rc.put_in_bar) < 0.01 ? "put-back bar" : o.tier === "starter" ? "starter figure" : o.tier === "bench" ? "bench spot's" : "role floor"} ${f1(rc.floor)}`); // Q26 (12-02): a moved-in starter's figure, a moved bench man's spot, or the put-back bar
    }
  }
}

const HELD_WHY = "a held team's send number comes from the console's scenario maths and is kept current by the server's resend, not compared with the engine";

/** Check 3b: held teams' send numbers are only as current as the last resend. Names, by team, what was not refreshed and why (G62); `resend`: { record, problem, held, currentPull } from board-check-route.js. */
function checkResend(players, c, resend) {
  const { un, ex, auto } = c;
  if (resend?.locked === true) return; // every game has tipped: nothing is re-sent; the last record is final and "locked" is not an unchecked state
  const held = Array.isArray(resend?.open) ? new Set([...c.held].filter((t) => resend.open.includes(t))) : c.held; // Adam 11-18: after lock only the teams still to tip are re-sent and judged
  if (resend?.problem && !held.size) { un.add("stored_override", `held teams, if any, cannot be told: ${resend.problem}`); return; }
  const last = resend?.record;
  // R4 (11-17; review round 2): what the last pass, sent or blocked, said about held teams (G62). His own choices (a pin, a flip, TwoGun's minutes, his figure over a Console pin) are left-out
  // lines; a disagreement between the Console and the engine or his own call, and a number not refreshed, are unchecked lines, so the self-check is not green while they stand.
  if (last && !last.problem && !(last.status === "blocked" && last.why === "the slate is locked")) {
    for (const s of last.stored ?? []) if (held.has(s.team)) (s.kind === "choice" ? ex : un).add("stored_override", s.blank ? `${s.team}'s numbers are left as they were, because ${s.why}` : `${s.team} shows the Console's numbers, not the engine's, because ${s.why}`, s.team);
    if (last.base_note) ex.add("stored_override", `at the last resend ${last.base_note}`); // review round 4: what the resend compared with, when it was not plainly the engine's board
    for (const m of (last.missing ?? []).filter((x) => held.has(x.team))) {
      if (m.kind === "blank") continue; // the team's own stored line says it
      if (m.kind === "his") ex.add("stored_override", m.why, `${m.name} (${m.team})`);
      else if (m.kind === "disagree") un.add("stored_override", m.why, `${m.name} (${m.team})`);
      else un.add("stored_override", `a held man the last resend could not refresh keeps his earlier number: ${m.why}`, `${m.name} (${m.team})`);
    }
  }
  const withNumbers = (teams) => players.filter((p) => teams.includes(p.team) && (auto.proj.has(String(p.dk_id)) || auto.min.has(String(p.dk_id)))).length;
  const teams = [...held].sort().filter((t) => withNumbers([t]) > 0);
  if (!teams.length) return;
  const n = withNumbers(teams), rec = resend?.record ?? null;
  if (resend?.problem || rec?.problem) un.add("stored_override", `held teams' numbers cannot be called current: ${resend?.problem ?? rec.problem}`, teams.join(","), n);
  else if (!rec) un.add("stored_override", "held teams' numbers cannot be called current: no resend of them is recorded for this slate", teams.join(","), n);
  else if (rec.status === "blocked" && rec.why === "the slate is locked") return;
  else if (rec.status === "blocked") un.add("stored_override", `held teams' numbers were not refreshed by the last pull: ${rec.why}`, teams.join(","), n);
  else {
    if (resend.currentPull && rec.pull !== resend.currentPull) un.add("stored_override", `held teams' numbers were last re-sent against pull ${rec.pull ?? "unknown"}, but the board is on pull ${resend.currentPull}`, teams.join(","), n);
    if (rec.usage_state && rec.usage_state !== "ready") un.add("stored_override", `the usage table was ${rec.usage_state} at the last resend${rec.usage_message ? ` (${rec.usage_message})` : ""}, so scenario numbers that need it were not refreshed`, teams.join(","), n);
  }
}

/** One plain line per failure or conflict, for the board's foot. */
// Adam 12-02 (through the lead): one short plain line per man, his name once ("AJ Green (MIL): 9.3 min, under his bench spot's 11.4"), so a why that opens with his name drops it here
export const failureLine = (f) => (f.name ? `${f.name} (${f.team}): ${String(f.why).startsWith(`${f.name} `) ? String(f.why).slice(f.name.length + 1) : f.why}` : f.why);
const names = (u) => (u.names.length ? ` (${u.names.join(", ")}${u.count > u.names.length ? ", and more" : ""})` : "");
/** One plain line per kind of man the check could not evaluate, with the count and the names. */
export const uncheckedLine = (u) => `${u.count} not checked (${u.check.replace(/_/g, " ")}): ${u.why}${names(u)}`;
/** One plain line per kind of exemption, with the count and the names. */
export const exemptLine = (u) => `${u.count} left out of ${u.check.replace(/_/g, " ")}: ${u.why}${names(u)}`;

/**
 * Runs the checks. slate: what /api/slate returns; overrides: that slate's overrides record (readOverrides shape); lineups: readNewsLineups' answer or null; nowMs: the clock.
 * Returns { slate, checked_at, men, checks, failures, conflicts, unchecked, exempt, *_lines, ok }. ok: nothing failed, conflicted or was left unchecked. A missing input is counted, never a throw.
 */
export function checkBoard({ slate, overrides = null, overridesProblem = null, lineups = null, resend = null, depth = null, marksOf = null, nowMs = Date.now() }) {
  const players = Array.isArray(slate?.players) ? slate.players : [], un = makeGroups(), ex = makeGroups(), bad = [], conflicts = [];
  const o = { proj: {}, min: {}, ...(overrides ?? {}), bump: marksOrNone(overrides, "GPP").bump }; // the board's shared rows carry GPP's thumbs (none while they cannot be read: effective-players.js mergedFor), so the check uses the same
  const known = new Map(players.map((p) => [String(p.dk_id), p.name]));
  const c = { o, bad, un, ex, flagged: o.auto !== undefined, auto: { proj: new Set(o.auto?.proj ?? []), min: new Set(o.auto?.min ?? []), pin: new Set(o.auto?.pin ?? []) }, held: new Set(resend?.held ?? []), marksOf, nameOf: (id) => known.get(String(id)) ?? `id ${id} (no longer on the board)` };
  if (!overrides) un.add("stored_override", overridesProblem ?? "the slate's overrides were not given to the check");
  if (!players.length) un.add("projection_math", "the slate has no players");
  else if (slate.proj_source !== "ours") {
    un.add("projection_math", `the board shows ${slate.proj_source === "twogun" ? "TwoGun's" : "no known"} projections, so there is no engine rate to check them against`, null, players.length);
    un.add("minutes_ceiling", "the board shows TwoGun's minutes, so there is no engine ceiling to check them against", null, players.length);
  } else {
    checkProjection(players, c);
    checkCeiling(players, c);
    checkRoles(players, c); // Adam 9:29 AM 12-02: under TwoGun's minutes the role rules have nothing of ours to judge; the minutes_ceiling line above already says so
  }
  checkStored(players, c);
  if (resend) checkResend(players, c, resend);
  bad.push(...checkHiddenByLowerSource({ slate, players, lineups, nowMs }, un, conflicts));
  checkTeams(players, slate ?? {}, c);
  if (depth?.problem) un.add("depth_chart_age", `the depth charts' ages could not be read: ${depth.problem}`);
  for (const u of depth?.unreadable ?? []) un.add("depth_chart_age", `a depth chart could not be read, so its age is unknown: ${u.why}`, u.team);
  for (const a of depth?.ages ?? []) if (a.stale) un.add("depth_chart_age", a.line, a.team); // a chart older than 3 days: its injured list may be stale (depth-refresh.js); the refresh keeps tonight's teams current
  const unchecked = un.list(), exempt = ex.list();
  return { slate: slate?.slate ?? null, checked_at: new Date(nowMs).toISOString(), men: players.length, checks: CHECKS, failures: bad, conflicts, unchecked, exempt,
    failure_lines: bad.map(failureLine), conflict_lines: conflicts.map(failureLine), unchecked_lines: unchecked.map(uncheckedLine), exempt_lines: exempt.map(exemptLine), depth_lines: depth?.lines ?? [], ok: !bad.length && !unchecked.length && !conflicts.length };
}
