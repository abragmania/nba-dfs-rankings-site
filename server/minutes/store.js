// Our minutes engine's files, written atomically, each checked on read and on write (a file that fails its check throws MINUTES_UNREADABLE, never reads as empty; only no file is empty):
//   data/minutes/charts/<TEAM>.json        Adam's own calls on the team's one depth chart, and nothing else (schema 2, 12-15): depth_moves (his drags by position, Adam 11-17), role_marks (his Starter, Bench+
//                                          and Bench marks, Adam 10:25 AM 11-18) and the names of the men they name. The chart itself is worked out on every read (depth-view.js), so no order is stored. A
//                                          schema 1 file, which also held an order of its own, reads as its calls alone (callsOf); the version a save replaces is kept under data/minutes/charts/history/
//                                          move_claims holds what each drag claims, { <key>: { at (its drag's), over, under } } (depth-cols.js withClaims), beside the drags and not in them: a copy of the app
//                                          from before 12-28 refuses a drag with a field it does not know, and passes over a part of the file it does not know. In memory each drag carries its own (joinClaims)
//   data/slates/<slate>/minutes-edits.json tonight's edits per team: typed minutes (min), typed DK/min (rate), his Out and back-in marks, and the log undo reads
//   data/minutes/settings.json             { projection: "ours" | "twogun" }: which projection the board, Val and the optimizer read; no file is "ours"
import fs from "../../site/shim/fs.js?v=024758a55451";
import path from "../../site/shim/path.js?v=024758a55451";
import { dataDir, warn } from "../../site/shim/log.js?v=024758a55451";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=024758a55451";
import { isPlain } from "../../figures.js?v=024758a55451";
import { MIN_MAX, RATE_MAX, badTeamEdits, badEditsFile } from "../slate/edits-shape.js?v=024758a55451";
import { badMoves } from "../../depth-cols.js?v=024758a55451";
import { badRoleMarks, pickWhy, withoutPick } from "../../role-marks.js?v=024758a55451";
import { BadInputError } from "../lib/bad-input.js?v=024758a55451";

export { MIN_MAX, RATE_MAX, badTeamEdits }; // the one check of the edits file lives in slate/edits-shape.js (the public site reads it too)
const TEAM = /^[A-Z]{2,4}$/,
  KEY = /^[a-z0-9-]{1,80}$/,
  ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

/** A named refusal of the minutes store; a bad-input error (lib/bad-input.js), so a read's catch takes it and a code fault passes through. */
export class MinutesError extends BadInputError {
  constructor(code, message) {
    super(message, { code });
  }
}

export const chartsDir = (root = dataDir()) => path.join(root, "minutes", "charts");
export const chartFile = (team, root = dataDir()) => path.join(chartsDir(root), `${team}.json`);
export const editsFile = (slate, root = dataDir()) => path.join(root, "slates", slate, "minutes-edits.json");
export const settingsFile = (root = dataDir()) => path.join(root, "minutes", "settings.json");

export const CALLS_SCHEMA = 2;
/** Null when `c` is a well-formed file of his calls on `team`'s depth chart (schema 1, which also held a base order, up and down moves and its seed, is read for its calls alone), else the reason. */
export function badChart(c, team) {
  if (!isPlain(c) || ![1, CALLS_SCHEMA].includes(c.schema) || c.team !== team)
    return `it is not a schema ${CALLS_SCHEMA} (or 1) file for ${team}`;
  if (!isPlain(c.men)) return "it needs men";
  for (const [k, m] of Object.entries(c.men)) if (!goodMan(k, m)) return `man ${k.slice(0, 30)} is not well formed`;
  if (c.depth_moves !== undefined) {
    // Adam 11-17: his depth-chart moves by position (server/board/depth-cols.js), standing; each names a man of this chart
    const why = badMoves(c.depth_moves);
    if (why) return `its depth-chart moves are not well formed: ${why}`;
    if (c.depth_moves.some((m) => !c.men[m.key])) return "a depth-chart move names a man not in men";
  }
  if (c.move_claims !== undefined && !isPlain(c.move_claims))
    return "what its depth-chart moves claim is not an object";
  if (c.role_marks !== undefined) {
    // Adam 10:25 AM 11-18: his standing role marks (server/board/role-marks.js), each naming a man of this chart
    const why = badRoleMarks(c.role_marks);
    if (why) return `its role marks are not well formed: ${why}`;
    if (c.role_marks.some((m) => !c.men[m.key])) return "a role mark names a man not in men";
  }
  return null;
}

