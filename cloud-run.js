// A finished cloud-pull.yml run's result, one copy for the desktop app's status (server/pullnow/status.js, run steps read through gh) and the public site's
// (site-src/site-pull.js, through GitHub's API with his key). Moved here from site-pull.js (d16c2bd0) so the app states a run's result from its steps as the
// site does (walk-through 12-01, item D: the app marked the 11:17 AM run, which published, "unknown"). Pure; tested in tests/site_pull.test.mjs and tests/pull_status.test.mjs.

/** Where a finished run ended. run: GitHub's run; jobs: its jobs list (only to name a failed step). { done, ok, why }. Pure. */
export function runVerdict(run, jobs) {
  if (!run || run.status !== "completed") return { done: false, ok: false, why: null };
  if (run.conclusion === "success") return { done: true, ok: true, why: null };
  const bad = (jobs ?? []).flatMap((j) => j?.steps ?? []).find((s) => s?.conclusion === "failure");
  const why =
    run.conclusion === "cancelled"
      ? "the run was cancelled (a newer run may have replaced it while it waited)"
      : bad
        ? `the step "${bad.name}" failed`
        : `the run ended ${run.conclusion ?? "without a result"}`;
  return { done: true, ok: false, why };
}

/** The prefix of the cloud job's step that carries why the site was not updated in its name (.github/workflows/cloud-pull.yml, after "publish the site"). */
export const NOT_PUBLISHED = "Site not published — ";
/** The cloud job's publish step (.github/workflows/cloud-pull.yml): it exits 0 only after a push, or after deciding not to publish, which then names its reason in the NOT_PUBLISHED step. */
export const PUBLISH_STEP = "publish the site";
const ranSteps = (jobs) => (jobs ?? []).flatMap((j) => j?.steps ?? []).filter((s) => s?.conclusion !== "skipped");
/** The prefix of the cloud job's step that names what a run could not read (.github/workflows/cloud-pull.yml, before "publish the site"). */
export const NOT_READ = "Not read — ";

/** The sources a run says it did not read, from its step's name, or null (no such step, or GitHub left the name unexpanded). The one reader of that step. Pure. */
export function notReadWhy(jobs) {
  const step = ranSteps(jobs).find((s) => typeof s?.name === "string" && s.name.startsWith(NOT_READ));
  const what = step ? step.name.slice(NOT_READ.length).trim() : "";
  return what && !what.includes("${{") ? what.replace(/\.+$/, "") : null;
}

/** A run's status entry with what the run did not read on it: its words in why, TwoGun's part as "only" unless the entry already says worse. Pure. */
function withMissed(entry, missed) {
  if (!missed) return entry;
  const twogun = /twogun/i.test(missed) && ["pulled", "unchanged", "older", "finished"].includes(entry.result);
  return {
    ...entry,
    ...(twogun ? { result: "failed", only: "twogun" } : {}),
    missed,
    why: entry.refused ? entry.why : [entry.why, `not read: ${missed}`].filter(Boolean).join("; "), // refused: TwoGun was read, and why says which board was not taken
  };
}

/**
 * Why a finished run did not update the site, from its jobs' step names (G62: the refusal reaches the pull line, not only the run log): the NOT_PUBLISHED step's reason, the missing site key,
 * or null when the run names none (or GitHub showed the step name unexpanded). Pure.
 */
export function notPublishedWhy(jobs) {
  const steps = ranSteps(jobs);
  const named = steps.find((s) => typeof s?.name === "string" && s.name.startsWith(NOT_PUBLISHED));
  const why = named ? named.name.slice(NOT_PUBLISHED.length).trim() : "";
  if (why && !why.includes("${{"))
    return why
      .replace(/^The public site was not published:\s*/, "")
      .replace(/\s*Nothing was published\.?$/, "")
      .replace(/\.+$/, ""); // publish.mjs's own frame, said once by the line
  if (steps.some((s) => s?.name === "no site key"))
    return "the SITE_PUSH_TOKEN secret is not set, so the cloud job cannot publish the site";
  return null;
}

/**
 * Whether the run's own steps claim a publish: its publish step succeeded and neither the NOT_PUBLISHED step (any reason, an unexpanded name too) nor "no site key" ran. A claim only:
 * the publish step runs with continue-on-error, so GitHub reports it "success" even when it exited 1 (run 46536934052, 11-30 6:28 PM: its push was refused, its step reads success),
 * and a step killed before it named a reason would read the same. cloudEntries calls a run published only with the site's own publish time as well. Pure.
 */
export function runPublished(jobs) {
  const steps = ranSteps(jobs);
  return (
    steps.some((s) => s?.name === PUBLISH_STEP && s?.conclusion === "success") &&
    !steps.some(
      (s) => typeof s?.name === "string" && (s.name.startsWith(NOT_PUBLISHED.trim()) || s.name === "no site key"),
    )
  );
}

/**
 * Whether the site has published since a run that succeeded ended: that run's own result then no longer colours the status (the press's own line keeps
 * it). Never for a failed or cancelled run: it stays, with its step, until a newer run finishes (newestDone). Pure.
 */
export const siteCaughtUp = (run, publishedMs) =>
  run?.conclusion === "success" &&
  Number.isFinite(publishedMs) &&
  Number.isFinite(run?.doneMs) &&
  publishedMs > run.doneMs;
