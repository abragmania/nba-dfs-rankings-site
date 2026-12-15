// The optimizer panel's Build: the ready check, the build, the end notice and the late-swap build, moved out of panel.js.
import { lsBuild } from "./lateswap-run.js";
import { readSettings } from "./settings-panel.js";
import { retryWork, buildHand, workUnreadableWhy, NOT_LOADED } from "./work-panel.js";
import { workKey } from "./worklineup.js";
import { limitsRefusal, sentLimits } from "./row-limits.js";
import { frozenMen } from "./lineups-list.js";
import { keepBuild } from "./lineups-panel.js";
import { newBuild } from "./recent-builds.js";
import { watchBuild, endWatch, showWait, waitToBuild } from "./build-progress.js";
import { picksKeyOf, modeCtx, noKeyOf, postBuild, render, own, liveOf, markBad } from "./panel.js";

/** Waits for the save queues to stop changing (the picks, overrides and NO saves and, on the board, his typed minutes and the console's send:
 *  board.js settled), then for the console's send to carry his change, at most WAIT_CAP_MS (build-progress.js waitToBuild; review 11-21 F3 and
 *  round 2, items 1 and 5). The Build button says it is saving meanwhile. True when the build may go: a save not landed refuses with its name;
 *  his change not on the board asks first, Cancel the default. Never builds without his word on a change that has not landed. */
async function readyToBuild(X, watch) {
  const c = X.ctx();
  const r = await waitToBuild({
    settled: () => X.ctx().settled(),
    open: () => X.ctx().unsettled?.() ?? [],
    hold: () => X.ctx().sendHold?.() ?? { state: "ok" },
    onWait: (on) => showWait(X, watch, on),
  });
  if (!r) return true;
  if (c.name !== X.ctx().name || X.P.build !== watch) return false;
  if (r.refuse) {
    X.toast(r.refuse, "err");
    return false;
  }
  const yes = await X.confirm(r.words, { ok: "Build without it", cancelFirst: true });
  if (!yes) X.toast("Nothing was built: your change has not reached the board yet.", "err");
  return yes === true;
}

export async function build(X) {
  const { P } = X;
  const { settings, bad } = readSettings(P.raw[P.mode], P.mode, liveOf(X));
  if (Object.keys(bad).some((k) => !P.ls || (!P.ls.plain && k !== "count"))) return markBad(X);
  if (P.ls && P.lsCountBad) {
    X.toast(P.lsCountBad, "err");
    return;
  } // Late Optimize has its own count (a bad one stops it, review 12-08), and with Settings off reads none of them
  const name = X.ctx().name,
    mode = P.mode;
  // Before the working lineup is read, a build would leave out hand-picked men it cannot see: it waits (fails closed).
  if (!P.ls && !P.workReady) {
    X.toast(`${NOT_LOADED}; build again once it has.`);
    retryWork(X, own);
    return;
  }
  // This mode's saved working lineup could not be read: its hand-picked men are unknown, so nothing is built in it until a click saves a new one (review 11-20, money).
  const unread = P.ls ? null : workUnreadableWhy(P, mode);
  if (unread) {
    X.toast(
      `The ${mode} working lineup could not be read (${unread}), so nothing was built. Click a row or a slot in it to save a new one, then build.`,
      "err",
    );
    return;
  }
  // This mode's stored Min % and Max % are there but cannot be read: who is held to what is unknown, so nothing is built in it until a box saves a new set (fails closed). Late Optimize sends them with settings on, so it refuses too; Settings off sends none.
  const limNo = P.ls?.plain ? null : limitsRefusal(P, mode);
  if (limNo) {
    X.toast(limNo, "err");
    return;
  }
  P.running = true;
  const watch = watchBuild(X);
  render(X);
  if (P.ls) return buildLateSwap(X, settings, watch);
  try {
    const waitFrom = performance.now();
    if (!(await readyToBuild(X, watch))) return;
    const waitMs = Math.round(performance.now() - waitFrom); // the wait for his saves and the console's send, for the server's build timing line only (build-route.js buildTiming)
    if (name !== X.ctx().name || P.build !== watch) return; // moved slate during the wait: nothing is sent, so no build runs unseen
    // Everything this build sends or is stamped with is the CLICKED mode's (review 11-20, money: Cash and GPP keep separate picks and
    // lineups, Adam 11-14/11-20), never the mode on show after the wait: its locks, its NO list and its working lineup.
    const c = modeCtx(X.ctx(), mode);
    const picksAt = picksKeyOf(c),
      noAt = noKeyOf(c),
      ovAt = c.ovKey,
      pullAt = c.pull; // the locks, the NO list and the overrides the server reads for this build, and the pull on the board
    // The working lineup's hand-picked men are held in every lineup of this build only, and may take any slot their
    // positions allow (work-panel.js; the server sends optimize only their ids).
    const hand = buildHand(P, P.workByMode[mode]),
      wk = workKey(P.workByMode[mode]);
    const exposure = sentLimits(P.limByMode[mode] ?? {}, X.ctx().byId),
      limAt = JSON.stringify(exposure); // a man's Min % and Max % (B10): the CLICKED mode's own set, Cash obeying its own (question Q9, yes; Adam 1:22 PM 11-20); Late Optimize sends its own in lateswap-panel.js lsBuild (settings on only)
    const out = await postBuild(
      X,
      { mode, settings: exposure ? { ...settings, exposure } : settings, ...(hand ? { handPicks: hand } : {}), waitMs },
      watch,
    );
    if (P.build !== watch) return; // an abandoned build's answer, even if the panel is back on its slate
    const prev = P.results[mode];
    if (!out.lineups.length && prev?.lineups.length)
      P.results[mode] = { ...prev, note: out.note ?? null, partial: out.partial ?? null, error: null, kept: true }; // nothing built (a stop, or a note saying why): the lineups on show stay, the note at the foot of the tab
    else
      P.results[mode] = {
        idx: 0,
        lineups: out.lineups.map((l) => ({
          ...l,
          ids: l.slots.map((p) => p.dk_id),
          men: frozenMen(l.slots, X.ctx().byId),
        })),
        skipped: out.skipped ?? [],
        note: out.note ?? null,
        partial: out.partial ?? null,
        error: null,
        picksAt,
        noAt,
        ovAt,
        limAt,
        workKey: wk,
        pullAt,
        builtAt: Date.now(),
        no: out.no?.names ?? null,
        rerun: out.rerun ?? null,
      }; // no: the NO men this build left out (lineup/no-list.js), each lineup's heading line; rerun: what remakes it (build-route.js)
    // The lineups are kept as this mode's build on the Lineups tab, replacing only the last build of this mode (Adam 11-07, 11-12, 11-14,
    // 11-20); the other mode's result, notes and build stay. The panel says "N lineups built: open Lineups" and Build never moves Adam
    // to another tab by itself. Nothing here writes a saved lineup: only Save does.
    P.loadedByMode[mode] = null;
    const done = P.results[mode];
    if (done?.lineups.length && !done.kept) keepBuild(X, newBuild(done, mode), own);
  } catch (e) {
    if (P.build !== watch) return;
    if (e.code === "BUSY")
      X.toast(e.message); // D17: a notice, not an error; the lineups on show stay as they were
    else {
      const error = `Could not build lineups: ${e.message}`,
        prev = P.results[mode];
      // A refusal of these settings built nothing and proves nothing wrong with the cards on show: they stay, with the reason over them.
      P.results[mode] =
        e.code === "BAD_SETTINGS" && prev?.lineups.length
          ? { ...prev, error }
          : { idx: 0, lineups: [], skipped: [], note: null, error };
      X.toast(error, "err");
    }
  } finally {
    const current = P.build === watch;
    if (current) P.swap = null; // the lineups on show are new; an open swap belonged to the old ones
    endWatch(X, watch);
    if (current) {
      P.running = false;
      render(X);
      X.onWork();
      X.onBuilt();
      endNotice(X);
    } // onBuilt: the player list's view filters clear (Adam 11-27) // the rows' in-lineup marks follow the built lineup
  }
}