/** A file as read, with what each drag claims put back on it, by the man and the drag's own time. A claim whose drag is not in the file is left out and logged. Checked after, by badChart. */
function joinClaims(c, team) {
  if (!isPlain(c) || !isPlain(c.move_claims) || !Array.isArray(c.depth_moves)) return c;
  const alone = new Set(Object.keys(c.move_claims));
  const depth_moves = c.depth_moves.map((m) => {
    const said = isPlain(m) && Object.hasOwn(c.move_claims, m.key) ? c.move_claims[m.key] : null;
    if (!isPlain(said) || said.at !== m.at) return m;
    alone.delete(m.key);
    return {
      ...m,
      ...(said.over === undefined ? {} : { over: said.over }),
      ...(said.under === undefined ? {} : { under: said.under }),
    };
  });
  if (alone.size)
    warn("claims in the depth-chart file match no drag in it and were left out", { team, men: [...alone].join(", ") });
  return { ...c, depth_moves };
}
/** The file's shape of his calls: what the drags claim beside them, under move_claims, and only when there is any. Pure. */
function splitClaims(calls) {
  const claims = calls.depth_moves
    .filter((m) => m.over || m.under)
    .map(({ key, at, over = [], under = [] }) => [key, { at, over, under }]);
  if (!claims.length) return calls;
  const depth_moves = calls.depth_moves.map(({ over: _over, under: _under, ...m }) => m);
  return { ...calls, depth_moves, move_claims: Object.fromEntries(claims) };
}

/**
 * His calls on a team's depth chart, as the app holds them in memory (the file keeps a drag's claims beside it: splitClaims): { schema, team, men (only those a call names), depth_moves, role_marks, his_at?, updated_at? }. c: a file of either schema, or a chart in memory
 * (engine.js chartFor's). An old file's base order is dropped (the one chart is worked out on every read); its up and down moves held for one night each and are retired, so they are dropped too. Pure.
 */
export function callsOf(c) {
  const depth_moves = c.depth_moves ?? [],
    role_marks = c.role_marks ?? [];
  const named = new Set(
    [
      ...depth_moves.flatMap((m) => [m.key, m.after, m.before, ...(m.over ?? []), ...(m.under ?? [])]),
      ...role_marks.flatMap((m) => [m.key, m.replaces]),
    ].filter(Boolean),
  ); // the man a Starter mark was picked to replace included (the review of 11-21, money)
  return {
    schema: CALLS_SCHEMA,
    team: c.team,
    men: Object.fromEntries(
      Object.entries(c.men ?? {})
        .filter(([k]) => named.has(k))
        .map(([k, m]) => [k, { name: m.name, bbr_id: m.bbr_id ?? null }]),
    ),
    depth_moves,
    role_marks,
    ...(c.updated_at ? { updated_at: c.updated_at } : {}),
    ...(c.his_at ? { his_at: c.his_at } : {}),
  };
}

/**
 * His calls put on the depth file's own keys: a man his call saved under another spelling (herbjones) whom the file now holds (herbertjones, the same Basketball-Reference id) is one man, so the call names
 * the file's key in key, after, before, over, under and replaces. keysOn(callMen, fileMen): the key to use for a key; onKeys(call, to): one drag or mark so named. Two calls that become one man's: his newest stands. Pure.
 */
