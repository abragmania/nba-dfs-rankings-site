// The server-side resend of every team the board is held for (R4, Adam 11-13). A send's numbers (overrides.json proj / min listed in `auto`) come from the console's scenario maths
// (console-engine.js: scenario Outs, pins, flips, usage-scaled DK/min), so only that maths can refresh them when a pull moves the engine's minutes. The browser did it (console-auto.js
// resendChanged / requeueApplied); between a pull and the next page load the board served stale numbers (11-12: PHI 256.1 and TOR 257.7 minutes, engine 240). This file is the one
// server copy: sendHeld is planApply + writeApply for each held team, the same two calls the page's send makes (console-route.js), used by applyNews (inside every pressed pull and the 5-minute
// check) and by resendHeld (the by-hand cycle, tools/update_cycle.mjs; the cloud runner never resends). Nothing here re-implements the console's sums. Every write here carries his_at (the stamp only his clicks move) unchanged, in scenarios.js writeScenarios and overrides.js writeOverrides.
// Every pass writes data/slates/<slate>/resend.json (what it did, or what blocked it and why) so the board foot can name held numbers that were not refreshed (G62/G64).
import fs from "../../site/shim/fs.js?v=e7dc6eeb05b0";
import path from "../../site/shim/path.js?v=e7dc6eeb05b0";
import { dataDir, warn } from "../../site/shim/log.js?v=e7dc6eeb05b0";
import { throwIfCodeFault } from "../lib/bad-input.js?v=e7dc6eeb05b0"; // a file that cannot be read is warned; a fault in our code is thrown
import { writeFileAtomic } from "../../site/shim/atomic.js?v=e7dc6eeb05b0";
import { buildInputs } from "../../site/shim/app-only.js?v=e7dc6eeb05b0";
import { openTeams } from "./slate-times.js?v=e7dc6eeb05b0";
import { readSlate } from "./store.js?v=e7dc6eeb05b0";
import { readScenarios, writeScenarios, heldTeams } from "./scenarios.js?v=e7dc6eeb05b0";
import { migrateTypedMinutes } from "./min-adjust.js?v=e7dc6eeb05b0";
import { readOverrides } from "./overrides.js?v=e7dc6eeb05b0";
import { planApply, applyRecord, checkKeys, sourceRefusal } from "./console-apply.js?v=e7dc6eeb05b0";
import { writeApply } from "./console-route.js?v=e7dc6eeb05b0";
import { buildModel, recordOf, canonRecord } from "../../console-model.js?v=e7dc6eeb05b0";
import { keyOf } from "../../console-engine.js?v=e7dc6eeb05b0";
import { EMPTY_RECORD } from "../../figures.js?v=e7dc6eeb05b0";
import { withOurProjection } from "../../site/shim/app-only.js?v=e7dc6eeb05b0";
import { basePlayers } from "./base-players.js?v=e7dc6eeb05b0";

/** After the slate's lock, the teams whose game has not tipped (inputs.open, slate-times.js openTeams): the only ones news, resend and reversal may still move (Adam 11-18). null before lock (every team). Pure. */
export const openAfterLock = (inputs) =>
  inputs?.locked === true ? new Set(Array.isArray(inputs?.open) ? inputs.open : []) : null;

/** The slate's teams still to tip at atMs from its slate.json (slate-times.js openTeams), or null when the file cannot be read (the inputs' own answer then stands). */
function openAt(slate, atMs) {
  let sd = null;
  try {
    sd = readSlate(slate);
  } catch (e) {
    throwIfCodeFault(e);
    warn("resend: the slate file could not be read for the tip check at the write", { slate, error: e.message });
  }
  return sd ? new Set(openTeams(slate, sd, atMs)) : null;
}

/** A clock that starts at `nowMs` and runs with real time: the fresh tip check of a pass made at a given moment. */
export const clockFrom = (nowMs) => {
  const t0 = Date.now();
  return () => nowMs + (Date.now() - t0);
};

