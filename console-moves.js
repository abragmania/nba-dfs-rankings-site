// The console's moves on his work: history and ripple, saving, pins, roles, who is out, hand-outs. Each takes the console's shared state `c`.
import { keyOf, adjText } from "./console-engine.js?v=c70078625166";
import {
  calc,
  canonRecord,
  chipName,
  dropCopies,
  moveTo,
  noteOuts,
  pinsOf,
  recordOf,
  recordSig,
  rolesText,
  sgn,
  textSig,
} from "./console-model.js?v=c70078625166";
import { createUnsaved, inGroups } from "./leave-saves.js?v=c70078625166";
import { REPLAY_ROUNDS } from "./console-replay.js?v=c70078625166";
import { FN, fmtv } from "./console-cmd.js?v=c70078625166";
import { COLS } from "./console-render.js?v=c70078625166";
import { PIN_MAX } from "./override-limits.js?v=c70078625166";
import { EMPTY_RECORD } from "./figures.js?v=c70078625166";
import { alignNews, endNewsOuts, marksOf } from "./console-marks.js?v=c70078625166";
import { addMove, dropMove } from "./depth-cols.js?v=c70078625166";
import { layCharts } from "./depth-lay.js?v=c70078625166";
import { sendAsk, sendTeams } from "./console-auto.js?v=c70078625166";
import { teamStarted } from "./console-tipped.js?v=c70078625166";
import { toggleOut, setRole, clearStanding } from "./console-edits.js?v=c70078625166";
export {
  setNews,
  undoNews,
  toggleOut,
  setRole,
  clearStanding,
  swapStarter,
  histMark,
  foldHistory,
  setScenario,
  cycleScenario,
  firstPlaying,
  jumpTeam,
  stepTeam,
  resetScenario,
  setView,
  saveScenario,
  removeScenario,
  setShare,
  clearShare,
  saveCombo,
  clearCombo,
  comboUsageGains,
} from "./console-edits.js?v=c70078625166";

const THR = { m: 0.05, u: 0.05, d: 0.004, p: 0.05 };
const EMPTY_RECORD_TEXT = JSON.stringify(EMPTY_RECORD());

/** A history snapshot: his work without the lineup-news record, which no undo or redo ever changes (it would let news apply twice). */
export const snap = (c) =>
  JSON.stringify({
    ST: Object.fromEntries(Object.entries(c.model.ST).map(([code, S]) => [code, { ...S, news: undefined }])),
    cur: c.G.cur,
  });
/** One team's work as the send compares it: who is out and every pin. */
const teamState = (S) =>
  JSON.stringify([
    keyOf(S.outs),
    S.pins,
    S.depth_moves ?? null,
    rolesText(S.role_marks, S.role_picks),
    S.stamps ?? null,
  ]); // a depth-chart move, a role mark or its pick of whom he replaces is a change to send like any other
/**
 * The teams his own hand changed on the slate on show: { save: teams whose change has not landed yet, send: team -> how many changes of his since a send last carried it }. A team that only moved with a
 * read of the inputs (news after its tip, say) is in neither: it is saved as `auto`, and once its game has started it is neither saved with his (saveDirty) nor sent (console-auto.js sendTeams), so its
 * numbers stand as at the tip.
 */
export function handsOn(c) {
  if (c.hands?.slate !== c.slate) c.hands = { slate: c.slate, save: new Set(), send: new Map() };
  return c.hands;
}
/** His hand on team `t`; the lineup news's own call (c.autoMove) is not his. */
export function handOn(c, t) {
  if (c.autoMove === true) return;
  const { save, send } = handsOn(c);
  save.add(t);
  send.set(t, (send.get(t) ?? 0) + 1);
}
/** Each team's record as a save writes it: more than teamState, which the send compares (his shares, combination tables and saved scenarios are in it too). */
const records = (c) =>
  Object.fromEntries(Object.entries(c.model.ST).map(([code, S]) => [code, JSON.stringify(recordOf(S))]));

