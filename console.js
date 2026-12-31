// The console: one team's depth chart on a plain light page (console-depth.js draws it). Every number comes from console-engine.js over the
// inputs route; his work saves to the slate's scenarios.json as he goes, and each change goes to the board and the optimizer by itself
// (console-auto.js), so there is no Apply step. This file holds the shared state, drawing, loading and the screen's clicks and keys;
// console-moves.js acts on the state.
import { esc, isoToEastern, tipWhen, byTip } from "./board-util.js?v=3bb7914d49c2";
import {
  buildModel,
  buildTeam,
  canonRecord,
  recordOf,
  refreshTeams,
  rolesText,
  savedBehind,
  typedText,
} from "./console-model.js?v=3bb7914d49c2";
import { depthHtml } from "./console-depth.js?v=3bb7914d49c2";
import { layCharts } from "./depth-lay.js?v=3bb7914d49c2";
import { readWhatifs, loadPicked } from "./console-whatif.js?v=3bb7914d49c2";
import { firstPlaying, jumpTeam, pushHist, saveDirty } from "./console-moves.js?v=3bb7914d49c2";
import { roleMarksFootHtml } from "./console-role-foot.js?v=3bb7914d49c2";
import { cardApi } from "./console-card.js?v=3bb7914d49c2";
import {
  createAutoApply,
  createPullReads,
  keepDropped,
  mayAutoSend,
  requeueApplied,
  requeueDropped,
  requeueNews,
  resendChanged,
  resultSigs,
  sendFootText,
} from "./console-auto.js?v=3bb7914d49c2";
import { landingHtml, teamBarOf, withAllChip } from "./console-all.js?v=3bb7914d49c2";
import { chartChange, wireChartDrag, showInjured } from "./console-chart-ui.js?v=3bb7914d49c2";
import { clearQueued } from "./instant-pins.js?v=3bb7914d49c2";
import { replayTeam, rebaseHistory, replayHistory, BESIDE } from "./console-replay.js?v=3bb7914d49c2";
import { footNotes, splitLines } from "./foot-notes.js?v=3bb7914d49c2";
import { keepInput, readNews, FILTER_KEY, readStore, newsOpt } from "./console-store.js?v=3bb7914d49c2";
import { commitBox, onClick, onKey } from "./console-input.js?v=3bb7914d49c2";
import { WAIT_LINE } from "./wait-fetch.js?v=3bb7914d49c2";
export { stepPin, undoKeyApplies } from "./console-input.js?v=3bb7914d49c2";

/** A console write of his minutes or DK/min on a man: a board number for the same man and kind not yet sent is older and dropped first, and one being
 *  written now lands before this one (instant-pins.js clearQueued), so the console's is the last word (review 11-21 F10, as card-role.js does). */
export function afterBoard(c, id, k, fn) {
  const going = clearQueued(id, k),
    slate = c.slate;
  if (!going) return fn();
  return going
    .then(() => {
      if (c.slate === slate && c.model) return fn();
      c.toast("Your number was not kept: the slate changed before it could be written.", "err");
    })
    .catch((e) => c.toast(`Your number was not kept: ${e.message}`, "err"));
}

/** His depth-chart moves as the server holds them, per team (console-moves.js saveDepth compares against it). */
const depthTexts = (model) =>
  Object.fromEntries(
    Object.entries(model.TEAMS).map(([code, T]) => [code, JSON.stringify(T.tier?.depth?.moves ?? null)]),
  );
const roleStamps = (model) =>
  Object.fromEntries(
    Object.entries(model.TEAMS)
      .filter(([, T]) => T.tier?.role_marks_stamp)
      .map(([code, T]) => [code, T.tier.role_marks_stamp]),
  );
const roleTexts = (model) =>
  Object.fromEntries(
    Object.entries(model.TEAMS)
      .filter(([, T]) => T.tier?.role_marks)
      .map(([code, T]) => [code, rolesText(T.tier.role_marks, T.tier.role_picks)]),
  ); // his standing role marks (and whom a Starter mark replaces) as the chart holds them (Adam 10:25 AM 11-18)

const USAGE_RETRY_MS = 20_000;
const USAGE_RETRIES = 6;
/** After a failed read of the inputs, the next try: the board's own check runs once a minute (slate-refresh.js CHECK_MS), and a failed read has already taken its stamp. */
export const READ_RETRY_MS = 60_000;

