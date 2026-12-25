// His own In and Out beat every outside source (Adam 11-13): a man he put back in from the console (scenarios.json mine.in, for a team he has applied) or the Minutes page (minutes edits `in`)
// plays, whatever TwoGun, ESPN, Monster or a lineup page says; his own Out stays Out. readSlate (store.js) calls applyHis, so the board, the engine, the optimizer and late swap all read
// the same row: each player carries p.his = "in" | "out" when he made the call (figures.js outFor reads it). Every man the TwoGun board row lists is in the pool (joinRowMen, Adam 11-19), read
// through identityOf: his name, team, DraftKings id, salary, positions and roster slots only, never TwoGun's Out word or status. A number he typed on a man the row does not hold is named in
// slate.his_in_pool.unbuildable with the reason (G62: said, never dropped).
// A file of his that exists but cannot be read is "unknown", never "no calls": slate.his_in_pool.problems names it and the optimize and late-swap routes refuse (hisProblem).
import fs from "../../site/shim/fs.js?v=8ec93d6e29cf";
import path from "../../site/shim/path.js?v=8ec93d6e29cf";
import { dataDir, warn } from "../../site/shim/log.js?v=8ec93d6e29cf";
import { throwIfCodeFault } from "../lib/bad-input.js?v=8ec93d6e29cf";
import { takenPart } from "../lib/file-looks.js?v=8ec93d6e29cf";
import { nameKey } from "../lib/names.js?v=8ec93d6e29cf";
import { isNum, isPlain } from "../../figures.js?v=8ec93d6e29cf";
import { outsOf, keyOf } from "../../console-engine.js?v=8ec93d6e29cf";
import { manAsLeft } from "../../console-marks.js?v=8ec93d6e29cf";
import { newsFlips, newsFlipTimes } from "../../role-marks.js?v=8ec93d6e29cf";
import { readScenarios, heldTeams } from "./scenarios.js?v=8ec93d6e29cf";
import { badEditsFile } from "./edits-shape.js?v=8ec93d6e29cf";
import { fromSalaryFile } from "./salary-file.js?v=8ec93d6e29cf";
import { readOverrides, hisNumbers, valueFrom } from "./overrides.js?v=8ec93d6e29cf";

const rowCache = new Map(); // file -> { mtime, men } (the board row is large; a slate read repeats)
const xId = (name) => `x-${nameKey(name).replace(/[^a-z0-9]+/g, "-")}`; // the console's id for an Out-list man with no DraftKings id (console-inputs.js slateMen)