/** The teams a step changed join c.touched: only those (and teams the board already holds an Apply for) are sent (console-auto.js). recs: records(c) before the step. */
function touch(c, before, recs, { track = false } = {}) {
  c.touched ??= new Set();
  c.pending ??= new Set();
  for (const [code, S] of Object.entries(c.model.ST)) {
    if (before[code] !== teamState(S) || recs[code] !== JSON.stringify(recordOf(S))) handOn(c, code); // before the copies go: that is no hand of his
    dropCopies(S); // a scenario left holding the same marks as the one on show is not kept
    if (before[code] !== teamState(S)) {
      c.touched.add(code);
      c.pending.add(code);
    }
    if (track && c.model.TEAMS[code] && before[code] !== undefined) {
      const wasKey = JSON.parse(before[code])[0];
      noteOuts(c.model.TEAMS[code], S, wasKey); // who he put Out or back in, kept as its own record
      if (!c.inNewsUndo)
        endNewsOuts(S, wasKey, { reverted: (key) => (c.G.revertedAt ??= new Map()).set(key, c.G.hist[c.G.hi]) }); // his own hand took a man off Out: the news's Out on him is over, unless Ctrl+Z returns to the step before this one
    }
    if (S.tonight !== undefined && keyOf(S.outs) !== S.tonight) S.sticky = true; // off Tonight once: where he is stays saved (console-model.js recordOf)
  }
}
const states = (c) => Object.fromEntries(Object.entries(c.model.ST).map(([code, S]) => [code, teamState(S)]));
/** The send after a step, unless the caller holds it (the player card sends with its own check, console-card.js). */
const kick = (c) => {
  if (c.holdSend) return;
  c.cardStart = null;
  for (const s of c.cardOwned ?? []) s.carried = true;
  c.auto?.kick(c.autoMove === true);
}; // anything sent from here on carries the card's moves, so they can no longer be taken back as unsent

export function pushHist(c, text) {
  const G = c.G;
  G.hist = G.hist.slice(0, G.hi + 1);
  G.hist.push({ label: text, s: snap(c) });
  if (G.hist.length > 80) G.hist.shift();
  G.hi = G.hist.length - 1;
}

/** The figures of the teams `codes`, for the ripple: the page draws one team, and working all of a full slate's held every change up. */
function vals(c, codes) {
  const o = {};
  for (const code of new Set(codes)) {
    const T = c.model.TEAMS[code];
    if (!T) continue;
    for (const r of calc(T, c.model.ST[code], c.model.ST[code].outs).rows) {
      const b = `${code}|${r.id}|`;
      o[`${b}m`] = r.min;
      o[`${b}u`] = r.usg;
      o[`${b}d`] = r.out ? null : r.rate;
      o[`${b}p`] = r.proj;
    }
  }
  return o;
}

/** Every cell that moved flashes, green up and red down, and carries its delta for a moment. */
function ripple(c, before) {
  for (const inp of c.el.querySelectorAll("input.ed[data-team]")) {
    const k = inp.dataset.k,
      o = before[`${inp.dataset.team}|${inp.dataset.i}|${k}`],
      n = parseFloat(inp.dataset.v);
    if (o === undefined || o === null || Number.isNaN(n)) continue;
    const d = n - o;
    if (Math.abs(d) <= THR[k]) continue;
    inp.classList.add(d > 0 ? "rip" : "ripdn");
    const dt = inp.nextElementSibling;
    if (dt) {
      dt.textContent = k === "d" ? `${d > 0 ? "+" : ""}${d.toFixed(2)}` : sgn(d);
      dt.className = `dt ${d > 0 ? "up" : "dn"}`;
    }
  }
}

/** How long a save or a send waits while GitHub's data is being brought down (the server answers 409 SYNC_RUNNING) before it is tried again. */
export const SYNC_WAIT_MS = 4000;

/** The `seen` a save (one team) or a send (`teams`) carries: each team's record as this page last read or wrote it (c.serverSeen, console-model.js recordSig), so the server refuses work made on
 *  an older copy whatever wrote since (11-13 audit, state 1). {} for a team this page has not read. Pure. */
export function seenOf(c, teams, one = false) {
  const sigs = Object.fromEntries(
    teams.filter((t) => typeof c.serverSeen?.[t] === "string").map((t) => [t, textSig(c.serverSeen[t])]),
  );
  if (one) return Object.hasOwn(sigs, teams[0]) ? { seen: sigs[teams[0]] } : {};
  return Object.keys(sigs).length ? { seen: sigs } : {};
}

// ---------- what goes when the page is closed or reloaded with Console saves not yet answered (leave-saves.js, as the board's own lines) ----------
const leaveKey = (x) => `${x.kind}|${x.slate}|${x.team}`;
const minutesUrl = (slate, team) => `/api/minutes/${encodeURIComponent(slate)}/team/${encodeURIComponent(team)}`;

/**
 * The requests a closing page sends for its Console saves not yet answered: per slate and team, the last depth-chart list, the last role marks and the last record, once each. ok: { key: the sig of
 * the team's record, or the stamp of its role marks, as this page's last answered save of it left them }. A record names in `leaving.seen` every record the server may hold if nothing but this
 * page wrote since (the one it last saw, and each of these saves, as any of them may have landed), so the server writes it over those and never over another page's (console-route.js handleSave).
 * Role marks name each of these lists in `leaving` the same way, and the chart in `was`, after the list this page last read (minutes/route.js; none on a team it never read). The chart and the marks go first: the server's send after a team's save reads them. Pure.
 */