const etAt = (ms) => (Number.isFinite(ms) ? isoToEastern(new Date(ms).toISOString()) : null) ?? "an unknown time";
/** The muted line at the page's foot after a failed read of the inputs (G64: never the main view): the chart on show is the last good one, and from when. "" when the last read worked. Pure. */
export function readFootHtml(fail, goodMs) {
  if (!fail) return "";
  return `<p class="cfoot">The depth chart and minutes could not be refreshed at ${esc(etAt(fail.ms))} (${esc(fail.why)}), so they are as read at ${esc(etAt(goodMs))}. The console tries again by itself.</p>`;
}

/** A team's colour for its switcher button and header rule. On the light console a pale colour would vanish, so it is darkened to read. */
/** The card's Console button points at the man (walk-through 12-04, item 7): his row on the team page is scrolled to the middle and lit for 2.5 seconds (console.css .cn-hit). The page draws a moment after the jump, so it looks for the row for up to about a second. */
function pointAtMan(root, id, tries = 0) {
  const row = root?.querySelector?.(`.row[data-row="${CSS.escape(String(id))}"]`);
  if (!row) {
    if (tries < 60) requestAnimationFrame(() => pointAtMan(root, id, tries + 1));
    return;
  }
  row.scrollIntoView({ block: "center" });
  row.classList.add("cn-hit");
  setTimeout(() => row.classList.remove("cn-hit"), 2500);
}

function teamColour(c, team) {
  const colour = c.colourOf(team);
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour);
  if (!m) return colour;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? `color-mix(in srgb, ${colour} 45%, #000)` : colour;
}

/**
 * A chart save's answer names what the save could not do (minutes/route.js savedAnswer, save_notes: the played games' figures not kept first, role marks the save removed): kept by team for the team's
 * foot until its next save answers without them (the review of 11-19, findings 4 and 5; G62, G64). Wraps the console's api; every answer passes through unchanged.
 */
export function noteSaves(c, api) {
  return async (url, opts) => {
    const r = await api(url, opts),
      m = opts?.method === "POST" ? /^\/api\/minutes\/[^/]+\/team\/([A-Z]{2,4})$/.exec(String(url)) : null;
    if (!m) return r;
    const lines = Array.isArray(r?.save_notes) ? r.save_notes.filter((x) => typeof x === "string") : [],
      had = Boolean(c.saveNotes[m[1]]);
    if (lines.length) c.saveNotes[m[1]] = lines;
    else delete c.saveNotes[m[1]];
    if ((lines.length || had) && c.on && c.model) c.render();
    return r;
  };
}

/** His typed minutes the app could not turn into adjustments (the console read's typed_kept line, the review of 12-23 finding 4): kept for the Player list's foot (typedKept), the Console's foot (typedKeptFootHtml) and set as a warning in the pull dropdown. */
export function keepTypedKept(c, slate, line) {
  c.typedKept = { slate, line: typeof line === "string" && line ? line : null };
  footNotes.set("Typed minutes", [], c.typedKept.line ? [c.typedKept.line] : []);
}

/** The Console's foot line naming his typed minutes still typed on the slate on show (keepTypedKept's record); "" with none or for another slate. Pure. */
export const typedKeptFootHtml = (kept, slate) =>
  kept?.line && kept.slate === slate ? `<p class="cfoot">${esc(kept.line)}</p>` : "";

