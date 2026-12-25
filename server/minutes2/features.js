// The separate minutes model's inputs (Adam's yes to question M-98, 4:36 PM 12-23: starters by simple rules, bench minutes learned, a position-need layer on top; kept apart from the live engine).
// Everything is counted from the stored box scores (data/boxes/<season>/) and the official injury report of each day (data/boxes/reports/<date>.json), and a feature for a night reads only
// games before that night, so training and prediction are time-honest by construction. Per box, each man on a team's side is one of:
//   played  seconds above 0 (started or off the bench)
//   dnp     a Did Not Play line (dressed and sat): the coach's choice, a 0 that counts against his rotation share and that the bench model learns from
//   out     on the Inactive list, a Not With Team or Did Not Dress line, or a Did Not Play line while the day's report had him at any status but Available (rule R42: a hurt man's DNP is
//           not the coach's). An out game is not one of his games at all.
// Minutes only, never DK points. No age and no back-to-back input (Adam dropped it).
import fs from "../../site/shim/fs.js?v=61835d2062a0";
import path from "../../site/shim/path.js?v=61835d2062a0";
import { nameKey } from "../lib/names.js?v=61835d2062a0";
import { injuredStatus } from "../../site/shim/absence.js?v=61835d2062a0";

export const LINE = ["PG", "SG", "SF", "PF", "C"];
export const RECENT = 10; // a man's recent form: his last this-many games he was available for
export const STARTS_KEPT = 15; // the starts a starter's own figure weighs, newest first
export const START_HALF = 5; // a start this many starts back weighs half the newest
export const START_PRIOR = 0.5; // the team's figure at his spot counts as this much of one start, so a few starts of his own already decide his figure
export const SPOT_GAMES = 15; // the team's recent games read for its starters' minutes at a spot
export const ROTATION = 15; // an out man averaging this or more is a rotation man out
export const TEAM_MINUTES = 240;

export const FEATURES = Object.freeze([
  "avg10", // his minutes per available game, last 10 (a coach's DNP counts 0)
  "bench10", // the same over just the ones he came off the bench (his avg10 when he never did)
  "play_share", // share of the last 10 he played at all
  "play10_share", // share of the last 10 he played 10 or more
  "trend", // last 3 minus the 7 before them (0 with fewer than 4)
  "since_dnp", // available games since his last coach's DNP (capped at 15)
  "season", // his minutes per available game this season
  "games", // available games this season (capped at 30)
  "start_share", // share of the last 10 he started
  "last", // his minutes in his last available game
  "out_streak", // games he has missed in a row just before tonight (a man back from injury)
  "left", // the team's 240 less its starters' figures tonight
  "out_min", // the recent minutes of the team's men out tonight
  "out_rot", // how many rotation men are out tonight
  "supply", // the recent minutes of the team's available bench men tonight
  "naive", // his share of what is left: left x avg10 / supply
]);

/** Positions as indexes on the line PG..C; G and F and UTIL carry no spot of their own. */
export const spotsOf = (positions) =>
  Array.isArray(positions) ? [...new Set(positions.map((p) => LINE.indexOf(p)).filter((i) => i >= 0))] : [];

/** How near two men's spots are: 1 sharing one, 0.5 one apart on the line, else 0; 0 when either has none. */
export function affinity(a, b) {
  if (!a.length || !b.length) return 0;
  let d = Infinity;
  for (const i of a) for (const j of b) d = Math.min(d, Math.abs(i - j));
  return d === 0 ? 1 : d === 1 ? 0.5 : 0;
}

const mean = (xs) => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : 0);

/** The status of one box line: see the header. reportOut: true when the day's report had him at a status other than Available. */
export function lineStatus(p, reportOut) {
  if (p.did_not_play !== true && Number(p.seconds) > 0) return "played";
  if (p.dnp_text === "Not With Team" || p.dnp_text === "Did Not Dress" || reportOut) return "out";
  return "dnp";
}

/**
 * The status of one box line from a past season saved from NBA.com (data/boxes-history/<season>/), which has no day reports: there the line's own reason says why he sat. Only a Coach's Decision
 * Did Not Play, or one with no reason given, is the coach's choice ("dnp"); every other reason (an injury or illness, Did Not Dress for any reason, Not With Team, a suspension, rest, personal, a
 * pending trade) is "out", as a Did Not Dress or Not With Team line is in readSeason. Pure.
 */
export function historyLineStatus(p) {
  if (p.did_not_play !== true && Number(p.seconds) > 0) return "played";
  const why = typeof p.dnp_text === "string" ? p.dnp_text.trim() : "";
  if (!why || /^DNP[\s_-]+COACH/i.test(why)) return "dnp";
  return "out";
}