/** A build that ends with its button off screen says so: nothing else near the man clicking down the table would show it. */
function endNotice(X) {
  const r = X.el.querySelector('[data-op="build"]')?.getBoundingClientRect?.();
  if (r && (r.bottom < 0 || r.top > window.innerHeight)) X.toast("Build finished.");
}

/** A late-swap build: the frozen and pinned men go to the server as pins and only the open slots are filled. */
async function buildLateSwap(X, settings, watch) {
  const name = X.ctx().name,
    mode = X.P.mode;
  let made = false; // new lineups came back: the page scrolls to them when the run ends (walkthrough 12-14, fix 4)
  X.onLateSwap(); // the table's pickers turn off while the build runs (P.running)
  try {
    if (!(await readyToBuild(X, watch))) return;
    if (name !== X.ctx().name || X.P.build !== watch) return; // moved slate during the wait: nothing is sent, so no build runs unseen
    const c = modeCtx(X.ctx(), mode); // the clicked mode's locks, never the mode on show after the wait (review 11-20, money)
    const ovAt = c.ovKey,
      picksAt = picksKeyOf(c),
      pullAt = c.pull,
      res0 = X.P.ls?.res;
    await lsBuild(
      X,
      settings,
      (_X, _what, body) => postBuild(X, body, watch),
      () => X.P.build === watch,
      mode,
    );
    if (X.P.build === watch && X.P.ls?.res && X.P.ls.res.lineups !== res0?.lineups) {
      const res = X.P.ls.res;
      Object.assign(res, { ovAt, picksAt, pullAt }); // new lineups: stamp what they were built with (cards kept keep theirs)
      made = res.lineups.length > 0;
      // The run is kept as a "Late" build through the same builds store and route as Cash and GPP (Adam 7:17 PM 12-14): the time, the Started and Lock men and the lineups.
      if (res.lineups.length && res.late) {
        const kept = newBuild({ ...res, lineups: res.lineups.map((l) => ({ ...l, men: frozenMen(l.slots, X.ctx().byId) })) }, "Late");
        res.runId = kept.id;
        keepBuild(X, kept, own);
      }
    }
  } catch (e) {
    if (X.P.build !== watch || !X.P.ls) return;
    if (e.code === "BUSY")
      X.toast(e.message); // D17
    else {
      const error = `Could not build lineups: ${e.message}`,
        prev = X.P.ls.res;
      // A refusal of these settings keeps the cards on show, as outside the mode (D9).
      X.P.ls.res =
        e.code === "BAD_SETTINGS" && prev?.lineups.length
          ? { ...prev, error }
          : { idx: 0, mode, pinned: {}, lineups: [], note: null, error, skipped: [], droppedLocks: [] };
      X.toast(error, "err");
    }
  } finally {
    const current = X.P.build === watch;
    endWatch(X, watch);
    if (current) {
      X.P.running = false;
      render(X);
      X.onLateSwap();
      X.onBuilt();
      if (made) X.el.querySelector?.(".lores")?.scrollIntoView?.({ block: "start" });
      else endNotice(X);
    }
  }
}
