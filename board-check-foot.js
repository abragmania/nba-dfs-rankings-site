// The board self-check at the foot of the Player list page (G65, G64): never in the main view. All clear is one quiet line; a failure is one plain line each, a conflict between sources its own named line.
// What could not be checked or was left out (the note lines) stays in the API answer, never on the page (Adam 11-19). Pure strings (tested in node); board.js owns the element. The answer is slate.board_check (server/slate/board-check.js).
import { esc, isoToEastern } from "./board-util.js?v=3fe2aa63f6dc";

/** The self-check's failures told apart: { figures (do not follow from their inputs), names (men of a source not matched to the right man: board-check.js player_names) }. A name is no figure, so it never reads as one. Pure. */
export function failCounts(bc) {
  const all = bc?.failure_lines?.length ?? 0,
    names = Math.min(all, (bc?.failures ?? []).filter((f) => f?.check === "player_names").length);
  return { figures: all - names, names };
}

/** When the check on show is from before the newest pull or change (`old`, server/slate/board-check-run.js): that, in a few words; "" for one that is up to date. Pure. */
export function oldCheckWords(bc) {
  const old = bc?.old;
  if (!old) return "";
  if (bc.men == null) return old.running ? "the first check is running" : bc.problem ? "" : "not checked yet";
  const pulled = isoToEastern(old.pull ?? ""),
    from = `from before ${pulled ? `the ${pulled} pull` : "the newest change"}`;
  if (old.failed) return `${from}; the new one could not run`; // its reason is a line of the section
  return old.running ? `${from}; a new one is running` : from;
}

/** The foot's lines: [{ cls ("ok" | "head" | "info" | "bad" | "conflict" | "note"), text }]. Empty when the server gave no answer (the public site). */
export function checkFootLines(bc) {
  if (!bc || typeof bc !== "object") return [];
  // the minutes the board uses and the nightly scoreboard's average misses, one quiet line under the head (Adam 4:02 PM 11-18: "keep me in the loop on what we actually use")
  // the DK/min watch under it (Adam 2:59 PM 12-09: the league factors and the trailing bias, so a drift never goes unseen), a bad line when it is flagged
  // kind (Adam 12-14, the Problems block): "problem" or "info", set here at the source of each line, never read back from its words; a line with no kind counts as info and is counted as untagged
  const minutes = [
    ...(bc.old?.failed && !bc.problem
      ? [{ cls: "info", kind: "info", text: `The newest self-check could not run: ${bc.old.failed}` }]
      : []),
    ...(typeof bc.minutes_line === "string" && bc.minutes_line
      ? [{ cls: "info", kind: "info", text: bc.minutes_line }]
      : []),
    ...(typeof bc.rate_line === "string" && bc.rate_line
      ? [{ cls: bc.rate_flag ? "bad" : "info", kind: "info", text: bc.rate_line }] // the DK/min watch is info, never in the Problems block (Adam 12-14: no standing alert he cannot clear)
      : []),
  ];
  const depthProblems = (bc.depth_problem_lines ?? []).map((text) => ({ cls: "bad", kind: "problem", text }));
  if (bc.problem)
    return [{ cls: "bad", kind: "problem", text: `Board self-check: ${bc.problem}` }, ...minutes, ...depthProblems];
  if (bc.men == null && bc.old) return []; // no check has finished yet: oldCheckWords says so
  const time = isoToEastern(bc.checked_at ?? "") ?? "time unknown";
  const fails = bc.failure_lines ?? [],
    conflicts = bc.conflict_lines ?? [],
    notes = bc.unchecked_lines ?? [],
    exempt = bc.exempt_lines ?? [],
    depth = bc.depth_lines ?? [];
  const tail = [
    ...fails.map((text) => ({ cls: "bad", kind: "problem", text })),
    ...depthProblems,
    ...conflicts.map((text) => ({ cls: "conflict", kind: "info", text })),
    ...notes.map((text) => ({ cls: "note", kind: "info", text })),
    ...exempt.map((text) => ({ cls: "note", kind: "info", text })),
    ...depth.map((text) => ({ cls: "note", kind: "info", text })),
  ]; // depth: the one summary line of the day's depth-chart changes and notes (server/slate/depth-refresh.js boardCheckLinesFor); its problems are the problem lines above
  if (!fails.length && !conflicts.length && !notes.length)
    return [
      { cls: "ok", kind: "info", text: `Board self-check: all ${bc.men} men pass (${time})` },
      ...minutes,
      ...tail,
    ];
  const { figures, names } = failCounts(bc);
  const failed = [
    figures ? `${figures} ${figures === 1 ? "figure does" : "figures do"} not follow from its inputs` : "",
    names ? `${names} ${names === 1 ? "name is" : "names are"} not matched to the right man` : "",
  ].filter(Boolean);
  const head = fails.length
    ? `Board self-check: ${failed.join("; ")}`
    : `Board self-check: no failures in ${bc.men} men`;
  return [
    {
      cls: "head",
      kind: "info",
      text: `${head}${conflicts.length ? `; ${conflicts.length} for you to settle` : ""} (${time})`,
    },
    ...minutes,
    ...tail,
  ];
}

