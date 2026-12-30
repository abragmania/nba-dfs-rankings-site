// The public site's Pull now: the board's button (server/board/pull-now.js) runs this instead of the app's POST /api/pull-now. It starts the
// cloud job (.github/workflows/cloud-pull.yml, quick: pull, slate, news, save, publish) through GitHub's API with a fine-grained key Adam
// pastes once (Actions read and write on abragmania/NBADFSRankings only), kept in this browser's localStorage and sent only to api.github.com
// in a header, never in an address and never logged. It follows the run every 5 seconds for up to 15 minutes, then says it is waiting and looks on slowly. Whether a press's run published is read
// from the site repo's baked/meta.json (published after the run started, from a new commit), never from a step's conclusion. The status block's result
// for a finished run its read does not cover (server/board/cloud-run.js, shared with the app) takes the reason a run's steps name for not publishing, and
// calls a run published only when its steps claim it AND the site's meta shows a publish at or after the run's start (the publish step runs with
// continue-on-error, so its "success" alone proves nothing); else unknown, saying why. Then the slate on
// show is read from the site repo's freshly pushed baked files through GitHub's contents API (no wait for Pages) and the board takes them in
// place through its own refresh. Once a dispatch is sent, no GitHub error is called a failure: the job may be running. Pure parts tested in node.
// The dropdown's Upload salary file runs through the same press (run({ upload }), site-src/site-upload.js; Adam 10:21 AM 12-09): the file checked here with the app's reader, put
// in the data repo (the key then also needs Contents read and write there), the cloud job started with salary_upload=<its path> and followed as above.
// With the pull relay set (relay-pull.js RELAY_ADDRESS, handed in by site.js) a press, an upload and the status go through it and no key is ever asked for; the key and all that is
// said of it above are then only the way back when the relay is silent and this browser still keeps one. The site repo is public, so its files are read with no key.
import { adoptFresh } from "./static-api.js?v=c461315c98b6";
import { poolRowWhy, hasDkId } from "../server/slate/out-pool.js?v=c461315c98b6";
import { pullLine, buildSources, etStamp, cloudState, newestDone, publishedChanges } from "../pull-now.js?v=c461315c98b6";
import { isSalarySlate } from "../pull-causes.js?v=c461315c98b6";
import { feedsOf, feedRows, goodPull, lookReadMs } from "../pull-now-fresh.js?v=c461315c98b6";
import { slateLabel } from "../board-views.js?v=c461315c98b6";
import { siteMenu } from "../server/slate/current-slate.js?v=c461315c98b6";
import { isMainSlate } from "../server/slate/slate-times.js?v=c461315c98b6";
import { officialLine } from "../official-line.js?v=c461315c98b6";
import { deployOutcome, deployRunsUrl } from "../deploy-outcome.js?v=c461315c98b6";
import {
  readChosen,
  sendChosen,
  uploadOutcome,
  uploadResult,
  sentFirst,
  randomTag,
  UPLOAD_ASK,
} from "./site-upload.js?v=c461315c98b6"; // the site's Upload salary file rides this runner (Adam 10:21 AM 12-09)
import {
  createRelayPull,
  asGitHubRun,
  asJobs,
  rest,
  watchPaceMs,
  watchPublish,
  newestPublishMs,
  sayMissed,
  LATE,
} from "./relay-pull.js?v=c461315c98b6";

export const DATA_REPO = "abragmania/NBADFSRankings";
export const SITE_REPO = "abragmania/nba-dfs-rankings-site";
export const WORKFLOW = "cloud-pull.yml";
export const POLL_MS = 5_000,
  MAX_MS = 15 * 60_000;
export const FIND_AFTER_ERROR_MS = 60_000; // after a dispatch error that may still have started a run, how long the runs list is watched for it
export const POLL_ERRORS = 3; // GitHub errors in a row while following a run before the page says it is waiting and looks on slowly
const WAITING = "Still waiting for the cloud pull. This page keeps looking and shows the new numbers when they land.";
export const JOBS_RETRY_MS = 2 * 60_000; // a run's steps that could not be read are not asked for again by the status sooner than this
export const STORE_KEY = "nbadfs.githubKey";
const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com"; // the public site repo's files with no key: not counted against the 60 answers an hour the API gives a browser without one
const READ_LIMIT_MS = 30_000; // a file read with no key ends after this, so a dead connection cannot hold a press
const HEAD_HOLD_MS = 5 * 60_000; // after GitHub refused the newest commit to a browser with no key, how long it is not asked again
const CHECK_ACTIONS = "check Actions on GitHub before pressing again";

// ---------- the key, in this browser only ----------
export function keyStore(storage = globalThis.localStorage) {
  return {
    get() {
      try {
        return storage?.getItem(STORE_KEY) || null;
      } catch {
        return null;
      }
    },
    set(v) {
      try {
        storage?.setItem(STORE_KEY, v);
        return true;
      } catch {
        return false;
      }
    },
    forget() {
      try {
        storage?.removeItem(STORE_KEY);
      } catch {
        /* nothing kept to remove: this browser keeps nothing */
      }
    },
  };
}

/** The headers every GitHub call carries; the key goes only here. Pure. */
export const ghHeaders = (key, accept = "application/vnd.github+json") => ({
  Accept: accept,
  Authorization: `Bearer ${key}`,
  "X-GitHub-Api-Version": "2022-11-28",
});

/** The dispatch call: quick run on main. inputs: more workflow inputs (salary_upload, the site's upload: site-upload.js). Pure. */
export const dispatchRequest = (key, inputs = {}) => ({
  url: `${API}/repos/${DATA_REPO}/actions/workflows/${WORKFLOW}/dispatches`,
  init: {
    method: "POST",
    headers: { ...ghHeaders(key), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs: { quick: "true", ...inputs } }),
  },
});

/** What a refused GitHub answer means, as a sentence; `key` true when the key itself is the problem. Pure. */
export function refusal(status, message = "") {
  if (status === 401) return { key: true, why: "GitHub refused the key (401): it is wrong or expired" };
  if (status === 403)
    return {
      key: true,
      why: `GitHub refused the key (403${message ? `: ${message}` : ""}): it needs Actions read and write on ${DATA_REPO}, or it has expired`,
    };
  if (status === 404)
    return {
      key: true,
      why: `GitHub could not find the cloud job with this key (404): it needs Actions read and write on ${DATA_REPO}`,
    };
  return { key: false, why: `GitHub answered ${status}${message ? ` (${message})` : ""}` };
}

/** The run this press started: the newest workflow_dispatch run that was not there before the press. Null until it shows. Pure. */
export function pickRun(runs, knownIds) {
  const known = new Set(knownIds);
  return (
    (runs ?? []).filter((r) => r?.event === "workflow_dispatch" && !known.has(r.id)).sort((a, b) => b.id - a.id)[0] ??
    null
  );
}

/** What a run was started for, from its steps: "upload" or "pull", or null while it has not reached the steps that tell (the step "salary upload" is skipped on a pull, "pull" on an upload). Pure. */
export function runKind(jobs) {
  const steps = (jobs ?? []).flatMap((j) => j?.steps ?? []);
  const reached = (name) =>
    steps.find((s) => s?.name === name && (s.status === "in_progress" || s.status === "completed"));
  const upload = reached("salary upload"),
    pull = reached("pull");
  if (upload) return upload.conclusion === "skipped" ? "pull" : "upload";
  return pull && pull.conclusion !== "skipped" ? "pull" : null;
}

// A finished run's result (runVerdict, notPublishedWhy, siteCaughtUp, runJobsNeeded, siteCloudEntries) is one copy with the app's status: server/board/cloud-run.js.
import {
  runVerdict,
  onlyPullFailed,
  NOT_PUBLISHED,
  notPublishedWhy,
  siteCaughtUp,
  runJobsNeeded,
  cloudEntries as siteCloudEntries,
} from "../cloud-run.js?v=c461315c98b6";
export { runVerdict, NOT_PUBLISHED, notPublishedWhy, siteCaughtUp, runJobsNeeded, siteCloudEntries };

