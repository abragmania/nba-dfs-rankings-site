// The board checks itself before Adam sees it (global rule G65). A pure function over the built slate (the object /api/slate returns), that slate's overrides.json and the lineup read:
// it returns every figure that does not follow from its inputs, each as { check, dk_id, name, team, shown, expected, why } in plain English, and counts and names what it could not check or left out (G62).
//  1. projection_math: a playing man's projection = effectiveProjection(minutes x the engine's DK/min (ours.rate), no typed number, his bump steps), within PROJ_TOL. Exempt only a number typed on the board:
//     in overrides.proj and in neither auto.proj nor auto.pin (the test hisNumbers uses in overrides.js). A bump is checked, never exempt. A file with no auto flags is from before them: its stored figures are
//     exempt but named "stored before the auto flags existed", never "typed by you".
//  2. minutes_ceiling: the engine's minutes are no higher than his cap (ours.ceiling: a game's 48, a restriction or his cap override). On a view saved while caps could rise to reach 240 a man is checked against
//     that raised cap (ours.raised_ceiling) instead, counted and named as left out of it (G62). Exempt only typed minutes (marks.minutes by "you", undo true) and a standing minutes override in use (ours.standing_min).
//  3. stored_override: a number a send wrote (listed in auto.proj / auto.min) must equal what the engine computes now; Adam's own number passes. A man Out has his stored minutes set aside, said.
//  4. hidden_by_lower_source / conflict: board-check-sources.js.
//  5. team_240: each team's playing minutes, as shown, add to TEAM_MINUTES and what its men stand off the fit by their own steps (minutes-blend.js offFit), within TEAM_TOL. A team off only by his own marks (the Console's "Without your marks" total is within TEAM_TOL) is exempt, named with what they add (Adam 10:16 AM 12-04); marksOf supplies it (board-check-marks.js).
//  6. opponent_factors: on a slate with games, every team's DK/min carries tonight's opponent (checkOpponent); the teams that do not are one failure naming them.
//  7. player_names: every source's men on tonight's teams are matched to the right man (names-check.js; Adam 3:11 PM 12-16). A man who cannot be matched, or two claiming one row, is a failure with his team and
//     the source; he is settled by one line in data/players/aliases.json.
//  8. starter_under_bench: a starter nothing holds is not under a bench man of his own team at his spot, nor left short of his room while one took open minutes there (checkStarters).
//  The role checks of 12-02 (bench_above_starter, start_cap, role_floor) went with the tier engine and rule R15 (retired 12-04, the minutes rebuild: the predictor plus RULES.md R20-R24 set no role
//  floor or bench order), so nothing of the plan is judged against them.
import { isNum, round2 } from "../../figures.js?v=c70078625166";
import { effectiveProjection, PROJ_TOL, MIN_TOL } from "./overrides.js?v=c70078625166";
import { marksOrNone } from "./mode-marks.js?v=c70078625166";
import { blendMove, offFit } from "../../minutes-blend.js?v=c70078625166";
import { checkHiddenByLowerSource } from "./board-check-sources.js?v=c70078625166";

export { PROJ_TOL, MIN_TOL }; // one copy, in overrides.js (the board's own stale test uses them too)
export const TEAM_MINUTES = 240; // regulation; overtime is never counted (the engine's box minutes are overtime-scaled to 240)
export const TEAM_TOL = 5; // the engine lands within 0.02 of 240 unless nobody can take more; 5 minutes (about 2%) leaves room for a typed whole-minute number and still catches a missing starter (about 20)
export const CHECKS = [
  "projection_math",
  "minutes_ceiling",
  "starter_under_bench",
  "stored_override",
  "hidden_by_lower_source",
  "team_240",
  "opponent_factors",
  "player_names",
];

const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const fail = (check, p, shown, expected, why) => ({
  check,
  dk_id: String(p.dk_id),
  name: p.name,
  team: p.team,
  shown,
  expected,
  why,
});