/** The boxes of one folder as readSeason returns them; statusFor(box) gives that box's (line, team) -> status. Unreadable boxes are named in `skipped`. */
function readBoxes(boxDir, skipped, statusFor) {
  const games = [];
  for (const f of fs
    .readdirSync(boxDir)
    .filter((x) => x.endsWith(".json"))
    .sort()) {
    let b;
    try {
      b = JSON.parse(fs.readFileSync(path.join(boxDir, f), "utf8"));
    } catch (e) {
      skipped.push(`box ${f}: ${e.message.slice(0, 80)}`);
      continue;
    }
    if (typeof b?.date !== "string" || !Array.isArray(b.teams) || b.teams.length !== 2) {
      skipped.push(`box ${f}: no date or not two teams`);
      continue;
    }
    if (b.game_type && b.game_type !== "regular") {
      skipped.push(`box ${f}: a ${b.game_type} game`);
      continue;
    }
    const statusOf = statusFor(b),
      sides = [];
    for (const t of b.teams) {
      const team = t.dk_code ?? t.code,
        entries = [];
      for (const p of t.players ?? []) {
        const status = statusOf(p, team);
        entries.push({
          bbr: p.bbr_id,
          name: p.name,
          status,
          min: status === "played" ? p.seconds / 60 : 0,
          started: status === "played" && p.starter === true,
        });
      }
      for (const p of t.inactive ?? [])
        entries.push({ bbr: p.bbr_id, name: p.name, status: "out", min: 0, started: false });
      sides.push({ team, entries });
    }
    games.push({ date: b.date, id: b.game_id ?? f.replace(/\.json$/, ""), sides });
  }
  games.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  return games;
}

/**
 * Reads a past season saved from NBA.com (data/boxes-history/<season>/) the way readSeason reads this season's: the same { games, skipped }, each line's status by historyLineStatus. These boxes
 * carry no DraftKings positions; the caller gives such men no spot.
 */
export function readHistorySeason(boxDir) {
  const skipped = [];
  const games = readBoxes(boxDir, skipped, () => historyLineStatus);
  return { games, skipped };
}

/**
 * Reads a season's boxes and the day reports. Returns { games: [{ date, id, sides: [{ team, entries: [{ bbr, name, status, min, started }] }] }] oldest first, skipped: [words] }.
 * A box that cannot be read, or whose date or teams are missing, is named in skipped and left out, never guessed at; a day with no report is named too.
 */
export function readSeason(boxDir, reportDir) {
  const skipped = [],
    reports = new Map();
  const reportOf = (date) => {
    if (!reports.has(date)) {
      const file = path.join(reportDir, `${date}.json`),
        out = new Set();
      if (fs.existsSync(file)) {
        try {
          const doc = JSON.parse(fs.readFileSync(file, "utf8"));
          for (const x of doc.listed ?? []) if (injuredStatus(x.status)) out.add(`${nameKey(x.name)}|${x.team}`);
        } catch (e) {
          skipped.push(`report ${date}: ${e.message.slice(0, 80)}`);
        }
      } else skipped.push(`report ${date}: no file, so a Did Not Play that day counts as the coach's choice`);
      reports.set(date, out);
    }
    return reports.get(date);
  };
  const games = readBoxes(boxDir, skipped, (b) => {
    const rep = reportOf(b.date);
    return (p, team) => lineStatus(p, rep.has(`${nameKey(p.name)}|${team}`));
  });
  return { games, skipped };
}

/** Each man's games (by box-score id) and each team's games, oldest first: { men: Map bbr -> [{ date, team, name, status, min, started }], teams: Map team -> [{ date, starters: [{ bbr, min }] }], names: Map "nameKey|team" and "nameKey" -> bbr (a name two men share is dropped from the plain-name map) }. */
export function indexSeason(games) {
  const men = new Map(),
    teams = new Map(),
    names = new Map(),
    clash = new Set();
  for (const g of games) {
    for (const s of g.sides) {
      if (!teams.has(s.team)) teams.set(s.team, []);
      teams
        .get(s.team)
        .push({ date: g.date, starters: s.entries.filter((e) => e.started).map((e) => ({ bbr: e.bbr, min: e.min })) });
      for (const e of s.entries) {
        if (!e.bbr) continue;
        if (!men.has(e.bbr)) men.set(e.bbr, []);
        men
          .get(e.bbr)
          .push({ date: g.date, team: s.team, name: e.name, status: e.status, min: e.min, started: e.started }); // the name lets the board's join (minutes-swing-read.js rosterOf) read these games
        const k = nameKey(e.name);
        names.set(`${k}|${s.team}`, e.bbr);
        if (names.has(k) && names.get(k) !== e.bbr) clash.add(k);
        names.set(k, e.bbr);
      }
    }
  }
  for (const k of clash) names.delete(k);
  return { men, teams, names };
}

