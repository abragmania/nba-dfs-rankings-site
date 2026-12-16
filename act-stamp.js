// How long ago he last pressed a key or a button on this page, said on every write the page makes (server/lib/his-act.js reads it), so the app can tell a change he made himself from one the
// page sent on its own. Only the browser's own events count (isTrusted), never one a script made.
export const ACT_HEADER = "x-his-act";
const PRESSES = ["pointerdown", "pointerup", "keydown", "input", "change", "drop"];
let lastMs = null;

/** Starts noting his presses on `doc`. Called once, as the page starts. */
export function noteActs(doc, now = Date.now) {
  for (const type of PRESSES)
    doc.addEventListener(
      type,
      (e) => {
        if (e.isTrusted) lastMs = now();
      },
      { capture: true, passive: true },
    );
}

/** fetch's options with the word added to a write; a read, or a page he has not touched, is left as it is. Pure but for the last press. */
export function withAct(opts, now = Date.now) {
  if (lastMs === null || String(opts?.method ?? "GET").toUpperCase() !== "POST") return opts;
  return { ...opts, headers: { ...opts.headers, [ACT_HEADER]: String(Math.max(0, now() - lastMs)) } };
}
