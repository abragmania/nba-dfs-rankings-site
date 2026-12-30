// Adam's DraftKings salary file: its reader and every check made on it before anything is saved, one copy for the app's upload (server/slate/salary-upload.js), the
// slate build (tools/salary_slate.mjs), the cloud job's upload phase (tools/cloud_upload.mjs) and the public site's browser (site-src/site-upload.js). Adam 10:21 AM 12-09:
// the public site does all the app does, so the site checks his file with this same code before it sends it to GitHub. Pure (no disk, no network, no clock); under server/
// so the site's browser loads it as it is (tools/publish.mjs modulePlan). RULES.md R2: TwoGun's board is the slate, his salary file the fallback for a night it is not up.
// The file: DraftKings' own columns (Position, Name + ID, Name, ID, Roster Position, Salary, Game Info, TeamAbbrev; AvgPointsPerGame and Status are never read, R26). A missing
// column refuses the file, naming it. A row that cannot be used is left out, counted and named with why (G62); more than half the rows unusable refuses the file, naming the count.
import { parseCsv } from "../lib/csv.js?v=773825960bdc";
import { isKnownTeam } from "../../teams.js?v=773825960bdc";
import { SLOTS } from "../../slots.js?v=773825960bdc";
import { tipMs, slateRefMs, centralText } from "../../board-util.js?v=773825960bdc";
import { readGameInfo } from "../lateswap/salary-table.js?v=773825960bdc";
import { SLATE_KEY } from "./slate-times.js?v=773825960bdc";

/** The salary file inside a raw pull folder. Its one copy (tools/raw_pulls.mjs and tools/salary_slate.mjs re-export it). */
export const SALARY_FILE = "dk_salaries.csv";
/** Whether a built slate came from Adam's salary file (tools/salary_slate.mjs names the file as its salaries' source), so it has no TwoGun board row and no TwoGun figures. Pure. */
export const fromSalaryFile = (slateData) => String(slateData?.sources?.salary ?? "").startsWith(`${SALARY_FILE} `);
export const SALARY_COLUMNS = [
  "Position",
  "Name + ID",
  "Name",
  "ID",
  "Roster Position",
  "Salary",
  "Game Info",
  "TeamAbbrev",
];
/** The largest file taken, in the app and on the site alike: a real DraftKings salary file is about 10 KB. */
export const MAX_UPLOAD = 1024 * 1024;
const POSITIONS = ["PG", "SG", "SF", "PF", "C"];
const LATE_KEY = "late"; // the key of a day's later slate, as a TwoGun pull names it (tools/twogun_row.mjs)
const SALARY_MAX = 50_000;
const EMPTY = {
  minutes: null,
  projection: null,
  ceiling: null,
  value: null,
  proj_own: null,
  injury_status: null,
  starter: null,
  dd_pct: null,
  td_pct: null,
  no_history: null,
};

/** A file this reader refuses, its message naming the file and what is wrong. tools/salary_slate.mjs turns it into the build's BuildError; the upload into its refusal. */
export class SalaryFileError extends Error {}
const refuse = (msg) => {
  throw new SalaryFileError(msg);
};

/** One file row as a man, or { why } naming what is wrong. date: the slate's date ("YYYY-MM-DD"); ref: its year reference for the tip. */
function manOf(r, date, ref) {
  const id = r.ID.trim(),
    name = r.Name.trim(),
    team = r.TeamAbbrev.trim(),
    who = name || id || "a row";
  if (!/^\d+$/.test(id)) return { why: `${who}: the ID ${JSON.stringify(r.ID)} is not a DraftKings id` };
  if (!name) return { why: `${id}: the Name is empty` };
  if (
    !r["Name + ID"]
      .replace(/ \(LOCKED\)$/, "")
      .trim()
      .endsWith(`(${id})`)
  )
    return { why: `${name}: the Name + ID ${JSON.stringify(r["Name + ID"])} does not end with his ID` };
  const positions = r.Position.trim().split("/"),
    slots = r["Roster Position"].trim().split("/");
  if (!positions.every((p) => POSITIONS.includes(p)))
    return { why: `${name}: the Position ${JSON.stringify(r.Position)} is not DraftKings' PG, SG, SF, PF or C` };
  if (!slots.every((s) => SLOTS.includes(s)))
    return { why: `${name}: the Roster Position ${JSON.stringify(r["Roster Position"])} is not DraftKings' slots` };
  const salary = Number(r.Salary.trim());
  if (!/^\d+$/.test(r.Salary.trim()) || salary < 1 || salary > SALARY_MAX)
    return {
      why: `${name}: the Salary ${JSON.stringify(r.Salary)} is not a whole dollar amount from 1 to ${SALARY_MAX}`,
    };
  if (!isKnownTeam(team))
    return { why: `${name}: the TeamAbbrev ${JSON.stringify(r.TeamAbbrev)} is not one of the 30 codes` };
  const info = readGameInfo(r["Game Info"]),
    game = info.game && /^[A-Z]{2,4}@[A-Z]{2,4}$/.test(info.game) ? info.game : null;
  if (!game) return { why: `${name}: the Game Info ${JSON.stringify(r["Game Info"])} names no game` };
  const [away, home] = game.split("@");
  if (team !== away && team !== home) return { why: `${name}: his team ${team} is not in his game ${game}` };
  if (info.date && info.date !== date)
    return { why: `${name}: his game is dated ${info.date}, not the slate's ${date}` };
  const ms = info.tip ? tipMs(info.tip, ref) : null;
  const tip = Number.isFinite(ms) ? centralText(ms) : null;
  return {
    man: {
      dk_id: id,
      name,
      team,
      opponent: team === away ? home : away,
      game,
      positions,
      roster_positions: slots,
      tip,
      salary,
      ...EMPTY,
    },
  };
}