/** A collector of named groups, one per check and reason: { check, why, count, names }. cap: names kept (default 4). Used for what was not checked and what was exempt. */
export function makeGroups() {
  const map = new Map();
  return {
    add(check, why, name, n = 1, cap = 4) {
      const k = `${check}|${why}`;
      const e = map.get(k) ?? { check, why, count: 0, names: [] };
      e.count += n;
      if (name && e.names.length < cap) e.names.push(name);
      map.set(k, e);
    },
    list: () => [...map.values()],
  };
}

/** Check 1. */
function checkProjection(players, c) {
  const { o, bad, un, ex, auto, flagged, held } = c;
  for (const p of players) {
    const ours = p.ours,
      id = String(p.dk_id),
      steps = o.bump?.[id] ?? 0;
    if (has(o.proj, id) && !auto.proj.has(id) && !auto.pin.has(id)) {
      ex.add(
        "projection_math",
        flagged ? "typed by you on the board" : "stored before the auto flags existed (cannot be told from typed)",
        p.name,
      );
      continue;
    }
    if (has(o.proj, id) && held.has(p.team) && !p.stale_auto?.proj) {
      ex.add("projection_math", HELD_WHY, p.name);
      continue;
    } // the console's scenario maths, not minutes x the engine's rate: the resend keeps it current, checkResend says when it did not
    if (!ours) {
      un.add("projection_math", "the engine has no figures for him", p.name);
      continue;
    }
    if (ours.playing === false) {
      if (p.his === "in") {
        ex.add(
          "projection_math",
          "you put him In against our minutes engine, so his figure is yours or TwoGun's",
          p.name,
        );
        continue;
      }
      if (isNum(p.projection) && p.projection !== 0)
        bad.push(
          fail(
            "projection_math",
            p,
            p.projection,
            0,
            `${p.name} is not playing tonight but shows ${f2(p.projection)} DK points`,
          ),
        );
      continue;
    }
    if (!isNum(p.minutes)) {
      un.add("projection_math", "he has no minutes", p.name);
      continue;
    }
    if (!isNum(ours.rate)) {
      un.add("projection_math", "he has no DK/min rate", p.name);
      continue;
    }
    if (!isNum(p.projection)) {
      un.add("projection_math", "he shows no projection", p.name);
      continue;
    }
    const base = round2(p.minutes * ours.rate),
      expected = effectiveProjection(base, null, steps);
    if (Math.abs(p.projection - expected) > PROJ_TOL)
      bad.push(
        fail(
          "projection_math",
          p,
          p.projection,
          expected,
          `${p.name} shows ${f2(p.projection)} DK points, but ${f1(p.minutes)} minutes x ${ours.rate} DK/min${steps ? ` with his ${steps > 0 ? "+" : ""}${steps} bump` : ""} is ${f2(expected)}`,
        ),
      );
  }
}

/** Check 2. */
function checkCeiling(players, c) {
  const { bad, un, ex } = c;
  for (const p of players) {
    const ours = p.ours;
    if (!ours || ours.playing === false || !isNum(ours.minutes)) continue; // no minutes: check 1 counts him
    if (ours.marks?.minutes?.by === "you" && ours.marks.minutes.undo === true) {
      ex.add("minutes_ceiling", "minutes typed by you", p.name);
      continue;
    }
    if (ours.standing_min === true) {
      ex.add("minutes_ceiling", "a standing minutes override of yours is in use", p.name);
      continue;
    }
    if (!isNum(ours.ceiling)) {
      un.add("minutes_ceiling", "no minutes cap is on file for him (a view saved before caps were kept)", p.name);
      continue;
    }
    if (ours.minutes <= ours.ceiling + MIN_TOL) continue;
    if (isNum(ours.raised_ceiling)) {
      // his team's caps rose to 48 to reach 240 (the plan's note): judged against the raised cap, named (G62)
      if (ours.minutes > ours.raised_ceiling + MIN_TOL)
        bad.push(
          fail(
            "minutes_ceiling",
            p,
            ours.minutes,
            ours.raised_ceiling,
            `${p.name} has ${f1(ours.minutes)} minutes, above his raised cap of ${f1(ours.raised_ceiling)} (his team's caps rose to reach 240)`,
          ),
        );
      else
        ex.add(
          "minutes_ceiling",
          "his team's caps rose to 48 to reach 240 (said in the team's notes), so he is checked against the raised cap",
          `${p.name} (${p.team})`,
        );
      continue;
    }
    bad.push(
      fail(
        "minutes_ceiling",
        p,
        ours.minutes,
        ours.ceiling,
        `${p.name} has ${f1(ours.minutes)} minutes, above his cap of ${f1(ours.ceiling)} (${ours.tier ?? "no tier"})`,
      ),
    );
  }
}

