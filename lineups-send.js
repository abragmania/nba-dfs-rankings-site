// The Lineups tab's sending and ordering of builds and spots: the build send and keep, the spot send, the order plan and assignment, the spot set, the swap save and run, moved out of lineups-panel.js.
import { viewModel, offBoardMen, offBoardLabel, savedLabel, heldSpots, outNamesOfCtx } from "./lineups-tab.js?v=68d30c13e618";
import { savedCall } from "./saved-panel.js?v=68d30c13e618";
import { planInOrder, orderSummary } from "./assign-order.js?v=68d30c13e618";
import { effMode, heldOf, keepRecent, pinAll, toRecord } from "./recent-builds.js?v=68d30c13e618";
import { markBuilt } from "./new-lineups.js?v=68d30c13e618";
import { inTime } from "./late-keep.js?v=68d30c13e618";
import { createUnsaved, inGroups, keepForNextOpen, keepSpotsForNextOpen, sendKeptSpots } from "./leave-saves.js?v=68d30c13e618";
import { labelOf, noPicks, readBuildsFor, REPLACED } from "./lineups-panel.js?v=68d30c13e618";

/**
 * What goes for the builds when the page closes with writes not yet answered (leave-saves.js): the last write of each build, the newest first. A build that a newer one of its own mode has replaced is
 * not sent, as the server keeps the newest only. Each is an ordinary write, which the server refuses when it holds a newer build (slate/builds.js applyBuilds). Pure.
 */
export function leavingBuilds(changes) {
  const seen = new Set(),
    out = [];
  for (const { slate, body } of [...changes].reverse()) {
    const keys = [`${slate}|${body.put?.id ?? body.remove}`, ...(body.put ? [`${slate}|mode ${body.put.mode}`] : [])];
    if (!keys.some((k) => seen.has(k)))
      out.push({ url: `/api/slate/${encodeURIComponent(slate)}/builds`, body, slate });
    for (const k of keys) seen.add(k);
  }
  return out;
}
/** A build that does not fit in what a closing page may send is kept in this browser and sent when the slate is next opened (lineups-panel.js readBuildsFor). */
const unsavedBuilds = (X) =>
  (X.P.buildsUnsaved ??= createUnsaved({
    api: X.api,
    what: "a build",
    order: 6,
    requests: leavingBuilds,
    tooLarge: ({ slate, body }) => keepForNextOpen(slate, body),
  }));
/** The same for the spots: one write per slate with each change in click order, since requests sent together may arrive in any order (slate/spots.js applyLeaving). Too large, they are
 *  kept for the slate's next open (readSpotsFor). */
const unsavedSpots = (X) =>
  (X.P.spotsUnsaved ??= createUnsaved({
    api: X.api,
    what: "the spots",
    order: 5,
    requests: (changes) =>
      inGroups(changes, (c) => c.slate).map((group) => ({
        url: `/api/slate/${encodeURIComponent(group[0].slate)}/spots`,
        body: { leaving: group.map((c) => c.body) },
        slate: group[0].slate,
        changes: group.map(({ body, was }) => ({ body, was })),
      })),
    tooLarge: ({ slate, changes }) => keepSpotsForNextOpen(slate, changes),
  }));