/** The parsed file with every column checked: { headers, rows }. Throws SalaryFileError on a damaged file or a missing column, naming it. */
function parsed(text) {
  const { headers, rows, warnings } = parseCsv(text);
  if (warnings.length) refuse(`${SALARY_FILE}: ${warnings.map((w) => w.message).join("; ")}`);
  for (const col of SALARY_COLUMNS) if (!headers.includes(col)) refuse(`${SALARY_FILE}: missing column "${col}"`);
  return { headers, rows };
}

/**
 * The night the file is for ("YYYY-MM-DD"), from its Game Info dates. Throws SalaryFileError on a missing column, on rows dated more than one night (naming the dates and
 * how many rows each), or on no readable date at all. A row whose Game Info carries no date is left to readSalaryFile, which counts and names it.
 */
export function salaryFileDate(text) {
  const { rows } = parsed(text);
  const count = new Map();
  for (const r of rows) {
    const d = readGameInfo(r["Game Info"]).date;
    if (d) count.set(d, (count.get(d) ?? 0) + 1);
  }
  if (!count.size)
    refuse(
      `${SALARY_FILE}: none of its ${rows.length} rows has a Game Info date (DraftKings writes "SAS@DAL 12/04/2026 09:30PM ET")`,
    );
  if (count.size > 1)
    refuse(
      `${SALARY_FILE}: its games are on ${count.size} dates (${[...count]
        .sort()
        .map(([d, n]) => `${d}: ${n} rows`)
        .join(", ")}); a salary file is one night's slate`,
    );
  return [...count.keys()][0];
}

/** The file's men for the slate `slate` ("<date>-main" or "<date>-late"): { players, skipped: [why] }. Throws SalaryFileError on a missing column, a file with no men, or more than half its rows unusable. */
export function readSalaryFile(text, slate) {
  const { rows } = parsed(text);
  const date = slate.slice(0, 10),
    ref = slateRefMs(slate),
    players = [],
    skipped = [],
    seen = new Set();
  for (const r of rows) {
    const m = manOf(r, date, ref);
    if (m.why) {
      skipped.push(m.why);
      continue;
    }
    if (seen.has(m.man.dk_id)) {
      skipped.push(`${m.man.name}: ID ${m.man.dk_id} is listed twice (the first row is used)`);
      continue;
    }
    seen.add(m.man.dk_id);
    players.push(m.man);
  }
  if (!players.length) refuse(`${SALARY_FILE}: none of its ${rows.length} rows is a usable man`);
  if (skipped.length * 2 > rows.length)
    refuse(`${SALARY_FILE}: ${skipped.length} of its ${rows.length} rows cannot be used (first: ${skipped[0]})`);
  return { players, skipped };
}

/** The earliest readable tip of rows that carry one, in ms, or null when none reads. Pure. */
function firstTip(rows, ref) {
  const tips = rows.map((r) => (typeof r?.tip === "string" ? tipMs(r.tip, ref) : null)).filter(Number.isFinite);
  return tips.length ? Math.min(...tips) : null;
}

/**
 * Whether a file's men are the day's late slate, not its main one. DraftKings gives a man another id on each slate, so most of the file's ids on the main slate is the main slate's file, whatever its
 * games and times are now (a postponed first game leaves it fewer games and a later start). None there, fewer games than the main slate and a later first one is the late slate's. Anything else is
 * refused. main: the main slate's slate.json object; with no ids on it the games and times alone decide. Throws SalaryFileError when the file is neither slate's, or has fewer games and the times that
 * would settle it do not read: a guess of main would replace the main slate's games. Pure.
 */
