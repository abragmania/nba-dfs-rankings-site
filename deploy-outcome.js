// The public site's deploy after a publish's push (Adam 3:56 PM 12-07: GitHub's "Deploy site" run failed twice that day with "No artifacts named github-pages were
// found", a GitHub-side lag, and the site stayed on the earlier publish unseen). One copy for: the publish (tools/publish_deploy.mjs reads GitHub's Deploy site run for the
// commit it pushed, within a capped wait, and records it), the app's pull status (server/pullnow/status.js shows that record in the Sources rows) and the public site's
// Pull now (site-src/site-pull.js reads the same run after a press). The deploy workflow itself is publish-guards.mjs SITE_WORKFLOW. Pure, but for followDeploy's
// injected read, sleep and clock; it runs in Node and in the browser alike.

export const DEPLOY_WORKFLOW = ".github/workflows/pages.yml"; // publish-guards.mjs SITE_WORKFLOW_PATH, as GitHub's runs list names the run's file
export const DEPLOY_NAME = "Deploy site";
export const DEPLOY_POLL_MS = 10_000;
// GitHub's Deploy site runs of 12-07 took 12-39 s (14 runs, one queued 38 min); a failed first try adds 30 s and a second. Past this the answer is "timeout", never success.
export const DEPLOY_CAP_MS = 120_000;
const FAILED = new Set(["failure", "timed_out", "startup_failure", "action_required"]);

/** The newest Deploy site run among GitHub's runs for one commit (REST workflow_runs), or null. A run of another workflow is not it. Pure. */
export function deployRunOf(runs) {
  const mine = (Array.isArray(runs) ? runs : []).filter(
    (r) => (typeof r?.path === "string" && r.path.replace(/@.*$/, "") === DEPLOY_WORKFLOW) || r?.name === DEPLOY_NAME,
  );
  return (
    mine.sort(
      (a, b) =>
        (Number(b.id) || 0) - (Number(a.id) || 0) || (Number(b.run_attempt) || 0) - (Number(a.run_attempt) || 0),
    )[0] ?? null
  );
}

/**
 * Where a commit's deploy stands. in: { runs (GitHub's runs for the commit; null when the read failed), readWhy (why it failed), elapsedMs (since the push), capMs,
 * commit (short, for the words) }. { state: "success" | "failure" | "unknown" | "timeout" | "pending", done, sentence }: pending (not done) only inside the cap; a
 * failed read past the cap is unknown, a run not finished (or not started) past it is timeout; a cancelled or other ending is unknown, said. Pure.
 */
export function deployOutcome({ runs = null, readWhy = null, elapsedMs = 0, capMs = DEPLOY_CAP_MS, commit = "" } = {}) {
  const over = !(elapsedMs < capMs),
    of = commit ? ` of commit ${commit}` : "",
    secs = Math.round(capMs / 1000);
  const pending = { state: "pending", done: false, sentence: `GitHub's ${DEPLOY_NAME} run${of} has not finished yet` };
  if (!Array.isArray(runs))
    return over
      ? {
          state: "unknown",
          done: true,
          sentence: `GitHub's ${DEPLOY_NAME} run${of} could not be read within ${secs} s (${readWhy ?? "no answer"}), so whether the live site shows this publish is unknown`,
        }
      : pending;
  const run = deployRunOf(runs);
  if (!run)
    return over
      ? {
          state: "timeout",
          done: true,
          sentence: `GitHub had not started the ${DEPLOY_NAME} run${of} within ${secs} s, so the live site may still show the earlier publish`,
        }
      : pending;
  const where = run.html_url ? ` (${run.html_url})` : Number.isFinite(Number(run.id)) ? ` (run ${run.id})` : "";
  if (run.status !== "completed")
    return over
      ? {
          state: "timeout",
          done: true,
          sentence: `GitHub's ${DEPLOY_NAME} run${of} had not finished within ${secs} s (it was ${run.status ?? "in an unknown state"})${where}, so the live site may still show the earlier publish`,
        }
      : pending;
  if (run.conclusion === "success")
    return { state: "success", done: true, sentence: `GitHub's ${DEPLOY_NAME} run${of} succeeded` };
  if (FAILED.has(run.conclusion))
    return {
      state: "failure",
      done: true,
      sentence: `GitHub's ${DEPLOY_NAME} run${of} failed after its one delayed retry${where}, so the live site still shows the earlier publish`,
    };
  return {
    state: "unknown",
    done: true,
    sentence: `GitHub's ${DEPLOY_NAME} run${of} ended ${run.conclusion ?? "without a result"}${run.conclusion === "cancelled" ? " (a newer publish's deploy may have replaced it)" : ""}${where}, so whether the live site shows this publish is unknown`,
  };
}

