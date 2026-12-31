// The optimizer panel's Build: the ready check, the build, the end notice and the late-swap build, moved out of panel.js.
import { lsBuild } from "./lateswap-run.js?v=3bb7914d49c2";
import { readSettings, logicRefusal } from "./settings-panel.js?v=3bb7914d49c2";
import { retryWork, buildHand, workUnreadableWhy, NOT_LOADED } from "./work-panel.js?v=3bb7914d49c2";
import { limitsRefusal, sentLimits } from "./row-limits.js?v=3bb7914d49c2";
import { freshOpt, optRefusal } from "./opt-store.js?v=3bb7914d49c2";
import { frozenMen } from "./lineups-list.js?v=3bb7914d49c2";
import { keepBuild, markOld } from "./lineups-panel.js?v=3bb7914d49c2";
import { newBuild } from "./recent-builds.js?v=3bb7914d49c2";
import { markSeen } from "./new-lineups.js?v=3bb7914d49c2";
import { keysOf, figuresDiffer, rowsIn } from "./build-stamps.js?v=3bb7914d49c2";
import { watchBuild, endWatch, showWait, waitToBuild } from "./build-progress.js?v=3bb7914d49c2";
import { postBuild, render, own, liveOf, limOf, markBad, logicOf } from "./panel.js?v=3bb7914d49c2";

const NOT_REACHED = "your change has not reached the board yet.";

/** Waits for the save queues to stop changing (the picks, overrides and NO saves and, on the board, his typed minutes and the console's send:
 *  board.js settled), then for the console's send to carry his change, at most WAIT_CAP_MS (build-progress.js waitToBuild; review 11-21 F3 and
 *  round 2, items 1 and 5). The Build button says it is saving meanwhile. { go: true } when the build may go; else { go: false, why }: a save not
 *  landed refuses with its name; his change not on the board asks first, Cancel the default. why is null when the panel has left this build.
 *  Never builds without his word on a change that has not landed. */
async function readyToBuild(X, watch) {
  const c = X.ctx();
  const r = await waitToBuild({
    settled: () => X.ctx().settled(),
    open: () => X.ctx().unsettled?.() ?? [],
    hold: () => X.ctx().sendHold?.() ?? { state: "ok" },
    onWait: (on) => showWait(X, watch, on),
  });
  if (!r) return { go: true };
  if (c.name !== X.ctx().name || X.P.build !== watch) return { go: false, why: null };
  if (r.refuse) {
    X.toast(r.refuse, "err");
    return { go: false, why: r.refuse };
  }
  const yes = await X.confirm(r.words, { ok: "Build without it", cancelFirst: true });
  if (yes === true) return { go: true };
  X.toast(`Nothing was built: ${NOT_REACHED}`, "err");
  return { go: false, why: c.name === X.ctx().name && X.P.build === watch ? NOT_REACHED : null };
}

/** Build, once the app has been asked for the settings as they are now, so a change made on another computer or the phone is in it (landmine 5,
 *  Adam 12-15). The public site, with no app copy, builds at once. A mode, slate or Late switch during the ask stops it, said. An app that could
 *  not be asked does not stop it: the build goes on with this screen's settings and its note says so (money review 12-15, fault 1). */
export async function build(X) {
  markSeen(X.P.builds); // a press of Build takes NEW off at once; the new lineups bring it back (Adam 6:38 PM 12-29)
  X.onTabs?.();
  const { P } = X;
  if (!X.opt?.api) return buildNow(X);
  if (P.optAsking) return;
  const mode = P.mode,
    late = Boolean(P.ls),
    name = X.ctx().name;
  P.optAsking = true;
  let got;
  try {
    // Pressed while the page is still loading: the press is kept and the build starts once the working lineup is in, not lost (Adam 12:58 PM 12-30: "make it take less time"). Not in by then, buildNow refuses as ever.
    if (!P.ls && !P.workReady) {
      X.toast("Your board is still loading. The build starts by itself as soon as it is in.");
      await retryWork(X, own);
      if (X.ctx().name !== name) return;
    }
    got = await freshOpt(X);
  } finally {
    P.optAsking = false;
  }
  if (!got.here || P.running) return;
  if (P.mode !== mode || Boolean(P.ls) !== late)
    return X.toast("Nothing was built: the mode changed as you pressed Build. Press it again.", "err");
  if (got.moved.includes(mode)) X.toast(`Your ${mode} settings were changed on another screen; this build uses them.`);
  return buildNow(X, P.ls?.plain ? null : got.unchecked); // Late Optimize with Settings off reads none of them
}