/** The Minutes page's team records for a slate (data/slates/<slate>/minutes-edits.json): {} with no file; a file that cannot be read or is not well formed throws, naming the file. */
function minutesEdits(slate) {
  let raw;
  try {
    raw = fs.readFileSync(path.join(dataDir(), "slates", slate, "minutes-edits.json"), "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return {};
    throw new Error(`minutes-edits.json could not be read (${e.message})`);
  }
  let d;
  try {
    d = JSON.parse(raw);
  } catch (e) {
    throw new Error(`minutes-edits.json is not valid JSON (${e.message})`);
  }
  const why = badEditsFile(d);
  if (why) throw new Error(`minutes-edits.json is not well formed: ${why}`);
  return d.teams;
}

/**
 * His Console calls in a scenarios file, by team: Map team -> { ins, outs: [ids], roles: Map id -> { role, at } (the lineup news's) }, read as readHisCalls says. held: the teams counted, those he has applied
 * unless given; the public site also counts one its visitor has just changed (site-src/my-minutes.js). Pure.
 */
export function teamCalls(file, held = heldTeams(file)) {
  const out = new Map();
  for (const [team, rec] of Object.entries(file.teams ?? {})) {
    if (!held.has(team)) continue;
    const S = { outs: outsOf(rec?.on ?? rec?.tonight ?? ""), pins: rec?.pins ?? {} };
    const byNews = new Set(
      Object.values(rec?.news ?? {})
        .filter((e) => e?.state === "applied")
        .flatMap((e) => (e.men ?? []).filter((m) => m.kind === "out" && manAsLeft(S, m)).map((m) => String(m.id))),
    );
    const flips = S.pins[keyOf(S.outs)]?.r,
      at = newsFlipTimes(rec?.news, flips);
    out.set(team, {
      ins: (rec?.mine?.in ?? []).map(String),
      outs: (rec?.mine?.out ?? []).map(String).filter((id) => !byNews.has(id)),
      roles: new Map(
        Object.entries(newsFlips(rec?.news, flips)).map(([id, role]) => [id, { role, at: at[id] ?? null }]),
      ),
    });
  }
  return out;
}

/**
 * His marks on a slate: { ins, outs (Sets of ids), newsRoles (Map id -> { role, at }), problems }. The console's `mine` counts only for a team he has applied (scenarios.js heldTeams: the console reaches the board only through Apply),
 * and an Out that the lineup news made and that still stands as it left him is the news's, not his. newsRoles: the lineup news's role flips still in force on an applied team's scenario on show
 * (role-marks.js newsFlips; Adam 9:30 AM 11-20: the board's engine rebuilds the team on the five they make). The Minutes page's edits always count. No file is no calls; a file that exists but
 * cannot be read is a problem naming it (fail closed). A man marked Out stays Out when another mark has him In.
 */
function readHisCalls(slate) {
  const ins = new Set(),
    outs = new Set(),
    newsRoles = new Map(),
    problems = [];
  try {
    for (const c of teamCalls(readScenarios(slate)).values()) {
      for (const id of c.ins) ins.add(id);
      for (const id of c.outs) outs.add(id);
      for (const [id, r] of c.roles) newsRoles.set(id, r);
    }
  } catch (e) {
    throwIfCodeFault(e);
    problems.push(`scenarios.json: ${e.message}`);
    warn("his-marks: scenarios unreadable", { slate, message: e.message });
  }
  try {
    for (const rec of Object.values(minutesEdits(slate))) {
      for (const id of rec?.in ?? []) ins.add(String(id));
      for (const id of rec?.out ?? []) outs.add(String(id));
    }
  } catch (e) {
    throwIfCodeFault(e);
    problems.push(e.message);
    warn("his-marks: minutes edits unreadable", { slate, message: e.message });
  }
  for (const id of outs) ins.delete(id); // a man marked both ways: his Out stands
  return { ins, outs, newsRoles, problems };
}

// A kept engine answer stands on these calls, not on the files they come from, which every Console save of his rewrites (lib/file-looks.js takenPart).
export const hisCalls = takenPart(readHisCalls, {
  sign: (c) => JSON.stringify([[...c.ins], [...c.outs], [...c.newsRoles], c.problems]),
});

/** The men he typed a projection or an ownership on, on the board; none when the overrides cannot be read. */
const boardTypedIds = takenPart((slate) => {
  try {
    const his = hisNumbers(readOverrides(slate));
    return [...new Set([...his.proj, ...his.own])];
  } catch (e) {
    throwIfCodeFault(e);
    warn("his-marks: overrides unreadable", { slate, message: e.message });
    return [];
  }
});

/** Why the optimize and late-swap routes must refuse this slate's data, or null: a file of his calls exists but cannot be read, so who is In or Out is unknown. */
export const hisProblem = (data) =>
  data?.his_in_pool?.problems?.length
    ? `Your In and Out calls could not be read: ${data.his_in_pool.problems.join("; ")}. Nothing was built.`
    : null;

/**
 * THE IDENTITY BOUNDARY (Adam 11-19, 4:18 PM ET: "NOTHING should read twoguns' fucking out list"). TwoGun's board row is read for who a man is, nothing else: these keys of a row man and no
 * other (his call, status, DraftKings status, reason, minutes or projection never pass). Every other module reads a row man only through identityOf (tests/feeds_decide_out.test.mjs checks the code).
 */
export const IDENTITY_KEYS = Object.freeze(["id", "name", "team", "opp", "game", "pos", "slots", "sal"]);
/**
 * True when a row man's id is a DraftKings id (digits after trimming). A blank, null or junk id ("", "N/A") is refused, so a man the slate build left out for having no
 * DraftKings id (tools/twogun_row.mjs splitNoId, named on the status row) never joins the pool through the board-row fallback, on the app or the site (code review 12-04). Pure.
 */
export const hasDkId = (p) => p?.id != null && /^\d+$/.test(String(p.id).trim());
/** A row man's identity: IDENTITY_KEYS only. Pure. */
export const identityOf = (p) =>
  Object.fromEntries(IDENTITY_KEYS.filter((k) => isPlain(p) && Object.hasOwn(p, k)).map((k) => [k, p[k]]));
/** The slate with every status TwoGun wrote stripped: players[].injury_status, status_since and tg_status removed, and TwoGun's Out list (slate.out) emptied. Pure. */
export function statusFree(data) {
  if (!isPlain(data) || !Array.isArray(data.players)) return data;
  const STATUS = new Set(["injury_status", "status_since", "tg_status"]);
  const { on_report_but_playing: _onReport, ...rest } = data; // TwoGun's own list of report men it plays: a status of TwoGun's too (review 11-19)
  return {
    ...rest,
    players: data.players.map((p) =>
      isPlain(p) ? Object.fromEntries(Object.entries(p).filter(([k]) => !STATUS.has(k))) : p,
    ),
    out: [],
  };
}

/** Every man of the board row the slate was built from, as identities: Map id -> identityOf; or { why } when the row is not there (no built_from, no raw folder, no board_row.json, or one that cannot be read). */
function rowIdentities(data) {
  if (fromSalaryFile(data)) return { why: "he is not in your DraftKings salary file, which this slate is built from" }; // no board row was ever due: never "not arrived yet"
  const from = typeof data?.built_from === "string" ? data.built_from : null;
  if (!from || !/^slates\/[^/]+\/raw\/[^/]+$/.test(from))
    return {
      why: "the slate was not built from a TwoGun board row, so no DraftKings data is saved for the men its board does not show",
    };
  const file = path.join(dataDir(), from, "board_row.json");
  try {
    const mtime = fs.statSync(file).mtimeMs,
      hit = rowCache.get(file);
    if (hit?.mtime === mtime) return hit.men;
    const d = JSON.parse(fs.readFileSync(file, "utf8")),
      row = Array.isArray(d) ? d[0] : d;
    if (!isPlain(row) || !Array.isArray(row.players))
      return { why: "the board row saved with this pull lists no players" };
    const men = new Map(
      row.players.filter((p) => isPlain(p) && hasDkId(p)).map((p) => [String(p.id).trim(), identityOf(p)]),
    );
    rowCache.set(file, { mtime, men });
    return men;
  } catch (e) {
    throwIfCodeFault(e);
    return { why: rowReadWhy(e) };
  } // one plain line, no file path (R17); a fault in identityOf is thrown, never a row not read (lib/bad-input.js)
}

/** Why the board row saved with the slate's pull could not be read, in one plain line: not here (a pull or publish still arriving), or the error's code. Pure. */
export function rowReadWhy(e) {
  if (e?.code === "ENOENT") return "this pull's board row has not arrived yet; reload in a minute";
  return `the board row saved with this pull could not be read (${e?.code ?? String(e?.message ?? "unknown error").slice(0, 60)})`;
}

/**
 * The men the slate's read may add to the pool, as identities: Map id -> identityOf, or { why }. A slate built from DraftKings' group carries its out men's DraftKings identities itself
 * (slate.json out_pool_men, server/sources/public-slate.js), so no file is read and none can drop a man (Adam 12:57 PM 12-01: "don't fucking drop anyone!"); an older or TwoGun-built
 * slate reads its board row (rowIdentities).
 */
function poolIdentities(data) {
  if (!Array.isArray(data?.out_pool_men)) return rowIdentities(data);
  return new Map(
    data.out_pool_men.filter((p) => isPlain(p) && hasDkId(p)).map((p) => [String(p.id).trim(), identityOf(p)]),
  );
}

/** Why a row man's identity cannot make a pool row (no position, roster slots, salary, or team and game), or null when it can. One copy for poolRow and the site press's player count (site-pull.js figuresOf). Pure. */
export function poolRowWhy(p) {
  const miss = [];
  if (typeof p?.pos !== "string" || !p.pos) miss.push("position");
  if (!Array.isArray(p?.slots) || !p.slots.length) miss.push("roster slots");
  if (!Number.isInteger(p?.sal) || p.sal <= 0) miss.push("salary");
  if (typeof p?.team !== "string" || typeof p?.game !== "string") miss.push("team or game");
  return miss.length ? `the board row holds no ${miss.join(" and no ")} for him` : null;
}

/** One pool row from a row man's identity, or { why }. The tip is his game's, as a teammate or opponent on the slate writes it. No figure of TwoGun's comes with him. */
function poolRow(p, data) {
  const why = poolRowWhy(p);
  if (why) return { why };
  const tip = (data.players ?? []).find((q) => q.game === p.game)?.tip ?? null;
  return {
    row: {
      dk_id: String(p.id),
      name: p.name,
      team: p.team,
      opponent: p.opp ?? null,
      game: p.game,
      positions: p.pos.split("/"),
      roster_positions: p.slots,
      tip,
      salary: p.sal,
      minutes: null,
      projection: null,
      ceiling: null,
      value: null,
      proj_own: null,
      own_note: "TwoGun's board did not show him, so it gave no ownership for him; type one to have it counted",
      starter: false,
      dd_pct: null,
      td_pct: null,
      no_history: null,
      out_pool: true,
    },
  };
}

/**
 * NOBODY is left out of the player pool (Adam 11-19, 4:18 PM ET; 12:57 PM 12-01): every man of the slate's out_pool_men (else of its board row) who is not on the slate's board is added to players (out_pool) from his identity (identityOf), and our
 * minutes engine decides from our own injury feeds whether he plays; a man not playing is excluded with a projection of 0, never dropped (board-excluded.js). A man the row cannot give is named in
 * data.out_pool.unbuildable with the reason (G62). A read already joined, or a man already on players, is not added twice. Never throws.
 */
export function joinRowMen(data, { offList = [] } = {}) {
  if (!data || !Array.isArray(data.players) || data.out_pool) return data;
  const men = poolIdentities(data);
  if (men.why) {
    const say =
      !fromSalaryFile(data) &&
      (typeof data.built_from === "string" || !/^none/i.test(String(data.sources?.minutes ?? "none"))); // only a DraftKings CSV night (no board row and its minutes source none) has nobody to add and says nothing; a board night always says why (review 11-19)
    // offList: the men the slate's out list names (outNames: name and team only), so the men left out are counted and named in the dropdown's Board checks (review 12-01, item 1; G62)
    return {
      ...data,
      out_pool: {
        joined: [],
        unbuildable: say ? offList.map((m) => ({ name: m.name, team: m.team, why: men.why })) : [],
        ...(say ? { why: men.why } : {}),
      },
    };
  }
  const onSlate = new Set(data.players.map((p) => String(p.dk_id))),
    players = [...data.players],
    joined = [],
    unbuildable = [];
  for (const [id, p] of men) {
    if (onSlate.has(id)) continue;
    const made = poolRow(p, data);
    if (made.row) {
      players.push(made.row);
      onSlate.add(id);
      joined.push({ dk_id: id, name: made.row.name, team: made.row.team });
      continue;
    }
    unbuildable.push({ name: p.name ?? null, team: p.team ?? null, why: made.why });
  }
  return { ...data, players, out_pool: { joined, unbuildable } };
}
/** The old name, kept for its callers. */
export const joinOutList = joinRowMen;
/** Who the slate's out list names, as name and team only (never TwoGun's status, reason or minutes: the identity boundary above), read before statusFree empties the list. Pure. */
export const outNames = (data) =>
  (Array.isArray(data?.out) ? data.out : []).filter(isPlain).map((m) => ({
    name: typeof m.name === "string" ? m.name : null,
    team: typeof m.team === "string" ? m.team : null,
  }));

/**
 * The slate data with his marks on it: p.his on each man he called, p.news_role on each man the lineup news's role flip still holds on an applied team (hisCalls newsRoles), and the Out-list men he put In (or typed a number on) added to players as Out men. Adds slate.his_in_pool
 * { added: [{ dk_id, name }], unbuildable: [{ dk_id, name, why, typed? }], problems } when there is anything to say, and his_in_note on the Out-list entry of a man who could not be brought in.
 * Returns the data as given when he has made no call. Never throws.
 */
export function applyHis(slate, data) {
  if (!data || !Array.isArray(data.players)) return data;
  const calls = hisCalls(slate),
    onSlate = new Set(data.players.map((p) => String(p.dk_id))),
    problems = [...calls.problems];
  const joinedIds = new Map(data.players.filter((p) => p.out_pool).map((p) => [xId(p.name), String(p.dk_id)])); // a console mark made on an Out-list man before he joined the pool carries his "x-name" id
  if (joinedIds.size) {
    for (const k of ["ins", "outs"]) calls[k] = new Set([...calls[k]].map((id) => joinedIds.get(id) ?? id));
    for (const id of calls.outs) calls.ins.delete(id);
    calls.newsRoles = new Map([...calls.newsRoles].map(([id, r]) => [joinedIds.get(id) ?? id, r]));
  }
  const typed = boardTypedIds(slate);
  const wantIn = [...calls.ins].filter((id) => !onSlate.has(id)),
    wantTyped = typed.filter((id) => !onSlate.has(id) && !calls.ins.has(id));
  if (!calls.ins.size && !calls.outs.size && !calls.newsRoles.size && !wantTyped.length && !problems.length)
    return data;
  const news = (id) =>
    calls.newsRoles.has(id)
      ? { news_role: calls.newsRoles.get(id).role, news_role_at: calls.newsRoles.get(id).at }
      : null; // the board's engine reads it over his older standing mark (personal-view.js planInputs); its time judges his typed minutes (typed-aside.js)
  const players = data.players.map((p) => {
    const id = String(p.dk_id),
      n = news(id);
    return calls.outs.has(id)
      ? { ...p, his: "out", ...n }
      : calls.ins.has(id)
        ? { ...p, his: "in", ...n }
        : n
          ? { ...p, ...n }
          : p;
  });
  const added = [],
    unbuildable = [];
  if (wantIn.length || wantTyped.length) {
    const men = poolIdentities(data);
    for (const id of [...wantIn, ...wantTyped]) {
      const p = men.why ? null : (men.get(id) ?? null);
      const hisOut = calls.outs.has(id),
        hisIn = !hisOut && calls.ins.has(id);
      const made = p
        ? poolRow(p, data)
        : {
            why:
              men.why ??
              (Array.isArray(data.out_pool_men)
                ? "he is not on DraftKings' slate"
                : "the slate's board row holds no man with that DraftKings id (a stale mark from an earlier pull)"),
          }; // a slate built from DraftKings' group holds every man it lists (review 12-01, item 3)
      if (made.row) {
        players.push({ ...made.row, ...(hisOut ? { his: "out" } : hisIn ? { his: "in" } : {}) });
        onSlate.add(id);
        added.push({ dk_id: id, name: made.row.name });
        continue;
      }
      unbuildable.push({ dk_id: id, name: p?.name ?? null, why: made.why, typed: !hisIn && !hisOut });
    }
  }
  const say = added.length || unbuildable.length || problems.length;
  return { ...data, players, ...(say ? { his_in_pool: { added, unbuildable, problems } } : {}) };
}

/**
 * A man he put In takes the projection WE make for him (Adam 5:27 PM 11-19: "he should use the god damn projection WE create for our players, based on the lineup!"), on either projection source:
 * his own typed number when he typed one (ovr.projection, after the overrides merge), else our engine's: he plays in the team plan by his role (the chart, the five and the tiers, the 240 fill redone, his
 * teammates moved to make room) and his projection is those minutes x our DK/min. Never TwoGun's number. When our engine cannot give one (it cannot run for his team, or he has no row), the projection
 * is blank and proj_note names why (the optimizer then names him). Pure; players are the merged rows.
 */
export function withInFigures(players) {
  return (players ?? []).map((p) => {
    if (p?.his !== "in" || isNum(p.ovr?.projection)) return p;
    const ours = p.ours;
    if (isNum(ours?.projection) && ours.projection > 0)
      return {
        ...p,
        projection: ours.projection,
        value: valueFrom(ours.projection, p.salary),
        minutes: isNum(ours.minutes) ? ours.minutes : p.minutes,
        play_unknown: false,
        proj_note: `You put him In: ${ours.minutes} minutes in our team plan x ${ours.rate} DK/min`,
      };
    return {
      ...p,
      projection: null,
      value: null,
      proj_note: `You put him In, but our engine gives no projection for him: ${ours?.missing ?? "our minutes engine has no row for him"} (never TwoGun's number)`,
    };
  });
}