/**
 * Whether numbers may be sent by themselves at all: only on the newest slate, and after its lock only while a game is still to tip (openAfterLock then limits the teams). The page's own
 * mayAutoSend (console-auto.js) still stops at lock: after it only the server moves a team, by its own tip. Pure.
 */
export const mayResend = (inputs) => inputs?.newest === true && (openAfterLock(inputs)?.size ?? 1) > 0;

export const resendFile = (slate) => path.join(dataDir(), "slates", slate, "resend.json");

/** The marker the board's once-a-minute stamp reads (pull-moves.js): written only when the server changed the projections or the news record (news-apply.js, whatif-arm.js). The one copy. */
export const newsMarkerFile = (slate) => path.join(dataDir(), "slates", slate, "news-applied.json");
export const writeNewsMarker = (slate, rec) =>
  writeFileAtomic(newsMarkerFile(slate), `${JSON.stringify(rec, null, 1)}\n`);

/** The slate's last resend record, or null when none was written. A damaged file is { problem }, never silently null. */
export function readResend(slate) {
  let raw;
  try {
    raw = fs.readFileSync(resendFile(slate), "utf8");
  } catch (e) {
    return e?.code === "ENOENT" ? null : { problem: `resend.json could not be read (${e?.code ?? e?.message})` };
  }
  try {
    const rec = JSON.parse(raw);
    return rec && typeof rec === "object" && !Array.isArray(rec) ? rec : { problem: "resend.json is not an object" };
  } catch (e) {
    return { problem: `resend.json is not valid JSON (${e.message})` };
  }
}

/** Saves what a pass did. { at, pull, status: "sent" | "blocked", why, teams, sent, usage_state, usage_message, missing: [{ team, name, why }], stored: [{ team, why, kind }] (held teams on the Console's numbers, not the engine's, or with no engine figures), base_note }. A failed write is a warning; it never stops the pull. */
export function writeResend(slate, rec) {
  const was = readResend(slate);
  const same = (k) => JSON.stringify(was[k] ?? null) === JSON.stringify(rec[k] ?? null);
  if (
    was &&
    !was.problem &&
    ["status", "why", "pull", "teams", "usage_state", "usage_message", "base_note"].every(same) &&
    JSON.stringify(was.missing ?? []) === JSON.stringify(rec.missing ?? []) &&
    JSON.stringify(was.stored ?? []) === JSON.stringify(rec.stored ?? [])
  )
    return false; // nothing a reader would see differs: a 5-minute pass does not rewrite the file
  try {
    writeFileAtomic(resendFile(slate), `${JSON.stringify(rec, null, 1)}\n`);
    return true;
  } catch (e) {
    warn("resend: the record could not be saved", { slate, error: e.message });
    return false;
  }
}

/** Why a usage table that is not "ready" blocks a resend, in words. */
export const usageWhy = (usage) =>
  usage?.state === "loading"
    ? "the usage table is still loading"
    : !usage
      ? "no usage table was given"
      : `the usage table is ${usage.state}${usage.message ? ` (${usage.message})` : ""}`;

/** Why a slate whose every game has tipped sends nothing (the text predates Adam 11-18 and is matched by board-check.js). It is never recorded: the last record stands as the final word, and the board check stays quiet about it. */
export const LOCKED_WHY = "the slate is locked";

/**
 * The shared core: every held team's saved work rebased on this Tonight, then planApply + writeApply from it. `model`: buildModel(inputs, file.teams, file.applied?.keys), already changed by the caller's
 * news moves; `extra`: teams the caller moved this pass. `players`: the slate's players as the board has them (our engine's figures on), the base planApply compares with and restores to.
 * After lock only teams whose game has not tipped are sent (openAfterLock); the held teams left as they stood are `tipped`. `his`: the time of his own click on the team in `only`, given by his save alone
 * (console-route.js handleSave): that team is sent though it has tipped, because he may work a started team (Adam 12-17), and the write carries that time. A pull, the news and an automatic save never
 * give it. A started team whose record would have to be rebased first is left as `tipped`, and the page sends it.
 * Returns { teams, tipped, sent, wrote, missing, stored: [{ team, why }] (held teams on the Console's numbers, not the engine's, with kind "choice" or "conflict"), failed }. Nothing is written when `failed` (a scenario key that no longer fits); a failed send puts the team records back and throws.
 */