/** A build's answer with the line about settings that could not be checked: first in the note of its lineups (a long note is cut from the middle and
 *  the Lineups tab shows its start), after the reason when it made none. */
function withUnchecked(out, say) {
  if (!say) return out;
  return { ...out, note: (out.lineups.length ? [say, out.note] : [out.note, say]).filter(Boolean).join(" ") };
}

/** The build scored the app's current figures; this page may still hold older ones (the once-a-minute check had not seen anything move). When the answer's figures
 *  differ from the rows on screen, the page reads the slate again and draws it before the build is first shown, so "Changed since this build" never opens with
 *  numbers nobody changed. A man who still differs afterwards is a real change and keeps his line. It is asked once per build; a read that cannot be done leaves
 *  the build to show as it is (the refresher gives up after its own time limit and says why on the status line). */
async function catchUpTo(X, mode, used) {
  const figures = used?.figures;
  if (!X.catchUp || !figures) return;
  const stale = () => figuresDiffer(figures, rowsIn(X.ctx(), mode));
  if (!stale()) return;
  try {
    await X.catchUp(stale);
  } catch (e) {
    X.toast(`The page could not read the newest numbers before showing this build (${e.message}).`, "err");
  }
}

async function buildNow(X, unchecked = null) {
  const { P } = X;
  // limOf: a limit box holding unsaved text, or limits that cannot make a lineup, refuse the build here with a sentence naming the team or game.
  // His logic rules go with every build (and Late Optimize with Settings on): a list the engine's check refuses stops it here, said (bad.logic).
  const { settings, bad } = readSettings(P.raw[P.mode], P.mode, liveOf(X), limOf(X), logicOf(P, P.mode));
  const name = X.ctx().name,
    mode = P.mode;
  const wrong = Object.keys(bad).find((k) => !P.ls || k === "buildOn" || (!P.ls.plain && k !== "count")); // Build on is read with Settings off too
  if (wrong) {
    pageRefused(X, mode, bad[wrong]);
    return markBad(X);
  }
  if (P.ls && P.lsCountBad) {
    X.toast(P.lsCountBad, "err");
    return pageRefused(X, mode, P.lsCountBad);
  } // Late Optimize has its own count (a bad one stops it, review 12-08), and with Settings off reads none of them
  // Before the working lineup is read, a build would leave out hand-picked men it cannot see: it waits (fails closed).
  if (!P.ls && !P.workReady) {
    X.toast(`${NOT_LOADED}; build again once it has.`);
    retryWork(X, own);
    return;
  }
  // This mode's saved working lineup could not be read: its hand-picked men are unknown, so nothing is built in it until a click saves a new one (review 11-20, money).
  const unread = P.ls ? null : workUnreadableWhy(P, mode);
  if (unread) {
    const why = `The ${mode} working lineup could not be read (${unread}), so nothing was built. Click a row or a slot in it to save a new one, then build.`;
    X.toast(why, "err");
    return pageRefused(X, mode, why);
  }
  // This mode's stored Min % and Max % are there but cannot be read: who is held to what is unknown, so nothing is built in it until a box saves a new set (fails closed). Late Optimize sends them with settings on, so it refuses too; Settings off sends none.
  const limNo = P.ls?.plain ? null : (optRefusal(P, mode) ?? limitsRefusal(P, mode) ?? logicRefusal(P, mode)); // the app's copy of the settings the same way (opt-store.js), and his saved logic rules
  if (limNo) {
    X.toast(limNo, "err");
    return pageRefused(X, mode, limNo);
  }
  P.running = true;
  const watch = watchBuild(X);
  render(X);
  if (P.ls) return buildLateSwap(X, settings, watch, unchecked);
  try {
    const waitFrom = performance.now();
    const ready = await readyToBuild(X, watch);
    if (!ready.go) {
      if (ready.why) markOld(X, mode, ready.why, own);
      return;
    }
    const waitMs = Math.round(performance.now() - waitFrom); // the wait for his saves and the console's send, for the server's build timing line only (build-route.js buildTiming)
    if (name !== X.ctx().name || P.build !== watch) return; // moved slate during the wait: nothing is sent, so no build runs unseen
    // Everything this build sends or is stamped with is the CLICKED mode's (review 11-20, money: Cash and GPP keep separate picks and
    // lineups, Adam 11-14/11-20), never the mode on show after the wait: its locks, its NO list and its working lineup.
    const keys = keysOf(P, X.ctx(), mode), // the locks, NO list, overrides, limits and working lineup this build is made with, kept with it (build-stamps.js)
      pullAt = X.ctx().pull; // and the pull on the board
    // The working lineup's hand-picked men are held in every lineup of this build only, and may take any slot their
    // positions allow (work-panel.js; the server sends optimize only their ids).
    const hand = buildHand(P, P.workByMode[mode]);
    const exposure = sentLimits(P.limByMode[mode] ?? {}, X.ctx().byId); // a man's Min % and Max % (B10): the CLICKED mode's own set, Cash obeying its own (question Q9, yes; Adam 1:22 PM 11-20); Late Optimize sends its own in lateswap-panel.js lsBuild (settings on only)
    const out = withUnchecked(
      await postBuild(
        X,
        {
          mode,
          settings: exposure ? { ...settings, exposure } : settings,
          ...(hand ? { handPicks: hand } : {}),
          waitMs,
        },
        watch,
      ),
      unchecked,
    );
    if (P.build !== watch) return; // an abandoned build's answer, even if the panel is back on its slate
    await catchUpTo(X, mode, out.used);
    if (P.build !== watch) return;
    const prev = P.results[mode];
    if (!out.lineups.length) markOld(X, mode, out.note, own); // the lineups still on show are from before his last change: no file and no save of them until a build works (Adam 12-15, landmine 1)
    if (!out.lineups.length && prev?.lineups.length)
      P.results[mode] = {
        ...prev,
        note: out.note ?? null,
        partial: out.partial ?? null,
        error: null,
        kept: true,
        logic: out.logic ?? null,
        logicBuilt: 0,
      }; // nothing built (a stop, or a note saying why): the lineups on show stay to read; the Rules section says what this build did with each rule (colliding ones named)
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
        pullAt,
        used: { ...(out.used ?? {}), keys },
        builtAt: Date.now(),
        no: out.no?.names ?? null,
        rerun: out.rerun ?? null,
        logic: out.logic ?? null, // per rule: its state and the lineups it touched (optimize.js logicReport), drawn beside each rule
        logicBuilt: out.lineups.length,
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
      markOld(X, mode, e.message, own);
      // A refusal of these settings built nothing: the cards on show stay to read, marked old with the reason over them.
      P.results[mode] =
        e.code === "BAD_SETTINGS" && prev?.lineups.length
          ? { ...prev, error, kept: true }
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
      endNotice(X, !P.results[mode]?.lineups.length || P.results[mode].kept === true);
    } // onBuilt: the player list's view filters clear (Adam 11-27) // the rows' in-lineup marks follow the built lineup
  }
}

