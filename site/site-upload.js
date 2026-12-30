// The public site's Upload salary file (Adam 10:21 AM 12-09: the public site must do anything the app can; the app's own upload, POST /api/salary-upload, stays). The site has
// no server, so the pull dropdown's button (server/board/salary-upload-ui.js) runs this through the site's Pull now runner (site-src/site-pull.js run({ upload })):
//   1. the chosen file is checked in the browser with the app's own reader (server/slate/salary-file.js: .csv, at most 1 MB, DraftKings' columns, one night, more than half
//      the rows unusable refuses, naming the count); a refusal names the field and nothing is sent;
//   2. its bytes go to the data repo unchanged through GitHub's contents API (one commit) at data/cloud/uploads/salary/<stamp>-<tag>/<name>.csv, with the key Adam pasted once
//      (kept in this browser only, sent only to api.github.com in a header). That needs the key's Contents permission (read and write) on the data repo; a key without it is
//      told so in one line naming the permission, Adam's one step;
//   3. the cloud job is started with salary_upload=<that path> (.github/workflows/cloud-pull.yml), whose upload phase (tools/cloud_upload.mjs) saves and builds the file as the
//      app's upload does (the board still wins), reads ESPN and the NBA report, commits and publishes; the run is followed as Pull now follows one;
//   4. the answer is the app's own sentence, read from the name of the workflow step that carries it (uploadOutcome), then whether the site shows it.
// Pure parts tested in node (tests/site_upload.test.mjs); every GitHub answer there is a fake.
import { checkSalaryFile, fileProblem, uploadPath, SalaryFileError, MAX_UPLOAD } from "../server/slate/salary-file.js?v=a88ab51aba71";

/** The permission a key needs for the upload, as GitHub's fine-grained key page names it. */
export const CONTENTS_PERMISSION = "Contents: Read and write";
/** The key prompt for an upload: both permissions the upload uses. */
export const UPLOAD_ASK = `Paste a GitHub key with Actions read and write and ${CONTENTS_PERMISSION} on abragmania/NBADFSRankings; it stays in this browser only.`;
/** The prefix of the cloud job's step whose name carries the upload's answer (.github/workflows/cloud-pull.yml, after "salary upload"). */
export const UPLOAD_STEP = "Salary upload (";
const STEP_NAME = /^Salary upload \((built|board|saved|refused)\) — (.+)$/;
const bare = (m) => String(m ?? "").replace(/\.+$/, "");

/** The file's bytes as base64, as GitHub's contents API takes them. Pure. */
export function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The text the app reads from the same bytes (Node's utf8 decoding: a byte order mark kept, a bad sequence as U+FFFD), so both check the same text. Pure. */
export const textOf = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

/** The contents API call that puts the file in the data repo, on main, as a new file (no sha: GitHub refuses one that is already there). Pure. */
export function putRequest(repo, repoPath, bytes, checked) {
  const url = `https://api.github.com/repos/${repo}/contents/${repoPath.split("/").map(encodeURIComponent).join("/")}`;
  const message = `site upload: DraftKings salary file for ${checked.slate} (${checked.men} men, ${checked.games} games), for the cloud job to save and build`;
  return {
    url,
    init: {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, content: toBase64(bytes), branch: "main" }),
    },
  };
}

/** What a refused contents call means, as the line's sentence: the key's permission named for 403 and 404 (fine-grained keys answer 404 for a repo they cannot write). Pure. */
export function putRefusal(status, message = "") {
  const said = message ? `: ${bare(message)}` : "";
  if (status === 401)
    return "Not saved: GitHub refused the key (401): it is wrong or expired; press Replace key and paste a new one.";
  if (status === 403 || status === 404)
    return `Not saved: the GitHub key cannot write the file (${status}${said}). Add the permission ${CONTENTS_PERMISSION} on abragmania/NBADFSRankings to the key (github.com, Settings, Developer settings, Fine-grained tokens, this key, Repository permissions), then upload again.`;
  return `Not saved: GitHub answered ${status}${said} when the file was sent; upload again.`;
}

/**
 * Step 1: the chosen file checked in the browser before anything is asked or sent. file: the browser's File. { ok: true, bytes, checked, name } or { ok: false, line } naming
 * what is wrong (the reader's own words). mainOf(slate): the text of that main slate's published slate.json, or null when the site has none: it tells a late slate's file from the main one's, by the
 * app's own test (checkSalaryFile). Only the words shown here rest on it: the cloud job makes the same test on the saved main slate before it saves anything. Never throws.
 */