export function keysOn(callMen, fileMen) {
  const byId = new Map(
    Object.entries(fileMen ?? {})
      .filter(([, m]) => m?.bbr_id)
      .map(([k, m]) => [m.bbr_id, k]),
  );
  return (k) =>
    typeof k !== "string" || Object.hasOwn(fileMen ?? {}, k) || !Object.hasOwn(callMen ?? {}, k)
      ? k
      : (byId.get(callMen[k]?.bbr_id) ?? k);
}
export function onKeys(call, to) {
  if (!isPlain(call)) return call;
  const out = { ...call, key: to(call.key) };
  for (const f of ["after", "before"])
    if (typeof call[f] === "string") out[f] = to(call[f]) === out.key && call[f] !== call.key ? null : to(call[f]); // beside his own other spelling: beside nobody
  const said = new Set([out.key]); // never himself, and a man of two spellings once
  for (const f of ["over", "under"])
    if (Array.isArray(call[f]))
      out[f] = call[f].map(to).filter((k) => {
        const first = !said.has(k);
        said.add(k);
        return first;
      });
  if (call.replaces === undefined) return out;
  return to(call.replaces) === out.key && call.replaces !== call.key
    ? withoutPick(out)
    : { ...out, replaces: to(call.replaces) };
}
export function callsOnFile(calls, fileMen) {
  const to = keysOn(calls.men, fileMen);
  if (Object.keys(calls.men).every((k) => to(k) === k)) return calls;
  const newest = (list, who) =>
    list.filter(
      (m, i) => !list.some((x, j) => j !== i && who(x) === who(m) && (x.at > m.at || (x.at === m.at && j > i))),
    );
  return {
    ...calls,
    men: Object.fromEntries(Object.entries(calls.men).map(([k, m]) => [to(k), m])),
    depth_moves: newest(
      calls.depth_moves.map((m) => onKeys(m, to)),
      (m) => m.key,
    ),
    role_marks: newest(
      calls.role_marks.map((m) => onKeys(m, to)),
      (m) => `${m.slate ?? ""}|${m.key}`,
    ),
  };
}

export const emptyTeamEdits = () => ({ min: {}, rate: {}, out: [], in: [], log: [] });

function readJsonFile(file, what) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return null;
    throw new MinutesError("MINUTES_UNREADABLE", `${what} could not be read (${e.message}).`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new MinutesError("MINUTES_UNREADABLE", `${what} is not valid JSON (${e.message}).`);
  }
}

/** His calls on the team's depth chart (callsOf), or null when none were ever saved. */
export function readStandingChart(team, root = dataDir()) {
  if (!TEAM.test(team)) throw new MinutesError("MINUTES_BAD_TEAM", "A team code looks like ATL.");
  const file = readJsonFile(chartFile(team, root), `The file of your depth-chart moves and marks for ${team}`);
  if (file === null) return null;
  const c = joinClaims(file, team);
  // the review of 11-18: a role mark naming a man no longer in the chart's men is dropped on read, never failing the team; the dropped keys ride on the chart (not enumerable, so never saved back) for the team's note
  let dropped = [];
  if (Array.isArray(c.role_marks) && isPlain(c.men)) {
    dropped = c.role_marks
      .filter((m) => !(m && typeof m.key === "string" && Object.hasOwn(c.men, m.key)))
      .map((m) => String(m?.key ?? "?").slice(0, 40));
    c.role_marks = c.role_marks.filter((m) => m && typeof m.key === "string" && Object.hasOwn(c.men, m.key));
  }
  // the review of 11-21: a pick of whom a Starter mark replaces that is not well formed, or names no man of the chart, is left off that mark alone on read (the mark kept), named in the team's note
  const badPicks = [];
  if (Array.isArray(c.role_marks) && isPlain(c.men))
    c.role_marks = c.role_marks.map((m) => {
      if (!m || typeof m !== "object" || (m.replaces === undefined && m.picked_at === undefined)) return m;
      const why =
        pickWhy(m) ??
        (Object.hasOwn(c.men, m.replaces) ? null : "pick of whom he replaces names a man no longer on the chart"); // said with his name (personal-view.js pickDropNote), never a key
      if (!why) return m;
      badPicks.push({ key: m.key, why });
      return withoutPick(m);
    });
  const why = badChart(c, team);
  if (why)
    throw new MinutesError(
      "MINUTES_UNREADABLE",
      `The file of your depth-chart moves and marks for ${team} is not well formed: ${why}.`,
    );
  const calls = callsOf(c);
  if (dropped.length) Object.defineProperty(calls, "dropped_marks", { value: dropped, enumerable: false });
  if (badPicks.length) Object.defineProperty(calls, "dropped_picks", { value: badPicks, enumerable: false });
  return calls;
}

/**
 * His calls in a file that fails its check, for the reset that repairs it (the review of 11-19, finding 3; minutes/route.js): { men (unchecked), role_marks, depth_moves } (each list { list } unchecked, null when
 * the file holds none, or { problem }), or { problem } when the file cannot be read. Never throws.
 */