export function leavingConsole(changes, ok = {}) {
  const first = [],
    then = [];
  for (const group of inGroups(changes, leaveKey)) {
    const last = group.at(-1),
      { kind, slate, team } = last,
      had = ok[leaveKey(last)];
    if (kind === "depth") {
      const read = group[0].base, // his first unanswered change was made on it
        was = Array.isArray(read) ? { was: [read, ...group.slice(0, -1).map((x) => x.moves)].slice(0, 50) } : {}; // 50: the most the route takes
      first.push({
        url: minutesUrl(slate, team),
        body: { action: "depth", moves: last.moves, leaving: true, ...was },
      });
    } else if (kind === "role")
      first.push({
        url: minutesUrl(slate, team),
        body: { action: "role", marks: last.marks, base: had ?? group[0].base, leaving: group.map((x) => x.marks) },
      });
    else {
      const seen = [
          ...new Set(
            [had, ...group.map((x) => x.seen), ...group.map((x) => recordSig(JSON.parse(x.text)))].filter(
              (s) => typeof s === "string",
            ),
          ),
        ],
        known = had !== undefined || group.some((x) => typeof x.seen === "string"); // a team this page never read is told by its his_at, as its ordinary save is
      then.push({
        url: `/api/slate/${encodeURIComponent(slate)}/scenarios`,
        body: {
          team,
          record: JSON.parse(last.text),
          leaving: { seen, ...(known ? {} : { base: group[0].base }) },
          ...(group.every((x) => x.auto) ? { auto: true } : {}),
        },
      });
    }
  }
  return [...first, ...then];
}

/**
 * One Console save put on the page's leave line. Returns answered(ok): the save and every earlier one of its kind, team and slate leave the line (a later save of the same whole list or record
 * carries all of them); `ok` (the sig or stamp the server now holds from it) is kept for the requests. A save that failed is not answered: it is his work still unsaved, and goes as the page closes.
 */
function onLeaveLine(c, change) {
  c.leaveOk ??= {};
  const line = (c.leaveLine ??= createUnsaved({
      api: (url, opts) => c.api(url, opts),
      what: "the Console's work",
      order: 4.5, // after the working lineup, before the spots and builds: a team's record is a few KB
      requests: (changes) => leavingConsole(changes, c.leaveOk),
    })),
    held = ((c.leaveHeld ??= {})[leaveKey(change)] ??= []),
    entry = line.add(change);
  held.push(entry);
  return (ok) => {
    const at = held.indexOf(entry);
    if (at < 0) return;
    if (ok !== undefined) c.leaveOk[leaveKey(change)] = ok;
    for (const done of held.splice(0, at + 1)) done();
  };
}

/**
 * Saves every team whose work changed, one write at a time and in order. A failed save stays on show until a later one works, and refuses Apply's preview.
 * `auto`: no click of his started this save (a load, a pull, the lineup bar's news; c.autoMove marks those), so the server carries his_at and only a click moves it. Team by team, only one his own hand
 * changed (handsOn) goes as his; any other goes as `auto`, before his, so the last save asks for them all, and in a save of his a started one is left as it stands.
 * Each save names the team's his_at as this page last saw it (`base`) and its record as last seen (`seen`): the server refuses with CHANGED_ELSEWHERE when the disk's differs, and the page takes the other work (c.onConflict) instead of writing over it.
 * A SYNC_RUNNING refusal (GitHub's data is coming down) is tried again after SYNC_WAIT_MS, the change kept.
 */
/** A save of the team landed: its replay rounds start again; the foot line of a replay stays for the save that replay made, and goes with his next one. */
function savedAfterReplay(c, code) {
  if (c.replays) delete c.replays[code];
  if (c.replaying?.delete(code)) return;
  if (c.replayNotes?.[code]) {
    delete c.replayNotes[code];
    c.drawBar();
  }
}