export async function readChosen(file, mainOf = async () => null) {
  const problem = fileProblem(file);
  if (problem) return { ok: false, line: problem };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > MAX_UPLOAD)
      return { ok: false, line: "Not saved: the file is over 1 MB; a DraftKings salary file is about 10 KB." };
    const text = textOf(bytes);
    let checked = checkSalaryFile(text); // a wrong file is refused before the main slate is read
    let main = null;
    try {
      main = JSON.parse(await mainOf(checked.slate));
    } catch (e) {
      console.warn(
        `The main slate could not be read to tell which slate the file is for (${e.message}); the cloud job tells it.`,
      );
    }
    if (Array.isArray(main?.players) && Array.isArray(main?.games)) checked = checkSalaryFile(text, main);
    return { ok: true, bytes, checked, name: file.name };
  } catch (e) {
    if (e instanceof SalaryFileError) return { ok: false, line: `Not saved: ${bare(e.message)}.` };
    return { ok: false, line: `Not saved: the browser could not read the file (${bare(e?.message ?? e)}).` };
  }
}

/**
 * Step 2: the checked file (readChosen's answer) put in the data repo. put(url, init): the call with the key's headers, answering GitHub's response or throwing when there is none;
 * tag: 8 hex characters; nowMs: the browser's clock. { ok: true, path, line } or { ok: false, line, keyProblem } (nothing saved, or, with no answer from GitHub, unknown, said). Never throws.
 */
export async function sendChosen({ bytes, checked, name }, { put, repo, tag, nowMs }) {
  const repoPath = uploadPath({ nowMs, tag, name });
  const req = putRequest(repo, repoPath, bytes, checked);
  let r;
  try {
    r = await put(req.url, req.init);
  } catch (e) {
    return {
      ok: false,
      line: `Unknown whether the file reached GitHub: it did not answer (${bare(e?.message ?? e)}); nothing was started; upload again.`,
    };
  }
  if (r.status !== 201 && r.status !== 200) {
    let message = "";
    try {
      message = (await r.json())?.message ?? "";
    } catch {
      message = "";
    } // no readable body: the status alone is said
    return { ok: false, line: putRefusal(r.status, message), keyProblem: [401, 403, 404].includes(r.status) };
  }
  const left = checked.skipped.length
    ? `, ${checked.skipped.length} ${checked.skipped.length === 1 ? "row" : "rows"} it cannot use`
    : "";
  return {
    ok: true,
    path: repoPath,
    line: `Your salary file is checked (${checked.slate}: ${checked.men} men, ${checked.games} games${left}) and in the data repo; starting the cloud job…`,
  };
}

/** 8 hex characters from the browser's random source, so two uploads in one second get two folders. */
export const randomTag = () =>
  [...globalThis.crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The line's words when the file reached the data repo but its run's answer is not known: the run's own line after what is known of the file (G62: never silent about it). Pure. */
export const sentFirst = (result, repoPath, started = true) => ({
  ...result,
  line: started
    ? `Your salary file is in the data repo; ${result.line.charAt(0).toLowerCase()}${result.line.slice(1)}`
    : `${result.line} Your salary file is in the data repo (${repoPath}), but no cloud job was started for it, so it was not built; upload it again once the key works.`,
});

/** The upload's answer from the run's steps: { state, line } from the step that carries it, or null when none ran or GitHub left its name unexpanded. Pure. */
export function uploadOutcome(jobs) {
  for (const s of (jobs ?? []).flatMap((j) => j?.steps ?? [])) {
    if (s?.conclusion === "skipped" || typeof s?.name !== "string" || s.name.includes("${{")) continue;
    const m = STEP_NAME.exec(s.name.trim());
    if (m) return { state: m[1], line: m[2].trim() };
  }
  return null;
}

/**
 * The press's answer for an upload run (step 4). result: the run's own (site-pull.js: "pulled" when the site published and its files were taken, else saved, failed or unknown);
 * outcome: uploadOutcome's; readWhy: why the run's steps could not be read; at: the time words. The file's own answer leads; a file saved but not built, or refused, is red. Pure.
 */
export function uploadResult(result, outcome, { readWhy = null, at = "" } = {}) {
  if (!outcome)
    return {
      ...result,
      line: `Your salary file was sent, but the cloud job's answer about it could not be read (${bare(readWhy ?? "its run names none")}). ${result.line}`,
    };
  if (outcome.state === "saved" || outcome.state === "refused")
    return { ...result, state: "failed", line: `${outcome.line}${/[.!?]$/.test(outcome.line) ? "" : "."}` };
  const tail =
    result.state === "pulled"
      ? `The site shows it (updated ${at}).${result.note ? ` ${result.note}` : ""}`
      : result.line;
  return { ...result, line: `${outcome.line}${/[.!?]$/.test(outcome.line) ? "" : "."} ${tail}` };
}