function sendBuild(X, slate, body, own) {
  const { P } = X,
    answered = unsavedBuilds(X).add({ slate, body });
  const run = (P.buildQueue ?? Promise.resolve()).then(() =>
    X.api(`/api/slate/${encodeURIComponent(slate)}/builds`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const settled = run.then(
    () => ({}),
    (error) => ({ error }),
  );
  P.buildQueue = settled;
  // A failed write is told whichever slate is showing now; the mark on the build's header is only for the slate on show.
  settled.then(({ error }) => {
    answered();
    if (!error) return;
    const here = slate === X.ctx().name,
      id = body.put?.id;
    if (here && REPLACED.has(error.code)) {
      X.toast("This build was replaced by a newer one; the page now shows it.");
      if (id != null) P.builds = (P.builds ?? []).filter((x) => x.id !== id);
      P.swap = null;
      P.cmp = noPicks(P.cmp);
      readBuildsFor(X, slate, own);
      return;
    }
    X.toast(`Could not keep the build${here ? "" : ` on ${slate}`} on the server: ${error.message}`, "err");
    if (here && id != null && P.builds?.some((x) => x.id === id)) {
      P.builds = P.builds.map((x) => (x.id === id ? { ...x, notKept: true } : x));
      X.redraw?.();
    }
  });
}

/** A finished build replaces the build of its own mode on the page and on the server (one per mode, recent-builds.js keepRecent; Adam
 *  11-07, 11-12, 11-14): the other mode's build stays. It never touches the saved lineups: only Save does (savedClick). */
export function keepBuild(X, b, own) {
  X.P.builds = keepRecent([b, ...(X.P.builds ?? []).filter((x) => x.id !== b.id)]);
  if (b.lineups?.length) markBuilt(b.id); // NEW on the Lineups button until he opens the page
  if (X.P.lt) X.P.lt = { ...X.P.lt, kind: null, men: [], without: [] }; // the tab goes to the kind just built (resolveKind: the newest build's); the men of the old kind do not carry over
  sendBuild(X, X.ctx().name, { put: toRecord(b) }, own);
}
export function updateBuild(X, b, own) {
  X.P.builds = X.P.builds.map((x) => (x.id === b.id ? b : x));
  sendBuild(X, X.ctx().name, { put: toRecord(b) }, own);
}
/** A build of `mode` that made no lineups (Adam 12-15, landmine 1): the lineups still on show for that mode are marked old, here and on the
 *  server, so a reload or another computer knows it too. mode: "Cash", "GPP" or "Late"; why: what ended it; board: the board mode a Late run
 *  was clicked in, so a failed GPP run never marks a good Cash one (one Late run is kept, of either; money review 12-15). The builds being
 *  read at that moment are waited for, so an older build that lands after is marked as well. */
export function markOld(X, mode, why, own, board = null) {
  const { P } = X,
    slate = X.ctx().name,
    failed = { at: Date.now(), why: why ? String(why).slice(0, 300) : null };
  const mark = (again = false) => {
    const its = (x) => x.mode === mode && (board == null || effMode(x) === board) && (x.built_at ?? 0) <= failed.at;
    const b = slate === X.ctx().name ? (P.builds ?? []).find(its) : null;
    if (!b || (again && b.failed)) return;
    updateBuild(X, { ...b, failed }, own);
    if (again) own.render(X);
  };
  mark();
  P.buildsReading?.then(() => mark(true));
}
/** Asked at the click, before a file or a save: the builds another window has marked old since this page read them (money review 12-15). The
 *  marks are taken onto the page and it is drawn again. True when the page is still on the slate it was clicked on. A server that does not
 *  answer leaves what the page knows: the click goes on. */
export async function readMarks(X, own) {
  const { P } = X,
    slate = X.ctx().name;
  if (!(P.builds ?? []).some((b) => !b.failed)) return true;
  try {
    const out = await inTime(X.api(`/api/slate/${encodeURIComponent(slate)}/builds`));
    if (slate !== X.ctx().name) return false;
    const marks = new Map((out?.builds ?? []).filter((b) => b.failed).map((b) => [b.id, b.failed]));
    const news = P.builds.filter((b) => !b.failed && marks.has(b.id));
    if (news.length) {
      P.builds = P.builds.map((b) => (b.failed || !marks.has(b.id) ? b : { ...b, failed: marks.get(b.id) }));
      const res = P.ls?.res;
      if (res && marks.has(res.runId)) P.ls.res = { ...res, failed: marks.get(res.runId), kept: true };
      own.render(X);
    }
  } catch (e) {
    console.warn(`The builds could not be asked about before this click: ${e.message}`);
  }
  return slate === X.ctx().name;
}
export function dropBuild(X, id, own) {
  X.P.builds = X.P.builds.filter((x) => x.id !== id);
  sendBuild(X, X.ctx().name, { remove: id }, own);
}

// ---------- spots ----------
/** Reads the slate's spots from the server (only while that slate is still on show). Until a read succeeds the spots are unknown:
 *  no chips, no menu, never "none". Changes too large to send as the page closed go first (leave-saves.js). */
export async function readSpotsFor(X, name, own) {
  const { P } = X,
    get = () => X.api(`/api/slate/${encodeURIComponent(name)}/spots`);
  const read = (sendKeptSpots(X, name)?.then(get) ?? get())
    .then((out) => {
      if (name === X.ctx().name) {
        Object.assign(P, {
          spots: out.spots ?? {},
          uploaded: out.uploaded ?? null,
          uploadEntries: out.entries ?? null,
          spotsReady: true,
          spotsError: null,
        });
        own.render(X);
      }
    })
    .catch((e) => {
      if (name === X.ctx().name) {
        Object.assign(P, { spotsReady: false, spotsError: e.message });
        own.render(X);
      }
    })
    .finally(() => {
      if (P.spotsReading === read) P.spotsReading = null;
    });
  P.spotsReading = read;
  return read;
}

/** A panel click after a failed read of the spots tries it again. */
export function retrySpots(X, own) {
  if (X.P.spotsError && !X.P.spotsReading && X.ctx().name) readSpotsFor(X, X.ctx().name, own);
}

const EMPTY_SPOT = { lineup_id: null, slots: null, assigned_at: null };

/** Sends one spot change for the slate it was made on, behind the earlier ones of that slate (a new slate starts a new queue, so
 *  an old slate's answer never lands on the new one). The page has already shown the change; the server's file answers after, and
 *  only the last answer in the queue is drawn. A refused or failed write is read back from the server, never guessed.
 *  was: the lineup an assigned spot held before the click. */
export function sendSpot(X, slate, body, own, { onOk = null, was = null } = {}) {
  const { P } = X,
    gen = P.spotGen ?? 0,
    answered = unsavedSpots(X).add({ slate, body, was });
  P.spotPending = (P.spotPending ?? 0) + 1;
  const run = (P.spotQueue ?? Promise.resolve()).then(() =>
    X.api(`/api/slate/${encodeURIComponent(slate)}/spots`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const settled = run.then(
    (out) => ({ out }),
    (error) => ({ error }),
  );
  P.spotQueue = settled;
  settled.then(({ out, error }) => {
    answered();
    if (error && slate !== X.ctx().name) {
      X.toast(`Could not change the spot on ${slate}: ${error.message}`, "err");
      return;
    } // the page has moved on, but the write still failed
    if (gen !== (P.spotGen ?? 0) || slate !== X.ctx().name) return;
    P.spotPending -= 1;
    if (error) {
      if (body.restore) P.spotUndo = null; // an undo that cannot be done is gone
      const moved = error.code === "SPOT_MOVED" || error.code === "SPOTS_CHANGED";
      X.toast(
        body.bulk && moved
          ? "The spots changed since this page read them; nothing was assigned. The page shows them as they are now."
          : body.restore && moved
            ? "The spots changed since that assignment; nothing was undone."
            : error.code === "SPOT_MOVED"
              ? "That spot moved to another lineup; the page shows where it is now."
              : `Could not change the spot: ${error.message}`,
        "err",
      );
      return readSpotsFor(X, slate, own);
    }
    if (P.spotPending === 0) {
      P.spots = out.spots;
      own.render(X);
    }
    onOk?.(out);
  });
}

/** The plan Assign in order would carry out now, over the lineups shown in the order shown (the Saved view only). */
function orderPlan(X, own, skip = new Set()) {
  const { P } = X,
    m = viewModel(P, X.ctx(), (men) => own.lateSwapSeat(men));
  if (m.view !== "saved") return null;
  const every = m.shown; // the saved list holds every mode's lineups now (item 1, walk-through 12-14), so nothing is filtered out of the order
  return {
    plan: planInOrder({
      lineups: every.map((e) => ({ id: e.id, swapped: e.swapped, mode: e.mode })),
      spots: P.spots,
      replace: P.lt.replace,
      skip,
      uploaded: P.uploaded ?? [],
    }),
    byId: new Map(every.map((e) => [String(e.id), e])),
  };
}

/** Assign in order (Adam, 2026-11-04): the saved lineups shown take the GPP spots in turn, in one all-or-nothing call, with Undo.
 *  A lineup holding a man who is off the board stops it before anything is sent: the alert lists them, and Adam assigns
 *  anyway or skips those. `confirmedAll`: he said assign anyway. */
async function assignInOrder(X, own, { skip = new Set(), confirmedAll = false } = {}) {
  const { P } = X,
    slate = X.ctx().name;
  if (!P.spotsReady) return;
  // The spots are read again first, behind every change still on its way, so the plan is made on what the server holds now (Cash set a moment ago, a
  // spot the late swap screen holds): never on a list the page read earlier.
  try {
    await P.spotQueue;
  } catch (e) {
    console.warn("A spot change failed before Assign in order:", e.message);
  } // its own failure was already said by sendSpot
  await readSpotsFor(X, slate, own);
  if (slate !== X.ctx().name || !P.spotsReady) return;
  if (P.uploaded === null) {
    X.toast(
      "Assign in order waited: the Entries screen's state could not be read, so the spots holding the uploaded lineups are unknown.",
      "err",
    );
    return;
  }
  const got = orderPlan(X, own, skip);
  if (!got) return;
  const { plan, byId } = got;
  P.orderWarn = null;
  if (!plan.assignments.length) {
    const words = plan.skippedSwapped.length
      ? "a swapped lineup must be saved first."
      : plan.cashLeft.length && plan.cashLeft.length === got.byId.size
        ? "the lineups shown are Cash lineups, and Cash lineups are never put on GPP spots."
        : plan.keptUploaded.length
          ? `${plan.keptUploaded.join(", ")} still ${plan.keptUploaded.length === 1 ? "holds" : "hold"} the lineup from the uploaded DraftKings file; tick Replace current to give ${plan.keptUploaded.length === 1 ? "it" : "them"} a saved lineup.`
          : "every lineup shown already holds a spot, or no GPP spot is free (tick Replace current to give them anyway).";
    X.toast(
      `Nothing to assign: ${words} Save lineups first on the Recently generated tab, or upload your DraftKings entries file on the Entries screen to get spots.`,
    );
    return own.render(X);
  }
  const bad = plan.assignments
    .map((a) => ({ id: a.lineupId, e: byId.get(a.lineupId) }))
    .map(({ id, e }) => ({ id, label: labelOf(X, e), men: offBoardMen(e.men) }))
    .filter((b) => b.men.length);
  if (bad.length && !confirmedAll) {
    P.orderWarn = { bad: bad.map((b) => ({ id: b.id, label: b.label, names: b.men.map(offBoardLabel) })) };
    return own.render(X);
  }
  const before = P.spots;
  P.spotUndo = null;
  P.spotMenu = null;
  P.spotWarn = null;
  const body = {
    bulk: {
      assignments: plan.assignments.map((a) => ({ spot: a.spot, lineup_id: a.lineupId })),
      expect: Object.fromEntries(plan.assignments.map((a) => [a.spot, before[a.spot]?.lineup_id ?? null])),
      confirmed: plan.assignments.filter((a) => byId.get(a.lineupId).men.some((m) => m?.stale)).map((a) => a.lineupId),
    },
  };
  // The banner (with Undo) says what was done, so no message repeats it.
  sendSpot(X, X.ctx().name, body, own, {
    onOk: (out) => {
      P.spotUndo = {
        before,
        after: out.spots,
        text: orderSummary(plan, {
          entries: P.uploadEntries ?? null,
          spotCount: Object.keys(out.spots).filter((n) => !/^cash/i.test(n)).length,
        }),
      };
      own.render(X);
    },
  });
  own.render(X);
}

/** One click, no question (Adam, 2026-11-04): the spot goes to this lineup at once (from whichever lineup held it), or comes off it
 *  when it already holds it. The one exception is a lineup holding a man who is off the board: an alert names him and one
 *  more click (spotforce) assigns. A swapped lineup that is not saved cannot take a spot. The saved lineup itself is never changed. */
export function spotSet(X, id, spot, own, { force = false, confirmed = false } = {}) {
  const { P } = X,
    before = P.spots ?? {},
    l = P.saved.find((x) => String(x.id) === String(id)),
    slate = X.ctx().name;
  if (!P.spotsReady) return;
  const mine = !force && before[spot]?.lineup_id === String(id);
  if (!mine && !l) return;
  if (!mine && l.swapped) {
    X.toast("Save this lineup first: a spot holds a saved lineup.");
    return;
  }
  let warned = false;
  if (!mine) {
    const c = X.ctx(),
      out = outNamesOfCtx(c);
    const base = l.orig ?? l.slots; // the names kept with the lineup line up with the men as saved
    const men = l.slots.map(
      (x) => c.byId.get(x) ?? { dk_id: x, stale: true, name: l.names?.[base.indexOf(x)] ?? null },
    );
    men.forEach((m) => {
      if (m.stale && m.name) m.out = out.has(String(m.name).trim().toLowerCase());
    });
    const bad = offBoardMen(men);
    if (bad.length && !confirmed) {
      P.spotWarn = { id: String(id), spot, names: bad.map(offBoardLabel) };
      P.spotMenu = String(id);
      own.render(X);
      return;
    }
    warned = men.some((m) => m.stale); // the server wants the yes for any man not on the board; an Out one is sent with it, unasked (Adam 12-24)
  }
  P.spotWarn = null;
  P.spotMenu = null;
  P.spotText = null;
  P.spotUndo = null; // a single change ends the offer to undo the last Assign in order
  // Taking a spot another lineup holds says so and can be undone with the same Undo bar Assign in order uses.
  const prior =
    !mine && before[spot]?.lineup_id != null && before[spot].lineup_id !== String(id)
      ? P.saved.find((x) => String(x.id) === before[spot].lineup_id)
      : null;
  const tookFrom = prior
    ? savedLabel(prior, P.svNames, P.saved)
    : before[spot]?.lineup_id != null && !mine && before[spot].lineup_id !== String(id)
      ? "a deleted lineup"
      : null;
  P.spots = {
    ...before,
    [spot]: mine
      ? { ...EMPTY_SPOT }
      : { lineup_id: String(id), slots: [...l.slots], assigned_at: new Date().toISOString() },
  };
  own.render(X);
  const body = mine
    ? { release: spot, lineup_id: String(id) }
    : { assign: { spot, lineup_id: String(id), ...(warned ? { confirmed: true } : {}) } };
  sendSpot(
    X,
    slate,
    body,
    own,
    tookFrom
      ? {
          was: before[spot].lineup_id,
          onOk: (out) => {
            P.spotUndo = {
              before,
              after: out.spots,
              text: `${spot} was ${tookFrom}'s; it now holds ${savedLabel(l, P.svNames, P.saved)}, and ${tookFrom} has no spot there.`,
            };
            own.render(X);
          },
        }
      : { was: before[spot]?.lineup_id ?? null },
  );
}

/** Save on a swapped saved card: the swap becomes a new saved lineup and the old card goes back to its saved men. A spot the old
 *  lineup holds stays on it (the spot file keeps the saved men); the page says so and offers a one-click move, never moves it itself. */
export async function saveSwapped(X, id, own) {
  const { P } = X,
    l = P.saved.find((x) => String(x.id) === String(id)),
    slate = X.ctx().name;
  if (!l) return;
  const had = new Set(P.saved.map((x) => String(x.id))),
    held = heldSpots(P.spots, l.id);
  // Every man is pinned where the card shows him, so the swap changes one man and the server moves nobody; a Late lineup keeps its record.
  const held0 = heldOf(l.late, l.slots),
    body = {
      slots: l.slots,
      mode: l.mode,
      pinned: pinAll(l.slots),
      ...(held0 ? { late: held0 } : {}),
      ...(l.built_on ? { built_on: l.built_on } : {}),
    };
  let kept = false;
  const took = await savedCall(X, body, "save the lineup", own, (out) => {
    kept = out.kept?.length > 0;
  });
  if (!took || X.ctx().name !== slate) return; // a refused save leaves the swap as it is; the page moved to another slate while the save was out: nothing here belongs to the new one
  if (kept) return; // "Not saved": the same men sit on a spot in other slots, so his swap stays on the card with its Save (second money review 12-15, item 3)
  const made = P.saved.find((x) => !had.has(String(x.id)));
  if (!P.saved.some((x) => String(x.id) === String(l.id))) return; // the old card is gone from the list
  // Nothing new was stored (the swap equals a lineup already saved, as the toast said): the card goes back to the men it has saved, so it agrees with the file.
  P.saved = P.saved.map((x) =>
    String(x.id) === String(l.id) ? { ...x, slots: x.orig ?? x.slots, orig: undefined, swapped: false } : x,
  );
  if (made && held.length) {
    P.spotMove = { fromId: String(l.id), toId: String(made.id), spots: held };
    X.toast(`${held.join(", ")} ${held.length === 1 ? "is" : "are"} still on the old lineup.`);
  }
  own.render(X);
}

/** Assign in order from a click: a failure is said, never left as an unhandled promise. */
export function runOrder(X, own, opts) {
  assignInOrder(X, own, opts).catch((e) => {
    console.warn("Assign in order failed:", e.message);
    X.toast(`Assign in order failed: ${e.message}`, "err");
  });
}
