// The minutes page's data (Adam's yes 12-26: the page follows the app by itself). It runs the board's own minutes calculation on the Console's inputs (console-tier.js tierScenario, as
// server/minutes/one-plan.js scenarioOf does) and words each man's moves as the either/or questions the code asked, with what each added. Nothing here works out a minute of its own: the steps are
// the plan's moves and their running sum. Pure, no file or environment reads (the page loads this file); tests/minutes_why.test.mjs.
import { tierScenario } from "./console-tier.js?v=6169bfb8fdba";
import { teamFor } from "./console-engine.js?v=6169bfb8fdba";
import { boardNews } from "./role-marks.js?v=6169bfb8fdba";
import { ROLE_DECAY } from "./role-mean.js?v=6169bfb8fdba";
import { isNum } from "./is-num.js?v=6169bfb8fdba";

const SHOWN_GAMES = 22;
/** A change this small is the rounding of the sums. */
const MOVED = 0.05;

const sum = (xs) => xs.reduce((s, v) => s + v, 0);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const sentence = (s) => (s ? `${cap(s).replace(/[.\s]+$/, "")}.` : "");

/** The words inside "base 31.0 min (...)", or the move's words as they are. */
const baseWords = (words) => /^base -?[\d.]+ min \((.*)\)$/s.exec(words ?? "")?.[1] ?? words ?? "";

/** Which figure his base is: the question, its answers and the one taken. F: predictor-core.js's figure (ownFigures' with seat). Pure. */
function baseQuestion(F) {
  if (F.high)
    return {
      q: "What does he typically reach in his own games?",
      o: ["The high end of his starts", "The high end of his bigger bench nights"],
      on: F.high.big ? 1 : 0,
    };
  if (F.seat === "five") {
    const on = F.spot ? 1 : F.fillIn ? 2 : F.of === "s" || F.of === "all" ? 0 : F.of === "team" ? 1 : 3;
    return {
      q: "Where does his starter figure come from?",
      o: ["His own starts", "What starters at his spot play", "His bench games, no start yet", "No games yet"],
      on,
    };
  }
  const on = F.demoted ? 3 : F.of === "dressed" ? 1 : F.of === "b" ? 0 : F.of === "n" || !F.of ? 4 : 2;
  return {
    q: "What does he play off the bench?",
    o: ["His bench games", "His last games dressed", "All his games", "A starter just sent to the bench", "No games"],
    on,
  };
}

/** One move of the plan as a step's words. */
const moveWords = (moves, step) => moves.filter((m) => m.step === step).map((m) => sentence(m.words));
const moveSum = (moves, step) => sum(moves.filter((m) => m.step === step).map((m) => m.delta));
const has = (moves, step) => moves.some((m) => m.step === step);

/**
 * One man's steps: [{ q, o (the answers), on (the one taken), why, delta (minutes it added, null for a question that moves none), to (his minutes after it) }]. e: the plan's entry (moves, figure, blend);
 * calc: the minutes after his typed number or override; live: the board's figure; typed: "typed" | "override" | null; team: { outs (men whose minutes are open) }. The deltas add to `live`. Pure.
 */
