// The public site's stand-in for the server: the page keeps calling the same /api paths, and this answers them in the browser by
// running the app's own request handler (server/server.js makeServer) on its own request and answer objects. Picks, overrides,
// lineups, the working lineup, the console, the optimizer's progress and Stop are therefore the app's own code; only its files differ
// (shim/fs.js: published files from baked/, a visitor's own in this browser). The two card routes read outside sites in the app, so
// here they answer from the card files baked at publish. A role mark, an In and typed minutes, which the app sends to its minutes engine, are
// answered and kept here too (my-minutes.js). Each change of the visitor's is logged for the Log tab by the app's own change log, in this browser (siteDoor).
// Nothing leaves the browser except the reads of baked/.
import "./shim/globals.js?v=3fe2aa63f6dc";
import { makeServer } from "../server/server.js?v=3fe2aa63f6dc";
import { nameKey } from "../server/lib/names.js?v=3fe2aa63f6dc";
import fs, { seed, dropKept, dropKeptWhere, peek, setLayer } from "./shim/fs.js?v=3fe2aa63f6dc";
import { setBaseline, setRoster, layeredPath, encode, decode, migrate } from "./layers.js?v=3fe2aa63f6dc";
import { applyOursDoc, baselineFiles } from "./site-doc.js?v=3fe2aa63f6dc";
import { siteDoc, tookMarks } from "./shim/site-data.js?v=3fe2aa63f6dc";
import { answerMinutes, layEdits, workedAgain, worksAgain } from "./my-minutes.js?v=3fe2aa63f6dc";
import { armAndSend } from "../server/slate/whatif-arm.js?v=3fe2aa63f6dc";
import { readWhatifs } from "../server/slate/whatifs.js?v=3fe2aa63f6dc";
import { watchWrite } from "../server/slate/change-log-hook.js?v=3fe2aa63f6dc";
import { LOG_FILE, STATE_FILE, recordBoard, snapshotIfNew } from "../server/slate/change-log.js?v=3fe2aa63f6dc";
import { siteMenu } from "../server/slate/current-slate.js?v=3fe2aa63f6dc";
import { newMinutesOf, layNewMinutes, bakedNewMin, menSignature, stateOfPack } from "../server/minutes2/new-min-of.js?v=3fe2aa63f6dc";

const DATA = "/data/slates";
const JSON_TYPE = { "content-type": "application/json; charset=utf-8" };
const bakedUrl = (rel) => new URL(`../baked/${rel}`, import.meta.url);
const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: JSON_TYPE });
const refusal = (status, code, message) => answer(status, { error: { code, message } });
const aborted = () => new DOMException("The request was cancelled.", "AbortError");