/** The team's save notes at its foot (noteSaves). "" when none. Pure. */
export const saveNotesFootHtml = (lines) =>
  lines?.length ? `<div class="cfoot">${lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : "";

/** The team on show's save and replay notes: warnings stay at the foot, the rest is the dropdown's Notes (Adam 12-01), set under "Console saves". Returns { rest, warn }. */
function saveFootNotes(c) {
  const sn = splitLines([...(c.saveNotes?.[c.G.cur] ?? []), ...(c.replayNotes?.[c.G.cur] ?? [])]);
  footNotes.set("Console saves", sn.rest, sn.warn);
  return sn;
}

/** The page on show: one team's, or the All teams news list (the team bar is the console's own, with "All teams" first). */
function pageHtml(c, news) {
  const G = c.G;
  const games = byTip(c.inputs.games); // the team row and the news chips, in the order the games tip
  const team = depthHtml(c.model, G.cur, {
    games,
    colourOf: (t) => teamColour(c, t),
    when: tipWhen(c.slate),
    slate: c.slate,
    sync: c.sync,
    canUndo: G.hi > 0,
    canRedo: G.hi < G.hist.length - 1,
    saveErr: Object.values(c.saveErrs).join(" ") || null,
    news,
    help: G.help,
    chartSel: G.chartSel ?? null,
    showInj: showInjured(c),
    whatifs: c.whatifs?.teams?.[G.cur]?.whatifs ?? [],
    whatifsErr: c.whatifsErr ?? null,
  }); // a started team's controls stay live (Adam 7:08 PM 12-17): he may work its figures after the tip
  const held = sendFootText(c.sync),
    kept = typedKeptFootHtml(c.typedKept, c.slate),
    foot = `${held ? `<p class="cfoot">${esc(held)}</p>` : ""}${kept}${readFootHtml(c.readFail, c.inputsAt)}`; // a send the moving numbers held back, his typed minutes still typed, and a failed refresh: at the page's foot, under either view (G64)
  const sn = saveFootNotes(c);
  const edited = c.inputs.teams?.[G.cur]?.edited_note,
    editedFoot = edited ? `<p class="cfoot">${esc(`${G.cur}: ${edited}`)}</p>` : ""; // a started team he changed: its figures were made again at his edit (minutes/snapshot.js)
  if (G.view !== "all")
    return `${withAllChip(team, false)}${roleMarksFootHtml(c.model.TEAMS[G.cur], c.model.ST[G.cur], G.cur)}${saveNotesFootHtml(sn.warn)}${editedFoot}${foot}`; // his standing role marks, at the foot (G64)
  const words = !news
    ? "No lineup news is wired on this page."
    : news.state === "loading"
      ? "Reading the lineup news..."
      : news.state !== "ok"
        ? `Lineup news not read: ${news.why}`
        : null;
  const body = words
    ? `<section class="ca"><header class="ca-h"><h1>Tonight's lineup news</h1></header><div class="ca-empty">${esc(words)}</div></section>`
    : landingHtml(
        news.V,
        G.newsTeam ?? "",
        games.flatMap((g) => [g.away, g.home]),
        G.teamPages === true,
        G.newsOpen,
      );
  return `${withAllChip(teamBarOf(team), true)}${body}${foot}`;
}

export function render(c) {
  const G = c.G;
  if (c.loadError || !c.model || !G.cur) return;
  if (!c.on) {
    // The Console is not on show: its page is drawn once per load and once when the load's news lands (its "Console" and "News" notes for the pull dropdown come from drawing it) and again when it is opened (show), never
    // on each change, so a typed number on the board never waits on drawing a page nobody sees (Adam 12-23: saves took seconds). Its save notes are set on every change all the same.
    if (c.drawnFor !== c.model) {
      c.drawnFor = c.model;
      c.E("app").innerHTML = pageHtml(c, newsOpt(c));
    } else saveFootNotes(c);
    c.onWork?.();
    return;
  }
  const typing = document.activeElement;
  if (typing && c.el.contains(typing) && typing.matches?.("input.fin") && typedText(typing) !== null) {
    c.redrawLater = true;
    return;
  } // he is part-way through a number: a redraw would end the box (and commit half of it), so it waits until he leaves it
  c.redrawLater = false;
  keepInput(c, () => {
    c.E("app").innerHTML = pageHtml(c, newsOpt(c));
  });
  c.onWork?.();
}

/** Console trouble stays in the console: the board underneath is never written over. */
function showError(c, message) {
  c.loadError = message;
  c.model = null;
  c.E("app").innerHTML =
    `<div class="fatalc">The console could not load, so nothing here can be trusted or saved: ${esc(message)} <button type="button" data-cretry>Try again</button></div>`;
}

function takeInputs(c, out) {
  c.inputs = out.inputs;
  c.applied = out.scenarios.applied;
}