export function sendHeld({
  slate,
  inputs,
  model,
  file,
  overrides,
  players,
  extra = [],
  usageReady = true,
  writeSend = writeApply,
  atIso,
  clock = () => Date.now(),
  only = null,
  his = null,
}) {
  // only: these teams alone (a send right after his save, resendHeld)
  const unknown = sourceRefusal(inputs);
  if (unknown) return { teams: [], blocked: [], sent: 0, wrote: false, missing: [], stored: [], failed: unknown }; // fails closed: the board is blank, so no held number is re-sent (recorded in resend.json by the caller)
  const held = new Set([
    ...Object.keys(file.applied?.keys ?? {}),
    ...Object.entries(model.ST)
      .filter(([, S]) => Object.values(S.news ?? {}).some((e) => e.state === "applied"))
      .map(([t]) => t),
    ...extra,
  ]);
  // Adam 11-18: after lock a held team whose game has tipped keeps its numbers as they stood. The tip is judged again with a fresh clock here, at the start of the write: from here to writeSend nothing is awaited.
  const open = openAfterLock(inputs),
    openNow = openAt(slate, clock()),
    every = [...held].filter((t) => model.ST[t] && (!only || only.includes(t))).sort();
  const recordNow = (t) => ({ ...EMPTY_RECORD(), ...recordOf(model.ST[t]) });
  const pressed = (t) => Boolean(his && only?.includes(t)) && canonRecord(recordNow(t)) === canonRecord(file.teams[t]);
  const isOpen = (t) => ((!open || open.has(t)) && (!openNow || openNow.has(t))) || pressed(t);
  const all = every.filter(isOpen),
    tipped = every.filter((t) => !isOpen(t));
  // A usage table that is not ready blocks the RESEND of held teams (their scenario maths needs it; the earlier numbers stay): only teams the news moved this pass (`extra`) are still sent, so a news Out lands.
  const teams = usageReady ? all : all.filter((t) => extra.includes(t)),
    blocked = all.filter((t) => !teams.includes(t));
  let next = file,
    wrote = false;
  for (const t of teams) {
    const rec = recordNow(t);
    if (canonRecord(rec) === canonRecord(next.teams[t])) continue;
    next = { ...next, teams: { ...next.teams, [t]: rec } };
    wrote = true;
  }
  const keys = Object.fromEntries(teams.map((t) => [t, keyOf(model.ST[t].outs)]));
  const checked = checkKeys(keys, inputs);
  if (!checked.ok) return { teams, blocked, sent: 0, wrote: false, missing: [], stored: [], failed: checked.message };
  if (wrote) writeScenarios(slate, next); // the team records first, so the plan below reads what it sends; a failure here leaves overrides untouched
  let sent = 0,
    missing = [],
    stored = [];
  try {
    if (teams.length) {
      const sendPlan = planApply(inputs, next, overrides, players, checked.keys, new Set(teams));
      sent = sendPlan.changes.length + sendPlan.min_moves;
      // kind: "disagree" (the Console and the engine or his own call disagree about him), "his" (his own figure stands over a Console pin of his); none for a number not refreshed
      missing = [...sendPlan.missing, ...sendPlan.his_notes.map((n) => ({ ...n, kind: "his" }))].map((m) => ({
        team: m.team,
        name: m.name,
        why: m.why,
        ...(m.kind ? { kind: m.kind } : {}),
      }));
      stored = sendPlan.teams
        .filter((x) => x.stored_why)
        .map((x) => ({ team: x.team, why: x.stored_why, kind: x.stored_kind, ...(x.blank ? { blank: true } : {}) })); // held teams left on the Console's numbers, not the engine's: why, and whether his choice or a conflict (R4, G62)
      if (sent || sendPlan.flag_moves || sendPlan.dropped) {
        // dropped: Apply records on men whose typed number is gone (console-apply.js dropGone); flag_moves: numbers left as they are whose his-or-news mark changes (console-apply.js setAuto)
        writeSend(slate, next, overrides, applyRecord(sendPlan, overrides, next.applied, atIso), players, his);
        if (sent) wrote = true; // a marks-only send moved no number
      } else if (sendPlan.holds) {
        writeScenarios(
          slate,
          { ...next, applied: applyRecord(sendPlan, overrides, next.applied, atIso).applied },
          { his },
        );
        wrote = true;
      }
    }
  } catch (e) {
    // The board did not take the numbers: this pass's record goes back too, so the two files agree and the next pull does it again.
    if (wrote) {
      try {
        writeScenarios(slate, file);
      } catch (e2) {
        warn("resend: the team record could not be put back after a failed send", { slate, error: e2.message });
      }
    }
    throw e;
  }
  return { teams, blocked, tipped, sent, wrote, missing, stored, failed: null };
}