export function rawCalls(team, root = dataDir()) {
  if (!TEAM.test(team)) return { problem: "a team code looks like ATL" };
  let c;
  try {
    c = JSON.parse(fs.readFileSync(chartFile(team, root), "utf8"));
  } catch (e) {
    return {
      problem: e?.code === "ENOENT" ? "the chart file is gone" : `the chart file could not be read (${e.message})`,
    };
  }
  if (!isPlain(c)) return { problem: "the chart file is not a JSON object" };
  c = joinClaims(c, team);
  const part = (v, what) =>
    v === undefined ? { list: null } : Array.isArray(v) ? { list: v } : { problem: `its ${what} are not a list` };
  return {
    men: isPlain(c.men) ? c.men : {},
    role_marks: part(c.role_marks, "role marks"),
    depth_moves: part(c.depth_moves, "drags"),
  };
}

/** Whether `m` is a well-formed man of his calls file. */
export const goodMan = (k, m) =>
  KEY.test(k) &&
  isPlain(m) &&
  typeof m.name === "string" &&
  Boolean(m.name) &&
  (m.bbr_id === null || typeof m.bbr_id === "string");

/** Saves his calls (callsOf: nothing else of the chart given), the replaced version kept under history/. `at`: ISO time. */
export function writeStandingChart(team, chart, at, root = dataDir()) {
  const out = { ...callsOf(chart), updated_at: at, his_at: at },
    why = badChart(out, team); // his_at: only his clicks reach this (minutes/route.js), and the sync judges two computers' charts by it
  if (why)
    throw new MinutesError(
      "MINUTES_INVALID",
      `Your depth-chart moves and marks for ${team} could not be saved: ${why}.`,
    );
  const file = chartFile(team, root);
  if (fs.existsSync(file))
    writeFileAtomic(
      path.join(chartsDir(root), "history", `${team}-${at.replace(/[:.]/g, "-")}.json`),
      fs.readFileSync(file, "utf8"),
    );
  writeFileAtomic(file, JSON.stringify(splitClaims(out), null, 1) + "\n");
  return out;
}

/** Tonight's edits for the slate: { schema, slate, teams: { TEAM: record } }; no file is no edits. */
export function readEdits(slate, root = dataDir()) {
  const d = readJsonFile(editsFile(slate, root), `${slate}'s minutes edits`);
  if (d === null) return { schema: 1, slate, teams: {} };
  const why = badEditsFile(d);
  if (why) throw new MinutesError("MINUTES_UNREADABLE", `${slate}'s minutes edits file is not well formed: ${why}.`);
  return d;
}

/** Writes one team's record into the slate's edits file, stamped with his_at (a cleared team keeps an empty record with its stamp, so a clear is judged by the sync like any other edit and is not brought back by the other computer's older copy). */
export function writeTeamEdits(slate, team, rec, at, root = dataDir()) {
  const why = badTeamEdits(rec);
  if (why) throw new MinutesError("MINUTES_INVALID", `The edits could not be saved: ${why}.`);
  const doc = readEdits(slate, root);
  const teams = { ...doc.teams, [team]: { ...rec, his_at: at } };
  writeFileAtomic(
    editsFile(slate, root),
    JSON.stringify({ schema: 1, slate, teams, his_at: at, updated_at: at }, null, 1) + "\n",
  ); // his_at: his edit's time (only his clicks write this file)
}

/** What an old settings file says when it is not plain "ours" (or no file): null, or the words for the one log line. Never acted on. Pure on the file it reads. */
export function retiredSettingWhy(root = dataDir()) {
  let d;
  try {
    d = readJsonFile(settingsFile(root), "The minutes settings file");
  } catch (e) {
    return `${e.message} It is ignored: the projection setting is retired.`;
  }
  if (d === null || (isPlain(d) && d.projection === "ours")) return null;
  return `The minutes settings file says projection ${JSON.stringify(isPlain(d) ? (d.projection ?? null) : d).slice(0, 40)}; it is ignored: the projection setting is retired and the board always uses our minutes.`;
}
const retiredSaid = new Set(); // one log line per settings file per run (G62: said, never acted on)

/** The board's projection: always "ours" (Adam 10:36 AM 12-08: he will never want all the numbers TwoGun's; the TwoGun choice of data/minutes/settings.json is retired). An old file holding
 *  "twogun", or one that cannot be read, is ignored and said once in the log. Never throws. */
export function readProjectionSource(root = dataDir()) {
  const why = retiredSettingWhy(root),
    file = settingsFile(root);
  if (why && !retiredSaid.has(file)) {
    retiredSaid.add(file);
    warn(why, { file });
  }
  return "ours";
}