/** The slate's work loaded, shown or not (the player card and the board ask for it): one load at a time per slate, a second ask waiting on the first. */
function ensure(c, name) {
  if (c.model && c.slate === name) return Promise.resolve();
  if (c.loading?.name === name) return c.loading.p;
  const p = load(c, name).finally(() => {
    if (c.loading?.p === p) c.loading = null;
  });
  c.loading = { name, p };
  return p;
}

async function load(c, name) {
  clearTimeout(c.usageTimer);
  clearTimeout(c.retryTimer);
  clearTimeout(c.readTimer);
  if (c.slate !== name) keepDropped(c, c.slate, c.pending); // his changes on the slate left that have not reached its board go when it is opened again (round 2, item 2)
  Object.assign(c, {
    slate: name,
    loadError: null,
    model: null,
    newsRead: null,
    usageTries: 0,
    saveErrs: {},
    saveNotes: {},
    replayNotes: {},
    replays: {},
    sync: { state: "ok", at: null, seq: c.sendSeq ?? 0 },
    touched: new Set(),
    pending: new Set(),
    readFail: null,
    inputsAt: null,
  }); // another slate: nothing changed on it yet; the send count goes on (console-auto.js)
  const loadingHtml = (extra) => `<div class="fatalc dimc">Loading ${esc(name)}...${extra}</div>`,
    gen = (c.loadGen = (c.loadGen ?? 0) + 1);
  c.E("app").innerHTML = loadingHtml("");
  c.chartRead = c.chartSaved; // a load reads the inputs whole: no chart save of this page is ahead of it (console-auto.js chartAhead)
  try {
    // A restarting app is waited for, with one quiet line; the wait ends when the slate changes or a newer load starts
    const wait = {
      current: () => name === c.slate && gen === c.loadGen,
      say: () => {
        if (name === c.slate && !c.model) c.E("app").innerHTML = loadingHtml(` ${esc(WAIT_LINE)}`);
      },
    };
    const out = await c.api(`/api/slate/${encodeURIComponent(name)}/console`, { wait });
    if (name !== c.slate) return;
    takeInputs(c, out);
    c.inputsAt = Date.now();
    keepTypedKept(c, name, out.typed_kept);
    c.model = buildModel(c.inputs, out.scenarios.teams, out.scenarios.applied?.keys);
    c.depthSaved = depthTexts(c.model); // his depth-chart moves as the standing chart holds them
    c.rolesSaved = roleTexts(c.model); // and his role marks
    c.rolesBase = roleStamps(c.model); // the marks as read, sent back as base with each save (the route refuses a save over marks that moved since)
    c.lastSaved = {};
    c.serverSeen = Object.fromEntries(
      Object.keys(c.model.ST).map((code) => [code, canonRecord(out.scenarios.teams[code])]),
    ); // what the server held for each team when this page last looked or wrote
    c.serverHisAt = Object.fromEntries(
      Object.keys(c.model.ST).map((code) => [code, out.scenarios.teams[code]?.his_at ?? null]),
    ); // each team's his_at as read: sent as `base` with every save, so a stale page cannot write over a brought-down record
    c.serverFileHisAt = out.scenarios.his_at ?? null;
    c.conflicted = new Set();
    c.saveWaiting = false;
    for (const code of Object.keys(c.model.ST))
      c.lastSaved[code] = savedBehind(out.scenarios.teams[code], c.model.ST[code])
        ? "unsaved"
        : JSON.stringify(recordOf(c.model.ST[code])); // work rebased on a newer pull, or cleaned of old copies, is written on the next save
    const G = c.G,
      first = Object.keys(c.model.TEAMS)[0] ?? null;
    Object.assign(G, {
      cur: first,
      view: "all",
      editing: false,
      modal: null,
      pick: null,
      roleMoves: null,
      hist: [],
      hi: -1,
      focus: first ? { team: first, id: firstPlaying(c, first), k: "m" } : null,
    });
    if (!first) return showError(c, "This slate has no games.");
    pushHist(c, "Start");
    render(c);
    readNews(c).then(() => {
      if (name !== c.slate) return;
      if (!c.on) c.drawnFor = null; // off show the page is drawn once more, now the news is in, so the dropdown's "News" notes are there (render)
      render(c);
    }); // the strip says "reading..." until the read lands; readNews never rejects
    readWhatifs(c).then(() => {
      if (c.on && name === c.slate) render(c);
    }); // the Load what-if picker (console-whatif.js, Adam 1:37 PM 11-20); never rejects
    const news = requeueNews(c),
      applied = requeueApplied(c),
      dropped = requeueDropped(c);
    if (news || applied || dropped)
      c.auto.kick(!dropped); // (no click of his started it: his_at is carried, unless a send of his a switch dropped goes too) // a news change whose send never landed, or a pull since the last send, reaches the board now
    else c.auto.settleNow(); // old work this page does not send (a locked or older slate, a mark nothing moved) is said in the header, not "up to date"
    watchUsage(c);
  } catch (e) {
    if (name === c.slate && gen === c.loadGen) showError(c, e.message);
  }
}