/** The lines on the page: the head or all-clear line, the minutes line, the failures and the conflicts (G65). */
export const checkActionLines = (bc) => checkFootLines(bc).filter((l) => l.cls !== "note");
/** The lines that only explain, in order: what was not checked, each exemption, the depth-chart notes. Never on the page (Adam 11-19, 12:45 PM: "none of this is helpful"); they stay in the API answer. */
export const checkNoteLines = (bc) => checkFootLines(bc).filter((l) => l.cls === "note");
const linesHtml = (lines) => lines.map((l) => `<div class="bc-${l.cls}">${esc(l.text)}</div>`).join("");

/** The line about the app's or the page's own code (app-code.js): the app could not be moved onto GitHub's newer code, or this page's reload onto it waits for him or did not work; in the same place and style; "" without one. */
export const codeLineHtml = (line) => (line ? linesHtml([{ cls: "bad", text: line }]) : "");

/** The foot's html: the action lines, one each; "" when there is nothing to say. */
export function checkFootHtml(bc) {
  return linesHtml(checkActionLines(bc));
}

/** What stays visible at the page's foot (Adam 12-01: the rest moved into the pull dropdown, foot-sections.js): the self-check's failures and conflicts (its head line only with one), an In call that cannot be built with,
 *  and a picks or lineup file that could not be read (carried rows [name, text, bad]). "" when there is nothing to act on. No line about the pool's out men: every man is in the pool (Adam 12:57 PM 12-01). Defined below hisPoolLines; a function, so called after the module loads. */
export function warnFootHtml(bc, hisPool, carried = []) {
  // Nothing of the self-check is on the page (Adam 10:33 AM 12-02: "takling up a lot of space in the player list is not it"): its failures and conflicts are the amber count on the pull button and the dropdown's Board checks lines (foot-sections.js, pull-now.js). bc stays a parameter for the callers.
  const trouble = carried.filter((r) => r[2]).map(([k, v]) => ({ cls: "bad", text: `${k}: ${v}` }));
  return linesHtml([...hisPoolLines(hisPool).filter((l) => l.cls !== "note"), ...trouble]);
}

/** The foot's lines for the Out men he put In (slate.his_in_pool, server/slate/out-pool.js): who was brought into the pool, and who could not be and why (G62: said, never a silent hide). Empty with nothing to say. */
export function hisPoolLines(pool) {
  if (!pool || typeof pool !== "object") return [];
  const lines = [];
  if (pool.added?.length)
    lines.push({
      cls: "note",
      kind: "info",
      text: `Out men you put In or typed a number on, brought into the player pool from the board row: ${pool.added.map((m) => m.name).join(", ")}`,
    });
  for (const m of pool.unbuildable ?? [])
    lines.push({
      cls: "bad",
      kind: "info", // not one of the Problems block's kinds; it stays in the folded section, amber
      text: m.typed
        ? `A number you typed on ${m.name ?? `a man (id ${m.dk_id})`} is kept but cannot be shown, because he is not in the player pool: ${m.why}`
        : `${m.name ?? `A man (id ${m.dk_id})`} is In by your call but cannot be built with: ${m.why}`,
    });
  for (const t of pool.problems ?? [])
    lines.push({ cls: "bad", kind: "info", text: `Your In and Out calls were not all read: ${t}` });
  return lines;
}

/** The foot's html for its failure lines; "" when there are none. Its note line (who was brought into the pool) is not on the page. */
export function hisPoolHtml(pool) {
  return linesHtml(hisPoolLines(pool).filter((l) => l.cls !== "note"));
}

// The board row's out men are never a line on the page (Adam 12:57 PM 12-01: "don't fucking drop anyone! just leave the motehrfcukers unprojected"): a slate built from DraftKings' group
// holds every man it lists. On the board-row path (a TwoGun-built or older slate) a man can still be left out, so one count line goes to the dropdown's Board checks (review 12-01, item 1; G62, R17).

/** The dropdown's one count line for the men the read could not add to the pool (slate.out_pool, out-pool.js joinRowMen): { cls: "bad", n, text } naming each, or null with none. Pure. */
export function outPoolCountLine(pool) {
  const men = Array.isArray(pool?.unbuildable) ? pool.unbuildable : [];
  if (!men.length && !pool?.why) return null;
  const whys = [...new Set([pool?.why, ...men.map((m) => m?.why)].filter((w) => typeof w === "string" && w))];
  const who = men.map((m) => `${m?.name ?? "a man"}${m?.team ? ` (${m.team})` : ""}`).join(", ");
  const head = men.length
    ? `${men.length} ${men.length === 1 ? "man" : "men"} could not be added to the pool`
    : "The men TwoGun's board does not show could not be added to the pool";
  return { cls: "bad", kind: "info", n: men.length || 1, text: `${head}: ${whys.join("; ")}${who ? ` — ${who}` : ""}` };
}