/**
 * The pull line when the run finished and saved but the site was not seen to publish: the run's reason when it named one; "could not read the run's
 * result" with why only when its steps or the site's meta could not be read; else what is known (no publish seen, no reason named). Pure.
 */
export function savedLine(at, why, readWhy = null) {
  if (why) return `Cloud pull done at ${at}: the new pull is saved, but the site was not updated: ${why}.`;
  if (readWhy)
    return `Cloud pull done at ${at}: saved, but could not read the run's result: ${String(readWhy).replace(/\.+$/, "")}.`;
  return `Cloud pull done at ${at}: saved, but the site shows no publish from this run and the run named no reason.`;
}

/**
 * Why the site was not updated after a run that succeeded, for savedLine: { why } from the run's step names, else { readWhy } when its steps
 * (jobsWhy) or, with no reason named, the site's meta (site "unknown", metaWhy) could not be read; else both null. Pure.
 */
export function pressSiteWhy({ jobs = null, jobsWhy = null, site = "not_seen", metaWhy = null } = {}) {
  if (!jobs) return { why: null, readWhy: jobsWhy ?? "GitHub's list of the run's steps was not read" };
  const why = notPublishedWhy(jobs);
  if (why) return { why, readWhy: null };
  if (site === "unknown") return { why: null, readWhy: metaWhy ?? "the site's baked/meta.json could not be read" };
  return { why: null, readWhy: null };
}

/**
 * Whether this run published the site, from the site repo's baked/meta.json before the press and after the run: published only when the new
 * meta was published after the run started and from another commit. "unknown" when the meta could not be read. Pure.
 */
export function siteVerdict({ before, after, runStartedAt }) {
  const t = Date.parse(after?.publishedAt ?? ""),
    start = Date.parse(runStartedAt ?? "");
  if (!after || Number.isNaN(t)) return "unknown";
  if (!Number.isNaN(start) && t > start && after.sourceCommit && after.sourceCommit !== before?.sourceCommit)
    return "published";
  return "not_seen";
}

/** The cloud's last read as published (publish_facts.mjs last_read), as cloud-run.js cloudEntries takes it. Pure. */
const lastReadOf = (r) => ({
  readMs: Date.parse(r?.read_at ?? ""),
  status: r?.status ?? null,
  ...(r?.refused ? { refused: r.refused } : {}),
});

/** A TwoGun read the cloud job records as good (tools/cloud_cycle.mjs PULL_OK, less "skipped", which read nothing). */
const READ_OK = new Set(["pulled", "unchanged", "older"]);