/**
 * What a read of the server begun now cannot hold of his depth chart and role marks: a send still in the save line, or made later (console-moves.js countSend). { chart(code), roles(code): whether the
 * team has one, work(): [[code, that part of his work]] for the teams that do }.
 */
function sentSince(c) {
  const answered = { chart: { ...c.chartDone }, roles: { ...c.rolesDone } },
    since = (k) => (code) => (c[`${k}Sent`]?.[code] ?? 0) !== (answered[k][code] ?? 0),
    chart = since("chart"),
    roles = since("roles"),
    part = (S, keys) => Object.fromEntries(keys.filter((k) => S[k] !== undefined).map((k) => [k, S[k]]));
  return {
    chart,
    roles,
    work: () =>
      Object.entries(c.model.ST)
        .map(([code, S]) => [
          code,
          {
            ...(chart(code) ? part(S, ["depth_moves"]) : {}),
            ...(roles(code) ? part(S, ["role_marks", "role_picks", "mark_at", "pick_at"]) : {}),
          },
        ])
        .filter(([, work]) => Object.keys(work).length),
  };
}

const readFailMsg = (why) => `The console could not read the new inputs, so the board may be behind: ${why}`;

/**
 * New inputs on the work on show: his marks stay and the numbers move (R12: redrawn in place; his typed minutes are read, never written). Comes on every show, while the usage table is loading, when a
 * send finds a newer pull, and when the board's check sees a new pull, position read or Ours minutes record (pull-moves.js pullStamp, console onPull). A failed read keeps the last good chart, says so
 * at the page's foot (readFootHtml) and tries again after READ_RETRY_MS, one timer at a time.
 */
