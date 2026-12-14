// The pull dropdown's Upload salary file (Adam 1:18 PM 12-04): a file picker for his DraftKings salary file, posted byte for byte to POST /api/salary-upload
// (server/slate/salary-upload.js), whose plain answer is shown under the button: built (men, games), refused and why, or saved with TwoGun's board kept.
// The app and the public site (Adam 10:21 AM 12-09: the site does all the app does): pull-now.js draws it in the app and on the site, whose runner takes the file instead of
// the route (site-src/site-upload.js: checked with the app's reader, sent to GitHub, built by the cloud job). Nothing on the main view.
import { esc } from "./board-util.js";

export const UPLOAD_TITLE =
  "Save your DraftKings salary file (DKSalaries.csv) and build the night's slate from it when TwoGun's board is not up; a night with TwoGun's board keeps the board";

/** The dropdown's salary-file block: its heading, the button and the last upload's answer. u: { busy, line, cls } or null; app: the upload can run here (the app, or the site's runner; false: nothing drawn); pulling: a pull is running (the button waits). Pure. */
export function uploadBlockHtml(u, { app = false, pulling = false } = {}) {
  if (!app) return "";
  const busy = Boolean(u?.busy),
    line = u?.line ? `<div class="pnread pnupline${u.cls ? ` ${u.cls}` : ""}">${esc(u.line)}</div>` : "";
  const title = pulling ? "A pull is running; upload when it ends" : UPLOAD_TITLE;
  return `<h5>DraftKings salary file</h5><div class="pnacts"><button type="button" class="pnup" data-pn-upload title="${esc(title)}"${busy || pulling ? " disabled" : ""}>${busy ? "Uploading…" : "Upload salary file"}</button></div>${line}`;
}

/**
 * Posts the chosen file and turns the route's answer into { line, cls, built }: the route's own sentence; cls "bad" for a refusal, a save that was not built, or no answer
 * (the outcome is then unknown, said so, never taken as saved); built true when the slate was made from the file, so the board takes it in.
 */
export async function postSalaryFile(file, fetchImpl) {
  try {
    const r = await fetchImpl("/api/salary-upload", {
      method: "POST",
      headers: { "content-type": "text/csv", "x-file-name": encodeURIComponent(file?.name ?? "") },
      body: file,
    });
    const body = await r.json().catch(() => null);
    if (r.ok && typeof body?.line === "string")
      return { line: body.line, cls: body.state === "saved" ? "bad" : "", built: body.state === "built" };
    return { line: body?.error?.message ?? `Not saved: the app answered ${r.status}.`, cls: "bad", built: false };
  } catch (e) {
    return {
      line: `Unknown whether the file was saved: the app did not answer (${e?.message ?? "no answer"}).`,
      cls: "bad",
      built: false,
    };
  }
}

/** Opens the browser's file picker for a .csv; onFile(file) gets the chosen file. The input is never put on the page, so a dropdown redraw cannot drop the choice. */
export function pickCsv(doc, onFile) {
  const input = doc.createElement("input");
  input.type = "file";
  input.accept = ".csv,text/csv";
  input.addEventListener("change", () => {
    const f = input.files?.[0];
    if (f) onFile(f);
  });
  input.click();
}