function isLateFile(players, games, main, ref) {
  const ids = new Set((main.players ?? []).map((p) => String(p.dk_id ?? "")).filter((id) => /^\d+$/.test(id))),
    on = players.filter((p) => ids.has(p.dk_id)).length;
  if (on * 2 > players.length) return false;
  const late = on === 0 && startsLater(players, games, main, ref);
  if (ids.size && !late)
    refuse(
      `the file matches neither the main slate nor a late one: ${on} of its ${players.length} men have the main slate's DraftKings ids, and a late slate's file has none of them, fewer games and a later start`,
    );
  return late;
}

/** Whether a file has fewer games than the main slate, the first of them later than the main slate's first. Throws when the times that would settle it do not read. Pure. */
function startsLater(players, games, main, ref) {
  if (games >= new Set(main.games.map((g) => g.game)).size) return false;
  const first = firstTip(players, ref),
    mainFirst = firstTip(main.games, ref);
  if (first === null || mainFirst === null)
    refuse(
      "the file has fewer games than the main slate and the start times cannot be read, so its slate is not clear",
    );
  return first > mainFirst;
}

/**
 * The whole check of the file's text, as the app's upload and the site make it: { date, slate, men, games, skipped: [why] }. main: the main slate of the file's date (its slate.json object), which
 * tells a late slate's file from the main one's (isLateFile); without it the file is the main slate's. Throws SalaryFileError when it cannot be used.
 */
export function checkSalaryFile(text, main = null) {
  const date = salaryFileDate(text),
    slate = `${date}-${SLATE_KEY}`;
  const { players, skipped } = readSalaryFile(text, slate),
    games = new Set(players.map((p) => p.game)).size;
  const late = main !== null && isLateFile(players, games, main, slateRefMs(slate));
  return { date, slate: late ? `${date}-${LATE_KEY}` : slate, men: players.length, games, skipped };
}

/**
 * The site's checks on the chosen file before its bytes are read (the app's route makes the same ones on its request: text/csv, at most MAX_UPLOAD, not empty).
 * file: { name, size, type }. A sentence naming what is wrong, or null. A .csv name or the text/csv type is a CSV (Windows browsers call a .csv application/vnd.ms-excel). Pure.
 */
export function fileProblem(file) {
  const name = String(file?.name ?? ""),
    size = Number(file?.size);
  if (!/\.csv$/i.test(name) && String(file?.type ?? "").toLowerCase() !== "text/csv")
    return `Not saved: ${name ? `"${name}"` : "the file"} is not a .csv file; the salary file DraftKings gives is DKSalaries.csv.`;
  if (!Number.isFinite(size)) return "Not saved: the browser gave no size for the file.";
  if (size === 0) return "Not saved: the file is empty.";
  if (size > MAX_UPLOAD) return "Not saved: the file is over 1 MB; a DraftKings salary file is about 10 KB.";
  return null;
}

// ---------- where the site's upload waits for the cloud job (site-src/site-upload.js writes it through GitHub; tools/cloud_upload.mjs takes it) ----------
/** The data repo's folder for uploads from the site, each in its own folder: data/cloud/uploads/salary/<UTC stamp>-<8 hex>/<the file's name>. Under data/cloud, which the
 *  cloud job's save step commits (a removed upload is committed too), and never under raw/, which only ever adds. */
export const UPLOAD_PREFIX = "data/cloud/uploads/salary/";
const UPLOAD_PATH = /^data\/cloud\/uploads\/salary\/(\d{8}T\d{6}Z-[0-9a-f]{8})\/([A-Za-z0-9._()-]{1,80}\.csv)$/;

/** The file's name as it may stand in the upload's path: characters outside A-Z, a-z, 0-9, . _ ( ) - become "_", at most 80, ending .csv. Pure. */
export function uploadName(name) {
  const base = String(name ?? "")
    .replace(/^.*[\\/]/, "")
    .replace(/\.csv$/i, "")
    .replace(/[^A-Za-z0-9._()-]/g, "_")
    .replace(/^[.]+/, "_")
    .slice(0, 76);
  return `${base || "DKSalaries"}.csv`;
}

/** The upload's path in the data repo: nowMs (the browser's clock, only a label), tag (8 hex characters, so two uploads in one second never meet), name (the file's own). Pure. */
export function uploadPath({ nowMs, tag, name }) {
  const stamp = new Date(nowMs)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  return `${UPLOAD_PREFIX}${stamp}-${tag}/${uploadName(name)}`;
}

/** The workflow input checked at the boundary (tools/cloud_upload.mjs): { folder, name } (folder relative to the data folder) or { why }. No other path is ever read. Pure. */
export function readUploadPath(p) {
  const m = typeof p === "string" ? UPLOAD_PATH.exec(p) : null;
  if (!m)
    return {
      why: `the salary_upload input ${JSON.stringify(String(p ?? "").slice(0, 160))} is not a path the site's upload writes (${UPLOAD_PREFIX}<stamp>-<tag>/<name>.csv)`,
    };
  return { folder: `cloud/uploads/salary/${m[1]}`, name: m[2] };
}