export function stepsOf(e, { calc, live, typed = null, outs = 0 } = {}) {
  const moves = e?.moves ?? [],
    F = e?.figure ?? null,
    steps = [];
  if (!moves.length) return steps;
  let at = null;
  const add = (q, o, on, why, delta) => {
    at = delta === null ? at : (at ?? 0) + delta;
    steps.push({ q, o, on, why, delta, to: at });
  };
  const seat = F?.seat ?? null,
    starts = seat === "five",
    playing = !has(moves, "seat");
  if (seat) add("Is he starting tonight?", ["Starter", "Bench"], starts ? 0 : 1, "", null);
  const base = moves[0];
  if (base.step === "normal") {
    const Q = F ? baseQuestion(F) : { q: "What is his normal?", o: ["His depth chart's usual"], on: 0 };
    add(Q.q, Q.o, Q.on, sentence(baseWords(base.words)), base.delta);
    steps.at(-1).delta = null;
  }
  // a starter at his own high: the Out men's minutes reach him as part of what the team needs from him, never as a step of their own
  if (F?.high)
    add(
      "Does the team need more from him than that?",
      ["No", "Yes, so he goes part of the way there"],
      has(moves, "starter_high") ? 1 : 0,
      moveWords(moves, "starter_high").join(" "),
      moveSum(moves, "starter_high"),
    );
  if (seat && !starts)
    add(
      "Is he in tonight's rotation?",
      ["Yes", "No, he gets 0"],
      playing ? 0 : 1,
      sentence(playing ? F.words : (moves.find((m) => m.step === "seat")?.words ?? F.words)),
      moveSum(moves, "seat"),
    );
  if (has(moves, "own"))
    add("Did you set his usual minutes?", ["No", "Yes"], 1, moveWords(moves, "own").join(" "), moveSum(moves, "own"));
  if (playing) {
    if (!F?.high && (outs || has(moves, "need")))
      add(
        "Do the minutes of the men out reach him?",
        ["No", "Yes"],
        has(moves, "need") ? 1 : 0,
        moveWords(moves, "need").join(" "),
        moveSum(moves, "need"),
      );
    add(
      "Is he working back from an injury?",
      ["No", "Yes, ease him in"],
      has(moves, "hold") ? 1 : 0,
      moveWords(moves, "hold").join(" "),
      moveSum(moves, "hold"),
    );
    add(
      "Is there a limit on him?",
      ["No", "Yes"],
      has(moves, "limit") ? 1 : 0,
      moveWords(moves, "limit").join(" "),
      moveSum(moves, "limit"),
    );
    const fit = moveSum(moves, "open") + moveSum(moves, "too_many");
    add(
      "Do the team's minutes add up?",
      ["Cut him", "Leave him alone", "Add to him"],
      fit < -MOVED ? 0 : fit > MOVED ? 2 : 1,
      [...moveWords(moves, "open"), ...moveWords(moves, "too_many")].join(" "),
      fit,
    );
    if (has(moves, "together"))
      add(
        "Does he share minutes with a teammate?",
        ["No", "Yes"],
        1,
        moveWords(moves, "together").join(" "),
        moveSum(moves, "together"),
      );
  }
  // asked of a man outside the rotation too: open minutes can reach him, and those are blended as anyone's
  if (has(moves, "blend"))
    add(
      "Does the second model have a figure for him?",
      ["Yes, so half and half", "No, ours stands"],
      isNum(e.blend?.second) ? 0 : 1,
      moveWords(moves, "blend").join(" "),
      moveSum(moves, "blend"),
    );
  // and a drag can give him minutes
  if (has(moves, "drag"))
    add(
      "Did you rank him against a teammate on the depth chart?",
      ["No", "Yes"],
      1,
      moveWords(moves, "drag").join(" "),
      moveSum(moves, "drag"),
    );
  const auto = at ?? 0;
  if (typed && isNum(calc) && Math.abs(calc - auto) > MOVED)
    add(
      "Did you set his minutes?",
      ["No", "Yes"],
      1,
      typed === "typed" ? "Your typed number. Nobody else moves for it." : "Your standing minutes override.",
      calc - at,
    );
  if (isNum(live) && isNum(at) && Math.abs(live - at) > MOVED)
    add(
      "Does the board show another figure?",
      ["No", "Yes"],
      1,
      "The board holds this figure: a game already tipped keeps the minutes it had then, and a change not yet sent to the board is not on it.",
      live - at,
    );
  return steps;
}

/**
 * The games behind one man's number: [{ date, opp, team, min, started, margin, weight (share of his base, 0 when not counted), why (left out, or "") }], the latest SHOWN_GAMES. rows: why-route.js's
 * [[date, opp, team, min, started, margin, sat, outS, outB, outAll, outD]]; F: his figure; code: his team. Pure.
 */