/** Records a pass that sent nothing, and why, for every team the board is held for; null when no team is held (nothing stored depends on a send). `missing` and `stored`: what the teams this pass
 *  still sent (a news Out landing while the usage table is not ready) left unrefreshed or on the Console's numbers, kept beside the block (G62). */
export function recordBlocked(slate, why, { nowMs, usage = null, pull = null, missing = [], stored = [] } = {}) {
  if (why === LOCKED_WHY) return null;
  let file;
  try {
    file = readScenarios(slate);
  } catch (e) {
    throwIfCodeFault(e);
    warn("resend: the scenarios file could not be read for the record", { slate, error: e.message });
    return null;
  }
  const teams = [...heldTeams(file)].sort();
  if (!teams.length) return null;
  const rec = {
    at: new Date(nowMs ?? Date.now()).toISOString(),
    pull,
    status: "blocked",
    why,
    teams,
    sent: 0,
    usage_state: usage?.state ?? null,
    usage_message: usage?.message ?? null,
    missing,
    stored,
    base_note: null,
  };
  writeResend(slate, rec);
  return rec;
}

/**
 * The resend for a pull path with no lineup news of its own (update_cycle.mjs, through the app's POST /api/slate/<slate>/resend when the app is up): every held team sent again from his saved work
 * on the new Tonight. SYNCHRONOUS from its read to its write (the caller awaits the usage table first), so nothing can interleave with a save. Returns
 * { status: "ok" | "skipped" | "blocked", note, sent, teams }. `usage`: seasonUsageTable's answer, which must be "ready" (any other state is a block: the scenario maths needs it, and the earlier numbers stay);
 * `ourPlayers`: the engine's door (default minutes/board.js withOurProjection).
 */