/** A build that ends with its button off screen says so: nothing else near the man clicking down the table would show it. old: it made no lineups. */
function endNotice(X, old = false) {
  const r = X.el.querySelector('[data-op="build"]')?.getBoundingClientRect?.();
  if (r && (r.bottom < 0 || r.top > window.innerHeight))
    X.toast(old ? "Build finished with no lineups." : "Build finished.");
}

/** A Late run in board mode `mode` that made no lineups: that mode's still on show, and its kept run, are marked old (Adam 12-15, landmine 1);
 *  the other mode's kept run is untouched (money review 12-15). */
function lateOld(X, why, mode) {
  const failed = { at: Date.now(), why: why ? String(why).slice(0, 300) : null },
    res = X.P.ls?.res;
  if (res?.lineups.length && res.mode === mode) X.P.ls.res = { ...res, failed, kept: true };
  markOld(X, "Late", why, own, mode);
}

/** A Build the page itself refuses, for a setting or a list it cannot use: he pressed Build and got nothing, so the lineups on show are old like
 *  any other failed build's, with the sentence he was shown (money review 12-15). A wait for a read still on its way is not one. */
function pageRefused(X, mode, why) {
  if (X.P.ls) lateOld(X, why, mode);
  else markOld(X, mode, why, own);
  render(X);
}