const readWithin = (run, read) =>
  Boolean(run && read) &&
  [read.readMs, run.createdMs, run.doneMs].every(Number.isFinite) &&
  read.readMs >= run.createdMs &&
  read.readMs <= run.doneMs;

/** Whether the status needs the newest finished run's steps to state its result: any run the site has not published since, as a run that succeeded can still have missed sources (notReadWhy). Pure. */
export function runJobsNeeded({ run = null, publishedMs = NaN } = {}) {
  return Boolean(run) && Number.isFinite(run.doneMs) && !siteCaughtUp(run, publishedMs);
}

/** Whether the run's TwoGun step ("pull") is the only one that failed: the workflow goes on after it, so the news, the save and the publish ran without TwoGun. false when the steps were not read. Pure. */
export function onlyPullFailed(jobs) {
  const bad = ranSteps(jobs).filter((s) => s?.conclusion === "failure");
  return bad.length > 0 && bad.every((s) => s.name === "pull");
}

/** The last-read record (tools/cloud_cycle.mjs recordRead: TwoGun's read alone) as the status block's result. A failed one missed TwoGun only; refused: TwoGun has a board up that the read did not take, why
 *  saying why, as a press's own record does (server/pullnow/press.js). Pure. */
const readResult = ({ status, refused = null }) =>
  status === "no_board_today"
    ? { result: "no_board" }
    : status === "failed"
      ? { result: "failed", only: "twogun", ...(refused ? { refused: true, why: refused } : {}) }
      : { result: status };

/**
 * The status's cloud entries (12-01: a finished run that did not publish read "The outcome is unknown" until another run published). run: newestDone's
 * { doneMs, createdMs, conclusion }; read: the last read { readMs, status, refused? }; publishedMs: the site's publish (NaN where it is not known: the app); jobs (or jobsWhy) when
 * runJobsNeeded. The run's entry: failed with its step (kept until a newer run); a run that succeeded is dropped once the site published after it,
 * else the read's status when the read happened during it ("finished" when that read has no status), "not_published" with the run's own reason, "finished" when its
 * steps claim a publish (runPublished) AND the site's own publish time is at or after the run's start (two independent proofs; its read is not on this computer yet),
 * or unknown saying what could not be read, that the site shows no publish since the run started, or that it named no reason (a publish in its window with no claim
 * from the run may be another machine's, so it proves nothing). publishedWhy: why the site's publish time is not known, when it is not. The read is its own entry
 * unless the run's entry carries it. The run's entry also carries what its "Not read" step names (withMissed). A run whose "pull" step alone failed missed only TwoGun (onlyPullFailed): its entry says so (only: "twogun"), or "no_board" when its read found none.
 * [{ atMs, where, result, why?, only?, refused? }]. Pure.
 */
export function cloudEntries({
  run = null,
  read = null,
  publishedMs = NaN,
  publishedWhy = null,
  jobs = null,
  jobsWhy = null,
} = {}) {
  const out = [],
    within = readWithin(run, read);
  let carried = false;
  if (run && Number.isFinite(run.doneMs) && !siteCaughtUp(run, publishedMs)) {
    const at = { atMs: run.doneMs, where: "cloud" };
    const named = jobs ? notPublishedWhy(jobs) : null;
    const why = `cloud pull: ${runVerdict({ status: "completed", conclusion: run.conclusion }, jobs ?? []).why}`;
    if (run.conclusion !== "success" && onlyPullFailed(jobs)) {
      const said = named
        ? { result: "not_published", why: `site not updated: ${named}` }
        : { result: "failed", only: "twogun", why, ...(within ? readResult(read) : {}) };
      out.push({ ...at, ...said });
      carried = within;
    } else if (run.conclusion !== "success") out.push({ ...at, result: "failed", why });
    else if (within) {
      out.push({ ...at, ...(read.status ? readResult(read) : { result: "finished" }) });
      carried = true;
    } else if (!jobs)
      out.push({
        ...at,
        result: "unknown",
        why: `could not read the run's result: ${jobsWhy ?? "GitHub's list of its steps was not read"}`,
      });
    else if (named) out.push({ ...at, result: "not_published", why: `site not updated: ${named}` });
    else if (runPublished(jobs)) {
      const sitePub = Number.isFinite(publishedMs) && Number.isFinite(run.createdMs) && publishedMs >= run.createdMs; // the site's meta: a publish since the run began
      if (sitePub)
        out.push({ ...at, result: "finished" }); // published, on both proofs: green, board new or not unknown until its read comes down
      else
        out.push({
          ...at,
          result: "unknown",
          why: Number.isFinite(publishedMs)
            ? "the run's publish step reports success, but the site shows no publish since the run started"
            : `the run's publish step reports success, but the site's publish time could not be read${publishedWhy ? ` (${publishedWhy})` : ""}`,
        });
    } else
      out.push({
        ...at,
        result: "unknown",
        why: "the run gave no reason for the site not updating, and the site's newest read is not from this run",
      });
    out[0] = withMissed(out[0], notReadWhy(jobs));
  }
  if (!carried && read && Number.isFinite(read.readMs))
    out.push({ atMs: read.readMs, where: "cloud", ...(read.status ? readResult(read) : { result: "unknown" }) });
  return out;
}