export async function refresh(c, { players = false } = {}) {
  const name = c.slate;
  try {
    await c.saveQueue; // his own saves have landed, so what the server holds is comparable
    const gen = c.saveGen,
      chartAt = c.chartSaved, // the chart saves this read sees (console-auto.js chartAhead)
      later = sentSince(c); // what he has moved or marked that this read cannot hold
    const out = await c.api(`/api/slate/${encodeURIComponent(name)}/console${players ? "?players=1" : ""}`, {
      resend: true,
    }); // players: the board's rows too, after his own chart move (Adam 12-02); resend: his send may be waiting on this read (wait-fetch.js)
    if (name !== c.slate || !c.model) return;
    c.chartRead = chartAt;
    if (Array.isArray(out.players)) c.onPlayers(out.players); // the board shows his chart move or role mark now, before the send's own preview
    await readNews(c);
    await readWhatifs(c); // never rejects
    if (name !== c.slate || !c.model) return;
    const was = resultSigs(c);
    takeInputs(c, out);
    clearTimeout(c.readTimer);
    if (c.readFail) {
      c.readFail = null;
      c.auto?.readOk(readFailMsg(c.readFailWhy));
    }
    c.inputsAt = Date.now();
    refreshTeams(c.model, c.inputs);
    for (const [code, text] of Object.entries(depthTexts(c.model))) {
      // another page or the other computer saved a team's chart since this page last did: this page takes it
      const S = c.model.ST[code],
        mine = c.depthSaved?.[code];
      if (later.chart(code)) continue; // his newer drag stands; its own save brings the next read (console-auto.js chartAhead)
      if (S && text !== "null" && mine !== undefined && mine !== "unsaved" && text !== mine) {
        S.depth_moves = JSON.parse(text);
        c.depthSaved[code] = text;
      } else if (c.depthSaved && mine === undefined) c.depthSaved[code] = text;
    }
    for (const [code, text] of Object.entries(roleTexts(c.model))) {
      // his role marks, the same way: another page's or the other computer's saved list is taken
      const S = c.model.ST[code],
        mine = c.rolesSaved?.[code];
      if (later.roles(code)) continue;
      if (S && mine !== undefined && mine !== "unsaved" && text !== mine) {
        S.role_marks = structuredClone(c.model.TEAMS[code].tier.role_marks);
        S.role_picks = structuredClone(c.model.TEAMS[code].tier.role_picks ?? {});
        c.rolesSaved[code] = text;
      } else if (c.rolesSaved && mine === undefined) c.rolesSaved[code] = text;
      if (c.rolesSaved?.[code] !== "unsaved")
        (c.rolesBase ??= {})[code] = c.model.TEAMS[code].tier.role_marks_stamp ?? "[]"; // his own saves have landed (saveQueue above): what the server holds is the base
    }
    c.serverFileHisAt = out.scenarios.his_at ?? null; // his saves have landed (saveQueue above), so the file's stamp is the base for the next send
    const kept = later.work();
    const others = c.saveGen === gen ? takeOthersWork(c, out) : []; // a save of his own during the read makes the comparison unsafe, so it waits for the next one
    for (const [code, work] of kept) {
      Object.assign(c.model.ST[code], work); // another page's record brings the chart and marks as this read has them: his newer ones stand, and still go to the board
      if (others.includes(code)) for (const k of ["touched", "pending"]) (c[k] ??= new Set()).add(code);
    }
    layCharts(c.model); // a move this read does not hold (a newer one, or one whose save failed) stays in the minutes on show
    if (replayWaits(c, gen)) c.onConflict?.(); // a refused save still waits for its replay: read again (review of 11-21, finding 9)
    resendChanged(c, was); // a pull that moved a team the board holds is sent without a click
    render(c);
    if (others.length)
      c.toast(
        `${others.join(", ")} was changed somewhere else (lineup news or another page). That change stands; nothing was sent over it.`,
        "notice",
      );
  } catch (e) {
    if (name !== c.slate || !c.model) return;
    c.readFail = { ms: Date.now(), why: e.message };
    c.readFailWhy = e.message; // the chart on show stays; the foot says from when (G64: no toast in the main view)
    clearTimeout(c.readTimer);
    c.readTimer = setTimeout(() => {
      if (name === c.slate) pullRead(c, name);
    }, c.retryMs ?? READ_RETRY_MS);
    c.auto?.fail(readFailMsg(e.message)); // the header is not green (it draws the page, foot included, when the console is open)
    render(c);
  }
}

/** A pull, position read or Ours record landed (the board's check), or a failed read is tried again: the work loads if it has not, else its inputs are read again, one read at a time
 *  (console-auto.js createPullReads); each team whose result moved, and any still not on the board, is sent by the console's own line. */
function pullRead(c, name) {
  c.pullName = name;
  return (c.pullReads ??= createPullReads({
    read: () => (c.pullName !== c.slate || !c.model ? ensure(c, c.pullName) : refresh(c)),
    kick: () => {
      if (mayAutoSend(c.inputs)) c.auto.kick(true);
    }, // a pull's kick: no click of his
    pending: () => c.pending ?? new Set(),
  }))();
}

/** Whether a read skipped its compare (a save of his ran during it, `gen` its save count at the start) while a refused save waits for its replay: then the page reads again. Pure. */
export const replayWaits = (c, gen) => c.saveGen !== gen && (c.conflicted?.size ?? 0) > 0;

/** His moves since `seen` laid on the server's newer record for `code` (console-replay.js), the team's work replaced by the result and left unsaved, so the next save writes it on the new seen;
 *  what no longer applies goes to the team's foot (c.replayNotes). False when he had no move to lay on (the caller takes the server's record). */
