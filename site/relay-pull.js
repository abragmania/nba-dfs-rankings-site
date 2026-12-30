// The public site's Pull now and salary upload through the pull relay (relay/README.md), so any device can press with no key. site-pull.js uses this in place of its own GitHub calls
// when RELAY_ADDRESS is set; what the published site is read with, and the old way with a key, stay there and are handed in. A press starts a run or joins the one going, follows it for
// as long as the page is open, and takes the newest published numbers it can reach. The device's id is a proof: it stays inside relay-client.js and never reaches a line or a log.
import { createRelay } from "./relay-client.js?v=38e4b702f865";
import { pullLine, etStamp, etClock } from "../pull-now.js?v=38e4b702f865";
import { runVerdict, onlyPullFailed, notPublishedWhy, notReadWhy, PUBLISH_STEP } from "../cloud-run.js?v=38e4b702f865";
import { uploadOutcome, uploadResult } from "./site-upload.js?v=38e4b702f865";

/** The relay's address, with no path ("https://dfs-pull-relay.<name>.workers.dev"). The one place it is set; empty: the site pulls as it did before the relay. */
export const RELAY_ADDRESS = "https://dfs-pull-relay.abragmania.workers.dev";

const APP = "nba";
const SECOND = 1000,
  MINUTE = 60 * SECOND;
const SKEW_MS = 5 * SECOND; // a run created this little before the press still counts as the press's own: the two clocks differ
const SINCE_BACK_MS = MINUTE; // a run of this press is looked for from here before it (relay-client.js: this device's clock is not GitHub's)
const ASKS = 4, // how often the relay is asked for this press's run when it did not answer the press
  ASK_MS = 3 * SECOND;
const BEHIND_MS = 20 * SECOND; // queued this long, a run waits behind another, whose publish could pass for its own
const LOOK_MS = 10 * SECOND,
  LOOKS = 8; // looks at the site while a run publishes: GitHub answers a browser with no key only 60 times an hour
const SILENT_MS = 10 * MINUTE,
  SILENT_FAILS = 10; // both, so a computer that slept an hour is not taken for a silent relay
const LONG_MS = 60 * MINUTE; // a run followed this long no longer holds the button; the page follows it on behind it
const LAND_WAITS = [0, 5, 5, 10, 20, 30, 60, 60, 60].map((s) => s * SECOND); // the site is looked at after a run ended, about 4 minutes in all
const ROUNDS = 20;
const IDLE_MS = 2 * MINUTE,
  RETRY_MS = 30 * SECOND,
  OPEN_MS = 10 * SECOND; // how often the status asks the relay: every open page spends the one GitHub key's allowance
const STATUS_BACK_MS = 24 * 60 * MINUTE;
const AGAIN = "Press Pull now to try again.";
export const LATE = "This page shows the new ones when they land.";

const iso = (ms) => new Date(ms).toISOString();

/** How long to wait before the next look at a run followed for this long. Pure. */
export const paceMs = (followedMs) =>
  followedMs < 3 * MINUTE ? 5 * SECOND : followedMs < 15 * MINUTE ? 15 * SECOND : MINUTE;

/** How long between looks once the page has said it is waiting. Pure. */
export const watchPaceMs = (watchedMs) => (watchedMs < 15 * MINUTE ? MINUTE : 5 * MINUTE);

/** One wait of a watch: a hidden page looks at nothing, so it waits on until it is shown again. */
export async function rest(ms, { sleep, hidden, alive }) {
  await sleep(ms);
  while (alive() && hidden()) await sleep(ms);
}

/**
 * Looks at the site, slowly, for a publish after `since` that published() counts as the run's or later, and takes it: the answer, or null once alive() ends it. look({ quick }) and take(look) are the
 * caller's own readers. Both presses' watch for a publish that had not landed.
 */
export async function watchPublish({ since, look, published, take }, { now, sleep, hidden, alive }) {
  const fromMs = now(),
    newer = (l) => l && Date.parse(l.meta?.publishedAt ?? "") > since && published(l.meta);
  for (;;) {
    await rest(watchPaceMs(now() - fromMs), { sleep, hidden, alive });
    if (!alive()) return null;
    let seen = await look({ quick: true }); // spends none of GitHub's hourly answers
    if (!newer(seen) || !alive()) continue;
    const pinned = await look({ quick: false }); // one commit for every file, when GitHub will say which
    if (newer(pinned)) seen = pinned;
    if (!alive()) return null;
    const out = await take(seen);
    if (out.state !== "pulled") continue;
    const when = etClock(Date.parse(seen.meta.publishedAt));
    return {
      ...out,
      line: `The new numbers${when ? ` from ${when}` : ""} are on the site and shown here.${out.note ? ` ${out.note}` : ""}`,
    };
  }
}