/** The step that put a starter where he is before the second model's half: the move that took most off him, else his own normal, the first one. */
const stepOf = (moves) => {
  const down = (moves ?? [])
    .slice(1)
    .filter((m) => m.delta < 0 && m.step !== "blend")
    .sort((a, b) => a.delta - b.delta)[0];
  return (down ?? moves?.[0])?.words ?? "no step is on file for him";
};

/**
 * Check 8: a starter nothing holds (no return ramp, limit or number of Adam's) is not under a bench man of his own team at his spot, and a fill-in starter is not left short of how far he goes while a bench man at his spot
 * took open minutes. Judged by his own team's men alone, never by a set figure, and on every man's minutes before the second model's half: that half follows none of these rules, so a man it alone puts over or under
 * another is no fault. A man on a view saved before the spots were kept is not judged.
 */
function checkStarters(players, c) {
  const his = (o) => o.standing_min === true || o.marks?.minutes?.by === "you" || o.held === "own";
  const men = players.filter(
    (p) => p.ours && p.ours.playing !== false && isNum(p.ours.minutes) && p.ours.spot && !his(p.ours),
  );
  // a starter at his own high is no failure under a bench man: his number is his own games' and nobody else's
  const judged = (o) => o.tier === "starter" && !o.held && o.moves?.[0]?.own_high !== true;
  const before = (o) => o.minutes - offFit(o.moves).half,
    halfWords = (...list) => (list.some((o) => offFit(o.moves).half !== 0) ? " before the second model's half" : "");
  for (const p of men.filter((x) => judged(x.ours))) {
    const o = p.ours,
      had = before(o),
      // how far he goes by the main model: the second model's half may stand past it
      upper = blendMove(o.moves)?.reach ?? o.upper,
      bench = men.filter((x) => x.team === p.team && x.ours.tier !== "starter" && x.ours.spot === o.spot),
      over = bench.filter((x) => before(x.ours) > had + MIN_TOL).sort((a, b) => before(b.ours) - before(a.ours))[0],
      // what he gave back to a bench man by their games together is no room left open
      gave = (o.moves ?? []).filter((m) => m.step === "together").reduce((s, m) => s - m.delta, 0),
      took =
        o.fill_in && had + gave < upper - MIN_TOL
          ? bench.find((x) => (x.ours.moves ?? []).some((m) => m.step === "open" && m.delta > MIN_TOL))
          : null;
    if (over)
      c.bad.push(
        fail(
          "starter_under_bench",
          p,
          round2(had),
          round2(before(over.ours)),
          `${p.name} starts at ${o.spot} with ${f1(had)} minutes${halfWords(o, over.ours)}, under ${over.name}'s ${f1(before(over.ours))} off the bench there: ${stepOf(o.moves)}`,
        ),
      );
    else if (took)
      c.bad.push(
        fail(
          "starter_under_bench",
          p,
          round2(had),
          upper,
          `${p.name} starts at ${o.spot} with ${f1(had)} minutes${halfWords(o)} and room up to ${f1(upper)}, but ${took.name} took open minutes there off the bench: ${stepOf(o.moves)}`,
        ),
      );
  }
}