/** A late-swap build: the Started men go to the server as pins, the Lock men as men to keep at any spot, and the rest is filled. */
async function buildLateSwap(X, settings, watch, unchecked = null) {
  const name = X.ctx().name,
    mode = X.P.mode;
  let made = false; // new lineups came back: the page scrolls to them when the run ends (walkthrough 12-14, fix 4)
  X.onLateSwap(); // the table's pickers turn off while the build runs (P.running)
  try {
    const ready = await readyToBuild(X, watch);
    if (!ready.go) {
      if (ready.why) lateOld(X, ready.why, mode);
      return;
    }
    if (name !== X.ctx().name || X.P.build !== watch) return; // moved slate during the wait: nothing is sent, so no build runs unseen
    const keys = keysOf(X.P, X.ctx(), mode, { late: true }), // the clicked mode's, never the mode on show after the wait (review 11-20, money)
      pullAt = X.ctx().pull,
      res0 = X.P.ls?.res;
    await lsBuild(
      X,
      settings,
      async (_X, _what, body) => {
        const out = withUnchecked(await postBuild(X, body, watch), unchecked);
        if (X.P.build === watch) await catchUpTo(X, mode, out.used);
        return out;
      },
      () => X.P.build === watch,
      mode,
    );
    if (X.P.build !== watch || !X.P.ls) return;
    const res = X.P.ls.res;
    made = Boolean(res?.lineups.length) && res.lineups !== res0?.lineups;
    if (made) {
      // Settings off reads none of his lists, so none is compared later.
      const was = res.plain ? { ...keys, picks: null, no: null, limits: null } : keys;
      Object.assign(res, { pullAt, used: { ...(res.used ?? {}), keys: was } });
      // The run is kept as a "Late" build through the same builds store and route as Cash and GPP (Adam 7:17 PM 12-14): the time, the Started and Lock men and the lineups.
      if (res.late) {
        const kept = newBuild(res, "Late");
        res.runId = kept.id;
        keepBuild(X, kept, own);
      }
    } else lateOld(X, X.P.ls.msg ?? res?.note, mode); // the message is this run's own refusal; a run that came back empty has none, only its note
  } catch (e) {
    if (X.P.build !== watch || !X.P.ls) return;
    if (e.code === "BUSY")
      X.toast(e.message); // D17
    else {
      const error = `Could not build lineups: ${e.message}`,
        prev = X.P.ls.res;
      // A refusal of these settings keeps the cards on show to read, as outside the mode (D9), marked old.
      X.P.ls.res =
        e.code === "BAD_SETTINGS" && prev?.lineups.length
          ? { ...prev, error }
          : { idx: 0, mode, pinned: {}, lineups: [], note: null, error, skipped: [], droppedLocks: [] };
      lateOld(X, e.message, mode);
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
      else endNotice(X, true);
    }
  }
}
