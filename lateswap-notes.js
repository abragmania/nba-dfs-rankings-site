// The optimizer panel's late swap words and notes, moved out of lateswap-panel.js (a file over 600 lines is split at a seam): the mode's
// message with its name links, the lineup block's header line and the notes under Late optimize (the lineups it made, what it set aside,
// the on-screen lines after Save and after the DK file). Pure strings; the panel's state is passed in, nothing is read here.
import { esc, isoToEastern } from "./board-util.js?v=1f5e423dc47b";
import { nameLinks, skippedList, skippedWords } from "./card-row.js?v=1f5e423dc47b";
import { OUT_WHY } from "./figures.js?v=1f5e423dc47b";
import { sectionHtml, runHtml } from "./late-optimize-view.js?v=1f5e423dc47b";
import { stateHtml } from "./build-stamps.js?v=1f5e423dc47b";

export const etOf = (ms) => (Number.isFinite(ms) ? isoToEastern(new Date(ms).toISOString()) : null) ?? "time unknown";
export const names = (ids, byId) => ids.map((id) => byId.get(id)?.name ?? id).join(", ");
/** A note's entries as men: a dk_id on the slate becomes the man; anything else (an older note that kept his name, a man off
 *  the slate) stays plain text. */
const menOf = (list, byId) => list.map((x) => byId.get(x) ?? { dk_id: null, name: x });

/** The mode's message: its names (ls.msgMen, the dk_ids it speaks of) are card links; a message with no list stays plain. */
export function lsMsgHtml(ls, byId) {
  const joined = names(ls.msgMen ?? [], byId),
    at = joined ? ls.msg.indexOf(joined) : -1;
  if (at < 0) return esc(ls.msg);
  return esc(ls.msg.slice(0, at)) + nameLinks(menOf(ls.msgMen, byId)) + esc(ls.msg.slice(at + joined.length));
}

/** The mode's lineup block: the Late Optimize section (late-optimize-view.js sectionHtml). The saved build locks are not shown or applied (fix 1). */
export function lsLineupHtml(P, c, v, { dash, capLine }) {
  const asOf = `<span title="The time Late Optimize reads as now${P.ls.injected ? " (a test clock set on the server)" : ""}">as of ${esc(etOf(v.nowMs))}${P.ls.injected ? " (test clock)" : ""}</span>`;
  const phone = onPhone();
  const lead = phone && P.ls.msg ? `<div class="actnote">${lsMsgHtml(P.ls, c.byId)}</div>` : ""; // on the phone the message is over the slots, not a screen under them
  return sectionHtml(P, c, v, { dash, capLine, asOf, phone, lead });
}
const onPhone = () => typeof document !== "undefined" && document.body?.classList?.contains("phone") === true;

/** Under Late optimize: how many lineups it made with a button to the Lineups tab, then the message, the last run's notes and what it set aside. */
export function lsNotesHtml(P, c, v, dash) {
  const out = [];
  const res = P.ls.res?.mode === P.mode ? P.ls.res : null; // a build's notes show under the mode it built
  // Save and the DK file say on the page what they did (walkthrough 12-14, fixes 4 and 5): amber lines, kept until the next change.
  for (const line of [P.ls.saveNote, P.ls.csvNote])
    if (line) out.push(`<div class="actnote lodone" role="status">${esc(line)}</div>`);
  const run = (P.builds ?? []).find((b) => b.mode === "Late"),
    own = run && P.ls.res?.runId === run.id ? run : null,
    below = [P.ls.msg, ...(res?.failed ? [] : [res?.error, res?.note])].filter(Boolean).join(" "), // the lines drawn under the list
    said = { why: run?.failed?.why == null || !below.includes(run.failed.why) }; // a reason is never said twice
  const state = own ? stateHtml(own, P, c, "lost", said) : "";
  // The lineups it made are on the Lineups tab only (Adam 3:55 PM 12-25): here, their count and the button that opens the tab.
  const made = res?.lineups.length ?? 0;
  if (made)
    out.push(
      `<div class="act lomade"><button class="ol opentab" data-op="opentab">${made} lineup${made === 1 ? "" : "s"} made: open Lineups</button>${state}</div>`,
    );
  if (run && !own) out.push(runHtml(run, c.byId, etOf(run.late?.at), v.busy, stateHtml(run, P, c, "lost", said)));
  if (P.ls.msg && !onPhone()) out.push(`<div class="actnote">${lsMsgHtml(P.ls, c.byId)}</div>`); // the phone draws it over the slots (lsLineupHtml)
  // the Started men with their spots and the Lock men without: a Lock drawn in another slot is the same run
  const marks = (pinned, locks) => JSON.stringify([Object.entries(pinned ?? {}).sort(), [...(locks ?? [])].sort()]);
  if (res?.lineups.length && marks(res.pinned, res.late?.lock) !== marks(v.pinned, v.lateLocks))
    out.push(`<div class="actnote">Made before your last lock or started-game change; Late optimize again.</div>`);
  if (res?.error && !res.failed) out.push(`<div class="actnote err">${esc(res.error)}</div>`); // an old run's line says it
  if (res?.droppedLocks?.length)
    out.push(
      `<div class="actnote">Locked but started, so left out: ${nameLinks(menOf(res.droppedLocks, c.byId))}</div>`,
    );
  if (res?.unexcluded?.length)
    out.push(
      `<div class="actnote">In your lineup, so not excluded this run: ${nameLinks(menOf(res.unexcluded, c.byId))}</div>`,
    );
  if (res?.limitsDropped?.length)
    out.push(
      `<div class="actnote">Min % / Max % set aside this run (locked in, or in a started game): ${esc(res.limitsDropped.join(", "))}</div>`,
    );
  if (res?.noLate?.applied?.length)
    out.push(
      `<div class="actnote">Late swap NO, left out of the open slots: ${esc(res.noLate.applied.join(", "))}</div>`,
    );
  if (res?.noLate?.ignored?.length)
    out.push(`<div class="actnote">Late swap NO ignored: ${esc(res.noLate.ignored.join("; "))}</div>`);
  if (res?.note && !res.failed)
    out.push(`<div class="actnote wrap${res.partial?.reason === "failed" ? " err" : ""}">${esc(res.note)}</div>`);
  // men who are simply Out are no news (Adam 4:23 PM 12-17)
  if (res?.skipped?.some((s) => s?.why !== OUT_WHY)) {
    out.push(
      `<div class="actnote"><button class="sk" data-op="skipped">${esc(skippedWords(res.skipped))} ${P.showSkipped ? "▾" : "▸"}</button></div>`,
    );
    if (P.showSkipped) out.push(skippedList(res.skipped));
  }
  return out.join("");
}