export function saveDirty(c, auto = c.autoMove === true) {
  const name = c.slate,
    hands = handsOn(c),
    dirty = [];
  for (const [code, text] of Object.entries(records(c))) {
    const his = hands.save.delete(code); // put back when the save fails
    if (text === (c.lastSaved[code] ?? EMPTY_RECORD_TEXT)) continue;
    if (!his && !auto && !c.saveErrs?.[code] && teamStarted(c.inputs, code)) continue; // a started team that only moved with the news: its record stands too, until his own hand on it
    dirty.push({ code, text, his });
  }
  for (const { code, text, his } of dirty.sort((a, b) => a.his - b.his)) {
    c.lastSaved[code] = text;
    c.saveGen = (c.saveGen ?? 0) + 1; // a save of his own is under way: a read of the server's records during it is not comparable (console.js refresh)
    const gen = c.saveGen;
    const answered = onLeaveLine(c, {
      kind: "team",
      slate: name,
      team: code,
      text,
      auto: !his,
      seen: typeof c.serverSeen?.[code] === "string" ? textSig(c.serverSeen[code]) : null,
      base: c.serverHisAt?.[code] ?? null,
    });
    const from = his || auto ? [...(c.sendFrom ?? [])].sort() : []; // where his changes in it were made, for the Log (the app's server sends the save to the board itself: change-log-hook.js)
    c.saveQueue = c.saveQueue.then(async () => {
      try {
        // the last save queued asks what the page's preview would ask, so its answer can stand for that preview (console-auto.js sentWithSave)
        const inputs = c.inputs,
          ask =
            his && !auto && gen === c.saveGen && name === c.slate && inputs?.basis ? sendAsk(c, sendTeams(c)) : null;
        const out = await c.api(`/api/slate/${encodeURIComponent(name)}/scenarios`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            team: code,
            record: JSON.parse(text),
            base: c.serverHisAt?.[code] ?? null,
            ...seenOf(c, [code], true),
            ...(his ? {} : { auto: true }),
            ...(from.length ? { from } : {}),
            ...(c.lastSaved[code] !== text ? { more: true } : {}),
            ...(ask ? { ask } : {}),
          }),
        }); // more: a newer save of the team is queued behind this one, so the server sends that one, not this (console-route.js handleSave)
        (c.serverSeen ??= {})[code] = canonRecord(JSON.parse(text)); // what the server holds for the team is now what this page wrote
        answered(recordSig(JSON.parse(text)));
        if (out && name === c.slate) {
          (c.serverHisAt ??= {})[code] = out.his_at ?? null;
          if (out.file_his_at !== undefined) c.serverFileHisAt = out.file_his_at;
        }
        if (Array.isArray(out?.players) && name === c.slate) {
          if (out.applied !== undefined) c.applied = out.applied;
          if (ask && out.preview && c.planOver !== gen)
            c.savedPlan = { gen, inputs, ask: JSON.stringify(ask), plan: out.preview };
          c.onPlayers?.(out.players);
        } // the server sent his save before answering (console-route.js sendSaved): the board shows it now (Adam 12-02)
        if (c.saveErrs[code] && name === c.slate) {
          delete c.saveErrs[code];
          c.drawBar();
        }
        if (name === c.slate) savedAfterReplay(c, code);
      } catch (e) {
        if (e.code === "CHANGED_ELSEWHERE") answered(); // another page's newer work stands: a closing page would be refused the same; a replay that lays his moves on it is a save of its own
        if (name !== c.slate) return;
        if (his) handsOn(c).save.add(code); // his change is still to land: the save that carries it is his too
        if (e.code === "CHANGED_ELSEWHERE") {
          // the disk holds work this page has not seen: the next read lays his moves on it and saves again (console.js replayOnto), never a box or a toast
          c.lastSaved[code] = text;
          (c.conflicted ??= new Set()).add(code);
          c.replays ??= {};
          c.replays[code] = (c.replays[code] ?? 0) + 1;
          if (c.replays[code] > REPLAY_ROUNDS) {
            // the record kept changing under him: his change stays on show and goes with his next one, said at the team's foot
            c.replays[code] = 0;
            c.replaying?.delete(code);
            (c.replayNotes ??= {})[code] = [
              `${code}: your last change is not saved yet, because the saved work kept changing under it (the lineup news or another page); it is kept here and goes with your next change.`,
            ];
            c.drawBar();
            return;
          }
          c.onConflict?.(code);
          return;
        }
        if (e.code === "SYNC_RUNNING") {
          // GitHub's data is coming down: one timer, then the save is tried again; a send waits for it (console-auto.js previewAndSend)
          c.lastSaved[code] = "unsaved";
          c.saveWaiting = true;
          clearTimeout(c.saveRetry);
          c.saveRetry = setTimeout(() => {
            c.saveWaiting = false;
            if (name === c.slate) {
              saveDirty(c, auto);
              c.auto?.kick(auto);
            }
          }, SYNC_WAIT_MS);
          c.drawBar();
          return;
        }
        c.saveErrs[code] = `${code} not saved: ${e.message}`;
        c.lastSaved[code] = "unsaved";
        c.drawBar();
        c.toast(`Could not save the console: ${e.message}`, "err");
      }
    });
  }
}

/** The saves of a step of his. One that leaves nothing to save asks the server nothing, so the answer kept from an earlier save says nothing of what has moved since (a number typed on the Player list):
 *  it goes, and the send that follows asks for itself (console-auto.js sentWithSave). */
function saveStep(c) {
  const gen = c.saveGen;
  saveDirty(c);
  if (c.saveGen !== gen) return;
  c.savedPlan = null;
  c.planOver = gen; // and the answer of a save still under way, made before this step, is not kept either (saveDirty)
}