/** A man's own figures from his games before `date` (see FEATURES), plus `starts`, his starting minutes oldest first. tl: his games, oldest first, or undefined for a man with none. */
export function manForm(tl, date) {
  const past = (tl ?? []).filter((e) => e.date < date),
    avail = past.filter((e) => e.status !== "out"),
    last = avail.slice(-RECENT),
    mins = last.map((e) => e.min);
  const benchMins = last.filter((e) => !e.started).map((e) => e.min);
  let since = 0;
  for (let i = avail.length - 1; i >= 0 && avail[i].status !== "dnp"; i--) since++;
  let streak = 0;
  for (let i = past.length - 1; i >= 0 && past[i].status === "out"; i--) streak++;
  const avg10 = mean(mins);
  return {
    avg10,
    bench10: benchMins.length ? mean(benchMins) : avg10,
    play_share: last.length ? last.filter((e) => e.min > 0).length / last.length : 0,
    play10_share: last.length ? last.filter((e) => e.min >= 10).length / last.length : 0,
    trend: mins.length >= 4 ? mean(mins.slice(-3)) - mean(mins.slice(0, -3)) : 0,
    since_dnp: Math.min(15, since),
    season: mean(avail.map((e) => e.min)),
    games: Math.min(30, avail.length),
    start_share: last.length ? last.filter((e) => e.started).length / last.length : 0,
    last: avail.length ? avail[avail.length - 1].min : 0,
    out_streak: Math.min(10, streak),
    starts: avail
      .filter((e) => e.started)
      .map((e) => e.min)
      .slice(-STARTS_KEPT),
  };
}

/**
 * A starter's figure by the simple rule: his own starting minutes, newest weighing most (half weight START_HALF starts back), with the team's figure at his spot counted as START_PRIOR of one
 * start. With no start of his own he takes the spot figure. starts: his starting minutes oldest first. Pure.
 */
export function starterMinutes(starts, spot) {
  let sw = 0,
    sm = 0;
  starts.forEach((m, i) => {
    const w = 0.5 ** ((starts.length - 1 - i) / START_HALF);
    sw += w;
    sm += w * m;
  });
  return (sm + START_PRIOR * spot) / (sw + START_PRIOR);
}

/** What the team's starters at his spot have played in its last SPOT_GAMES games before `date`: those sharing his spot, else one spot away, else all its starters, else `fallback`. spotOf: bbr -> spots. */
export function spotMinutes(teamGames, date, mySpots, spotOf, fallback) {
  const starters = (teamGames ?? [])
    .filter((g) => g.date < date)
    .slice(-SPOT_GAMES)
    .flatMap((g) => g.starters);
  for (const want of [1, 0.5]) {
    const near = starters.filter((s) => affinity(mySpots, spotOf(s.bbr)) === want);
    if (near.length) return mean(near.map((s) => s.min));
  }
  return starters.length ? mean(starters.map((s) => s.min)) : fallback;
}

/** The team's side of tonight: { left, out_min, out_rot, supply } from its starters' figures, its available bench men's forms and its out men's forms. */
export function teamContext(starterFigures, benchForms, outForms) {
  return {
    left: TEAM_MINUTES - starterFigures.reduce((a, v) => a + v, 0),
    out_min: outForms.reduce((a, f) => a + f.avg10, 0),
    out_rot: outForms.filter((f) => f.avg10 >= ROTATION).length,
    supply: benchForms.reduce((a, f) => a + f.avg10, 0),
  };
}

/** One bench man's row for the model, in FEATURES order. */
export function benchRow(form, ctx) {
  const naive = ctx.supply > 0 ? (ctx.left * form.avg10) / ctx.supply : 0;
  return [
    form.avg10,
    form.bench10,
    form.play_share,
    form.play10_share,
    form.trend,
    form.since_dnp,
    form.season,
    form.games,
    form.start_share,
    form.last,
    form.out_streak,
    ctx.left,
    ctx.out_min,
    ctx.out_rot,
    ctx.supply,
    naive,
  ];
}

/**
 * The bench rows of every game side, for training: [{ date, x, y, bbr, team }]. Starters are the men who started that game, valued by the starter rule as of that date; the bench is every
 * other man not out (a coach's DNP is a 0); the out men are that game's. spotOf: bbr -> spots; fallback: the spot figure with no team history.
 */
export function trainingRows(games, idx, spotOf, fallback) {
  const rows = [];
  for (const g of games) {
    for (const s of g.sides) {
      const withId = s.entries.filter((e) => e.bbr),
        form = (e) => manForm(idx.men.get(e.bbr), g.date);
      const starters = withId.filter((e) => e.started),
        bench = withId.filter((e) => !e.started && e.status !== "out"),
        outs = withId.filter((e) => e.status === "out");
      const figs = starters.map((e) =>
        starterMinutes(form(e).starts, spotMinutes(idx.teams.get(s.team), g.date, spotOf(e.bbr), spotOf, fallback)),
      );
      const benchForms = bench.map(form),
        ctx = teamContext(figs, benchForms, outs.map(form));
      bench.forEach((e, i) =>
        rows.push({ date: g.date, x: benchRow(benchForms[i], ctx), y: e.min, bbr: e.bbr, team: s.team }),
      );
    }
  }
  return rows;
}