/** Check 3. A file with no `auto` key is from before the flags: its differing numbers cannot be told from Adam's, so they are counted. */
function checkStored(players, c) {
  const { o, bad, un, ex, auto, flagged, nameOf } = c,
    byId = new Map(players.map((p) => [String(p.dk_id), p])),
    gone = new Set();
  const sections = [
    ["proj", "projection", f2, PROJ_TOL, "DK points"],
    ["min", "minutes", f1, MIN_TOL, "minutes"],
  ];
  for (const [sec, noun, fmt, tol, unit] of sections) {
    for (const [id, stored] of Object.entries(o[sec] ?? {})) {
      if ((flagged && !auto[sec].has(id)) || auto.pin.has(id)) continue; // Adam's own number passes
      const p = byId.get(id);
      if (p?.stale_auto?.[sec]) {
        ex.add(
          "stored_override",
          p.stale_auto.no_figure
            ? `a send's ${noun} number is not used: the engine has no figure for him`
            : `a stored ${noun} number a send wrote no longer equals the engine's, so it is ignored and the engine's figure shows`,
          p.name,
        );
        continue;
      } // overrides.js staleSendOf, applied by the board
      if (p && c.held.has(p.team)) {
        ex.add("stored_override", HELD_WHY, p.name);
        continue;
      }
      if (!p) {
        if (!gone.has(id))
          un.add(
            "stored_override",
            "a stored projection or minutes number for a man no longer on the board",
            nameOf(id),
            1,
            99,
          );
        gone.add(id);
        continue;
      } // once a man, whichever numbers he holds
      if (sec === "min" && p.ours?.playing === false) {
        ex.add("stored_override", "stored minutes set aside while he is Out", p.name);
        continue;
      }
      const ours = p.ours?.[noun];
      if (p.proj_source !== "ours" || !isNum(ours)) {
        un.add("stored_override", `the engine has no ${noun} for him to compare with`, p.name);
        continue;
      }
      if (Math.abs(stored - ours) <= tol) continue;
      if (!flagged) {
        un.add(
          "stored_override",
          "the overrides file has no auto flags (written before they existed), so a stored number that differs from the engine's cannot be told from Adam's",
          p.name,
        );
        continue;
      }
      bad.push(
        fail(
          "stored_override",
          p,
          stored,
          ours,
          `${p.name}'s stored ${noun} is ${fmt(stored)} ${unit}, a number a send wrote, but the engine computes ${fmt(ours)} now`,
        ),
      );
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
 * m: the Console's team figures for the team, { without (the "Without your marks" total), rose (the minutes that run's own men stand off the fit to 240, the starters at their highs and the second model's half,
 * part of its total by the model's own rule: his marks can put other men in the five on show, whose rise says nothing of it) } or { problem }, or null when no source of them is wired. Pure.
 * Returns { kind: "fail" } (the team is off even without his marks, or no source is wired: as before), { kind: "unknown", why } (G62: said as unchecked) or { kind: "exempt", add, without, line }.
 */
export function teamMarksVerdict(team, sum, m) {
  if (m == null) return { kind: "fail" };
  if (!isNum(m.without))
    return {
      kind: "unknown",
      why: `${team}'s total is ${f1(sum)} minutes, not ${TEAM_MINUTES}, and what his marks add could not be worked out (${m.problem ?? "the Console's figure for the team is missing"})`,
    };
  if (Math.abs(m.without - (m.rose ?? 0) - TEAM_MINUTES) > TEAM_TOL) return { kind: "fail" };
  const add = sum - m.without;
  return {
    kind: "exempt",
    add,
    without: m.without,
    line: `${team}: your marks add ${add >= 0 ? "+" : "-"}${f1(Math.abs(add))} minutes (${f1(sum)} shown; ${f1(m.without)} without them)`,
  };
}

/** Puts on a team what a man of it stands off the fit to 240 by his own steps (minutes-blend.js offFit). */
function addOff(t, p) {
  const { rose, half } = offFit(p.ours?.moves);
  t.rose += rose;
  t.half += half;
}

/** What a team's men should add to beside the 240, in words: what its starters stand over it and the second model's half; "" with neither. */
function expectedWords({ rose, half }) {
  const by = f1(Math.abs(half));
  return `${rose > 0 ? ` and the ${f1(rose)} its starters stand over it` : ""}${by === "0.0" ? "" : half > 0 ? `, plus the ${by} the second model's half adds` : `, less the ${by} the second model's half takes off`}`;
}

/** Check 5: each team's playing minutes, as shown, add to 240 and what its men stand off it (addOff), within TEAM_TOL; a team off only by his own marks is left out, named (c.marksOf: team -> { without } | { problem }, asked only for a team off 240). */
function checkTeams(players, slate, c) {
  const teams = new Map();
  for (const p of players) {
    const t = teams.get(p.team) ?? { sum: 0, rose: 0, half: 0, missing: [] },
      plays = playsOf(p, slate);
    if (plays === null || (plays && !isNum(p.minutes))) t.missing.push(p.name);
    else if (plays) {
      t.sum += p.minutes;
      if (slate.proj_source === "ours") addOff(t, p);
    } else if (isNum(p.ours?.late_scratch?.minutes)) {
      // scratched after his team's start: nobody takes his minutes, so the team is checked with them in
      t.sum += p.ours.late_scratch.minutes;
      addOff(t, p);
      c.ex.add(
        "team_240",
        "a man scratched after his team's start, whose minutes nobody takes, is counted as he stood",
        `${p.name} (${p.team})`,
      );
    }
    teams.set(p.team, t);
  }
  for (const [team, t] of teams) {
    if (t.missing.length) {
      c.un.add(
        "team_240",
        `${team}'s total cannot be added: ${t.missing.length} playing ${t.missing.length === 1 ? "man has" : "men have"} no minutes`,
        team,
      );
      continue;
    }
    const expected = TEAM_MINUTES + t.rose + t.half,
      steps = expectedWords(t);
    if (Math.abs(t.sum - expected) <= TEAM_TOL) continue;
    const v = teamMarksVerdict(team, t.sum, c.marksOf ? c.marksOf(team) : null);
    if (v.kind === "exempt") {
      c.ex.add("team_240", v.line);
      continue;
    } // the line names the team: "1 left out of team 240: CHI: your marks add +7.6 minutes (...)"
    if (v.kind === "unknown") {
      c.un.add("team_240", v.why);
      continue;
    }
    c.bad.push({
      check: "team_240",
      dk_id: null,
      name: null,
      team,
      shown: round2(t.sum),
      expected: round2(expected),
      why: `${team}'s playing men add to ${f1(t.sum)} minutes, not ${f1(expected).replace(/\.0$/, "")}${steps ? ` (${TEAM_MINUTES}${steps})` : ""} (allowed: within ${TEAM_TOL})`,
    });
  }
}

/**
 * Check 6, on a slate with games: every team's DK/min carries tonight's opponent. A team none of whose men has an opponent factor other than 1, or whose pace says tonight's game is not known, is a
 * failure; one line names every such team, since a lost game list takes them all at once. On 12-16 the engine lost every game of a slate built from Adam's salary file and nothing said so. A team whose
 * men have rates but no factors on file (a view saved before they were kept) is counted as not checked, and so is a season's opening night, with no box score before it to give any factor.
 */
function checkOpponent(players, games, c) {
  if (!Array.isArray(games) || !games.length) return;
  const teams = new Map();
  for (const p of players) {
    if (!isNum(p.ours?.rate)) continue;
    const t = teams.get(p.team) ?? { judged: 0, applied: false, unknown: false },
      f = Object.values(p.our_rate?.opp_factors ?? {}).filter(isNum),
      pace = p.our_rate?.effects?.pace?.why ?? "";
    if (/no box score before tonight/.test(pace))
      return c.un.add(
        "opponent_factors",
        "not checked, no games yet: the season has no box score before tonight to give an opponent factor",
        null,
        players.length,
      ); // our-rate-pace.js paceFactor's words
    if (f.length) t.judged++;
    if (f.some((v) => v !== 1)) t.applied = true;
    if (/game is not known/.test(pace)) t.unknown = true;
    teams.set(p.team, t);
  }
  const off = [...teams]
    .filter(([, t]) => t.judged && (!t.applied || t.unknown))
    .map(([team]) => team)
    .sort();
  for (const [team, t] of teams)
    if (!t.judged)
      c.un.add(
        "opponent_factors",
        "no opponent factor is on file for a team's men (a view saved before they were kept)",
        team,
      );
  if (!off.length) return;
  const why = off.some((t) => teams.get(t).unknown)
    ? "tonight's game is not known to the minutes engine"
    : "every opponent factor is 1";
  c.bad.push({
    check: "opponent_factors",
    dk_id: null,
    name: null,
    team: off.join(", "),
    shown: 1,
    expected: null,
    why: `${off.length} of ${teams.size} teams have no opponent in their men's DK/min (${why}): ${off.join(", ")}`,
  });
}

const HELD_WHY =
  "a held team's send number comes from the console's scenario maths and is kept current by the server's resend, not compared with the engine";

/** Check 3b: held teams' send numbers are only as current as the last resend. Names, by team, what was not refreshed and why (G62); `resend`: { record, problem, held, currentPull } from board-check-route.js. */
function checkResend(players, c, resend) {
  const { un, ex, auto } = c;
  if (resend?.locked === true) return; // every game has tipped: nothing is re-sent; the last record is final and "locked" is not an unchecked state
  const held = Array.isArray(resend?.open) ? new Set([...c.held].filter((t) => resend.open.includes(t))) : c.held; // Adam 11-18: after lock only the teams still to tip are re-sent and judged
  if (resend?.problem && !held.size) {
    un.add("stored_override", `held teams, if any, cannot be told: ${resend.problem}`);
    return;
  }
  const last = resend?.record;
  // R4 (11-17; review round 2): what the last pass, sent or blocked, said about held teams (G62). His own choices (a pin, a flip, TwoGun's minutes, his figure over a Console pin) are left-out
  // lines; a disagreement between the Console and the engine or his own call, and a number not refreshed, are unchecked lines, so the self-check is not green while they stand.
  if (last && !last.problem && !(last.status === "blocked" && last.why === "the slate is locked")) {
    for (const s of last.stored ?? [])
      if (held.has(s.team))
        (s.kind === "choice" ? ex : un).add(
          "stored_override",
          s.blank
            ? `${s.team}'s numbers are left as they were, because ${s.why}`
            : `${s.team} shows the Console's numbers, not the engine's, because ${s.why}`,
          s.team,
        );
    if (last.base_note) ex.add("stored_override", `at the last resend ${last.base_note}`); // review round 4: what the resend compared with, when it was not plainly the engine's board
    for (const m of (last.missing ?? []).filter((x) => held.has(x.team))) {
      if (m.kind === "blank") continue; // the team's own stored line says it
      if (m.kind === "his") ex.add("stored_override", m.why, `${m.name} (${m.team})`);
      else if (m.kind === "disagree") un.add("stored_override", m.why, `${m.name} (${m.team})`);
      else
        un.add(
          "stored_override",
          `a held man the last resend could not refresh keeps his earlier number: ${m.why}`,
          `${m.name} (${m.team})`,
        );
    }
  }
  const withNumbers = (teams) =>
    players.filter((p) => teams.includes(p.team) && (auto.proj.has(String(p.dk_id)) || auto.min.has(String(p.dk_id))))
      .length;
  const teams = [...held].sort().filter((t) => withNumbers([t]) > 0);
  if (!teams.length) return;
  const n = withNumbers(teams),
    rec = resend?.record ?? null;
  if (resend?.problem || rec?.problem)
    un.add(
      "stored_override",
      `held teams' numbers cannot be called current: ${resend?.problem ?? rec.problem}`,
      teams.join(","),
      n,
    );
  else if (!rec)
    un.add(
      "stored_override",
      "held teams' numbers cannot be called current: no resend of them is recorded for this slate",
      teams.join(","),
      n,
    );
  else if (rec.status === "blocked" && rec.why === "the slate is locked") return;
  else if (rec.status === "blocked")
    un.add(
      "stored_override",
      `held teams' numbers were not refreshed by the last pull: ${rec.why}`,
      teams.join(","),
      n,
    );
  else {
    if (resend.currentPull && rec.pull !== resend.currentPull)
      un.add(
        "stored_override",
        `held teams' numbers were last re-sent against pull ${rec.pull ?? "unknown"}, but the board is on pull ${resend.currentPull}`,
        teams.join(","),
        n,
      );
    if (rec.usage_state && rec.usage_state !== "ready")
      un.add(
        "stored_override",
        `the usage table was ${rec.usage_state} at the last resend${rec.usage_message ? ` (${rec.usage_message})` : ""}, so scenario numbers that need it were not refreshed`,
        teams.join(","),
        n,
      );
  }
}

/** Check 7. names: names-check-read.js namesCheckFor's answer. A source that was not read is named as unchecked; a man only one source knows, who is not on the slate, is counted as left out. */
const NAME_FAULT = {
  two: "may be mixed up with another man",
  unmatched: "cannot be matched",
  row: "may have another man's figures",
};
function checkPlayerNames(names, c) {
  if (names.problem) c.un.add("player_names", names.problem);
  for (const p of names.problems ?? []) c.un.add("player_names", `a source's names were not checked: ${p}`);
  for (const f of names.faults ?? [])
    c.bad.push({
      check: "player_names",
      dk_id: null,
      name: f.name,
      team: f.team ?? "no team given",
      shown: null,
      expected: null,
      why: `${NAME_FAULT[f.kind]} in ${f.source}: ${f.why}`,
    });
  for (const a of names.alone ?? [])
    c.ex.add("player_names", "a man only one source knows, who is not on the slate", a);
}

/** One plain line per failure or conflict, for the board's foot. */
// Adam 12-02 (through the lead): one short plain line per man, his name once ("AJ Green (MIL): 9.3 min, under his bench spot's 11.4"), so a why that opens with his name drops it here
export const failureLine = (f) =>
  f.name
    ? `${f.name} (${f.team}): ${String(f.why).startsWith(`${f.name} `) ? String(f.why).slice(f.name.length + 1) : f.why}`
    : f.why;
const names = (u) => (u.names.length ? ` (${u.names.join(", ")}${u.count > u.names.length ? ", and more" : ""})` : "");
/** One plain line per kind of man the check could not evaluate, with the count and the names. */
export const uncheckedLine = (u) => `${u.count} not checked (${u.check.replace(/_/g, " ")}): ${u.why}${names(u)}`;
/** One plain line per kind of exemption, with the count and the names. */
export const exemptLine = (u) => `${u.count} left out of ${u.check.replace(/_/g, " ")}: ${u.why}${names(u)}`;

/**
 * Runs the checks. slate: what /api/slate returns; overrides: that slate's overrides record (readOverrides shape); lineups: readNewsLineups' answer or null; nowMs: the clock.
 * Returns { slate, checked_at, men, checks, failures, conflicts, unchecked, exempt, *_lines, ok }. ok: nothing failed, conflicted or was left unchecked. A missing input is counted, never a throw.
 */
export function checkBoard({
  slate,
  overrides = null,
  overridesProblem = null,
  lineups = null,
  resend = null,
  depth = null,
  marksOf = null,
  aliases = null,
  names = null,
  nowMs = Date.now(),
}) {
  // aliases: aliasCheck's answer (server/lib/aliases.js); names: namesCheckFor's (names-check-read.js)
  const players = Array.isArray(slate?.players) ? slate.players : [],
    un = makeGroups(),
    ex = makeGroups(),
    bad = [],
    conflicts = [];
  const o = { proj: {}, min: {}, ...(overrides ?? {}), bump: marksOrNone(overrides, "GPP").bump }; // the board's shared rows carry GPP's thumbs (none while they cannot be read: effective-players.js mergedFor), so the check uses the same
  const known = new Map(players.map((p) => [String(p.dk_id), p.name]));
  const c = {
    o,
    bad,
    un,
    ex,
    flagged: o.auto !== undefined,
    auto: { proj: new Set(o.auto?.proj ?? []), min: new Set(o.auto?.min ?? []), pin: new Set(o.auto?.pin ?? []) },
    held: new Set(resend?.held ?? []),
    marksOf,
    nameOf: (id) => known.get(String(id)) ?? `id ${id} (no longer on the board)`,
  };
  if (!overrides) un.add("stored_override", overridesProblem ?? "the slate's overrides were not given to the check");
  if (!players.length) un.add("projection_math", "the slate has no players");
  else if (slate.proj_source !== "ours") {
    un.add(
      "projection_math",
      `the board shows ${slate.proj_source === "twogun" ? "TwoGun's" : "no known"} projections, so there is no engine rate to check them against`,
      null,
      players.length,
    );
    un.add(
      "minutes_ceiling",
      "the board shows TwoGun's minutes, so there is no engine ceiling to check them against",
      null,
      players.length,
    );
  } else {
    checkProjection(players, c);
    checkCeiling(players, c);
    checkStarters(players, c);
    checkOpponent(players, slate.games, c);
  }
  checkStored(players, c);
  if (resend) checkResend(players, c, resend);
  bad.push(...checkHiddenByLowerSource({ slate, players, lineups, nowMs }, un, conflicts));
  checkTeams(players, slate ?? {}, c);
  if (names) checkPlayerNames(names, c);
  if (depth?.problem) un.add("depth_chart_age", `the depth charts' ages could not be read: ${depth.problem}`);
  for (const u of depth?.unreadable ?? [])
    un.add("depth_chart_age", `a depth chart could not be read, so its age is unknown: ${u.why}`, u.team);
  for (const a of depth?.ages ?? []) if (a.stale) un.add("depth_chart_age", a.line, a.team); // a chart older than 3 days: its injured list may be stale (depth-refresh.js); the refresh keeps tonight's teams current
  // the player alias book (server/lib/aliases.js, 12-08; G62): a file problem, a spelling two men claim, the pull's learn step that failed, a man left in question (a match not stored, a tie)
  if (aliases?.problem) un.add("player_aliases", aliases.problem);
  for (const w of aliases?.conflicts ?? []) un.add("player_aliases", `a stored spelling joins nobody: ${w}`);
  if (aliases?.learn?.problem)
    un.add(
      "player_aliases",
      `the pull's alias step (${aliases.learn.slate ?? "a slate"}, ${aliases.learn.at ?? "time unknown"}) did not run: ${aliases.learn.problem}`,
    );
  for (const o of aliases?.open ?? [])
    un.add("player_aliases", `still in question: ${o.why ?? "a tie"}`, o.name ?? null);
  const unchecked = un.list(),
    exempt = ex.list();
  return {
    slate: slate?.slate ?? null,
    checked_at: new Date(nowMs).toISOString(),
    men: players.length,
    checks: CHECKS,
    failures: bad,
    conflicts,
    unchecked,
    exempt,
    failure_lines: bad.map(failureLine),
    conflict_lines: conflicts.map(failureLine),
    unchecked_lines: unchecked.map(uncheckedLine),
    exempt_lines: exempt.map(exemptLine),
    depth_lines: depth?.lines ?? [],
    depth_problem_lines: depth?.problem_lines ?? [],
    ok: !bad.length && !unchecked.length && !conflicts.length,
  };
}