export function mutate(c, text, fn) {
  const before = c.on === false ? null : vals(c, [c.G.cur]), // the figures before, for the Console's ripple; not read while the Console is not on show (nothing there to ripple)
    was = states(c),
    recs = records(c);
  c.G.roleMoves = null; // the five-starter note names only the move that made it
  c.stepAt = stepStamp(c); // one time for every stamp this step writes
  try {
    fn();
    layCharts(c.model); // a depth-chart move is in the minutes now, not when its save has landed
    for (const [code, S] of Object.entries(c.model.ST)) if (was[code] !== undefined) stampFlips(c, S, was[code]);
  } finally {
    c.stepAt = null;
  }
  touch(c, was, recs, { track: true });
  // where the change was made, for the Log's words on the send that carries it (walkthrough 12-24: a card's minutes press was logged as "your Console send"); console-auto.js sendFrom
  (c.sendFrom ??= new Set()).add(c.autoMove === true ? "auto" : (c.moveFrom ?? "console"));
  pushHist(c, text);
  c.G.editing = false;
  c.render();
  if (before) ripple(c, before);
  saveStep(c);
  saveDepth(c); // queued with the saves, so the send below reads the saved chart
  saveRoles(c); // and his role marks, the same way
  kick(c); // the change goes to the board by itself (console-auto.js)
}

/** One more chart or role-mark send of the team put in the save line on this page (c.chartSent, c.rolesSent), or answered or failed (c.chartDone, c.rolesDone). */
const countSend = (c, what, code) => {
  (c[what] ??= {})[code] = (c[what][code] ?? 0) + 1;
};

/**
 * His depth-chart moves (Adam 11-17) for every team whose list changed since this page last saved or read it go to the standing chart (POST /api/minutes/<slate>/team/<TEAM>, action depth), in the save line:
 * a send waits for it (previewAndSend awaits c.saveQueue), and the send's own refresh then reads the engine on the saved chart. The Console's own minutes do not wait: the page works them from the moved chart
 * at once (depth-lay.js layCharts), and the server's figures take over when that refresh lands. A refusal stays on show like a failed save. On the public site the same send is answered in the visitor's own
 * browser and kept there (site-src/my-minutes.js). Each team's sends are counted (countSend), so a read of the server that started before one was answered does not undo it (console.js refresh).
 */
export function saveDepth(c) {
  const name = c.slate;
  c.depthSaved ??= {};
  for (const [code, S] of Object.entries(c.model.ST)) {
    if (!Array.isArray(S.depth_moves)) continue;
    const text = JSON.stringify(S.depth_moves);
    if (text === c.depthSaved[code]) continue;
    const held = c.depthSaved[code], // the list the server holds once the saves before this one have landed
      base = held === undefined || held === "unsaved" ? null : JSON.parse(held);
    c.depthSaved[code] = text;
    countSend(c, "chartSent", code);
    const answered = onLeaveLine(c, { kind: "depth", slate: name, team: code, moves: JSON.parse(text), base });
    c.saveQueue = c.saveQueue.then(async () => {
      try {
        await c.api(minutesUrl(name, code), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "depth", moves: JSON.parse(text) }),
        });
        answered();
        if (name === c.slate) c.chartSaved = (c.chartSaved ?? 0) + 1; // the engine's figures moved: the send reads the inputs again before its preview (console-auto.js chartAhead)
        if (c.saveErrs[`chart ${code}`] && name === c.slate) {
          delete c.saveErrs[`chart ${code}`];
          c.drawBar();
        }
      } catch (e) {
        if (name !== c.slate) return;
        c.depthSaved[code] = "unsaved";
        c.saveErrs[`chart ${code}`] = `${code}'s depth chart not saved: ${e.message}`;
        c.drawBar();
        c.toast(`Could not save ${code}'s depth chart: ${e.message}`, "err");
      } finally {
        countSend(c, "chartDone", code);
      }
    });
  }
}

/**
 * His standing role marks (Adam 10:25 AM 11-18) for every team whose list changed since this page last saved or read it go to the standing chart (POST /api/minutes/<slate>/team/<TEAM>, action role), in
 * the save line as saveDepth's are: [{ key, role }] for tonight's men (the route keeps a mark on a man not on tonight's board). A refusal stays on show like a failed save. On the public site
 * the same send is answered in the visitor's own browser and kept there (site-src/my-minutes.js).
 */