function replayOnto(c, code, input, seen, out) {
  const old = c.model.ST[code],
    mine = recordOf(old),
    how = { seen, theirs: out.scenarios.teams[code], applied: out.scenarios.applied?.keys?.[code] },
    r = replayTeam(input, { ...how, mine });
  if (!r.moved) return false;
  for (const k of BESIDE) if (old[k] !== undefined) r.S[k] = old[k]; // his chart moves, role marks and picks have their own saves; mark_at, pick_at: when this page made each (round 2, item 8)
  c.model.TEAMS[code] = r.T;
  c.model.ST[code] = r.S;
  replayHistory(c.G, code, { ...how, input, current: r.S, news: mine.news }); // his older steps laid on the newer work too, which no undo takes back (review of 11-21, finding 2)
  c.lastSaved[code] = "unsaved";
  c.conflicted?.delete(code);
  (c.replaying ??= new Set()).add(code);
  (c.serverHisAt ??= {})[code] = out.scenarios.teams[code]?.his_at ?? null;
  if (r.notes.length) (c.replayNotes ??= {})[code] = r.notes;
  else delete c.replayNotes?.[code];
  return true;
}

/** A team whose saved record on the server is not the one this page last saved was written by another page: this page takes the server's record for it (marks, scenario) and does not send its own copy. The teams taken. */
export function takeOthersWork(c, out) {
  const taken = [];
  for (const [code, input] of Object.entries(c.inputs.teams)) {
    const seen = c.serverSeen?.[code],
      now = canonRecord(out.scenarios.teams[code]),
      conflicted = c.conflicted?.has(code) === true; // conflicted: the server refused this page's save of the team (CHANGED_ELSEWHERE)
    const mineToCome = c.lastSaved[code] === "unsaved" && !conflicted;
    (c.serverSeen ??= {})[code] = now;
    if (seen !== undefined && seen !== now && (conflicted || mineToCome) && replayOnto(c, code, input, seen, out))
      continue; // his moves on an older copy: laid on the newer record and saved again (11-13 audit, state 1)
    if (seen === undefined || seen === now || mineToCome) {
      // nobody else wrote, or his own write is still to come
      if (seen !== undefined && seen === now) {
        (c.serverHisAt ??= {})[code] = out.scenarios.teams[code]?.his_at ?? null;
        if (c.conflicted?.delete(code)) c.lastSaved[code] = "unsaved";
      } // only the stamp moved: his work is saved again on the new base
      continue;
    }
    const { T, S } = buildTeam(input, out.scenarios.teams[code], out.scenarios.applied?.keys?.[code]);
    c.model.TEAMS[code] = T;
    c.model.ST[code] = S;
    rebaseHistory(c.G, code, S);
    c.lastSaved[code] = savedBehind(out.scenarios.teams[code], S) ? "unsaved" : JSON.stringify(recordOf(S));
    (c.serverHisAt ??= {})[code] = out.scenarios.teams[code]?.his_at ?? null;
    c.conflicted?.delete(code);
    c.touched?.delete(code);
    c.pending?.delete(code);
    taken.push(code);
  }
  return taken;
}

function watchUsage(c) {
  clearTimeout(c.usageTimer);
  if (c.inputs?.usage.state !== "loading" || c.usageTries >= USAGE_RETRIES) return;
  c.usageTries++;
  c.usageTimer = setTimeout(async () => {
    await refresh(c);
    watchUsage(c);
  }, USAGE_RETRY_MS);
}

const SHELL = `<div id="app"></div>`;

/** deps: { el, api, toast, colourOf(team) -> css colour, onPlayers(players), onWork() (his work moved: the board reads his marks again), onSync() (a send's state moved while the Console is not on show;
 *  without it onWork is called), news: { slateData() -> the slate with the board's rows, tips() -> { tip, tipAt } }
 *  (the lineup news strip, the Status column and the All teams page; without it none reads the news), retryMs (after a failed read of the inputs, the wait before the next; tests shorten it) }.
 *  show() never rejects: its trouble goes to showError. */