export function resendHeld(
  slate,
  {
    usage,
    nowMs = Date.now(),
    ourPlayers = withOurProjection,
    writeSend = writeApply,
    only = null,
    prepared = null,
    his = null,
  } = {},
) {
  // his (with only): the time of his own click on that team, whose game has started (sendHeld); it goes after the slate's last tip too, still only on the newest slate
  // prepared: { inputs, base } built by the caller beforehand (console-route.js sendSaved yields between them)
  // only (R19, 12-02: his typed minutes always win): the team he just saved, sent at once by the server so a reload never outruns the page's own send; it writes no pass record (resend.json is the pull's)
  const slateData = readSlate(slate);
  if (!slateData) return { status: "skipped", note: `${slate} has no slate file`, sent: 0, teams: [] };
  let file = readScenarios(slate);
  if (!only && !heldTeams(file).size)
    return { status: "skipped", note: "no team is held, so nothing is stored to refresh", sent: 0, teams: [] };
  if (usage?.state !== "ready") {
    const why = usageWhy(usage);
    if (!only) recordBlocked(slate, why, { nowMs, usage });
    return {
      status: "blocked",
      note: `${why}; held numbers are not refreshed until the next pull`,
      sent: 0,
      teams: only ?? [...heldTeams(file)].sort(),
    };
  }
  const inputs = prepared?.inputs ?? buildInputs(slate, slateData, { usage, nowMs });
  if (!mayResend(inputs) && !(only && his && inputs.newest === true)) {
    const why = inputs.locked === true ? LOCKED_WHY : "this is not the newest slate";
    if (!only) recordBlocked(slate, why, { nowMs, usage, pull: inputs.basis?.pull ?? null });
    return {
      status: "blocked",
      note: `${why}, so nothing is re-sent by itself`,
      sent: 0,
      teams: only ?? [...heldTeams(file)].sort(),
    };
  }
  if (migrateTypedMinutes(slate, inputs, nowMs)?.wrote) file = readScenarios(slate); // the slate's one turn of his typed minutes into adjustments, when no page has read it first (min-adjust.js)
  const overrides = readOverrides(slate);
  const { players, note } = prepared?.base ?? basePlayers(slate, slateData, nowMs, ourPlayers);
  const model = buildModel(inputs, file.teams, file.applied?.keys);
  const r = sendHeld({
    slate,
    inputs,
    model,
    file,
    overrides,
    players,
    writeSend,
    atIso: new Date(nowMs).toISOString(),
    clock: clockFrom(nowMs),
    extra: only ?? [],
    only,
    his: only ? his : null,
  });
  // `only` (code review 12-02): what this send could not refresh (r.missing) or left on the Console's numbers (r.stored) is not recorded here: the page's own send that follows says it, and an
  // earlier pass's blocked record left standing clears at the next pass, which writes its own
  if (only) {
    if (r.failed) return { status: "blocked", note: r.failed, sent: 0, teams: r.teams };
    if (r.tipped?.length)
      return {
        status: "blocked",
        note: `${r.tipped.join(", ")} ha${r.tipped.length === 1 ? "s" : "ve"} tipped, so ${r.tipped.length === 1 ? "its" : "their"} numbers stand as at the tip`,
        sent: 0,
        teams: r.teams,
      };
    if (!r.teams.length)
      return {
        status: "skipped",
        note: `${only.join(", ")}: no scenario of the Console's to send (not on this slate's Console)`,
        sent: 0,
        teams: [],
      };
    return {
      status: "ok",
      note: `${r.teams.join(", ")} sent after his save, ${r.sent} number${r.sent === 1 ? "" : "s"} moved`,
      sent: r.sent,
      teams: r.teams,
    };
  }
  if (r.failed) {
    recordBlocked(slate, r.failed, { nowMs, usage, pull: inputs.basis?.pull ?? null });
    return { status: "blocked", note: r.failed, sent: 0, teams: r.teams };
  }
  writeResend(slate, {
    at: new Date(nowMs).toISOString(),
    pull: inputs.basis?.pull ?? null,
    status: "sent",
    why: null,
    teams: r.teams,
    tipped: r.tipped,
    sent: r.sent,
    usage_state: usage.state,
    usage_message: usage.message ?? null,
    missing: r.missing,
    stored: r.stored,
    base_note: note,
  });
  return {
    status: "ok",
    note: `${r.teams.length} held team${r.teams.length === 1 ? "" : "s"} re-sent, ${r.sent} number${r.sent === 1 ? "" : "s"} moved${r.missing.some((m) => !m.kind) ? `, ${r.missing.filter((m) => !m.kind).length} could not be refreshed` : ""}${r.tipped.length ? `; ${r.tipped.join(", ")} left as at their tip` : ""}`,
    sent: r.sent,
    teams: r.teams,
  };
}