export function saveRoles(c) {
  const name = c.slate;
  c.rolesSaved ??= {};
  for (const [code, S] of Object.entries(c.model.ST)) {
    if (!S.role_marks) continue;
    const text = rolesText(S.role_marks, S.role_picks),
      T = c.model.TEAMS[code];
    if (c.rolesSaved[code] === undefined) {
      c.rolesSaved[code] = rolesText(T?.tier?.role_marks, T?.tier?.role_picks);
      if (text === c.rolesSaved[code]) continue;
    } // first sight: the inputs' list is what the server holds
    if (text === c.rolesSaved[code]) continue;
    c.rolesSaved[code] = text;
    countSend(c, "rolesSent", code);
    const keyOf2 = (id) =>
        T?.tier?.men?.[id]?.key ?? (/^(?=.*[a-z])[a-z0-9-]{1,80}$/.test(String(id)) ? String(id) : null),
      pick = (id, key) => {
        const k = S.role_picks?.[id] != null ? keyOf2(S.role_picks[id]) : null;
        return k && k !== key ? { replaces: k } : {};
      }; // a pick on a man with no engine inputs is his chart key (role-marks.js picksById)
    const marks = Object.entries(S.role_marks)
      .map(([id, role]) => {
        const key = T?.tier?.men?.[id]?.key ?? null;
        return { key, role, ...(role === "starter" && key ? pick(id, key) : {}) };
      })
      .filter((m) => m.key);
    const answered = onLeaveLine(c, {
      kind: "role",
      slate: name,
      team: code,
      marks,
      base: c.rolesBase?.[code] ?? T?.tier?.role_marks_stamp ?? "[]",
    });
    c.saveQueue = c.saveQueue.then(async () => {
      c.rolesBase ??= {};
      const base = c.rolesBase[code] ?? T?.tier?.role_marks_stamp ?? "[]"; // the marks as this page last read or saved them, read at send time (a quick second click follows the first save)
      try {
        const r = await c.api(minutesUrl(name, code), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "role", marks, base }),
        });
        if (typeof r?.stamp === "string") c.rolesBase[code] = r.stamp;
        answered(typeof r?.stamp === "string" ? r.stamp : undefined);
        if (name === c.slate) c.chartSaved = (c.chartSaved ?? 0) + 1; // the engine's figures moved: the send reads the inputs again before its preview (console-auto.js chartAhead)
        if (c.saveErrs[`roles ${code}`] && name === c.slate) {
          delete c.saveErrs[`roles ${code}`];
          c.drawBar();
        }
      } catch (e) {
        if (e.code === "MINUTES_ROLES_MOVED") answered(); // another page's marks stand: a closing page would be refused the same
        if (name !== c.slate) return;
        if (e.code === "MINUTES_ROLES_MOVED") {
          // another page or the other computer saved this team's marks since this page read them: the next refresh takes theirs, said
          c.rolesSaved[code] = "conflict";
          c.toast(
            `${code}'s role marks changed elsewhere (another page or the other computer), so your last mark on it was not written over them.`,
            "notice",
          );
          c.onConflict?.(code);
          return;
        }
        c.rolesSaved[code] = "unsaved";
        c.saveErrs[`roles ${code}`] = `${code}'s role marks not saved: ${e.message}`;
        c.drawBar();
        c.toast(`Could not save ${code}'s role marks: ${e.message}`, "err");
      } finally {
        countSend(c, "rolesDone", code);
      }
    });
  }
}

/** One move on our depth chart (Adam 11-17; depth-cols.js moveAt, stepMove or posMove): his newest move for that man; the minutes run again on the page at once and the list is saved before the send. False when there is no move. */
export function depthMove(c, t, move, text) {
  const S = c.model.ST[t];
  if (!move || !S) return false;
  mutate(c, `${t} ${text}`, () => {
    S.depth_moves = addMove(S.depth_moves ?? c.model.TEAMS[t].tier?.depth?.moves ?? [], move);
  });
  return true;
}
/** His move on a man taken back, one history step like the move itself. instead: the move the man goes back to (depth-cols.js dropMove), or null. False when he carries none. */
export function depthPutBack(c, t, key, text, instead = null) {
  const S = c.model.ST[t],
    moves = S?.depth_moves ?? c.model.TEAMS[t]?.tier?.depth?.moves ?? [];
  if (!S || !moves.some((m) => m.key === key)) return false;
  mutate(c, `${t} ${text}`, () => {
    S.depth_moves = dropMove(moves, key, instead);
  });
  return true;
}

export function restore(c, i) {
  const G = c.G;
  if (i < 0 || i >= G.hist.length) return;
  const o = JSON.parse(G.hist[i].s),
    before = vals(c, [G.cur, o.cur]), // the step may bring back another team's page
    was = states(c),
    recs = records(c),
    leaving = G.hist[G.hi];
  // A reverted news entry remembers the history step it was reverted from, and goes back to applied only when a restore reaches that step again. A step he has since overwritten is gone, so the entry stays reverted.
  const anchors = (G.revertedAt ??= new Map());
  const memo = {
    reverted: (key) => anchors.set(key, leaving),
    mayReturn: (key) => {
      const at = G.hist.indexOf(anchors.get(key));
      return at >= 0 && i === at;
    },
  }; // only the very step, so a redo past it never hands his own later Out to the news
  for (const [code, S] of Object.entries(o.ST)) {
    const T = c.model.TEAMS[code];
    if (!T) continue;
    const next = (c.model.ST[code] = {
      ...S,
      news: c.model.ST[code]?.news ?? {},
      sticky: Boolean(S.sticky || c.model.ST[code]?.sticky),
    }); // the news record is not part of history; once he has been off Tonight, where he is stays saved
    moveTo(T, next, next.outs, next.tonight ?? T.tonightKey); // a step taken before a pull lands on the current Tonight, pins carried
    alignNews(next, memo); // and the news records follow the screen: reverted, or applied again
  }
  layCharts(c.model); // the minutes on the chart moves of the step he is on now
  touch(c, was, recs);
  G.cur = o.cur;
  G.hi = i;
  G.editing = false;
  G.roleMoves = null;
  c.render();
  ripple(c, before);
  saveStep(c);
  saveDepth(c); // Undo and Redo carry his depth-chart moves back to the chart file
  saveRoles(c); // and his role marks
  kick(c);
}
export const undo = (c) => restore(c, c.G.hi - 1);
export const redo = (c) => restore(c, c.G.hi + 1);