/** The text of a baked file, or null when the site does not hold it. Any other failure throws: "not there" is said only when it is so. */
async function readBaked(rel) {
  const r = await fetch(bakedUrl(rel), { cache: "no-cache" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`the site answered ${r.status} for ${rel}`);
  return r.text();
}

// Each published file is read once per page, so the board and the optimizer use the same numbers until a reload.
const once = new Map();
function loadOnce(key, load) {
  if (!once.has(key)) {
    const p = load();
    p.catch(() => once.delete(key)); // a failed read is tried again next time
    once.set(key, p);
  }
  return once.get(key);
}
const seedBaked = (rel, file) =>
  loadOnce(rel, async () => {
    const text = await readBaked(rel);
    if (text !== null) seed(file, text);
    return text;
  });
const figuresOf = (slate) =>
  seedBaked(`slates/${slate}/figures.json`, `${DATA}/${slate}/figures.json`).then((text) =>
    text === null ? null : JSON.parse(text),
  );

/** The board's season figures from the baked file: the app's seasonFigures hook, on the same player fields. */
async function bakedFigures(slate) {
  const f = await figuresOf(slate.slate);
  const missing = "Basketball-Reference season figures were not published with this slate";
  const blank = {
    dk_per_min: null,
    dk_per_min_note: missing,
    dk_per_min_tag: null,
    usage: null,
    usage_note: missing,
    usage_tag: null,
    min_usual_note: "usual minutes were not published with this slate",
    min_ours_note: "our own minutes were not published with this slate",
    min_swing: null,
    min_swing_note: "the consistency of his minutes was not published with this slate",
  };
  // The slate-level half of the usual minutes (figures.json's `usual`) was applied by the shim's withUsualMinutes, at the app's step.
  return {
    ...slate,
    players: slate.players.map((p) => ({ ...p, ...(f?.players?.[p.dk_id] ?? blank) })),
    ...(f?.season_figures ? { season_figures: f.season_figures } : {}),
  };
}

const SLATE_FILES = [
  "slate.json",
  "figures.json",
  "console-inputs.json",
  "pull-moves.json",
  "site.json",
  "row-men.json",
  "minutes-edits.json",
  "ownership-fit.json",
  "new-min-pack.json",
];
const FIT_FILE = "/data/cache/ownership/fit.json";
const fitTexts = new Map(); // slate -> its baked fit
let fitLaid = null; // { slate, text } of the fit in FIT_FILE now
/**
 * Puts the slate's own fit where the app reads it: one file for every slate, so it is laid at the start of each board's work (bakedOurs), which then runs to its end without a pause. Laid when a slate
 * was loaded instead, a day's two slates read at once worked AB% on each other's fit.
 */
function layFit(slate) {
  const text = fitTexts.get(slate) ?? null;
  if (fitLaid?.slate === slate && fitLaid.text === text) return;
  if (text !== null) seed(FIT_FILE, text);
  else dropKept(FIT_FILE);
  fitLaid = { slate, text };
}
/**
 * Our ownership model's fit as baked with the slate (site-src/bake.mjs), put where the app's read of it looks (server/ownership/fit-file.js fitPath) by layFit: the AB-Own% column is the app's own step on it. None baked: none here either, as on a machine with no fit.
 * The board's optimal-lineup share rides inside it (fit-file.js bakedFit) and goes where the app's read of it looks (fit-file.js sharePath), so the site's board reads the share the app's read.
 */
const ownFitOf = (slate) =>
  loadOnce(`slates/${slate}/ownership-fit.json`, () => readBaked(`slates/${slate}/ownership-fit.json`)).then((text) => {
    const shareFile = `/data/cache/ownership/shares/${slate}.json`,
      failedFile = `/data/cache/ownership/shares/${slate}.failed.json`;
    fitTexts.set(slate, text);
    let baked = null;
    try {
      baked = text === null ? null : JSON.parse(text);
    } catch {
      baked = null;
    } // an unreadable fit text is the fit read's to name (fit-file.js readFit)
    const soloFile = `/data/cache/ownership/shares/${slate}.solo.json`,
      soloFailed = `/data/cache/ownership/shares/${slate}.solo.failed.json`; // AB-Own-Solo%'s share (Adam 1:10 PM 12-03)
    for (const [f, v] of [
      [shareFile, baked?.share],
      [failedFile, baked?.share_failed],
      [soloFile, baked?.solo_share],
      [soloFailed, baked?.solo_share_failed],
    ]) {
      if (v) seed(f, JSON.stringify(v));
      else dropKept(f);
    } // the shares and a failed run's note, as the app's board reads them
    return text;
  });

/**
 * The board row's men as baked (row-men.json, site-src/bake.mjs rowMenFile), put where the app's pool join reads its raw pull (out-pool.js), so every row man is in the
 * pool here as in the app. Only when the baked row is the one the slate in hand was built from; otherwise the join says the row could not be read, as the app would.
 */
const rowMenOf = (slate, slateText) =>
  loadOnce(`slates/${slate}/row-men.json`, () => readBaked(`slates/${slate}/row-men.json`)).then((text) => {
    if (text === null || slateText === null) return text;
    const { from, players } = JSON.parse(text),
      builtFrom = JSON.parse(slateText)?.built_from;
    if (typeof from === "string" && from === builtFrom)
      seed(`/data/${from}/board_row.json`, JSON.stringify({ players }));
    return text;
  });
/** His Minutes-page calls (minutes-edits.json), which the app's read of the slate applies (out-pool.js applyHis), this visitor's own In and typed minutes on them (my-minutes.js); none baked and none of his own: none here either. */
const editsOf = (slate) =>
  loadOnce(`slates/${slate}/minutes-edits.json`, () => readBaked(`slates/${slate}/minutes-edits.json`)).then((text) => {
    layEdits(slate, text);
    return text;
  });

// ---------- the slate's site.json: our figures, and his overrides, scenarios and saved work as the starting point (site-src/site-doc.js) ----------
setLayer({ encode, decode, migrate });
const baselineSeeded = new Map(); // file -> the text last put in memory from the baseline
/**
 * His overrides, scenarios, picks, working lineup, saved lists, builds and spots are put under the visitor's own: a file this browser holds (its storage, or a change made on this page) is
 * never replaced, and a baseline file not yet changed here is replaced by a newer publish. Nothing here is ever written back to the site.
 */
function seedBaseline(slate, site) {
  const b = site?.baseline;
  // Overrides and scenarios are layered per man and per team (layers.js): the newest baseline is always the base and this browser keeps only its own differences from it.
  setBaseline(
    slate,
    b ? { overrides: b.overrides ?? null, scenarios: b.scenarios ?? null, version: b.version ?? null } : null,
  );
  for (const { file, text } of baselineFiles(site, slate)) {
    let held = null;
    if (layeredPath(file) !== null)
      held = peek(file); // memory holds the baseline itself (storage is read through the layer)
    else {
      try {
        held = fs.readFileSync(file);
      } catch (e) {
        if (e?.code !== "ENOENT") throw e;
      }
    }
    if (held === null || held === baselineSeeded.get(file)) {
      seed(file, text);
      baselineSeeded.set(file, text);
    }
  }
}
const rosterText = new Map();
/** The slate's roster, for telling an Apply record's men by team (layers.js); parsed again only when the slate file changed. */
function rosterOf(slate, text) {
  if (text === null || rosterText.get(slate) === text) return;
  rosterText.set(slate, text);
  setRoster(slate, JSON.parse(text).players);
}
const siteOf = (slate) =>
  loadOnce(`slates/${slate}/site.json`, async () => {
    const text = await readBaked(`slates/${slate}/site.json`);
    if (text !== null) {
      seed(`${DATA}/${slate}/site.json`, text);
      seedBaseline(slate, JSON.parse(text));
    }
    return text;
  });

// ---------- files newer than Pages serves: the site's Pull now (site-pull.js) read them from the site repo the moment the cloud job pushed ----------
const adopted = new Map(); // site path -> text
const fileOf = (rel) => (rel === "slates.json" ? `${DATA}/manifest.json` : `${DATA}/${rel.replace(/^slates\//, "")}`);
/**
 * Puts files read straight from the site repo in place of what Pages still serves, so the board's next check takes them in place. A site.json also lays its baseline (his overrides and
 * saved work) as siteOf does; it is read before anything is taken, so one that is not JSON throws with nothing adopted and the press says the new numbers could not be read (G62).
 */
export function adoptFresh(files) {
  const entries = Object.entries(files ?? {}).filter(([, text]) => typeof text === "string");
  const sites = entries.flatMap(([rel, text]) => {
    const m = /^slates\/([^/]+)\/site\.json$/.exec(rel);
    return m ? [[m[1], JSON.parse(text)]] : [];
  });
  for (const [rel, text] of entries) {
    adopted.set(rel, text);
    once.set(rel, Promise.resolve(text));
    seed(fileOf(rel), text);
  }
  for (const [slate, site] of sites) seedBaseline(slate, site);
  // the board now holds the pull, whose moves are Adam's own lines once published: the Log's record of this visitor's changes begins again from it, so his next change logs only itself
  for (const slate of new Set(entries.map(([rel]) => /^slates\/([^/]+)\//.exec(rel)?.[1]).filter(Boolean)))
    dropKept(`${MINE}/slates/${slate}/${STATE_FILE}`);
}
const stampOfMoves = (text) => {
  try {
    return String(JSON.parse(text)?.stamp ?? "").split("|")[0];
  } catch {
    return "";
  }
};
const PULL_STAMP = /^\d{4}-\d{2}-\d{2}T\d{6}[+-]\d{4}$/;
/** May the pull-moves text `next` replace `held`: its pull at least as new. Only two pull stamps are compared; a held text with none (no readable pull) always gives way, and a next text with none never replaces a held pull. Pure. */
const atLeastAsNew = (next, held) => {
  const a = stampOfMoves(next),
    b = stampOfMoves(held);
  if (!PULL_STAMP.test(b)) return true;
  return PULL_STAMP.test(a) && a >= b;
};
/**
 * The pull-moves text the once-a-minute check goes by: an adopted file stands until Pages serves the same text, or a pull at least as new (its
 * raw stamp the same or later, its text different: a rebuild of that pull or a newer one), and then the adoption ends for that slate. Pure but
 * for the adopted map.
 */
export function keepAdopted(slate, pagesText) {
  const rel = `slates/${slate}/pull-moves.json`;
  if (!adopted.has(rel)) return pagesText;
  const mine = adopted.get(rel);
  if (pagesText !== null && (pagesText === mine || atLeastAsNew(pagesText, mine))) {
    for (const f of SLATE_FILES) {
      adopted.delete(`slates/${slate}/${f}`);
      if (f !== "pull-moves.json") once.delete(`slates/${slate}/${f}`); // Pages has the publish now: a slate taken while off screen is read whole from it, never from older files held here
    }
    return pagesText;
  }
  return mine;
}
// ---------- the publish the page's files came from (Adam 8:01 PM 12-02: an open site page kept a man the app had Out) ----------
// baked/meta.json (under a kilobyte, written by every publish: tools/publish.mjs meta) is read before the slate's first files and on every once-a-minute check. A new publish
// lets the slate's files go, whatever its pull stamp says (the console's inputs and his saved work are not in that stamp), and the shim's pull-stamp answer carries the publish
// (shim/pull-moves.js), so the board's check reads the slate again in place. A visitor's own changes are his browser's (layers.js) and stay.
export const PUBLISH_FILE = "/data/site-publish.json";
let pubHeld = null; // { key: "<commit>@<published time>", ms } of the files in hand; null until read
let pubWarned = null; // the last reason meta.json could not be used, said once (G62: the check goes on by the pull stamp alone)
/** { key: "<commit, 12 characters>@<publishedAt>", ms } from meta.json's text, or null when it does not say both or its time does not read. Pure. */
export function publishOf(text) {
  let m;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  const ms = Date.parse(m?.publishedAt ?? "");
  return typeof m?.sourceCommit === "string" && typeof m?.publishedAt === "string" && Number.isFinite(ms)
    ? { key: `${m.sourceCommit.slice(0, 12)}@${m.publishedAt}`, ms }
    : null;
}
/**
 * What a new read of the publish does: { held, letGo }. A read that says nothing keeps what is held; the first read is taken as the files' own; a read published earlier than the one held
 * (a cache serving an older publish) is passed over; a newer one is taken only once the pull stamp read with it is at least as new as the one held (stampOk), else the next check tries
 * again (review 12-02). Pure.
 */
export function nextPublish(held, read, stampOk = true) {
  if (read == null || (held != null && (read.key === held.key || read.ms < held.ms || !stampOk)))
    return { held, letGo: false };
  return { held: read, letGo: held != null };
}
const warnPublish = (why) => {
  if (pubWarned === why) return;
  pubWarned = why;
  console.warn(`The site's publish stamp ${why}; new numbers are found by the pull stamp alone until it reads.`);
};
/** baked/meta.json's publish, or null (missing, unreadable or not well formed: warned once per reason). */
async function readPublish() {
  let text;
  try {
    text = await readBaked("meta.json");
  } catch (e) {
    warnPublish(`could not be read (${e.message})`);
    return null;
  }
  if (text === null) {
    warnPublish("is not on the site (baked/meta.json answered 404)");
    return null;
  }
  const read = publishOf(text);
  if (!read) warnPublish("does not read (baked/meta.json has no commit or publish time)");
  return read;
}
/** Takes a publish read (nextPublish) and lets the files of every slate in hand go when it is new (a day can have two, and the one he is not looking at is read again when he goes back to it); an adopted file (site Pull now) is newer than Pages and stands. */
function takePublish(read, stampOk) {
  const n = nextPublish(pubHeld, read, stampOk);
  if (n.letGo)
    for (const rel of [...once.keys()]) {
      const m = /^slates\/([^/]+)\/(.+)$/.exec(rel);
      if (
        m &&
        m[2] !== "pull-moves.json" &&
        SLATE_FILES.includes(m[2]) &&
        !adopted.has(`slates/${m[1]}/pull-moves.json`)
      )
        once.delete(rel);
    }
  pubHeld = n.held;
  if (pubHeld) seed(PUBLISH_FILE, JSON.stringify({ publish: pubHeld.key }));
}
/** The publish of the files about to be read, taken once before the slate's first files (never later than them, so a publish landing in between is found by the next check). */
const firstPublish = () =>
  pubHeld == null
    ? loadOnce("meta.json", async () => {
        takePublish(await readPublish(), true);
        return pubHeld?.key ?? null;
      })
    : null;

/**
 * The board's once-a-minute check reads the baked pull stamp afresh, so a publish made while the page is open reaches it: when the stamp has
 * moved to a pull at least as new as the one held, the slate's files are let go and the board's next read of the slate takes the new ones, as a
 * new pull does in the app. A file older than the one held (a cache serving an earlier publish) never replaces it. The publish itself is read first (readPublish) and taken with the stamp (takePublish).
 */
async function freshStamp(slate) {
  const pub = await readPublish(); // read before the pull stamp: the publish is taken only once the stamp read after it is at least as new as the one held
  const rel = `slates/${slate}/pull-moves.json`;
  const text = keepAdopted(slate, await readBaked(rel));
  if (text === null) return null;
  const held = once.has(rel) ? await once.get(rel).catch(() => null) : null;
  takePublish(pub, held === null || atLeastAsNew(text, held));
  if (held !== null && held !== text) {
    if (!atLeastAsNew(text, held)) return held; // older than what the board shows: keep what is held
    for (const f of SLATE_FILES) once.delete(`slates/${slate}/${f}`);
  }
  if (held === null || held !== text) once.set(rel, Promise.resolve(text));
  seed(`${DATA}/${slate}/pull-moves.json`, text);
  return text;
}

const namesIn = (text) => {
  try {
    const l = JSON.parse(text)?.slates;
    return Array.isArray(l) ? l.map((x) => String(x.slate)).sort() : [];
  } catch {
    return [];
  }
};
/** Whether Pages' slate list is behind the one a press took: an older newest slate, or the same day's without a slate the press brought (its late one). Pure. */
export function listBehind(pages, mine) {
  const a = namesIn(pages),
    b = namesIn(mine),
    newest = (l) => l.at(-1) ?? "";
  return newest(a) < newest(b) || (newest(a) === newest(b) && b.some((s) => !a.includes(s)));
}
/**
 * The slate list, read afresh on every ask so the board's once-a-minute check sees a slate published after the page opened (the new day's, or the day's late one). A list adopted
 * by Pull now stands until Pages' list has caught up with it (listBehind); a Pages list that is missing or unreadable keeps what is held.
 */
async function freshSlates() {
  const rel = "slates.json",
    file = `${DATA}/manifest.json`;
  const pages = await readBaked(rel);
  if (adopted.has(rel)) {
    const mine = adopted.get(rel);
    if (pages === null || listBehind(pages, mine)) return mine;
    adopted.delete(rel);
  }
  if (pages === null) return once.has(rel) ? once.get(rel) : null;
  once.set(rel, Promise.resolve(pages));
  seed(file, pages);
  return pages;
}

/** The lineup read (baked lineups-latest.json), read again on every ask rather than once per page, so the proposals bar sees a newer publish. */
async function freshLineups(slate) {
  const text = await readBaked(`slates/${slate}/lineups-latest.json`);
  const file = `${DATA}/${slate}/news/lineups/latest.json`;
  if (text !== null) seed(file, text);
  else dropKept(file); // the bake has none now: an earlier copy must not keep answering
  return text;
}

/**
 * The Log tab's lines: Adam's (baked change-log.jsonl), read again on every ask so the tab sees a newer publish, and this visitor's own changes after them (siteDoor's log, kept in this browser); the
 * app's GET route sorts them newest first. Neither: none here either.
 */
async function freshChangeLog(slate) {
  const text = await readBaked(`slates/${slate}/change-log.jsonl`);
  const file = `${DATA}/${slate}/change-log.jsonl`;
  let mine = null;
  try {
    mine = fs.readFileSync(`${MINE}/slates/${slate}/${LOG_FILE}`);
  } catch (e) {
    if (e?.code !== "ENOENT") throw e;
  }
  const both =
    text === null && mine === null
      ? null
      : `${text ?? ""}${text && !text.endsWith("\n") && mine ? "\n" : ""}${mine ?? ""}`;
  if (both !== null) seed(file, both);
  else dropKept(file);
  return both;
}

// ---------- the change log of this visitor's own changes (the app's own, server/slate/change-log.js, under its own root in this browser's storage) ----------
// The app logs each change of his after its answer (change-log-hook.js watchWrite, makeServer's changeLog); here the same door is put on the site's answers, reading the board as this visitor sees it.
// Its logged state is begun again on a newer publish, so Adam's pulls and news, already in his own lines, are not logged a second time as moves between steps of this visitor's.
const MINE = "/data/mine";
const minePublishFile = (slate) => `${MINE}/slates/${slate}/change-log-publish.json`;
function rebaseOnPublish(slate) {
  const key = pubHeld?.key ?? null;
  if (key === null) return;
  try {
    let held = null;
    try {
      held = JSON.parse(fs.readFileSync(minePublishFile(slate)))?.publish ?? null;
    } catch (e) {
      if (e?.code !== "ENOENT") throw e;
    }
    if (held === key) return;
    if (held !== null) dropKept(`${MINE}/slates/${slate}/${STATE_FILE}`);
    fs.writeFileSync(minePublishFile(slate), JSON.stringify({ publish: key }));
  } catch (e) {
    console.warn(
      `The Log tab's record of this browser's changes could not be begun again on the new publish (${e.message}).`,
    );
  }
}
const ourRead = (s, d) => bakedOurs(s, d);
const siteDoor = {
  snapshot: (slate) => {
    // only the slate in hand keeps a starting point in this browser: another slate's would sit in storage for good (its log lines stay)
    dropKeptWhere((q) => {
      const m = /^\/data\/mine\/slates\/([^/]+)\/change-log-(state|publish)\.json$/.exec(q);
      return m !== null && m[1] !== slate;
    });
    rebaseOnPublish(slate);
    return snapshotIfNew(slate, ourRead, MINE);
  },
  record: (slate, w, before) =>
    recordBoard(slate, w, { ourPlayers: ourRead, nowMs: PARITY_NOW ?? Date.now(), root: MINE, before }),
};

const inputsRel = (slate) => `slates/${slate}/console-inputs.json`;
const consoleInputsOf = (slate) => seedBaked(inputsRel(slate), `${DATA}/${slate}/console-inputs.json`);
/**
 * Whether the answer just given must be worked again: its self-check judged a team off 240, and the Console's inputs it is judged on were not yet read from the publish in hand (loadFor leaves them
 * out of a board read, as they are large and only such a team needs them). They are read here. A read that fails leaves the answer as it is, the check's own line saying why.
 */
async function inputsForCheck(pathname) {
  const slate = /^\/api\/(?:slate|board-check)\/([a-z0-9-]+)$/.exec(pathname)?.[1];
  if (!slate || !tookMarks(slate) || once.has(inputsRel(slate))) return false;
  try {
    return (await consoleInputsOf(slate)) !== null;
  } catch (e) {
    console.warn(`The board's self-check could not read the Console's inputs (${e.message}).`);
    return false;
  }
}

/** A request that carries men sitting (the Cash ranks' Out, the Constellation tab's If he sits): their teams are worked again from the console's inputs (server/slate/whatif-temp.js). */
const sitsMen = (body) => typeof body === "string" && body.includes('"whatif"');
/** The published files a request needs, in memory before the app's handler reads them. */
async function loadFor(pathname, requestBody = null) {
  const m = /^\/api\/(?:slate|board-check)\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!m) return null;
  let slate;
  try {
    slate = decodeURIComponent(m[1]);
  } catch {
    return null; // the handler refuses the name
  }
  if (!/^[a-z0-9-]+$/.test(slate)) return null;
  if (m[2] === "/pull-stamp") return freshStamp(slate);
  if (m[2] === "/news-lineups") return freshLineups(slate);
  await firstPublish(); // the publish these files come from, read before them
  if (m[2] === "/change-log")
    return Promise.all([seedBaked(`slates/${slate}/slate.json`, `${DATA}/${slate}/slate.json`), freshChangeLog(slate)]); // the route answers only for a slate on the site
  const jobs = [
    seedBaked(`slates/${slate}/slate.json`, `${DATA}/${slate}/slate.json`).then((t) => {
      rosterOf(slate, t);
      return rowMenOf(slate, t).then(() => t);
    }),
    seedBaked(`slates/${slate}/pull-moves.json`, `${DATA}/${slate}/pull-moves.json`),
    figuresOf(slate),
    siteOf(slate),
    editsOf(slate),
    ownFitOf(slate),
    newMinPackOf(slate),
    seedBaked("league/aliases.json", "/data/players/aliases.json"),
  ]; // the player alias book (server/lib/aliases.js), so the joins here match as the app's do
  if (m[2] === undefined || m[0].startsWith("/api/board-check/")) jobs.push(freshLineups(slate)); // the board and its self-check read the lineup read (board-check.js), so it is in memory before the first board read, not only after the bar's own ask
  const inputs = () => consoleInputsOf(slate);
  // a saved what-if and a resend are judged on them too (server/slate/whatif-arm.js, resend.js)
  if (/^\/(console|whatifs|resend)/.test(m[2] ?? "") || sitsMen(requestBody)) {
    usageSlate = slate;
    jobs.push(inputs());
  }
  await Promise.all(jobs);
  if (worksAgain(slate)) await inputs(); // a team of this visitor's own making is worked again from them (my-minutes.js), judged once his saved work and the published one are both in hand
  if (m[2] === undefined && armedOn(slate)) {
    usageSlate = slate;
    await inputs();
    await judgeWhatifs(slate);
  }
  return null;
}

/** Whether this browser holds a what-if on the slate. A file that cannot be read says yes: the step itself names it. */
function armedOn(slate) {
  try {
    return Object.keys(readWhatifs(slate).teams).length > 0;
  } catch (e) {
    if (e?.code !== "WHATIFS_UNREADABLE") throw e;
    return true;
  }
}
const judged = new Map(); // slate -> the inputs text its what-ifs were last judged on
/**
 * The app judges his armed what-ifs inside every news pass (server/slate/news-apply.js); the site's news arrives with a publish, so they are judged here on the first board read of newly published inputs:
 * the app's own step, which puts a fitting one's numbers on the board and takes off one that no longer fits (server/slate/whatif-arm.js).
 */
async function judgeWhatifs(slate) {
  const text = peek(`${DATA}/${slate}/console-inputs.json`);
  if (text === null || judged.get(slate) === text) return;
  judged.set(slate, text);
  try {
    const r = armAndSend(slate, { usage: await bakedUsage(), nowMs: PARITY_NOW ?? Date.now(), ourPlayers: bakedOurs });
    if (r.status === "failed") console.warn(`What-ifs: ${r.note}`);
  } catch (e) {
    console.warn(`What-ifs could not be judged on the newly published figures (${e.message}); the board is unchanged.`);
  }
}

/** The app's ourProjection hook (server/server.js withOurs): our engine's figures as baked at publish, the teams this visitor changed worked again on top (my-minutes.js); with none baked, TwoGun's numbers, marked on every man and in the slate's proj_problem. */
const bakedOurs = (slate, slateData) => {
  layFit(slate);
  return workedAgain(slate, applyOursDoc(slateData, siteDoc(slate)));
};

// The parity check (tools/site_parity.mjs loadSite) sets this before loading, so the site and the app copy answer at one shared reference time and an age in minutes cannot tick between them; a visitor never sets it, so the site reads the real clock.
const PARITY_NOW = Number.isFinite(globalThis.NBADFS_PARITY_NOW_MS) ? globalThis.NBADFS_PARITY_NOW_MS : null;
/** The page's send of a role mark, an In or a typed number (the app's minutes route), answered in this browser (my-minutes.js) behind the change log's door, as the app's route is. */
async function minutesAnswer(slate, team, body) {
  await loadFor(`/api/slate/${slate}/console`);
  const pathname = `/api/minutes/${slate}/team/${team}`,
    req = makeRequest("POST", pathname, {}, null),
    { res, done } = makeAnswer();
  watchWrite(req, res, pathname, siteDoor, queueMicrotask); // the board before the change, read now, for the first change on the slate
  const r = answerMinutes(slate, team, body, PARITY_NOW ?? Date.now());
  if (r.status === 200) req.jsonBody = JSON.parse(body); // read whole by answerMinutes already: the words of his change
  res.writeHead(r.status);
  res.end(JSON.stringify(r.body));
  return done;
}
const lowsRead = { text: null, of: new Map() }; // the last figures.json read for its low_min, so a press does not parse it again
/** The app's minutesLows hook: each man's own worst nights in minutes as baked with the season figures (figures.json), so a floor here is the app's; with none baked, every floor rests on men like him. */
function bakedLows(slate, slateData) {
  const text = peek(`${DATA}/${slate}/figures.json`);
  if (text !== lowsRead.text) {
    const men = text === null ? {} : (JSON.parse(text).players ?? {});
    Object.assign(lowsRead, { text, of: new Map(Object.entries(men).map(([id, f]) => [id, f.low_min ?? null])) });
  }
  return {
    ...slateData,
    players: slateData.players.map((p) => ({ ...p, low_min: lowsRead.of.get(String(p.dk_id)) ?? null })),
  };
}
// ---------- the New min column: worked here with the app's own code (server/minutes2/new-min-of.js) on the board as this visitor has changed it ----------
const packs = new Map(); // slate -> { text, read: null | { night, st } | { night, why }, men, of }
/** The night's fit pack as baked with the slate (site-src/bake.mjs new-min-pack.json); read once per publish like the slate's other files. */
const newMinPackOf = (slate) =>
  loadOnce(`slates/${slate}/new-min-pack.json`, () => readBaked(`slates/${slate}/new-min-pack.json`)).then((text) => {
    if (!packs.has(slate) || packs.get(slate).text !== text)
      packs.set(slate, { text, read: null, men: null, of: null });
    return text;
  });
/** A pack's text as the state the figures read: { st } or { why }. Pure. */
function readPack(text, night) {
  let pack;
  try {
    pack = JSON.parse(text);
  } catch {
    return { why: "the New min fit pack published with this slate could not be read" };
  }
  return stateOfPack(pack, night);
}
/**
 * The app's newMinutes hook: each man's New min worked again here, as the app works it (board-figure.js withNewMinutes), on the board as it stands in this browser (his In, Out, role marks and
 * depth moves are on p.ours through bakedOurs). Without a usable fit pack, the figures baked at publish, each man's hover saying they do not follow his changes and why.
 */
function siteNewMinutes(slate, slateData) {
  const night = slateData?.date ?? /^\d{4}-\d{2}-\d{2}/.exec(String(slate))?.[0] ?? null;
  if (!night) return layNewMinutes(slateData, new Map(), "the slate has no date");
  const held = packs.get(slate);
  if (!held || held.text === null)
    return bakedNewMinutes(slate, slateData, "no New min fit pack was published with this slate");
  if (held.read?.night !== night)
    Object.assign(held, { read: { night, ...readPack(held.text, night) }, men: null, of: null });
  if (!held.read.st) return bakedNewMinutes(slate, slateData, held.read.why);
  const men = menSignature(slateData.players);
  if (held.men !== men) {
    try {
      Object.assign(held, { men, of: newMinutesOf(slateData.players ?? [], night, held.read.st) });
    } catch (e) {
      console.warn(`New min could not be worked on this board (${e.message}); the figures baked at publish are shown.`);
      return bakedNewMinutes(slate, slateData, "the New min figures could not be worked on this board here");
    }
  }
  return layNewMinutes(slateData, held.of);
}
/** The New min column's figures as baked with the slate (site.json new_minutes), for when they cannot be worked here (why): each man's by new-min-of.js bakedNewMin. */
function bakedNewMinutes(slate, slateData, why) {
  const of = siteDoc(slate)?.new_minutes;
  if (!of) return layNewMinutes(slateData, new Map(), why); // none baked either: every man blank, with the reason
  return {
    ...slateData,
    players: slateData.players.map((p) => ({ ...p, ...bakedNewMin(of[String(p.dk_id)], p.ours?.playing, why) })),
  };
}
let usageSlate = null; // the slate whose Console inputs the request in hand loaded
const usageRead = { text: null, state: null }; // parsed once per file: the inputs are large
/** The app's usageTable hook: the usage table's state as the slate's inputs were published with it. Their figures are worked already, so the state is all a what-if's send asks of it (slate/whatif-arm.js). */
async function bakedUsage() {
  const text = usageSlate ? peek(`${DATA}/${usageSlate}/console-inputs.json`) : null;
  if (text !== usageRead.text) Object.assign(usageRead, { text, state: text === null ? null : JSON.parse(text).usage });
  return usageRead.state ?? { state: "off", message: "The usage table was not published with this slate." };
}
const server = makeServer({
  usageTable: bakedUsage,
  seasonFigures: bakedFigures,
  ourProjection: bakedOurs,
  minutesLows: bakedLows,
  newMinutes: siteNewMinutes,
  nowMs: PARITY_NOW,
});

/** A request as the app's handler reads one. The body arrives once its reader is listening. */
function makeRequest(method, url, headers, body) {
  const on = {};
  let sent = false;
  return {
    method,
    url,
    headers,
    complete: true,
    destroyed: false,
    on(event, fn) {
      on[event] = fn;
      if (event === "end" && !sent) {
        sent = true;
        queueMicrotask(() => {
          if (body) on.data?.(new TextEncoder().encode(body));
          on.end?.();
        });
      }
      return this;
    },
  };
}

/** An answer as the app's handler writes one; `done` is settled with the Response, or rejected when the answer is dropped. */
function makeAnswer() {
  const on = {};
  const chunks = [];
  let status = 200,
    resolve,
    reject;
  const done = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const res = {
    statusCode: 200,
    headersSent: false,
    destroyed: false,
    closed: false,
    writableFinished: false,
    shouldKeepAlive: true,
    socket: { destroyed: false },
    on(event, fn) {
      on[event] = fn;
      return this;
    },
    writeHead(code) {
      status = code;
      res.statusCode = code; // the change log's door logs only a 200 (change-log-hook.js watchWrite)
      res.headersSent = true;
      return this;
    },
    write(text) {
      res.headersSent = true;
      chunks.push(text);
      return true;
    },
    end(text) {
      if (text != null) chunks.push(text);
      res.headersSent = true;
      res.writableFinished = true;
      res.closed = true;
      resolve(new Response(chunks.join(""), { status, headers: JSON_TYPE }));
      on.close?.();
    },
    destroy() {
      res.destroyed = true;
      res.closed = true;
      reject(aborted());
      on.close?.();
    },
  };
  /** The caller went away: the handler hears what a dropped connection tells it. */
  const drop = () => {
    if (!res.writableFinished && !res.destroyed) res.destroy();
  };
  return { res, done, drop };
}

function runHandler(method, url, headers, body, signal) {
  const { res, done, drop } = makeAnswer();
  if (signal?.aborted) return Promise.reject(aborted());
  signal?.addEventListener("abort", drop, { once: true });
  const req = makeRequest(method, url, headers, body);
  watchWrite(req, res, new URL(url, "http://127.0.0.1").pathname, siteDoor, queueMicrotask); // his change logged after its answer, as the app's server does
  server.handler(req, res);
  return done.finally(() => signal?.removeEventListener("abort", drop));
}

// A visitor's own file that fails its check can only be fixed by removing it, and there is no one else to do that for him.
const DAMAGED = new Set(["OVERRIDES_UNREADABLE", "SCENARIOS_UNREADABLE"]);
async function damagedCode(response) {
  if (response.status !== 500) return null;
  try {
    const code = (await response.clone().json())?.error?.code;
    return DAMAGED.has(code) ? code : null;
  } catch {
    return null;
  }
}

async function appAnswer(method, pathname, url, headers, body, signal) {
  const first = await runHandler(method, url, headers, body, signal);
  const code = await damagedCode(first);
  if (!code) return first;
  const slate = decodeURIComponent(/^\/api\/slate\/([^/]+)/.exec(pathname)?.[1] ?? "");
  console.warn(`This browser's saved changes for ${slate} could not be read and were removed (${code}).`);
  dropKept(`${DATA}/${slate}/${code === "OVERRIDES_UNREADABLE" ? "overrides" : "scenarios"}.json`);
  return runHandler(method, url, headers, body, signal);
}

// ---------- the player card's two routes, from baked files ----------
const CARD_FILE = (params, kind) => {
  const name = params.get("name"),
    team = params.get("team");
  if (typeof name !== "string" || !/^[A-Z]{2,4}$/.test(team ?? "")) return null;
  const key = nameKey(name);
  return key ? `cards/${team}/${key}.${kind}.json` : null;
};
async function cardAnswer(method, params, kind, code, status, message) {
  if (method !== "GET") return answer(200, { closed: true }); // the app's card-close: nothing is running here to stop
  const rel = CARD_FILE(params, kind);
  const text = rel ? await readBaked(rel) : null;
  if (text === null) return refusal(status, code, message);
  return new Response(text, { status: 200, headers: JSON_TYPE });
}

/** GM Mode's answer as baked with the slate (site-src/bake.mjs gm.json), read on every ask so an open page takes a newer publish. */
async function gmAnswer(slate) {
  const text = await readBaked(`slates/${slate}/gm.json`);
  return text === null
    ? refusal(404, "NO_GM", "GM Mode's count of missed games is not on the public site for this slate yet.")
    : new Response(text, { status: 200, headers: JSON_TYPE });
}

/** The minutes page's games as baked with the slate (site-src/bake.mjs why-games.json). */
async function whyGamesAnswer(slate) {
  const text = await readBaked(`slates/${slate}/why-games.json`);
  return text === null
    ? refusal(404, "NO_WHY", "The games behind the minutes are not on the public site for this slate yet.")
    : new Response(text, { status: 200, headers: JSON_TYPE });
}

/** The slate menu's list (the app's /api/slates): the baked one, with which of a day's two slates is active now (current-slate.js siteMenu). The app's own route asks its day rules for that, which stay on the computer. */
async function slatesAnswer() {
  const text = await freshSlates();
  return answer(200, { slates: siteMenu(text === null ? [] : JSON.parse(text)?.slates, PARITY_NOW ?? Date.now()) });
}

/** Answers one /api request as the app would, as a Response; throws AbortError when the signal fires, as fetch does. */
export async function apiFetch(path, init = {}) {
  const url = new URL(path, "http://127.0.0.1");
  const method = (init.method ?? "GET").toUpperCase();
  try {
    if (url.pathname === "/api/player-log")
      return await cardAnswer(
        method,
        url.searchParams,
        "log",
        "NO_LOG",
        404,
        "His game log is not on the public site yet.",
      );
    if (url.pathname === "/api/player-usage")
      return await cardAnswer(
        method,
        url.searchParams,
        "usage",
        "NO_USAGE",
        502,
        "His usage figures are not on the public site yet.",
      );
    if (method === "GET" && url.pathname === "/api/slates") return await slatesAnswer();
    const gm = method === "GET" ? /^\/api\/slate\/([a-z0-9-]+)\/gm$/.exec(url.pathname) : null;
    if (gm) return await gmAnswer(gm[1]);
    const why = method === "GET" ? /^\/api\/slate\/([a-z0-9-]+)\/why-games$/.exec(url.pathname) : null;
    if (why) return await whyGamesAnswer(why[1]);
    const mins = method === "POST" ? /^\/api\/minutes\/([a-z0-9-]+)\/team\/([A-Z]{2,4})$/.exec(url.pathname) : null;
    if (mins) return await minutesAnswer(mins[1], mins[2], init.body);
    if (url.pathname === "/api/player-bio")
      await Promise.all([
        seedBaked("league/bio.json", "/data/players/bio.json"),
        seedBaked("league/aliases.json", "/data/players/aliases.json"),
      ]); // the card's bio line: the bio file and the alias book its man is found through
    await loadFor(url.pathname, init.body);
  } catch (e) {
    return refusal(
      503,
      "SITE_READ",
      `The site's files could not be read (${e.message}). Check the connection and reload.`,
    );
  }
  const headers = { host: "127.0.0.1", ...Object.fromEntries(new Headers(init.headers ?? {}).entries()) };
  const ask = () =>
    appAnswer(
      method,
      url.pathname,
      `${url.pathname}${url.search}`,
      headers,
      typeof init.body === "string" ? init.body : null,
      init.signal,
    );
  const first = await ask();
  return method === "GET" && (await inputsForCheck(url.pathname)) ? ask() : first;
}

/** Sends the page's /api calls here; every other fetch goes out as usual. */
export function installApi(target = globalThis) {
  const real = target.fetch.bind(target);
  target.fetch = (input, init) => {
    const path = typeof input === "string" ? input : null;
    return path?.startsWith("/api/") ? apiFetch(path, init) : real(input, init);
  };
}