export function gamesOf(rows, F, code) {
  const all = (rows ?? []).map(([date, opp, team, min, started, margin, sat, outS, outB, outAll, outD]) => ({
    date,
    opp,
    team,
    min,
    started: started === 1,
    margin,
    sat: sat === 1,
    out: { s: outS, b: outB, all: outAll, d: outD },
    weight: 0,
    why: "",
  }));
  const counted = (list, w) => {
    const total = sum(list.map((g, i) => w(g, i, list)));
    if (total > 0) list.forEach((g, i) => (g.weight = w(g, i, list) / total));
  };
  const leftOut = (list, kind) => {
    for (const g of list) if (g.out[kind]) g.why = g.out[kind];
    return list.filter((g) => !g.out[kind]);
  };
  const played = all.filter((g) => !g.sat),
    here = (g) => g.team === code;
  if (F?.high) {
    // a starter's own high (role-mean.js starterHigh): his starts, or with few of them his bench nights over his bench average when those come higher, each counting the same
    const bench = F.high.big > 0,
      list = leftOut(
        played.filter((g) => g.started !== bench),
        bench ? "b" : "s",
      );
    counted(
      list.filter((g) => !bench || F.high.over === null || g.min > F.high.over),
      () => 1,
    );
  } else if (F?.of === "s") {
    const list = leftOut(
      played.filter((g) => g.started),
      "s",
    );
    // a recent-led figure weighs each start by the games he has played since it (role-mean.js ROLE_DECAY)
    counted(list, (g) => (F.lead ? ROLE_DECAY ** played.filter((x) => x.date > g.date).length : 1));
  } else if (F?.of === "b") {
    const list = leftOut(
      played.filter((g) => !g.started && here(g)),
      "b",
    );
    counted(list, (g, i, l) => (F.recent ? ROLE_DECAY ** (l.length - 1 - i) : 1));
  } else if (F?.of === "all") {
    counted(leftOut(played, "all"), () => 1);
  } else if (F?.of === "dressed") {
    const list = leftOut(all.filter(here), "d"),
      last = (n) => list.slice(-n),
      mean = (l) => sum(l.map((g) => g.min)) / l.length,
      // the figure is his last 5 games dressed, a rise read from his last 10 (role-mean.js dressedFigure)
      use = list.length && Math.abs(mean(last(5)) - F.v) < 0.01 ? last(5) : last(10);
    counted(use, () => 1);
  }
  return all.slice(-SHOWN_GAMES).map(({ out: _out, ...g }) => g);
}

/**
 * The team's line at the top of the page: { shown (the total of the figures on show), starters (the five's part of it), words }. The team is never cut to a total: the starters stand at their own high and only the
 * bench gives (predictor-core.js startersOwn), so the line says what each came to. What the bench gave is what its men claimed less what the plan left them, his own typed numbers no part of it. With the second model's
 * half in the figures (m.second: he has one) both are true of the main model alone (m.main), and are said so. men: teamOf's. Pure.
 */
export function teamFacts(men) {
  const of = (list, k) => sum(list.map((m) => m[k] ?? 0)),
    five = men.filter((m) => m.starts),
    bench = men.filter((m) => !m.starts),
    shown = of(men, "live"),
    starters = of(five, "live"),
    halves = men.some((m) => m.second),
    gave = of(bench, "claim") - of(bench, halves ? "main" : "auto"),
    // a team worked without its men's games has no highs to stand at
    own = five.some((m) => m.figure?.high),
    first = five.some((m) => m.figure?.fillIn && !m.figure.high),
    five0 = (halves ? of(five, "main") : starters).toFixed(1),
    stand = own
      ? `he starters stand at their own upside, ${five0} together${first ? ", a man on his first start at what the team needs from him" : ""}.`
      : `he starters have ${five0} together.`;
  return {
    shown,
    starters,
    words: [
      `The team shows ${shown.toFixed(1)} minutes tonight${halves ? ", half our main model and half the second" : ""}.`,
      ...(halves
        ? [`The starters have ${starters.toFixed(1)} together.`, `In our main model alone t${stand}`]
        : [`T${stand}`]),
      gave > MOVED
        ? `The bench gave ${gave.toFixed(1)}${halves ? " there" : ""}.`
        : gave < -MOVED
          ? `The bench took on ${(-gave).toFixed(1)} more${halves ? " there" : ""}.`
          : `The bench keeps its own minutes${halves ? " there" : ""}.`,
    ].join(" "),
  };
}