/** The slates a baked slates.json lists, [] when it does not read as one. Pure. */
export function slatesIn(text) {
  try {
    const list = JSON.parse(text)?.slates;
    return Array.isArray(list) ? list.filter((s) => typeof s?.slate === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The day's other slate when the cloud's read at `ms` was of that one and not of `slate` (the job reads the active slate alone: main until it locks, then the late one), else null. Null also for a
 * day with one slate, or a list that lacks a lock: nothing then says which was read. Pure.
 */
export function readElsewhere(menu, slate, ms) {
  if (!Number.isFinite(ms) || menu.length < 2 || !menu.every((s) => Number.isFinite(s.lock_ms))) return null;
  const list = siteMenu(menu, ms),
    read = list.find((s) => s.active)?.slate ?? null;
  return list.some((s) => s.slate === slate) && read !== slate ? read : null;
}

/** The status's cloud entries without the good reads of the day's other slate: they say nothing of when this one was read. A failure is of the job, so it stays. Pure. */
export function entriesFor(entries, { menu, slate, run = null, read = null }) {
  const during = run && read?.readMs >= run.createdMs && read.readMs <= run.doneMs;
  const readAt = (e) => (e.atMs !== run?.doneMs ? e.atMs : during ? read.readMs : run.createdMs);
  return entries.filter((e) => e.result === "failed" || !goodPull(e) || !readElsewhere(menu, slate, readAt(e)));
}

/**
 * Whether the site already shows a still-running run's publish, so the press need not wait for the run to end (its parity check follows the push; Adam 7:21 PM 12-23). Only when the meta
 * is a new publish (siteVerdict) that also carries a good TwoGun read made since the run began: only the cloud job records those, so another computer's publish never passes. Pure.
 */
export function publishedEarly({ before, after, runStartedAt }) {
  const read = after?.pull_facts?.last_read;
  return (
    siteVerdict({ before, after, runStartedAt }) === "published" &&
    READ_OK.has(read?.status) &&
    Date.parse(read?.read_at ?? "") >= Date.parse(runStartedAt ?? "")
  );
}

/**
 * Whether the status must read the site repo's own baked/meta.json (GitHub's contents API, current the moment the cloud job pushed) because the copy Pages serves may lag: the newest
 * finished run succeeded and Pages' copy shows no publish since that run began. Pages takes a minute or more to serve a push, and in that minute its older copy made a run that
 * published read "the site shows no publish since the run started", red (Adam's 12:47 PM press, run 46707159987, 12-01). Pure.
 */
export function freshMetaNeeded({ run = null, publishedMs = NaN } = {}) {
  if (!run || run.conclusion !== "success" || !Number.isFinite(run.doneMs) || !Number.isFinite(run.createdMs))
    return false;
  return !(Number.isFinite(publishedMs) && publishedMs >= run.createdMs);
}

/** Of Pages' copy of baked/meta.json and the site repo's own, the one published later (a missing or unreadable time counts as never); Pages' when neither is newer. Pure. */
export function newerMeta(pages, fresh) {
  const t = (m) => {
    const v = Date.parse(m?.publishedAt ?? "");
    return Number.isNaN(v) ? -Infinity : v;
  };
  return fresh && typeof fresh === "object" && t(fresh) > t(pages) ? fresh : pages;
}

/**
 * The line's figures from the new baked slate, pull-moves and row-men files. players: the pool as the app's line counts it (its read of the slate, out-pool.js joinRowMen): the slate's men and
 * its out men (out_pool_men, else the board row's men when row-men.json is for the slate's own pull), each once; the 12:47 PM 12-01 press said 173 where the pool held 209. Pure.
 */
export function figuresOf(slateText, movesText, rowMenText = null) {
  let slate = null,
    moves = null,
    rowMen = null;
  try {
    slate = JSON.parse(slateText);
  } catch {
    slate = null;
  }
  try {
    moves = JSON.parse(movesText);
  } catch {
    moves = null;
  }
  try {
    rowMen = rowMenText ? JSON.parse(rowMenText) : null;
  } catch {
    rowMen = null;
  }
  const ready = moves?.pull_changes?.state === "ready";
  const extra = Array.isArray(slate?.out_pool_men)
    ? slate.out_pool_men
    : rowMen?.from === slate?.built_from && Array.isArray(rowMen?.players)
      ? rowMen.players
      : [];
  const on = new Set((Array.isArray(slate?.players) ? slate.players : []).map((p) => String(p?.dk_id)));
  const added = new Set(
    extra.filter((p) => hasDkId(p) && !on.has(String(p.id).trim()) && !poolRowWhy(p)).map((p) => String(p.id).trim()),
  ); // a man the join refuses (no salary, or no DraftKings id: out-pool.js hasDkId) is not in the app's count either
  return {
    board: slate?.as_of?.board_updated ?? null,
    players: Array.isArray(slate?.players) ? slate.players.length + added.size : null,
    minutesMoved: ready ? Object.values(moves.moves ?? {}).filter((m) => m?.min).length : null,
  };
}

/**
 * The baked files of a slate the board reads, by their site path. All of one publish, taken together (G62): row-men.json is the pool join's board row and counts only when it is
 * the adopted slate's own pull (static-api.js rowMenOf), so leaving it to Pages dropped the men TwoGun's board does not show (12-01 12:49 PM press: 209 men became 173); site.json
 * carries our figures and Adam's baseline for that pull; new-min-pack.json is the New min column's model and games for that publish (static-api.js siteNewMinutes), so the column is never worked
 * from an earlier publish's pack beside the new board. Pure.
 */
export const slateFiles = (slate) =>
  [
    "slate.json",
    "figures.json",
    "console-inputs.json",
    "pull-moves.json",
    "site.json",
    "row-men.json",
    "new-min-pack.json",
  ].map((f) => `slates/${slate}/${f}`);

const PULL_OF = /(\d{4}-\d{2}-\d{2}T\d{6}[+-]\d{4})/;
const pullIn = (s) => PULL_OF.exec(String(s ?? ""))?.[1] ?? null;
/** The pull a baked file says it is of, or null when it names none (figures, console inputs, site.json carry none: the commit they were read at vouches for them). Pure. */
function pullOfFile(rel, text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return null;
  }
  if (rel.endsWith("/slate.json")) return pullIn(d?.built_from);
  if (rel.endsWith("/pull-moves.json")) return pullIn(String(d?.stamp ?? "").split("|")[0]);
  if (rel.endsWith("/row-men.json")) return pullIn(d?.from);
  return null;
}

/**
 * Which of a publish's files a press takes (review 12-01, item 2): every file read, except one that names another pull than the slate's (pull-moves.json, row-men.json), which would mix two
 * publishes. A file not read (404) or left out is named in one sentence for the press line, as is a read made file by file when the site's newest commit could not be pinned. slate.json is
 * required (the caller refuses without it). texts: rel -> text or null. Returns { take: rel -> text, note: string or null }. Pure.
 */
export function pressTake(slate, texts, { pinned = true, pinWhy = null } = {}) {
  const slateText = texts[`slates/${slate}/slate.json`],
    want = pullOfFile(`slates/${slate}/slate.json`, slateText);
  let fromFile = false; // a slate built from the salary file has no board row, so its publish holds no row-men.json
  try {
    fromFile = isSalarySlate(JSON.parse(slateText));
  } catch {
    fromFile = false;
  }
  const take = {},
    missing = [],
    other = [];
  for (const [rel, text] of Object.entries(texts)) {
    const name = rel.replace(`slates/${slate}/`, "");
    if (text === null || text === undefined) {
      if (!(fromFile && name === "row-men.json")) missing.push(name);
      continue;
    }
    const pull = pullOfFile(rel, text);
    if (want && pull && pull !== want) {
      other.push(name);
      continue;
    }
    take[rel] = text;
  }
  const parts = [
    missing.length ? `${missing.join(", ")} (not in the publish)` : null,
    other.length ? `${other.join(", ")} (of another pull)` : null,
  ].filter(Boolean);
  const said = [
    parts.length
      ? `Not taken: ${parts.join("; ")}; the board keeps the site's earlier copy of each until Pages catches up.`
      : null,
    pinned
      ? null
      : `The files were read one by one, not from one commit (${pinWhy ?? "the site's newest commit could not be read"}).`,
  ].filter(Boolean);
  return { take, note: said.length ? said.join(" ") : null };
}

// ---------- after a press that published: the chip at once, and the page once Pages serves the publish (Adam 3:56 PM 12-07: both stayed on the earlier publish until a reload) ----------
export const LAND_POLL_MS = 15_000,
  LAND_TRIES = 16; // Pages' baked/meta.json is read this often, at most this many times (4 minutes), then the line says the deploy has not landed
export const DEPLOY_READ_EVERY = 4; // every 4th check also reads the site commit's Deploy site run (GitHub's API, no key: the site repo is public)

/**
 * The status entry a press that published stands for, so the chip shows the new pull at once: the newest of the new slate's pull time and the run's own entry (cloud-run.js
 * cloudEntries, from the run and its read when that read is in the publish). Entries that need more reads (unknown) are left to the status. Null with none. Pure.
 */
export function pressLast({ slatePulledMs = NaN, run = null, read = null, jobs = null, menu = [], slate = null } = {}) {
  const found = Number.isFinite(slatePulledMs) ? [{ atMs: slatePulledMs, where: null, result: "pulled" }] : [];
  found.push(
    ...entriesFor(siteCloudEntries({ run, read, publishedMs: NaN, jobs }), { menu, slate, run, read }).filter(
      (e) => e.result !== "unknown" && (e.result !== "failed" || e.only),
    ),
  );
  return found.sort((a, b) => b.atMs - a.atMs)[0] ?? null;
}

/**
 * One check after a press that published. in: { wantMs (the press's publish time), metaMs (Pages' baked/meta.json publish time; NaN when not read), deploy (deploy-outcome.js
 * deployOutcome of the site commit's run, or null when not read this time), tries, maxTries }. { done, state: "live" | "failed" | "not_landed" | "waiting", words }: live once
 * Pages serves that publish or a later one; failed when the run ended other than success; not_landed at the last try; else waiting. Pure.
 */
export function landStep({ wantMs, metaMs = NaN, deploy = null, tries, maxTries = LAND_TRIES }) {
  if (Number.isFinite(wantMs) && Number.isFinite(metaMs) && metaMs >= wantMs)
    return { done: true, state: "live", words: "New numbers live." };
  if (deploy?.done && deploy.state !== "success")
    return {
      done: true,
      state: "failed",
      words: `The site's deploy has not landed: ${deploy.sentence}; the numbers here were read straight from the site repo.`,
    };
  if (!(tries < maxTries))
    return {
      done: true,
      state: "not_landed",
      words: `The site's deploy has not landed yet (checked for ${Math.round((maxTries * LAND_POLL_MS) / 60_000)} min); the numbers here were read straight from the site repo, and the page takes the deployed copy by itself once it lands.`,
    };
  return { done: false, state: "waiting", words: "" };
}

const PAGES = "the copy this site serves"; // siteFile's ref for it; never a branch or a commit
const metaUrl = new URL("../baked/meta.json", import.meta.url).href;
const etNow = (ms) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })
    .format(ms)
    .replace(/[  ]/g, " ") + " ET";

/**
 * The site's runner for createPullNow. deps: { fetchImpl, store, now, sleep, slateOnShow() (the ?slate= the board is showing), ask(promptText)
 * (resolves the pasted key or null), adopt(files) (static-api.js adoptFresh), tag() (an upload's 8 hex characters; tests), relay (relay-pull.js siteRelay's client, or null: every press
 * then goes to GitHub with the key) }.
 */