/**
 * Follows one commit's deploy: waits pollMs, reads (read() -> GitHub's runs for the commit; a throw is a failed read), judges (deployOutcome), and again until done.
 * At most floor(capMs / pollMs) reads, the last judged as past the cap whatever the clock says, so it always ends. Never retries a deploy: it only reads.
 * stopped() (optional), asked after each wait: true ends the follow at once as "superseded" (a newer publish's deploy took over). Returns deployOutcome's answer with { reads, elapsedMs }.
 */
export async function followDeploy({
  read,
  sleep,
  now = Date.now,
  pollMs = DEPLOY_POLL_MS,
  capMs = DEPLOY_CAP_MS,
  commit = "",
  stopped = null,
}) {
  const start = now(),
    reads = Math.max(1, Math.floor(capMs / pollMs));
  for (let i = 1; ; i++) {
    await sleep(pollMs);
    if (stopped?.())
      return {
        state: "superseded",
        done: true,
        sentence: "a newer publish's deploy took over",
        reads: i - 1,
        elapsedMs: now() - start,
      };
    let runs = null,
      readWhy = null;
    try {
      runs = await read();
    } catch (e) {
      readWhy = e?.message ?? String(e);
    } // a failed read is judged (unknown at the cap), never thrown
    const d = deployOutcome({ runs, readWhy, elapsedMs: i >= reads ? Infinity : now() - start, capMs, commit });
    if (d.done) return { ...d, reads: i, elapsedMs: now() - start };
  }
}

/** The deploy-run list address for one commit of a public repo ("owner/name"), for GitHub's REST API. Pure. */
export const deployRunsUrl = (repo, sha) =>
  `https://api.github.com/repos/${repo}/actions/runs?head_sha=${encodeURIComponent(sha)}&per_page=20`;

/** How long a pending record reads as "being checked": the follow's cap and a minute for GitHub's slowest answers; past it the check did not finish (ended, or never started). */
export const PENDING_MS = DEPLOY_CAP_MS + 60_000;

/**
 * The pull status's Sources row for the newest publish's deploy record (tools/publish_deploy.mjs; one record, the newest publish's commit wins it): { label, text, note }, text null (an
 * amber row) unless it went live or is still being checked inside PENDING_MS; null with no record. Pure.
 */
export function deployRow(record, etClock = (ms) => new Date(ms).toISOString(), nowMs = Date.now()) {
  if (!record || typeof record !== "object" || typeof record.state !== "string") return null;
  const at = Date.parse(record.read_at ?? record.pushed_at ?? ""),
    when = Number.isFinite(at) ? etClock(at) : "an unknown time",
    of = record.commit ? ` (commit ${record.commit})` : "";
  if (record.state === "success") return { label: "Site deploy", text: `live ${when}${of}`, note: null };
  if (record.state === "pending")
    return Number.isFinite(at) && nowMs - at <= PENDING_MS
      ? { label: "Site deploy", text: `being checked since ${when}${of}`, note: null }
      : {
          label: "Site deploy",
          text: null,
          note: `not confirmed: the check of the ${when} publish did not finish${of}`,
        };
  return {
    label: "Site deploy",
    text: null,
    note: `${record.state === "failure" ? "failed" : record.state === "timeout" ? "not finished" : "unknown"} at ${when}: ${record.sentence ?? "no reason recorded"}`,
  };
}
