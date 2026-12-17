// What an absence does to the teammates (the lead's brief of 12-16), behind its own setting.
//  ZERO_OUT: an Out man who would play no minutes if he were in changes nobody. The predictor is run with him in, at 0, so the team reads the same whether he is In or Out. Before it his going Out took him
//    out of every count he sat in (how many men share the deep bench's minutes, whose absence a teammate's figure holds), enough to change who gets the last rotation spot.
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the setting as a replay sets it is server/minutes/absence-inputs.js.
// Tests: tests/absence_rules.test.mjs.
export const ZERO_OUT = "on"; // "off" | "on"; on: Adam's yes 9:11 AM 12-17
export const ABSENCE_MODES = Object.freeze(["off", "on"]);
/** Under this many minutes a man shows as 0.0 on the board. */
export const NO_MINUTES = 0.05;

const r3 = (v) => Math.round(v * 1000) / 1000;

/** The team's input for the predictor's (predictor-inputs.js), as plain JSON: { zero: true }; null with it off. Pure. */
export const absenceInput = ({ zeroMode }) => (zeroMode === "on" ? { zero: true } : null);

/** The input read back for projectTeam: { zero: true }, or null with it off. Pure. */
export const absenceOf = (input) => (input?.zero === true ? { zero: true } : null);

const minutesOf = (rows) => new Map(rows.map((r) => [r.bbr_id, r.min]));

/**
 * The Out men who would play no minutes: the largest set who all come to 0 with every one of them in and the other Outs out. It starts from all of them in and puts back Out each man who then has minutes, until
 * nobody in it has any, so a man at 0 who goes Out is worked through the very runs made while he was in. tryRun(out) -> the predictor's rows with those Outs. Returns a Set of ids. Pure.
 */
export function zeroOuts(out, tryRun) {
  let idle = new Set(out);
  while (idle.size) {
    const min = minutesOf(tryRun(new Set([...out].filter((id) => !idle.has(id))))),
      next = new Set([...idle].filter((id) => (min.get(id) ?? 0) < NO_MINUTES));
    if (next.size === idle.size) break;
    idle = next;
  }
  return idle;
}

/** The rows with the men of `idle`, worked as in at 0 (zeroOuts), shown Out again; the hundredths they held go to the highest man. Pure. */
function backOut(rows, idle) {
  const held = rows.filter((r) => idle.has(r.bbr_id)).reduce((s, r) => s + r.min, 0),
    out = rows.map((r) => (idle.has(r.bbr_id) ? { ...r, min: 0, slot: "out", why: "out tonight" } : r));
  if (!(held > 0)) return out;
  const top = out.reduce((a, b) => (b.min > a.min ? b : a));
  return out.map((r) => (r === top ? { ...r, min: r3(r.min + held) } : r));
}

/**
 * projectTeam under the rule. project(opts) -> the predictor's rows without it; opts: projectTeam's. The trial runs are made without opts.outSplit, which the caller records each Out man's split from;
 * only the run the rows come from has it. notes gain zeroOutIds, only when there is such a man. Pure.
 */
export function projectUnder(opts, project) {
  const all = new Set(opts.out ?? []),
    idle = zeroOuts(all, (out) => project({ ...opts, outSplit: null, out })),
    rows = project({ ...opts, out: new Set([...all].filter((id) => !idle.has(id))) }),
    done = backOut(rows, idle);
  done.notes = { ...rows.notes, ...(idle.size ? { zeroOutIds: [...idle] } : {}) };
  return done;
}