/** One team's run of the board's calculation: console-tier.js tierScenario on the Console's inputs for tonight's scenario (one-plan.js scenarioOf's own arguments). */
function runTeam(input, players) {
  const T = input.tier,
    nw = boardNews(players, input.code),
    tm = teamFor(
      { ...input, tonight: T.engine_outs },
      { news: Object.keys(nw.news).length ? nw.news : null, source: "ours" },
    );
  return tierScenario(tm, new Set(T.engine_outs), nw.flips, {}, false, null, { full: true });
}

/** One team as the page shows it, or { code, why } when the calculation cannot run for it. */
function teamOf(input, players, game) {
  const code = input.code;
  if (!input.tier || input.tier.missing) return { code, why: input.tier?.missing ?? "no minutes inputs" };
  const res = runTeam(input, players),
    plan = res.plan,
    T = input.tier,
    mine = players.filter((p) => p.team === code),
    board = new Map(mine.map((p) => [String(p.dk_id), p])),
    pred = new Map((T.predictor?.men ?? []).map((m) => [String(m.key), m.id])),
    split = plan.split ?? [],
    open = new Map(split.filter((o) => o.total >= MOVED).map((o) => [o.out, o.total])),
    outNames = [...new Set([...T.engine_outs.map((id) => T.men[id]?.name), ...split.map((o) => o.out)])].filter(
      Boolean,
    ),
    outs = outNames.map((n) => ({ n, u: open.get(n) ?? 0, open: open.has(n) })).sort((a, b) => b.u - a.u);
  const gone = new Set(T.engine_outs),
    men = res.men
      .filter((m) => !gone.has(m.id))
      .map((m) => {
        const e = plan.byId.get(m.id),
          p = board.get(m.id),
          got = res.minutes[m.id],
          calc = got?.min ?? null,
          live = isNum(p?.minutes) ? p.minutes : calc,
          typed = got?.basis === "typed" ? "typed" : got?.label?.kind === "ov_minutes" ? "override" : null;
        return {
          id: m.id,
          bbr: pred.get(m.id) ?? null,
          n: m.name,
          pos: (p?.positions ?? m.positions ?? []).join("/"),
          sal: p?.salary ?? null,
          starts: res.five.includes(m.id),
          live,
          claim: e?.computed ?? null,
          auto: e?.auto ?? null,
          main: e?.main_minutes ?? null,
          second: isNum(e?.blend?.second),
          rotation: e?.figure?.seat === "five" || e?.figure?.seat === "rotation",
          figure: e?.figure ?? null,
          flag: e?.flag?.text ?? "",
          steps: stepsOf(e, { calc, live, typed, outs: outs.filter((o) => o.open).length }),
          missing: isNum(live) ? "" : (e?.why ?? "no minutes of ours"),
        };
      })
      .sort((a, b) => Number(b.starts) - Number(a.starts) || (b.live ?? -1) - (a.live ?? -1) || a.n.localeCompare(b.n));
  const rotation = men.filter((m) => m.rotation);
  return {
    code,
    opp: input.opp,
    game: game?.game ?? `${input.home ? input.opp : code}@${input.home ? code : input.opp}`,
    tip: game?.tip ?? null,
    counted: rotation.length,
    facts: teamFacts(men).words,
    outs,
    men,
    notes: res.notes,
  };
}

/**
 * The page's data: { teams: [teamOf's], skipped: [{ code, why }] }, teams in the slate's game order. slate: GET /api/slate/<slate>'s answer; inputs: GET .../console's `inputs` (its teams). Pure.
 */
export function whyData({ slate, inputs }) {
  const players = slate?.players ?? [],
    games = slate?.games ?? [],
    teams = [],
    skipped = [];
  for (const [code, input] of Object.entries(inputs?.teams ?? {})) {
    const game = games.find((g) => g.away === code || g.home === code);
    let t;
    try {
      t = teamOf(input, players, game);
    } catch (e) {
      t = { code, why: e.message };
    }
    if (t.why) skipped.push(t);
    else teams.push(t);
  }
  teams.sort(
    (a, b) => String(a.tip ?? "").localeCompare(String(b.tip ?? "")) || a.game.localeCompare(b.game) || a.code > b.code,
  );
  return { teams, skipped };
}