export const nameOf = (c, t, id) => chipName(c.model.TEAMS[t], c.model.TEAMS[t].byId[id]);

/** His typed number on a man. False, with nothing changed, when the man is Out in the scenario on show (a typed number on an Out man is never used). */
export function setPin(c, t, id, k, raw) {
  const S = c.model.ST[t];
  if (S.outs.includes(id)) return false;
  const v = Math.max(0, Math.min(PIN_MAX[k], Math.round(raw * 1000) / 1000));
  handOn(c, t); // the same number typed again changes nothing here, but the board may show another
  mutate(c, `${t} ${nameOf(c, t, id)} ${FN[k]} = ${fmtv(k, v)}`, () => {
    pinsOf(S, keyOf(S.outs))[k][id] = v;
  });
  return true;
}

/** The model's own minutes for a man on the scenario on show: his figure with neither his adjustment nor an older typed number on him; null when the model has none. */
export function modelMinutes(c, t, id) {
  const T = c.model.TEAMS[t],
    S = c.model.ST[t],
    key = keyOf(S.outs),
    pins = structuredClone(S.pins[key] ?? {});
  for (const k of ["a", "m"]) if (pins[k]) delete pins[k][id];
  return calc(T, { ...S, pins: { ...S.pins, [key]: pins } }, S.outs).rows.find((r) => r.id === id)?.min ?? null;
}

/** The adjustment a total of minutes makes on the model's figure now, to the thousandth (Adam 6:23 PM 12-23: typing N keeps N − the model, so the screen shows N and then follows the model). Pure. */
export const adjustFor = (total, model) => Math.round((total - model) * 1000) / 1000;

/**
 * His minutes for a man, from any of his minutes controls (the Min cell's - and + and its box, the card's Min box, the Cash ranks stepper; Adam 6:23 PM 12-23): kept as his adjustment, the total less
 * the model's figure now (pins.a), so his minutes move with the model from then on and no teammate's do. A total on the model's figure takes the adjustment off. An older typed number on him goes in
 * the same step: one control. A man the model has no figure for keeps the total as a typed number (pins.m), since an adjustment would have nothing to ride on, and the step says so. False, with
 * nothing changed, when the man is Out in the scenario on show.
 */
export function setMinutes(c, t, id, raw) {
  const S = c.model.ST[t];
  if (S.outs.includes(id)) return false;
  const total = Math.max(0, Math.min(PIN_MAX.m, Math.round(raw * 1000) / 1000)),
    model = modelMinutes(c, t, id);
  handOn(c, t); // as setPin
  if (typeof model !== "number" || !Number.isFinite(model)) {
    mutate(c, `${t} ${nameOf(c, t, id)} minutes = ${fmtv("m", total)} (typed: the model has no figure for him)`, () => {
      const pn = pinsOf(S, keyOf(S.outs));
      delete pn.a[id];
      pn.m[id] = total;
    });
    return true;
  }
  const a = Math.max(-PIN_MAX.m, Math.min(PIN_MAX.m, adjustFor(total, model)));
  mutate(c, `${t} ${nameOf(c, t, id)} minutes ${adjText(a) || "on the model"}`, () => {
    const pn = pinsOf(S, keyOf(S.outs));
    delete pn.m[id];
    if (a === 0) delete pn.a[id];
    else pn.a[id] = a;
  });
  return true;
}
/** A step's stamp time: the page's clock, or a headless caller's c.clock() (ms), and always later than the page's last step, so two steps never share a time and the strictly newer call wins (console-tier.js flipWins). */
function stepStamp(c) {
  const ms = Math.max(typeof c.clock === "function" ? c.clock() : Date.now(), (c.lastStampMs ?? -Infinity) + 1);
  c.lastStampMs = ms;
  return new Date(ms).toISOString();
}
/** The time a stamp written now carries: the step's (mutate), else a fresh one. */
const stampNow = (c) => c.stepAt ?? stepStamp(c);
/** The stamps of one scenario's pins of a kind (m or r), made when first written: { id: stamp }. Stamps are kept per scenario, as the pins are (the money review of 11-20, finding 1). */
const stampsAt = (S, k, key) => {
  S.stamps ??= {};
  S.stamps[k] ??= {};
  return (S.stamps[k][key] ??= {});
};
/**
 * Every role flip on the scenario on show that a step made or changed carries the step's time (console-tier.js callTimes: the newer of a flip and his standing mark wins). On a move to another scenario a flip that
 * came with its pins keeps the stamp it carried (carryPins, moveStamps); only one with no stamp there takes the step's. wasText: the team's teamState before the step.
 */