/** The newest publish time among the metas given: what a watch must beat. Pure. */
export const newestPublishMs = (...metas) =>
  Math.max(-Infinity, ...metas.map((m) => Date.parse(m?.publishedAt ?? "")).filter(Number.isFinite));

/** The answer with what its run did not read said after it, also after whatever its watch brings later. only: TwoGun's step alone failed. Pure but for the watch. */
export function sayMissed(out, jobs, only = false) {
  const missed = notReadWhy(jobs);
  const said = [
    only && !/twogun/i.test(missed ?? "") ? "TwoGun's board was not read." : null,
    missed ? `Not read this time: ${missed}.` : null,
  ].filter(Boolean);
  const good = out.state !== "failed" && out.state !== "unknown",
    mark = only || (good && /twogun/i.test(missed ?? "")) ? { only: "twogun" } : {};
  if (!said.length) return { ...out, ...mark };
  const add = (a) => ({ ...a, ...mark, line: `${a.line} ${said.join(" ")}` });
  const watch = out.follow?.watch;
  return add(
    watch
      ? {
          ...out,
          follow: {
            watch: async (mine) => {
              const end = await watch(mine);
              return end && add(end);
            },
          },
        }
      : out,
  );
}

/** The relay's run in the shape GitHub gives one, which every reader of a run here takes. Pure. */
export const asGitHubRun = (run) => ({
  id: run.id,
  status: run.state === "done" ? "completed" : run.state === "running" ? "in_progress" : "queued",
  conclusion: run.result ?? null,
  created_at: run.created_at,
  run_started_at: run.started_at,
  updated_at: run.ended_at,
});

/** The relay's steps as GitHub's job list. Pure. */
export const asJobs = (steps) => [
  {
    steps: (steps ?? []).map((s) => ({
      name: s.name,
      status: s.state === "done" ? "completed" : s.state === "running" ? "in_progress" : "queued",
      conclusion: s.result ?? null,
    })),
  },
];

const stepOf = (run, name) => (run.steps ?? []).find((s) => s.name === name);

/** Whether the run has begun to read its sources. Steps that could not be read count as begun: a pull too many is safer than old numbers. Pure. */
export function readingBegan(run) {
  if (run.state === "queued") return false;
  const step = stepOf(run, "pull");
  if (step) return step.state !== "queued";
  return run.state === "done" || Boolean(run.steps_why);
}

/** Whether a joined run may have read its sources before the press: false or true when the relay's first answer settles it, null when its steps must be read. Pure. */
export function readBefore({ run, joined }, pressMs) {
  if (!joined || !run || run.state === "queued") return false;
  return Date.parse(run.created_at) >= pressMs - SKEW_MS ? false : null;
}

/** The relay's own sentence as the page says it: "relay" is a word of ours, not the reader's. Pure. */
const plain = (why) =>
  String(why ?? "no reason was given")
    .replace(/^The pull was not started\. /, "")
    .replace(/\bThe (?:pull )?relay\b/g, "The pull service")
    .replace(/\bthe (?:pull )?relay\b/g, "the pull service")
    .replace(/[.\s]+$/, "");

/** Whether an answer means the service itself could not do it (the old way may then), and not that what was sent was refused. Pure. */
const serviceTrouble = (code) => /^(relay_|github_|internal$|not_set_up$|not_allowed$)/.test(code ?? "");

/**
 * The relay's client for this page. A visit note that fails is said once in the console and nowhere else: the client itself says nothing of it.
 */
export function siteRelay(address = RELAY_ADDRESS, { fetchImpl = (...a) => globalThis.fetch(...a), ...rest } = {}) {
  if (!address) return null;
  const told = async (url, init) => {
    if (!String(url).endsWith("/visit")) return fetchImpl(url, init);
    try {
      const r = await fetchImpl(url, init);
      if (!r.ok) console.warn(`The visit was not noted (${r.status}).`);
      return r;
    } catch (e) {
      console.warn("The visit was not noted: the pull service did not answer.");
      throw e;
    }
  };
  return createRelay(address, { fetchImpl: told, ...rest });
}