export function createConsole({
  el,
  api,
  toast,
  colourOf,
  onPlayers,
  onWork,
  onSync = null,
  news,
  retryMs = READ_RETRY_MS,
}) {
  el.innerHTML = SHELL;
  const c = {
    el,
    api,
    toast,
    colourOf,
    onPlayers,
    onWork,
    onSync,
    news,
    retryMs,
    readFail: null,
    inputsAt: null,
    newsRead: null,
    on: false,
    slate: null,
    inputs: null,
    model: null,
    applied: null,
    loadError: null,
    lastSaved: {},
    saveErrs: {},
    saveNotes: {},
    saveQueue: Promise.resolve(),
    usageTimer: null,
    usageTries: 0,
    sync: { state: "ok", at: null },
    E: (id) => el.querySelector(`#${id}`),
    G: {
      cur: null,
      view: "all",
      newsTeam: readStore(FILTER_KEY, ""),
      pick: null,
      roleMoves: null,
      focus: null,
      hist: [],
      hi: -1,
      editing: false,
      rows: [],
      modal: null,
    },
    render: () => render(c),
    drawBar: () => render(c),
    focusCell: () => {},
  };
  c.api = noteSaves(c, api); // a chart save's notes go to the team's foot
  c.auto = createAutoApply(c, {
    refreshInputs: (o) => refresh(c, o),
    onState: () => {
      if (c.on) render(c);
      else if (c.onSync) c.onSync();
      else c.onWork?.();
    }, // a send's state moving is not his work moving: off the Console the board is told the state alone (onSync), with no read of the console's work (Adam 12-23)
  }); // the board shows the send's state too
  // A save the server refused as CHANGED_ELSEWHERE (console-moves.js saveDirty): read the disk's work now, which this page takes for that team, and save what is still its own.
  c.onConflict = () => {
    clearTimeout(c.conflictTimer);
    c.conflictTimer = setTimeout(async () => {
      await refresh(c);
      saveDirty(c);
    }, 0);
  };
  el.addEventListener("click", (e) => {
    if (e.target.closest?.("[data-cretry]")) {
      c.loadError = null;
      ensure(c, c.slate); // never rejects: its trouble goes to showError
      return;
    }
    onClick(c, e);
  });
  el.addEventListener("change", (e) => {
    if (e.target.matches?.("input.fin")) commitBox(c, e.target);
    else if (e.target.matches?.("select[data-wload]")) loadPicked(c, e.target);
    else if (c.model) chartChange(c, e);
  });
  wireChartDrag(c, el);
  el.addEventListener("focusout", () =>
    setTimeout(() => {
      if (c.redrawLater && c.on) render(c);
    }, 0),
  ); // the redraw that waited for him to finish typing
  document.addEventListener("keydown", (e) => onKey(c, e));
  return {
    /** The slate on show changed. Nothing loads until the console is opened or the board asks. */
    setSlate(name) {
      if (name === c.slate) return;
      keepDropped(c, c.slate, c.pending); // the slate left keeps its changes not yet on its board, to go when it is opened again (round 2, item 2)
      Object.assign(c, {
        slate: name,
        model: null,
        inputs: null,
        loadError: null,
        newsRead: null,
        readFail: null,
        inputsAt: null,
        pending: new Set(),
        touched: new Set(),
      });
      clearTimeout(c.usageTimer);
      clearTimeout(c.retryTimer);
      clearTimeout(c.readTimer);
      if (c.on) load(c, name);
    },
    show(name) {
      c.on = true;
      el.hidden = false;
      if (name !== c.slate || !c.model) return ensure(c, name);
      try {
        render(c);
      } catch (e) {
        showError(c, e.message);
        return Promise.resolve();
      }
      return refresh(c);
    },
    hide() {
      c.on = false;
      el.hidden = true;
    },
    isOn: () => c.on,
    /** The player card's Console button (L10): the page of one team, through the same jumpTeam the team bar's data-team-go runs. False when the console holds no model or no such team (the board says so). */
    goTeam(code, manId = null) {
      if (!c.model?.TEAMS?.[code]) return false;
      jumpTeam(c, code);
      if (manId != null) pointAtMan(c.el, manId);
      return true;
    },
    /** The console's send line, idle once every send queued now has ended (console-auto.js): a build waits on it (board.js settled, review 11-21 F3). */
    idle: () => c.auto.idle(),
    /** An in-place pull refresh landed on the open page (board.js applyFresh: a new pull, position read or Ours minutes record moves the board's stamp), console open or not: the work loads if it has not
     *  (a load re-checks every team the board holds), else its inputs are read again and each team whose result moved is sent by the console's own send line, one at a time after any send in flight.
     *  One read at a time; teams with nothing held send nothing. */
    async onPull(name) {
      await pullRead(c, name);
      return !c.loadError && Boolean(c.model);
    },
    /** The player card's and the board's reads and writes on the same work (console-card.js). */
    ...cardApi(c, (name) => ensure(c, name)),
  };
}