function stampFlips(c, S, wasText) {
  const [k, pins, , marksText] = JSON.parse(wasText),
    key = keyOf(S.outs),
    before = pins?.[k]?.r ?? {},
    after = S.pins?.[key]?.r ?? {};
  for (const [id, role] of Object.entries(after))
    if (before[id] !== role && (k === key || S.stamps?.r?.[key]?.[id] === undefined))
      stampsAt(S, "r", key)[id] = stampNow(c);
  // a standing mark set or cleared on this page carries the step's time too, so a flip made after it on this page still wins (console-tier.js callTimes; the money review of 11-20, finding 5)
  const byId = (text) => new Map(JSON.parse(text ?? "[]").map(([id, role, pick]) => [id, [role, pick ?? null]])),
    was = byId(marksText),
    now = byId(rolesText(S.role_marks, S.role_picks)); // a pick has its own stamp: it never moves the role call's (the review of 11-21, money)
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const w = was.get(id) ?? [],
      n = now.get(id) ?? [];
    if (w[0] !== n[0]) (S.mark_at ??= {})[id] = stampNow(c);
    if (n[1] !== null && w[1] !== n[1]) (S.pick_at ??= {})[id] = stampNow(c);
  }
}
export function clearPin(c, t, id, k) {
  const S = c.model.ST[t],
    pn = pinsOf(S, keyOf(S.outs));
  const ks = k ? [k] : [...COLS, "a"].filter((x) => pn[x][id] !== undefined);
  if (!ks.some((x) => pn[x][id] !== undefined)) return false;
  mutate(c, `${t} ${nameOf(c, t, id)} pin cleared ${k ? FN[k] : "(all)"}`, () => {
    for (const x of ks) delete pn[x][id];
  });
  return true;
}
/** A role he set on a man comes off: the man goes back to the role the app gives him. False when he had none. */
export function clearFlip(c, t, id) {
  const S = c.model.ST[t],
    r = pinsOf(S, keyOf(S.outs)).r;
  if (!Object.hasOwn(r, id)) return false;
  mutate(c, `${t} ${nameOf(c, t, id)} role mark cleared`, () => {
    delete r[id];
  });
  return true;
}
/** The S toggle (Adam, 11-07): a man not starting is marked S; a man he marked S whom the app would not start loses the mark; any other
 *  starter goes to the bench (the chart puts him first there, depth-chart.js). */
export function toggleStarter(c, t, id) {
  const T = c.model.TEAMS[t],
    S = c.model.ST[t];
  const row = calc(T, S, S.outs).rows.find((r) => r.id === id);
  if (!row) return null;
  if (row.role !== "starter") return setRole(c, t, id, "starter");
  const mark = marksOf(T, S)[id]?.r;
  if (mark?.v === "starter" && mark.live !== "starter") return clearFlip(c, t, id);
  if (S.role_marks?.[id] === "starter") {
    // his standing S mark: it comes off when the app would not start him without it, else he goes to Bench
    const rest = { ...S.role_marks };
    delete rest[id];
    if (calc(T, { ...S, role_marks: rest }, S.outs).rows.find((r) => r.id === id)?.role !== "starter")
      return clearStanding(c, t, id);
  }
  return setRole(c, t, id, "bench");
}
/** An undo chip: drops one of his marks on a man (marksOf's kinds m, d, r, out), and the man goes back to what the app has live. */
export function dropMark(c, t, id, kind) {
  if (kind === "m" || kind === "a") {
    // his minutes, whichever form they are in: the adjustment, or an older file's typed number; the man goes back on the model's figure
    const S = c.model.ST[t],
      pn = pinsOf(S, keyOf(S.outs)),
      ks = ["a", "m"].filter((x) => pn[x][id] !== undefined);
    if (!ks.length) return false;
    mutate(c, `${t} ${nameOf(c, t, id)} minutes back on the model`, () => {
      for (const x of ks) delete pn[x][id];
    });
    return true;
  }
  if (kind === "d") return clearPin(c, t, id, kind);
  if (kind === "r") return clearFlip(c, t, id);
  if (kind === "out") return toggleOut(c, t, id);
  return false;
}