/**
 * deps: { relay (siteRelay's), now, sleep, hidden() (the page is not on screen), site, oldWay }.
 * site: { look({ quick }) the newest publish that can be read ({ meta, ... } or null; quick: spends none of GitHub's hourly answers), take(look, run, jobs) its numbers taken in place (site-pull.js
 * takePublished's answer), published(before, meta, startedAt), early(before, meta, startedAt) }.
 * oldWay({ progress, chosen, sinceMs, notId, lead }): the press with the key kept in this browser, or null when none is kept.
 */
export function createRelayPull({ relay, now, sleep, hidden = () => false, site, oldWay }) {
  let held = null; // the newest run as last read, for the status: { ok, atMs, run, why }
  const at = () => etClock(now()) ?? "an unknown time";

  /** Sends the press: the relay's answer (ok), or { fail }. With no clear answer the relay is asked for this press's run before anything else, so one press never makes two. */
  async function begin(send, { upload, progress }) {
    const since = iso(now() - SINCE_BACK_MS);
    let a = await send(),
      resent = false;
    for (let i = 0; !a.ok && i < ASKS; i++) {
      if (a.started === false || "saved" in a) break; // the relay says how far it got: no run was started
      progress(`The pull service is slow to answer; looking for your ${upload ? "upload" : "pull"}…`, "Starting…");
      if (i > 0) await sleep(ASK_MS);
      const r = await relay.readRun(APP, { since });
      if (!r.ok) continue;
      if (r.run && r.run.upload === upload) return { ok: true, run: r.run, joined: true, since };
      if (a.code !== "relay_silent") break;
      if (upload || resent) continue;
      resent = true;
      a = await send(); // it answers again and knows of no run: it joins or starts, and never makes a second
    }
    return a.ok ? a : { fail: a };
  }

  /**
   * Follows the turn's run: { run, jobs, look? } once it ended or the site shows its publish, { none: why } when there turned out to be no run, { handover: true } when it is silent or slow past the
   * limits, or null when alive() ended it.
   */
  async function followRun(st, { progress, background, alive }) {
    const { turn, upload } = st;
    let id = turn.run?.id ?? null,
      fails = 0,
      looks = 0,
      lookedMs = -Infinity,
      queuedMs = null,
      behind = false,
      heardMs = now();
    const what = upload ? "Your salary file is with the cloud job" : "Cloud pull";
    const saw = async (quick) => {
      lookedMs = now();
      const look = await site.look({ quick });
      return look && site.early(st.before, look.meta, turn.run?.started_at ?? iso(st.pressMs)) ? look : null;
    };
    for (let first = turn.joined; alive(); first = false) {
      if (!first) {
        const ms = paceMs(now() - st.fromMs);
        await (background ? rest(ms, { sleep, hidden, alive }) : sleep(ms));
        if (!alive()) break;
      }
      const secs = Math.round((now() - st.pressMs) / SECOND);
      const r = await relay.readRun(APP, id === null ? { since: turn.since } : { id });
      if (!alive()) break;
      if (!r.ok) {
        fails += 1;
        if (r.code === "no_run" && fails >= 3) return { none: r.why };
        progress(`${what}: its progress cannot be read right now, still looking… ${secs} s`, "Cloud pull…");
        // the numbers can land while the relay is silent: the site itself shows it
        if (!upload && turn.readBefore === false && fails >= 3 && now() - lookedMs >= MINUTE) {
          const look = await saw(true);
          if (look) return { run: turn.run, jobs: [], look };
        }
        if (!background && fails >= SILENT_FAILS && now() - heardMs >= SILENT_MS) return { handover: true };
        continue;
      }
      fails = 0;
      heardMs = now();
      if (!r.run || (id === null && r.run.upload !== upload)) {
        if (r.start === "failed" || r.start === "lost") return { none: r.why };
        progress(`${what} asked for ${secs} s ago; GitHub has not started it yet…`, "Starting…");
        continue;
      }
      const run = r.run;
      turn.run = run;
      id = run.id;
      held = { ok: true, atMs: now(), run };
      turn.readBefore ??= readingBegan(run);
      const jobs = asJobs(run.steps);
      if (run.state === "done") return { run, jobs };
      if (run.state === "queued") {
        queuedMs ??= now();
        behind ||= now() - queuedMs >= BEHIND_MS;
      }
      const publish = stepOf(run, PUBLISH_STEP);
      const publishing = publish && publish.state !== "queued" && publish.result !== "skipped";
      if (publishing && !upload && !turn.readBefore && !behind && looks < LOOKS && now() - lookedMs >= LOOK_MS) {
        looks += 1;
        const look = await saw(false);
        if (look) return { run, jobs, look };
      }
      progress(
        turn.readBefore
          ? `The pull already running had read its sources before your press; a fresh one follows it… ${secs} s`
          : `${what}${upload ? "," : ""} ${run.state === "queued" ? "waiting in GitHub's queue" : "running"}… ${secs} s`,
        "Cloud pull…",
      );
      if (!background && now() - st.fromMs >= LONG_MS) return { handover: true };
    }
    return null;
  }

  /** The watch for a publish newer than any of `metas`, as an answer's follow. */
  const watchFor = (st, run, jobs, ...metas) => ({
    watch: (mine) =>
      watchPublish(
        {
          since: newestPublishMs(...metas),
          look: site.look,
          published: (meta) => site.published(st.before, meta, run.started_at),
          take: (look) => site.take(look, run, jobs),
        },
        { now, sleep, hidden, alive: mine },
      ),
  });

  /** The newest published numbers taken although this run's own are not on the site, and what is not there said. */
  function notThere(out, look, why, follow) {
    const ms = Date.parse(look.meta?.publishedAt ?? ""),
      when = now() - ms < 12 * 60 * MINUTE ? etClock(ms) : etStamp(ms);
    const { last: _last, follow: _follow, ...rest } = out; // both speak of a publish of this run's
    return {
      ...rest,
      notPublished: true,
      follow,
      line: `Saved at ${at()}, but not on the site yet: ${plain(why)}. The site's newest numbers${when ? `, from ${when},` : ""} are shown. ${LATE}`,
    };
  }

  /** After a run that saved: takes what it published, or the newest there is with what is missing said. */
  async function landed({ run, jobs, look: seen }, st, progress) {
    if (seen) {
      const out = await site.take(seen, run, jobs);
      if (out.state === "pulled") return out;
    }
    const named = notPublishedWhy(jobs);
    let newest = null;
    for (const [i, wait] of LAND_WAITS.entries()) {
      if (wait) await sleep(wait);
      progress("Saved; getting the new numbers…", "Cloud pull…");
      const look = await site.look({ quick: false });
      if (!look) continue;
      newest = look;
      const shows = site.published(st.before, look.meta, run.started_at);
      if (!named && !shows) continue;
      const out = await site.take(look, run, jobs);
      if (out.state !== "pulled") {
        if (named && i >= 2) break;
        continue;
      }
      if (!named) return out;
      if (/already matches$/.test(named)) {
        const { last: _last, follow: _follow, ...rest } = out;
        return { ...rest, line: `Checked ${at()}: nothing changed, the site already has the newest numbers.` };
      }
      return notThere(out, look, named, watchFor(st, run, jobs, look.meta, st.before));
    }
    if (newest) {
      const out = await site.take(newest, run, jobs);
      const why = named ?? "this page cannot see them there";
      if (out.state === "pulled") return notThere(out, newest, why, watchFor(st, run, jobs, newest.meta, st.before));
    }
    return {
      state: "saved",
      follow: watchFor(st, run, jobs, st.before),
      line: `Saved at ${at()}${named ? `, but not on the site yet: ${plain(named)}` : ""}. The site's numbers could not be read here just now; the page takes them by itself when they can be.`,
    };
  }

  /** The press's answer from a run that ended. */
  async function finish(got, st, progress) {
    const { run, jobs } = got,
      verdict = got.look ? { ok: true } : runVerdict(asGitHubRun(run), jobs),
      only = !verdict.ok && onlyPullFailed(jobs); // TwoGun alone was not read: the rest was read, saved and published
    let out;
    if (!verdict.ok && !only) {
      const why = `cloud pull: ${verdict.why}`;
      out = {
        state: "failed",
        line: `${pullLine({ state: "failed", at: at(), why })}${st.upload ? "" : ` ${AGAIN}`}`,
      };
    } else out = await landed(got, st, progress);
    if (!st.upload) return sayMissed(out, jobs, only);
    // the file's own answer leads; "The site shows it" only when the site does
    const said = uploadResult({ ...out, state: out.notPublished ? "saved" : out.state }, uploadOutcome(jobs), {
      readWhy: run.steps_why ?? null,
      at: at(),
    });
    return sayMissed(said.state === "saved" ? { ...said, state: out.state } : said, jobs, only);
  }

  /** No run came of the press: the old way when a key is kept here, else the numbers of the pull before it if there was one, else one plain line. */
  async function trouble(st, fail, progress) {
    const silent = fail.code === "relay_silent",
      reason = silent ? "the pull service did not answer" : plain(fail.why);
    if (serviceTrouble(fail.code)) {
      const lead = silent ? "The pull service did not answer" : "The pull service could not start it";
      const out = await oldWay({
        progress,
        lead,
        chosen: st.chosen,
        sinceMs: st.askedMs - SINCE_BACK_MS,
        notId: st.prior?.run.id ?? null,
      });
      if (out) return { ...out, line: `${out.line} ${lead}, so the key kept in this browser was used.` };
    }
    if (st.prior) {
      const out = await finish(st.prior, st, progress);
      return { ...out, line: `${out.line} The fresh pull after it did not start: ${reason}. ${AGAIN}` };
    }
    if (st.upload) {
      if (silent || fail.code === "internal") {
        const why = silent ? reason : "the pull service had a fault";
        return { state: "failed", line: `It is not known whether your salary file arrived: ${why}. Upload it again.` };
      }
      return { state: "failed", line: `${plain(fail.why)}.` };
    }
    const lost = silent && fail.mayHaveStarted;
    return {
      state: "failed",
      line: lost
        ? `The pull service did not answer, so it is not known whether the pull started. ${AGAIN}`
        : `Not pulled: ${reason}. ${AGAIN}`,
    };
  }

  /** The press from where st stands to its answer. background: the page follows on after the press's line was shown. null when alive() ended it. */
  async function carryOn(st, { progress, background = false, alive = () => true }) {
    for (let round = 0; ; round++) {
      if (!st.turn) {
        st.askedMs = st.fromMs = now();
        const b = await begin(st.send, { upload: st.upload, progress });
        if (b.fail) return trouble(st, b.fail, progress);
        if (b.unnamed) return { state: "saved", line: b.why };
        st.turn = { run: b.run, since: b.since, joined: b.joined, readBefore: readBefore(b, st.pressMs) };
        progress(
          st.upload
            ? "Your salary file is saved; waiting for the cloud job…"
            : "Cloud pull asked for; waiting for GitHub…",
          "Starting…",
        );
      }
      const got = await followRun(st, { progress, background, alive });
      if (!got) return null;
      if (got.handover)
        return {
          state: "saved", // a calm line: nothing failed
          line: `${st.upload ? "Your salary file was sent, but its answer" : "The cloud pull was started, but its end"} cannot be seen yet. This page keeps looking and shows the new numbers when they land.`,
          follow: { watch: (mine) => carryOn(st, { progress: () => {}, background: true, alive: mine }) },
        };
      if (got.none) return trouble(st, { code: "relay_lost", why: got.none }, progress);
      if (!st.turn.readBefore || round >= ROUNDS) return finish(got, st, progress);
      if (st.prior?.run.id === got.run.id) await sleep(paceMs(0)); // GitHub's list still shows the ended run as going
      st.prior = got;
      st.turn = null;
    }
  }

  return {
    /** A press. file, chosen: the salary file and what the browser's own check made of it (site-upload.js readChosen), for an upload. */
    async press({ progress = () => {}, file = null, chosen = null } = {}) {
      const pressMs = now(),
        upload = Boolean(file);
      const st = { upload, chosen, pressMs, before: null, turn: null, prior: null };
      let noted = false;
      st.send = async () => {
        const a = await (upload ? relay.sendUpload(APP, file) : relay.startPull(APP));
        if (!upload && !noted) relay.noteVisit(APP, { pulled: true }); // after the press's own answer, so the note never slows it
        noted = true;
        return a;
      };
      progress(upload ? "Sending your salary file…" : "Asking for the cloud pull…", "Starting…");
      const seen = site.look({ quick: true }).then((l) => {
        st.before = l?.meta ?? null; // what the site showed at the press; the press does not wait for it
      });
      const out = await carryOn(st, { progress });
      await seen;
      return out;
    },

    /** The newest cloud run for the status, no more often than it is worth: { ok: true, run (or null) } or { ok: false, why }. Never throws. */
    async newestRun() {
      const keep = !held ? 0 : !held.ok ? RETRY_MS : held.run && held.run.state !== "done" ? OPEN_MS : IDLE_MS;
      if (held && now() - held.atMs < keep) return held;
      const r = await relay.readRun(APP, { since: iso(now() - STATUS_BACK_MS) });
      held = r.ok ? { ok: true, atMs: now(), run: r.run } : { ok: false, atMs: now(), run: null, why: plain(r.why) };
      return held;
    },

    noteVisit: () => relay.noteVisit(APP, { pulled: false }),
  };
}