export function createSitePull({
  fetchImpl = (...a) => fetch(...a),
  store = keyStore(),
  now = Date.now,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  slateOnShow,
  ask,
  adopt = adoptFresh,
  tag = randomTag,
  relay = null,
  hidden = () => globalThis.document?.visibilityState === "hidden",
} = {}) {
  const gh = async (key, url, init = {}) => {
    const r = await fetchImpl(url, {
      cache: "no-store",
      ...init,
      headers: { ...ghHeaders(key), ...(init.headers ?? {}) },
    });
    if (!r.ok && r.status !== 204) {
      let message = "";
      try {
        message = (await r.json())?.message ?? "";
      } catch {
        message = "";
      }
      const said = refusal(r.status, message);
      const e = new Error(said.why);
      e.keyProblem = said.key;
      e.status = r.status;
      throw e;
    }
    return r;
  };
  /** A public address read with no key: the answer, or null for a 404. Throws on anything else. */
  const openRead = async (url, init = {}) => {
    const r = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(READ_LIMIT_MS), ...init });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r;
  };
  /** A baked file's text at `ref`, or null when there is none. With no key (null) from the public repo's raw address, or for the ref PAGES the copy this site serves. */
  const siteFile = async (key, rel, ref = "main") => {
    if (key === null) {
      const open =
        ref === PAGES
          ? await openRead(new URL(`../baked/${rel}`, import.meta.url).href, { cache: "no-cache" })
          : await openRead(`${RAW}/${SITE_REPO}/${ref}/baked/${rel}`);
      return open ? open.text() : null;
    }
    const r = await gh(key, `${API}/repos/${SITE_REPO}/contents/baked/${rel}?ref=${encodeURIComponent(ref)}`, {
      headers: { Accept: "application/vnd.github.raw+json" },
    }).catch((e) => {
      if (e.status === 404) return null;
      throw e;
    });
    return r ? r.text() : null;
  };
  const siteMeta = async (key, ref = "main") => {
    const t = await siteFile(key, "meta.json", ref);
    try {
      return t ? JSON.parse(t) : null;
    } catch {
      return null;
    }
  };
  /** The site repo's newest commit, so a press reads its meta and every file at that one commit (a cloud push between two reads cannot mix pulls). Throws when it cannot be read. */
  const siteHead = async (key) => {
    const url = `${API}/repos/${SITE_REPO}/commits/main`,
      headers = { Accept: "application/vnd.github.sha" };
    const r = key === null ? await openRead(url, { headers }) : await gh(key, url, { headers });
    const sha = ((await r?.text()) ?? "").trim();
    if (!/^[0-9a-f]{40}$/.test(sha))
      throw new Error("GitHub's answer for the site's newest commit was not a commit id");
    return sha;
  };
  let headHeldTo = -Infinity;
  /**
   * The newest publish a browser with no key can read: { meta, ref (where its files are read), sha, pinWhy }, or null. The site repo at its newest commit; when GitHub will not say which that is
   * (or quick: not asked), the later of its main branch, which GitHub's cache holds up to 5 minutes, and the copy this site serves. Never throws.
   */
  const lookOpen = async ({ quick = false } = {}) => {
    let pinWhy = "the site's newest commit was not read";
    if (!quick && now() >= headHeldTo) {
      try {
        const sha = await siteHead(null),
          meta = await siteMeta(null, sha);
        if (meta) return { meta, ref: sha, sha, pinWhy: null };
      } catch (e) {
        headHeldTo = now() + HEAD_HOLD_MS;
        pinWhy = `the site's newest commit could not be read: ${e.message}`;
      }
    }
    const read = (ref) =>
      siteMeta(null, ref).catch((e) => {
        console.warn(`The site's publish time could not be read from ${ref} (${e.message}).`);
        return null;
      });
    const [main, pages] = await Promise.all([read("main"), read(PAGES)]);
    const meta = newerMeta(pages, main);
    if (!meta) return null;
    return { meta, ref: meta === main ? "main" : PAGES, sha: null, pinWhy };
  };
  /** lookOpen, but never a publish older than the one already taken. */
  const lookNewer = async (opts) => {
    const look = await lookOpen(opts);
    return look && taken && newerMeta(look.meta, taken) === taken ? null : look;
  };
  const runsUrl = `${API}/repos/${DATA_REPO}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=10`;
  const listRuns = async (key) => (await (await gh(key, runsUrl)).json())?.workflow_runs ?? [];
  let lastKeyProblem = false;
  const unknown = (why) => ({ state: "unknown", line: pullLine({ state: "unknown", why }) });
  // A finished run's steps never change: read once per run and finish time (a re-run finishes again), so the 15-second status reads ask GitHub again only
  // for a new run; a failed read is remembered for JOBS_RETRY_MS and said meanwhile, never asked on every status read.
  const jobsKept = new Map(),
    jobsFailed = new Map();
  /** A finished run's jobs: { jobs } or { jobs: null, jobsWhy } with why they could not be read. fresh: a press's own read, past the failure memory. Never throws. */
  const runJobs = async (key, id, doneStamp, { fresh = false } = {}) => {
    if (id === null || id === undefined) return { jobs: null, jobsWhy: "GitHub's run list gave the run no id" };
    const k = `${id}@${doneStamp ?? ""}`;
    if (jobsKept.has(k)) return { jobs: jobsKept.get(k), jobsWhy: null };
    if (key === null) return { jobs: null, jobsWhy: "GitHub did not give the run's steps" }; // the relay gives them with the run, or says it could not
    const failed = jobsFailed.get(k);
    if (!fresh && failed && now() - failed.atMs < JOBS_RETRY_MS) return { jobs: null, jobsWhy: failed.why };
    const fail = (why) => {
      jobsFailed.set(k, { atMs: now(), why });
      return { jobs: null, jobsWhy: why };
    };
    try {
      const jobs = (await (await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${id}/jobs`)).json())?.jobs;
      if (!Array.isArray(jobs)) return fail("GitHub's answer for the run's steps had no job list");
      jobsKept.set(k, jobs);
      jobsFailed.delete(k);
      return { jobs, jobsWhy: null };
    } catch (e) {
      return fail(`GitHub's list of the run's steps could not be read (${e.message})`);
    }
  };

  // The site repo's own meta for a finished run (freshMetaNeeded): kept for that run once it shows a publish at or after the run's start (it cannot change back); else, or when it
  // could not be read, asked again no sooner than JOBS_RETRY_MS. A press that saw its run publish seeds it (afterSuccess), so the status after the press asks GitHub nothing more.
  const metaKept = new Map();
  const metaKey = (id, doneMs) => `${id ?? ""}@${doneMs ?? ""}`;
  /** The site repo's meta for the run, or null when it could not be read (the status then goes by Pages' copy and says what it can). Never throws. */
  const runMeta = async (key, run) => {
    const k = metaKey(run.id, run.doneMs),
      held = metaKept.get(k);
    if (held && (held.done || now() - held.atMs < JOBS_RETRY_MS)) return held.meta;
    let meta = held?.meta ?? null;
    try {
      meta = (key === null ? (await lookOpen())?.meta : await siteMeta(key)) ?? meta;
    } catch (e) {
      console.warn(`The site repo's meta could not be read for the pull status (${e.message}); Pages' copy is used.`);
    }
    metaKept.set(k, { meta, atMs: now(), done: Date.parse(meta?.publishedAt ?? "") >= run.createdMs });
    return meta;
  };

  /**
   * A press: Pull now, or with `upload` (the chosen File) the site's Upload salary file (site-upload.js; Adam 10:21 AM 12-09). The file is checked before a key is asked for
   * or anything is sent; once it is in the data repo, every answer says so, and a run that ended leads with the file's own answer from the run's steps (uploadResult).
   */
  async function run({ progress, upload = null } = {}) {
    let chosen = null;
    if (upload) {
      progress?.("Checking your salary file…", "Uploading…");
      chosen = await readChosen(upload, (main) => siteFile(null, `slates/${main}/slate.json`, PAGES));
      if (!chosen.ok) return { state: "failed", line: chosen.line };
    }
    if (relayPull) return relayPull.press({ progress, file: upload, chosen });
    let key = store.get();
    if (!key) {
      key = await ask?.(
        chosen
          ? UPLOAD_ASK
          : "Paste a GitHub key with Actions read and write on abragmania/NBADFSRankings; it stays in this browser only.",
      );
      if (!key)
        return {
          state: "failed",
          line: chosen ? "Not saved: no GitHub key was given." : "Not pulled: no GitHub key was given.",
        };
      key = key.trim();
      if (!store.set(key)) progress?.("This browser will not keep the key; it is used for this press only.");
    }
    return pressWith(key, { progress, chosen });
  }

  /** The press with a key. sinceMs, notId: a run of this press may have been started already, by the relay (startedSince). */
  async function pressWith(key, { progress, chosen, sinceMs = null, notId = null }) {
    lastKeyProblem = false;
    return answerOf(key, await pressRun(key, { progress, chosen, sinceMs, notId }));
  }

  /** pressRun's outcome as the press's answer: an ended run's steps say what it did not read, and an upload's own answer. */
  async function answerOf(key, out) {
    if (!out.ran) return out.sent ? sentFirst(out.result, out.sent, !out.notStarted) : out.result;
    const { runId, theRun } = out.ran;
    let jobs = null,
      jobsWhy = null;
    if (theRun?.status === "completed")
      ({ jobs, jobsWhy } = await runJobs(key, runId, Date.parse(theRun.updated_at), { fresh: true }));
    // read once per run (runJobs keeps it)
    else {
      // taken before the run ended (publishedEarly): its steps so far, not kept
      try {
        jobs = (await (await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${runId}/jobs`)).json())?.jobs ?? null;
      } catch (e) {
        console.warn(`The run's steps could not be read (${e.message}).`);
      }
    }
    const result = out.sent
      ? uploadResult(out.result, uploadOutcome(jobs), { readWhy: jobsWhy, at: etNow(now()) })
      : out.result;
    return sayMissed(result, jobs, out.only);
  }

  /**
   * The run by hand created since sinceMs that is of this press's kind (a pull, or an upload's), newest first, or null: the relay may have started it before it went silent. A run that has not
   * reached the steps that tell the two apart is waited for, then taken for a pull. notId: a run known to be an earlier press's. Throws when GitHub cannot be read.
   */
  async function startedSince(key, { sinceMs, notId, upload }) {
    for (let i = 0; ; i++) {
      const found = (await listRuns(key))
        .filter((r) => r?.event === "workflow_dispatch" && r.id !== notId && Date.parse(r.created_at) >= sinceMs)
        .sort((a, b) => b.id - a.id);
      let unsure = null;
      for (const r of found) {
        const jobs = (await (await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${r.id}/jobs`)).json())?.jobs;
        const kind = runKind(jobs);
        if (kind === (upload ? "upload" : "pull")) return r.id;
        if (kind === null) unsure ??= r.id;
      }
      if (unsure === null) return null;
      if (i >= FIND_AFTER_ERROR_MS / POLL_MS) return upload ? null : unsure;
      await sleep(POLL_MS);
    }
  }

  /** The press after the key: { result, sent (the upload's path once in the data repo, else null), ran ({ runId, theRun } once the run ended), only (TwoGun's step alone failed), notStarted (the dispatch was refused) }. */
  async function pressRun(key, { progress, chosen, sinceMs, notId }) {
    let sent = null;
    const done = (result, extra = {}) => ({ result, sent, ran: null, notStarted: false, ...extra });
    const started = now();
    // ---- before the dispatch: any error here means nothing was started ----
    let before,
      known,
      runId = null;
    try {
      before = await siteMeta(key).catch(() => null);
      known = (await listRuns(key)).map((r) => r.id);
      if (sinceMs !== null) runId = await startedSince(key, { sinceMs, notId, upload: Boolean(chosen) });
    } catch (e) {
      lastKeyProblem = Boolean(e.keyProblem);
      return done({ state: "failed", line: pullLine({ state: "failed", why: e.message }) });
    }
    const going = runId !== null; // this press's run was started already: nothing more is sent
    if (going && chosen) sent = "the data repo";
    if (chosen && !going) {
      // the checked file into the data repo, where the cloud job takes it (site-upload.js sendChosen)
      progress?.("Sending your salary file to GitHub…", "Uploading…");
      const put = (url, init) =>
        fetchImpl(url, { cache: "no-store", ...init, headers: { ...ghHeaders(key), ...(init.headers ?? {}) } });
      const s = await sendChosen(chosen, { put, repo: DATA_REPO, tag: tag(), nowMs: now() });
      if (!s.ok) {
        lastKeyProblem = Boolean(s.keyProblem);
        return done({ state: "failed", line: s.line });
      }
      sent = s.path;
      progress?.(s.line, "Starting…");
    }
    const d = dispatchRequest(key, sent ? { salary_upload: sent } : {});
    try {
      if (!going) await gh(key, d.url, d.init);
    } catch (e) {
      if (e.keyProblem) {
        lastKeyProblem = true;
        return done({ state: "failed", line: pullLine({ state: "failed", why: e.message }) }, { notStarted: true });
      } // refused: nothing started
      // Any other error: the run may have started all the same, so the runs list is watched for it before anything is said.
      const until = now() + FIND_AFTER_ERROR_MS;
      while (now() < until && runId === null) {
        await sleep(POLL_MS);
        progress?.(`GitHub's answer to the start was unclear (${e.message}); looking for the run…`, "Starting…");
        try {
          runId = pickRun(await listRuns(key), known)?.id ?? null;
        } catch {
          runId = null;
        }
      }
      if (runId === null) return done(unknown(`the cloud job may have started (${e.message}); ${CHECK_ACTIONS}`));
    }
    progress?.(
      sent
        ? "Cloud job asked for your salary file; waiting for GitHub to start it…"
        : "Cloud pull asked for; waiting for GitHub to start it…",
      "Starting…",
    );
    const at = { runId, known, started, before: sent ? null : before, errors: 0, waitedBehind: false }; // an upload's answer is read from the run's steps once it has ended
    const ended = async (f) => {
      const ran = { runId: f.runId, theRun: f.theRun };
      if (!f.verdict.ok && onlyPullFailed(f.jobs)) {
        // TwoGun alone was not read: the run went on to the news, the save and the publish, so its numbers are taken as any run's
        return done(await afterSuccess(key, before, f.theRun, f.runId, f.jobs), { ran, only: true });
      }
      if (!f.verdict.ok)
        return done(
          {
            state: "failed",
            line: pullLine({ state: "failed", at: etNow(now()), why: `cloud pull: ${f.verdict.why}` }),
          },
          { ran },
        );
      return done(await afterSuccess(key, before, f.theRun, f.runId), { ran });
    };
    const f = await followRun(key, at, { progress });
    if (!f.waiting) return ended(f);
    const watch = async (mine) => {
      const end = await followRun(key, at, { alive: mine });
      return end && answerOf(key, await ended(end));
    };
    return done({ state: "saved", line: WAITING, follow: { watch } }); // a calm line: nothing failed
  }

  /**
   * Follows the started run every POLL_MS for up to MAX_MS: { verdict, theRun, runId } once it ended, or once the site shows its publish (publishedEarly; `before` the site's meta before the
   * press, null: wait for the end), or { waiting: true } when it has not ended by then or GitHub stops answering. With alive (the watch after that) it looks on slowly, never gives up, looks at
   * nothing while the page is hidden, and answers null once alive() ends it. at: { runId, known, started, before, errors, waitedBehind }, kept between the two.
   */
  async function followRun(key, at, { progress, alive = null }) {
    const { known, started, before } = at,
      watchFromMs = now();
    at.errors = 0;
    while (alive || now() - started < MAX_MS) {
      if (alive) {
        await rest(watchPaceMs(now() - watchFromMs), { sleep, hidden, alive });
        if (!alive()) return null;
      } else await sleep(POLL_MS);
      const secs = Math.round((now() - started) / 1000);
      try {
        if (at.runId === null) {
          at.runId = pickRun(await listRuns(key), known)?.id ?? null;
          if (at.runId === null) {
            progress?.(`Cloud pull asked for ${secs} s ago; GitHub has not started it yet…`, "Starting…");
            at.errors = 0;
            continue;
          }
        }
        const runId = at.runId,
          theRun = await (await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${runId}`)).json();
        at.errors = 0;
        at.waitedBehind ||= theRun.status === "pending" || theRun.status === "waiting";
        if (theRun.status === "in_progress" && before && !at.waitedBehind) {
          const after = await siteMeta(key).catch((e) => {
            console.warn(
              `The site repo's meta could not be read while the run is followed (${e.message}); the run is followed on.`,
            );
            return null;
          });
          if (publishedEarly({ before, after, runStartedAt: theRun.run_started_at ?? theRun.created_at }))
            return { verdict: { ok: true }, jobs: [], theRun, runId };
        }
        if (theRun.status !== "completed") {
          progress?.(
            `Cloud pull ${["queued", "waiting", "pending", "requested"].includes(theRun.status) ? "waiting in GitHub's queue" : "running"}… ${secs} s`,
            "Cloud pull…",
          );
          continue;
        }
        const jobs =
          theRun.conclusion === "success"
            ? []
            : ((await (await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${runId}/jobs`)).json().catch(() => null))
                ?.jobs ?? []);
        return { verdict: runVerdict(theRun, jobs), jobs, theRun, runId };
      } catch (e) {
        at.errors += 1;
        console.warn(`The cloud run could not be read (${e.message}); it is looked at again.`);
        if (!alive && at.errors >= POLL_ERRORS) return { waiting: true };
      }
    }
    return { waiting: true };
  }

  /** The run succeeded: did it publish? Judged by the site repo's meta, never a step's conclusion; then the published slate is taken in place, or the run's step names say why the site was not updated. */
  async function afterSuccess(key, before, theRun, runId, badJobs = null) {
    // badJobs: the steps of a run whose TwoGun step alone failed
    let after = null,
      metaWhy = null,
      sha = null,
      pinWhy = null;
    try {
      sha = await siteHead(key);
    } catch (e) {
      pinWhy = `the site's newest commit could not be read: ${e.message}`;
    }
    try {
      after = await siteMeta(key, sha ?? "main");
      if (!after) metaWhy = "the site's baked/meta.json is missing or not readable JSON";
    } catch (e) {
      after = null;
      metaWhy = `the site's baked/meta.json could not be read (${e.message})`;
    }
    const site = siteVerdict({ before, after, runStartedAt: theRun?.run_started_at ?? theRun?.created_at });
    if (site !== "published") {
      // the run's own step names say why the site was not updated (notPublishedWhy); what could not be read is said (pressSiteWhy)
      const { jobs, jobsWhy } = await runJobs(key, runId, Date.parse(theRun?.updated_at), { fresh: true });
      const w = pressSiteWhy({ jobs, jobsWhy, site, metaWhy });
      const line = savedLine(etNow(now()), w.why, w.readWhy);
      if (/already matches$/.test(w.why ?? "")) return { state: "saved", line }; // nothing changed: no publish to wait for
      const startedAt = theRun?.run_started_at ?? theRun?.created_at;
      const watch = (mine) =>
        watchPublish(
          {
            since: newestPublishMs(before, after),
            look: lookNewer,
            published: (meta) => siteVerdict({ before, after: meta, runStartedAt: startedAt }) === "published",
            take: (look) => takePublished(null, look.meta, look.sha, look.pinWhy, theRun, badJobs, look.ref),
          },
          { now, sleep, hidden, alive: mine },
        );
      return { state: "saved", line: `${line} ${LATE}`, follow: { watch } };
    }
    metaKept.set(metaKey(runId, Date.parse(theRun?.updated_at)), { meta: after, atMs: now(), done: true }); // the status after the press reads this publish, not Pages' older copy (freshMetaNeeded)
    return takePublished(key, after, sha, pinWhy, theRun, badJobs);
  }

  let takenMenu = []; // the slate list of that publish, for a day whose late slate Pages does not list yet
  /**
   * The day's other slate, taken from the same publish so it opens on that publish too: { files, note }, or { why } with nothing of it taken. Never throws: the slate on show does not wait on it.
   */
  const takeOther = async (key, slate, ref) => {
    try {
      const rels = slateFiles(slate),
        texts = await Promise.all(rels.map((rel) => siteFile(key, rel, ref)));
      if (!texts[0]) throw new Error(`the site has no slate.json for ${slate}`);
      JSON.parse(texts[0]);
      const { take, note } = pressTake(slate, Object.fromEntries(rels.map((rel, i) => [rel, texts[i]])));
      adopt(take);
      return { files: take, note };
    } catch (e) {
      return { why: e.message };
    }
  };
  let taken = null; // the meta of the newest publish a press here took: its files are on show, so the status goes by its times until Pages serves it or a later one
  /**
   * The slate to take: the one on show, or the publish's newest when that is a later day (the board then switches to it, so it needs its files). Every file is read at the commit `sha` (null: main, said).
   * On a day with two slates the other one's files are taken with it; when the run read that one, the line says so and gives its figures.
   * A taken publish also answers `last` (pressLast: the chip's new pull at once) and `follow` (its publish time and site commit, for follow below).
   */
  async function takePublished(
    key,
    after,
    sha = null,
    pinWhy = null,
    theRun = null,
    badJobs = null,
    ref = sha ?? "main",
  ) {
    const shown = slateOnShow?.() || null,
      latest = typeof after?.latest?.slate === "string" ? after.latest.slate : null;
    const slate = latest && (!shown || latest.slice(0, 10) > shown.slice(0, 10)) ? latest : shown; // by day: the publish's newest is the main slate, and the day's late one stays on show
    const rels = slate ? [...slateFiles(slate), "slates.json"] : [];
    try {
      if (!slate) throw new Error("no slate is on show");
      const texts = await Promise.all(rels.map((rel) => siteFile(key, rel, ref)));
      if (!texts[0]) throw new Error(`the site has no slate.json for ${slate}`);
      const { take: files, note } = pressTake(slate, Object.fromEntries(rels.map((rel, i) => [rel, texts[i]])), {
        pinned: Boolean(sha) || ref === PAGES, // Pages serves one publish whole
        pinWhy,
      });
      const menu = slatesIn(files["slates.json"]),
        day = menu.length === 2 && menu.some((s) => s.slate === slate) ? menu : [], // a list that is missing or odd: this slate alone
        other = day.find((s) => s.slate !== slate)?.slate ?? null,
        its = other && (await takeOther(key, other, ref)),
        kind = other && `${other.slice(11)} slate`;
      if (its?.why && !isMainSlate(other))
        files["slates.json"] = JSON.stringify({ slates: day.filter((s) => s.slate !== other) }); // listed only once it can open
      const said = [
        note,
        its?.why
          ? `The ${kind}'s new numbers could not be read here (${its.why}); they arrive within minutes.`
          : its?.note && `On the ${kind}: ${its.note}`,
      ]
        .filter(Boolean)
        .join(" ");
      adopt(files);
      taken = newerMeta(taken, after);
      takenMenu = menu;
      const read = lastReadOf(after?.pull_facts?.last_read),
        readMs = Number.isFinite(read.readMs) ? read.readMs : now(),
        elsewhere = read.status === "failed" ? null : readElsewhere(day, slate, readMs);
      const figures = (name, from) =>
        pullLine({
          state: "pulled",
          at: etNow(now()),
          ...figuresOf(
            from[`slates/${name}/slate.json`],
            from[`slates/${name}/pull-moves.json`],
            from[`slates/${name}/row-men.json`],
          ),
          saved: { state: "pushed" },
        });
      const line = elsewhere
        ? [
            `The ${kind} was read, not this one: the main slate has ${isMainSlate(elsewhere) ? "not locked yet" : "locked"}.`,
            its.why
              ? null
              : `${figures(elsewhere, its.files)} Choose ${slateLabel(elsewhere).replace(/^\w+, /, "")} in the slate menu to see it.`,
          ]
            .filter(Boolean)
            .join(" ")
        : figures(slate, files);
      let pulledMs = NaN;
      try {
        pulledMs = Date.parse(JSON.parse(files[`slates/${slate}/slate.json`])?.as_of?.pull_started ?? "");
      } catch {
        pulledMs = NaN;
      } // read above already (figures); unreadable: the run's own entry stands alone
      const last = pressLast({
        slatePulledMs: pulledMs,
        run: theRun ? runShape(theRun) : null,
        read,
        jobs: badJobs,
        menu: day,
        slate,
      });
      return {
        state: "pulled",
        line: `${line}${said ? ` ${said}` : ""}`,
        ...(said ? { note: said } : {}),
        ...(last ? { last } : {}),
        follow: { publishedAt: after?.publishedAt ?? null, sha },
      }; // note alone too: an upload's line leads with its own words (site-upload.js uploadResult), and which slate the run read is no part of it: an upload reads none
    } catch (e) {
      return {
        state: "saved",
        line: `Pulled and published at ${etNow(now())}; the new numbers could not be read here (${e.message}); they arrive within minutes.`,
      };
    }
  }

  /** The site commit's Deploy site run as deployOutcome judges it with no cap (the checks' count is the cap here), or null when GitHub's list could not be read (said in the console). */
  const readDeploy = async (sha) => {
    try {
      const r = await fetchImpl(deployRunsUrl(SITE_REPO, sha), {
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      }); // no key: the site repo's runs are public, and the key here is for the data repo only
      if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
      return deployOutcome({
        runs: (await r.json())?.workflow_runs ?? null,
        readWhy: "GitHub's answer held no run list",
        elapsedMs: 0,
        capMs: Infinity,
        commit: sha.slice(0, 7),
      });
    } catch (e) {
      console.warn(`The site's deploy run could not be read (${e.message}); Pages' meta still decides.`);
      return null;
    }
  };
  let landed = null; // the last follow's answer, as a Sources row of the status (deploy-outcome.js deployRow's shape)
  /**
   * After a press that published (result.follow): reads Pages' baked/meta.json every LAND_POLL_MS, at most LAND_TRIES times, and every DEPLOY_READ_EVERY-th time the site commit's
   * Deploy site run, until landStep is done. hooks: { mine() (false once another press began: stop), live() (the page takes the deployed copy: the board's refresh and a status
   * read), say(words) (added to the press's line) }. Never loops past LAND_TRIES; returns landStep's answer, or null with nothing to follow.
   */
  async function follow(result, hooks = {}) {
    const f = result?.follow,
      wantMs = Date.parse(f?.publishedAt ?? "");
    if (!f) return null;
    if (f.watch) {
      // the relay's run had no end to show yet (relay-pull.js): followed on here, and what it brings is taken as any press's
      const mine = () => !hooks.mine || hooks.mine();
      const end = await f.watch(mine);
      if (!end || !mine()) return null;
      if (end.state === "pulled") await hooks.live?.();
      hooks.say?.(end.line, end); // in place of the waiting line
      return end.follow?.watch ? follow(end, hooks) : end; // saved but not on the site yet: watched on
    }
    for (let tries = 1; ; tries++) {
      await sleep(LAND_POLL_MS);
      if (hooks.mine && !hooks.mine()) return null;
      let metaMs = NaN;
      try {
        metaMs = Date.parse((await jsonOf(metaUrl, { cache: "no-cache" }))?.publishedAt ?? "");
      } catch (e) {
        console.warn(`Pages' baked/meta.json could not be read (${e.message}); checked again.`);
      }
      const deploy = f.sha && tries % DEPLOY_READ_EVERY === 0 ? await readDeploy(f.sha) : null;
      const step = landStep({ wantMs, metaMs, deploy, tries });
      if (!step.done) continue;
      landed =
        step.state === "live"
          ? { label: "Site deploy", text: `live ${etNow(now())}`, note: null }
          : { label: "Site deploy", text: null, note: step.words };
      if (hooks.mine && !hooks.mine()) return step;
      if (step.state === "live") await hooks.live?.();
      hooks.say?.(step.words);
      return step;
    }
  }

  /** The line's controls after a run: replace the key after a refusal, and forget it. Each returns the line's new words. */
  function actions() {
    if (relayPull || !store.get()) return []; // through the relay nothing is said of keys
    const forget = {
      label: "Forget key",
      run: () => {
        store.forget();
        return "The GitHub key was removed from this browser.";
      },
    };
    return lastKeyProblem
      ? [
          {
            label: "Replace key",
            run: () => {
              store.forget();
              return "Key removed; press Pull now to paste a new one.";
            },
          },
          forget,
        ]
      : [forget];
  }

  // ---------- the status block (pull-now.js statHtml): read-only, polled by the board at most every 15 s while the page is visible ----------
  const jsonOf = async (url, init) => {
    const r = await fetchImpl(url, init);
    if (!r.ok) throw new Error(`answered ${r.status}`);
    return r.json();
  };
  /** A REST run as cloudState's shape. */
  const runShape = (r) => ({
    id: r?.id ?? null,
    status: r?.status,
    conclusion: r?.conclusion ?? null,
    createdMs: Date.parse(r?.created_at),
    startedMs: Date.parse(r?.run_started_at),
    doneMs: Date.parse(r?.updated_at),
  });
  /**
   * The status block's raw answer (see pull-now.js): the baked slate on show and the published time, the per-source times baked into baked/meta.json
   * (pull_facts, written at publish: no read of the data repo, which the key cannot do), and with a key the cloud job's runs. Never throws.
   */
  async function status() {
    const key = relayPull ? null : store.get(),
      nowMs = now();
    let meta = null,
      metaWhy = null;
    try {
      meta = await jsonOf(metaUrl, { cache: "no-cache" });
    } catch (e) {
      metaWhy = `the site's baked/meta.json could not be read (${e.message})`;
    }
    if (taken && newerMeta(meta, taken) === taken) {
      meta = taken;
      metaWhy = null;
    }
    let running = {
        local: null,
        cloud: "unknown",
        cloudWhy: "no GitHub key is kept in this browser, so the cloud job cannot be seen",
      },
      cloudRun = null;
    if (key) {
      try {
        const runs = (await listRuns(key)).map(runShape);
        running = { local: null, ...cloudState(runs, nowMs) };
        cloudRun = newestDone(runs);
      } catch (e) {
        running = { local: null, cloud: "unknown", cloudWhy: e.message };
      }
    }
    if (relayPull) {
      const newest = await relayPull.newestRun();
      if (newest.ok) {
        const runs = newest.run ? [runShape(asGitHubRun(newest.run))] : []; // the newest alone: the cloud runs one at a time
        running = { local: null, ...cloudState(runs, nowMs), joins: true }; // joins: a press joins it or follows it, so the button stays on (pull-now.js siteWaits)
        cloudRun = newestDone(runs);
        if (cloudRun && !newest.run.steps_why)
          jobsKept.set(`${cloudRun.id}@${cloudRun.doneMs}`, asJobs(newest.run.steps)); // its steps came with it
      } else running = { local: null, cloud: "unknown", cloudWhy: newest.why };
    }
    if (freshMetaNeeded({ run: cloudRun, publishedMs: Date.parse(meta?.publishedAt) })) {
      // Pages may still serve the publish before this run's: the site repo's own copy says (12-01)
      const fresh = await runMeta(key, cloudRun);
      if (newerMeta(meta, fresh) === fresh) {
        meta = fresh;
        metaWhy = null;
      }
    }
    const list = await jsonOf("/api/slates").catch(() => null);
    const name = slateOnShow?.() || list?.slates?.find((e) => e?.active)?.slate || meta?.latest?.slate || null; // before the board is up: the slate it opens on
    const slate = name ? await jsonOf(`/api/slate/${encodeURIComponent(name)}`).catch(() => null) : null;
    const entry = list?.slates?.find((e) => e?.slate === name) ?? null;
    const own = meta?.others?.find((o) => o?.slate === name)?.pull_facts ?? meta?.pull_facts; // the day's late slate has its own times (tools/publish.mjs)
    const facts = own && typeof own === "object" ? own : null;
    const ed = facts?.nba_edition ?? null;
    const factsFit = facts && (!name || facts.slate === name);
    const noNews = factsFit
      ? null
      : facts
        ? `unknown (the site's news times are for ${facts.slate ?? "another slate"})`
        : `unknown (${metaWhy ?? "the last publish carries no per-source times; the next publish adds them"})`;
    const news = factsFit
      ? {
          bbm: {
            checkedMs: Date.parse(facts.bbm_checked_at) || null,
            changedMs: null,
            changedWhy: "unknown (the change log stays on the computer)",
          },
          nba: {
            edition: ed ? { label: ed.label ?? null, publishedMs: Date.parse(ed.published_at) } : null,
            checkedMs: Date.parse(ed?.seen_at) || null,
          },
        }
      : null;
    const found = [];
    const savedMs = Date.parse(slate?.as_of?.pull_started ?? meta?.latest?.pulled_at ?? "");
    if (!Number.isNaN(savedMs)) found.push({ atMs: savedMs, where: null, result: "pulled" }); // a saved pull is a new board; this site cannot tell where it ran
    // The app's last press, baked at publish (publish_facts.mjs last_check): a press that read every source and found no new board saves no pull folder, yet it is the site's latest check
    // as it is the app's (rules repo 3:12 PM 12-25), its result as the press had it (a failed check stays red)
    // On a day with two slates a good check or read counts for the slate it read alone, by each slate's lock in the published list; a failed one is of the job and stays on both
    const listed =
      list?.slates?.length > 1
        ? await jsonOf(new URL("../baked/slates.json", import.meta.url).href, { cache: "no-cache" }).catch(() => null)
        : null;
    const pagesMenu = slatesIn(JSON.stringify(listed)),
      menu = pagesMenu.length > 1 ? pagesMenu : takenMenu;
    const check = facts?.last_check,
      checkMs = Date.parse(check?.checked_at ?? "");
    const otherCheck =
      menu.length > 1 &&
      check?.result !== "failed" &&
      goodPull(check) &&
      typeof check.slate === "string" &&
      check.slate !== name;
    if (!Number.isNaN(checkMs) && typeof check.result === "string" && !otherCheck)
      found.push({ atMs: checkMs, where: "app", result: facts.last_check.result });
    const pub = Date.parse(meta?.publishedAt);
    const lastRead = lastReadOf(facts?.last_read);
    const steps =
      cloudRun && runJobsNeeded({ run: cloudRun, read: lastRead, publishedMs: pub })
        ? await runJobs(key, cloudRun.id ?? null, cloudRun.doneMs)
        : { jobs: null, jobsWhy: null }; // the run's own reason, never "unknown" for a run that named one
    found.push(
      ...entriesFor(
        siteCloudEntries({ run: cloudRun, read: lastRead, publishedMs: pub, publishedWhy: metaWhy, ...steps }),
        { menu, slate: name, run: cloudRun, read: lastRead },
      ),
    );
    const sources = buildSources({
      slateName: name,
      slate,
      entry,
      bbm: news?.bbm ?? null,
      nba: news?.nba ?? null,
      noNews,
      refMs: nowMs,
    });
    const feeds = feedsOf(factsFit ? facts.public_reads : null); // ESPN's reads as published; the NBA report's and Monster's failures stay on the computer that pulled
    sources.push(...feedRows(feeds));
    if (!Number.isNaN(pub)) sources.push({ label: "Site published", text: etStamp(pub), note: null });
    if (landed) sources.push(landed); // this page's last press: whether Pages served its publish (follow)
    const left = Array.isArray(meta?.skipped) ? meta.skipped.filter((s) => typeof s?.slate === "string") : [];
    if (left.length)
      sources.push({
        label: "Slates left off the site",
        text: `${left.length}: ${left.map((s) => `${s.slate} (${typeof s.why === "string" ? s.why : "no reason given"})`).join("; ")}`,
        note: null,
      }); // G62: the bake's skipped slates, with why
    // The badge beside Pull now, from the published lineup read alone: the one signal a browser can read here (pull-now.js publishedChanges).
    let readWhy = null;
    const read =
      name && slate
        ? await jsonOf(`/api/slate/${encodeURIComponent(name)}/news-lineups`).catch((e) => {
            readWhy = `the published read could not be fetched (${e.message})`;
            return null;
          })
        : null;
    if (read?.state === "unreadable") readWhy = `the published read could not be used (${read.why})`;
    const light =
      name && slate
        ? publishedChanges({
            latest: read?.state === "ok" ? read.latest : null,
            readWhy,
            players: slate.players,
            nowMs,
          })
        : null;
    const official = read?.state === "ok" ? officialLine(read.latest, { nowMs }) : null; // the NBA's official fives from the published read, as the app's status says them (Adam 9:05 AM 12-07)
    const lineupReadMs = read?.state === "ok" ? lookReadMs(read.latest?.look) : null; // as of the publish; absent when it carries no looks (bake.mjs)
    return {
      ...(lineupReadMs === null ? {} : { lineupReadMs }),
      ...(official?.line ? { official } : {}),
      ...(feeds.length ? { feeds } : {}),
      readAtMs: nowMs,
      slate: name,
      ...(isSalarySlate(slate) ? { slateFromSalary: true } : {}),
      last: found.sort((a, b) => b.atMs - a.atMs)[0] ?? null,
      running,
      sources,
      publishedMs: Number.isNaN(pub) ? null : pub,
      ...(light ? { light } : {}),
    }; // publishedMs: a press's red ends once the site publishes after it (pull-now.js freshnessOf)
  }

  // The relay's press, with this module's way of reading the published site and its old way in (relay-pull.js); null: every press goes to GitHub with the key, as before.
  const relayPull =
    relay &&
    createRelayPull({
      relay,
      now,
      sleep,
      hidden,
      site: {
        look: lookNewer,
        published: (before, after, runStartedAt) => siteVerdict({ before, after, runStartedAt }) === "published",
        early: (before, after, runStartedAt) => publishedEarly({ before, after, runStartedAt }),
        take: async (look, relayRun, jobs) => {
          const theRun = relayRun && asGitHubRun(relayRun);
          const out = await takePublished(null, look.meta, look.sha, look.pinWhy, theRun, jobs, look.ref);
          if (out.state === "pulled" && theRun)
            metaKept.set(metaKey(theRun.id, Date.parse(theRun.updated_at)), {
              meta: look.meta,
              atMs: now(),
              done: Date.parse(look.meta.publishedAt) >= Date.parse(theRun.created_at),
            }); // the status after the press reads this publish, not Pages' older copy
          return out;
        },
      },
      oldWay: async ({ progress, lead, ...rest }) => {
        const key = store.get();
        if (!key) return null;
        progress?.(`${lead}; using the key kept in this browser…`, "Cloud pull…");
        return pressWith(key, { progress, ...rest });
      },
    });

  return {
    run,
    ...(relayPull ? { noteVisit: relayPull.noteVisit } : {}),
    actions,
    status,
    follow,
    upload: true,
    label: "Cloud pull…",
    title: "Start the cloud pull on GitHub (quick run), then show the new numbers here",
  }; // upload: run({ upload }) takes his salary file, so the dropdown draws its button here too
}

/**
 * The key prompt: a small panel fixed under the header's top right (outside the header, which is redrawn whole), a password box with Save and
 * Cancel. Resolves the key, or null.
 */
export function askPanel(doc = globalThis.document) {
  return (text) =>
    new Promise((resolve) => {
      doc.getElementById("pnAsk")?.remove();
      const box = doc.createElement("div");
      box.id = "pnAsk";
      box.className = "pnask";
      const p = doc.createElement("div");
      p.textContent = text;
      const input = doc.createElement("input");
      input.type = "password";
      input.autocomplete = "off";
      input.placeholder = "github_pat_…";
      input.setAttribute("aria-label", "GitHub key");
      const save = doc.createElement("button"),
        cancel = doc.createElement("button");
      save.type = cancel.type = "button";
      save.textContent = "Save";
      cancel.textContent = "Cancel";
      const end = (v) => {
        box.remove();
        resolve(v);
      };
      save.addEventListener("click", () => end(input.value.trim() || null));
      cancel.addEventListener("click", () => end(null));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") end(input.value.trim() || null);
        if (e.key === "Escape") end(null);
      });
      box.append(p, input, save, cancel);
      doc.body.append(box);
      input.focus();
    });
}
