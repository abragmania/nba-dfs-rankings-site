// The Late Swap panel's export, file read, upload and name-mapping flow, moved out of lsw-main.js.
import { scopeFor } from "./lsw-all.js?v=6c310d7a5ef3";
import { onSite } from "./site-ro.js?v=6c310d7a5ef3";
import { poolFor } from "./lsw-common.js?v=6c310d7a5ef3";
import { planFill, fillWords } from "./fill-spots.js?v=6c310d7a5ef3";
import { loadSavedNames, namesOf as cardNames } from "./saved-panel.js?v=6c310d7a5ef3";
import { fresh, L, epoch, request, take, load, act, idsOfAlert, render, landing } from "./lsw-main.js?v=6c310d7a5ef3";

// ---------- actions ----------
const nameOk = (n) => typeof n === "string" && n.trim().length > 0 && n.trim().length <= 40;
export function askSpot() {
  const n = window.prompt("Name the new spot (for example GPP #3)");
  return nameOk(n) ? n.trim() : null;
}
const download = (text, name) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
const namesOf = (list) => list.map((x) => `${x.contestName} ${x.entryId}`).join("; ");

/** An export. The page sends the fingerprint of what it drew; a screen that is behind is redrawn and nothing is downloaded. */
export async function doExport(kind, spots = null, { confirmed = false } = {}) {
  if (L.busy || !L.M) return;
  if (!confirmed && L.M.spots.some((s) => s.alert)) {
    L.exportAsk = { kind, spots, armedAt: Date.now() };
    setTimeout(render, 520);
    return render();
  } // a spot holds a man off the board: said first, on every path
  L.exportAsk = null;
  const mine = epoch;
  L.busy = true;
  try {
    const j = await request({ op: "export", kind, fp: L.drawnFp ?? L.M.fp, ...(spots ? { spots } : {}) }); // the fingerprint of what the page last drew
    if (mine !== epoch) return; // another slate is on show: no file, and its flags are not ours
    if (j.discarded) {
      L.busy = false;
      return render();
    }
    if (j.stale) {
      take(j);
      L.msg = {
        kind: "warn",
        text: "The screen was behind (a pull or a change came in). It has been redrawn: look it over and click Export again.",
      };
      L.busy = false;
      return render();
    }
    const x = j.export;
    if (!x.text)
      L.msg = {
        kind: "warn",
        text: `Nothing to export: ${x.heldBack.length ? `${x.heldBack.length} ${kind === "all" ? "" : "changed "}${x.heldBack.length === 1 ? "entry" : "entries"} failed a check. ${x.heldBack[0].reasons?.[0] ?? ""}`.trim() : "no entry differs from the upload."}`,
      };
    else {
      L.lastFile = x.fileName;
      download(x.text, x.fileName);
      // on the public site the route runs in the browser over a stand-in disk, so a kept copy "on this machine" would be untrue: only the download is said there
      const where =
        x.savedPath && !onSite()
          ? `saved on this machine at ${x.savedPath}; your browser also downloaded it to its own downloads folder`
          : `your browser downloaded it to its own downloads folder${x.saveError ? ` (a copy could not be kept on this machine: ${x.saveError})` : ""}`;
      const parts = [`${x.written} ${x.written === 1 ? "entry" : "entries"} written to ${x.fileName}, ${where}`];
      if (x.heldBack.length)
        parts.push(
          `${x.heldBack.length} left out for failing a check: ${namesOf(x.heldBackNames)} (${String(x.heldBack[0].reasons?.[0] ?? "see Export").replace(/\.$/, "")})`,
        ); // the first reason in words: who and what (landmine 7, 12-15); the Export tab gives each entry's own
      if (x.leftOut.length) parts.push(`${x.leftOut.length} left out for having no lineup: ${namesOf(x.leftOutNames)}`);
      if (x.alerts?.length) parts.push(`${x.alerts.map((a) => `${a.spot}: ${a.alert.text}`).join(" ")}`);
      L.msg = { kind: x.alerts?.length ? "warn" : "ok", text: `${parts.join("; ")}.` };
    }
    L.lastMs = { server: j.ms, trip: j.roundTrip };
  } catch (e) {
    if (mine !== epoch) return;
    L.msg = { kind: "err", text: e.message };
  }
  L.busy = false;
  await load(true);
}

/** A file chosen or dropped, on any screen. */
export function readFile(file) {
  if (!file) return;
  if (L.busy) {
    L.msg = { kind: "warn", text: "Another action is still running; drop the file again when it has finished." };
    return render();
  }
  const r = new FileReader();
  r.onload = async () => {
    L.upMsg = null;
    L.upName = file.name;
    const before = beforeMap();
    const j = await act({ op: "upload", text: String(r.result), fileName: file.name });
    if (!j) return;
    if (j.refused) {
      L.upMsg = j.refused;
      return render();
    } // act has put the same words on every screen
    afterUpload(j, before);
  };
  r.onerror = () => {
    L.msg = { kind: "err", text: `The file could not be read: ${r.error?.message ?? "unknown error"}` };
    render();
  };
  r.readAsText(file);
}
/** Which entries were changed from their upload before a fresh file came in: Map entryId -> changed. Empty on a first upload. */
export const beforeMap = () => new Map((L.M?.entries ?? []).map((e) => [e.entryId, e.changed]));

/**
 * A fresh DraftKings file came in (dropped on any screen, or chosen). Spots are kept by the engine; the screen stays where it is (a first
 * upload goes to Maps) and says plainly what changed: entries new, gone, and now matching their spot (they were edited here and the
 * file now holds the edit).
 */
export function afterUpload(j, before) {
  const first = !before.size,
    rep = j.report;
  L.sel = new Set();
  L.fillUndo = null;
  L.lastPick = null; // a new file clears the selection and the one-step undo
  const fresh = (rep?.added ?? []).filter((a) => !a.returned),
    back = (rep?.added ?? []).filter((a) => a.returned); // an entry that was missing from one file and is back keeps its spot: it is not new
  L.newIds = first ? new Set() : new Set(fresh.map((a) => a.entryId));
  L.backIn = new Map(back.filter((a) => a.returnedTo).map((a) => [a.entryId, a.returnedTo]));
  if (first)
    L.screen = "entries"; // a first upload of a slate starts at tab 1
  else if (L.screen === "upload") L.screen = landing(L.M);
  L.msg = null;
  if (first || !rep) {
    L.msg = { kind: "ok", text: `${L.M.entries.length} entries read.` };
    return render();
  }
  const matching = L.M.entries.filter((e) => before.get(e.entryId) === true && !e.changed && !e.noSpot);
  // One line of counts; a count above zero adds a line naming the entries.
  const summary = `${fresh.length} new, ${back.length} back, ${rep.gone.length} gone, ${matching.length} now match their spot, ${rep.kept.length} kept`;
  const lines = [
    fresh.length &&
      `New: ${fresh.map((a) => `${a.contestName}${a.proposedSpot ? ` (matches ${a.proposedSpot})` : " (no lineup assigned)"}`).join("; ")}`,
    back.length &&
      `Back, with the spot they had: ${back.map((a) => `${a.contestName} ${a.entryId} in ${a.returnedTo ?? "no spot"}`).join("; ")}`,
    rep.gone.length &&
      `Gone from the file: ${rep.gone.map((g) => `${g.contestName} ${g.entryId}${g.spot ? ` (was in ${g.spot})` : ""}`).join("; ")}`,
    matching.length && `Now match their spot: ${matching.map((e) => `${e.contestName} ${e.entryId}`).join("; ")}`,
    (rep.atUploadUnknown ?? []).length &&
      `What these spots held at upload is not known: ${rep.atUploadUnknown.map((u) => `${u.spot} (${u.reason})`).join("; ")}`,
    (rep.oddIds ?? []).length && `Rows with an Entry ID that is not a number were skipped: ${rep.oddIds.join(", ")}`,
  ].filter(Boolean);
  L.banner = { title: "Fresh DraftKings file read", summary, lines, outcomes: [] };
  render();
}

export async function loadSaved() {
  const mine = epoch,
    slate = L.slate; // an answer for another slate is thrown away: a wrong lineup id must never reach a spot
  let saved = [],
    err = null;
  try {
    const r = await fetch(`/api/slate/${encodeURIComponent(slate)}/lineups`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
    saved = j.lineups ?? [];
  } catch (e) {
    err = `The saved lineups could not be read: ${e.message}`;
  }
  if (mine !== epoch) return;
  L.saved = saved;
  L.savedErr = err;
  try {
    L.svNames = cardNames(
      saved,
      loadSavedNames((fn) => fn(), slate),
    );
  } catch (e) {
    console.warn("Saved lineup names unreadable here:", e.message);
    L.svNames = null;
  } // the names the Lineups tab shows (Lineup A, B, C or what Adam typed)
  L.savedLoaded = true;
}

export const scopeOf = (b, M) => scopeFor(M, b);
export function manName(id) {
  for (const s of L.M.spots) for (const x of s.slots) if (x.dk_id === id && x.man) return x.man.name;
  return L.M.pool.find((p) => p.dk_id === id)?.name ?? L.M.removals.find((r) => r.id === id)?.name ?? id;
}
const spotsUrl = () => `/api/slate/${encodeURIComponent(L.slate)}/spots`;
/** The Lineups tab's spots file as the server holds it now, or one change sent to it. */
async function spotsFile(body) {
  const r = await fetch(
    spotsUrl(),
    body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined,
  );
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
  return j.spots ?? {};
}

/** Puts back what the last fill changed: each spot to the lineup it held (his uploaded one, or none) and the Lineups tab's spots to what
 *  they were. The spots here go first, so a Cancel on the after-export ask changes nothing. */
export async function undoFillSpots() {
  const u = L.fillUndo;
  if (L.busy || !u?.lineups) return;
  const mine = epoch;
  const stamps = Object.fromEntries(u.spots.map((s) => [s, u.before[s]?.assigned_at ?? null]));
  const j = await act({ op: "unfill", spots: u.spots, stamps }, { label: "Undo the fill" });
  if (!j || j.refused || mine !== epoch) return;
  L.fillUndo = null;
  L.busy = true;
  try {
    await spotsFile({ restore: { spots: u.before, expect: u.after } });
    if (mine !== epoch) return;
    L.busy = false;
    await load(true);
    const stuck = (j.outcomes ?? []).filter((o) => o.status === "flagged").map((o) => `${o.spot} (${o.reason})`);
    L.msg = stuck.length
      ? { kind: "warn", text: `Undone, except ${stuck.join(", ")}.` }
      : { kind: "ok", text: "Undone: every spot holds what it held before the fill." };
  } catch (e) {
    if (mine !== epoch) return;
    L.busy = false;
    L.msg = {
      kind: "err",
      text: `The spots here are back, but the Lineups tab's spots could not be put back: ${e.message}`,
    };
  }
  render();
}

/** Every spot on his uploaded lineup, or on none, takes a saved lineup at once (fill-spots.js). Each goes the way the spot's own menu sends
 *  it, so the after-export ask and the engine's checks hold. It is not all or nothing: the first one refused stops the run and says how far it
 *  got, and Undo covers the spots already changed. */
export async function fillSpots() {
  if (L.busy || !L.M) return;
  const mine = epoch;
  await loadSaved();
  if (mine !== epoch) return;
  if (L.savedErr) {
    L.msg = { kind: "err", text: L.savedErr };
    return render();
  }
  const pools = new Map();
  const pool = (mode) => {
    if (!pools.has(mode)) pools.set(mode, new Map(poolFor(L.M, mode).map((p) => [p.dk_id, p])));
    return pools.get(mode);
  };
  // A spot waiting on a lineup from the Lineups tab is one he set, though it still reads as uploaded here.
  const waiting = new Set((L.M.pendingSpots ?? []).map((p) => p.spot));
  const spots = L.M.spots.map((s) => ({
    name: s.name,
    mode: s.mode,
    lineup: s.slots.map((x) => x.dk_id),
    free: (s.blank || s.source?.kind === "upload") && !waiting.has(s.name),
  }));
  const plan = planFill({ spots, saved: L.saved, pool });
  let before;
  try {
    before = await spotsFile();
  } catch (e) {
    L.msg = { kind: "err", text: `No spot was filled: ${e.message}` };
    return render();
  }
  const done = [];
  let stopped = null;
  for (const a of plan.assignments) {
    const busy = L.busy;
    const j = await act({ op: "setLineup", spot: a.spot, lineupId: a.lineup_id });
    if (mine !== epoch) return;
    if (!j || j.refused || j.confirms?.length) {
      const why =
        j?.refused ??
        (j
          ? `${a.spot} asks for your go-ahead`
          : busy
            ? "another action was still running"
            : (L.msg?.text ?? "it got no answer"));
      stopped = `${done.length} of ${plan.assignments.length} spots were filled, then it stopped at ${a.spot}: ${why}`;
      break;
    }
    done.push(a.spot);
  }
  L.fillUndo = null;
  if (done.length) {
    try {
      L.fillUndo = { lineups: true, spots: done, before, after: await spotsFile(), text: `Filled ${done.join(", ")}.` };
    } catch (e) {
      stopped = `${stopped ?? fillWords(plan)} There is no Undo: ${e.message}`;
    }
    if (mine !== epoch) return;
  }
  L.msg = stopped
    ? { kind: "err", text: stopped }
    : {
        kind:
          plan.empty.length || plan.out || plan.asSet.length || plan.twice.length || plan.holdsOut.length
            ? "warn"
            : "ok",
        text: fillWords(plan),
      };
  render();
}

/** A change of the map in one call (Fill, Number in order, Auto-fill): the answer says what it did and keeps what was there for Undo. */
export async function mapAction(body, label) {
  const j = await act({ ...body, mapFp: L.M.mapFp });
  if (!j || j.refused || !j.mapResult) return j;
  const r = j.mapResult,
    over =
      r.overwritten && !body.pairs?.every((p) => p[1] === null)
        ? `; ${r.overwritten} ${r.overwritten === 1 ? "row" : "rows"} already had a spot and got the new one`
        : "";
  const made = r.created?.length ? `. New spots: ${r.created.join(", ")}` : "";
  const what = body.op === "autoFill" ? `${label} ${r.count} empty rows: ${r.summary}${made}` : `${label}${over}`;
  L.fillUndo = { prior: r.prior, priorProposals: r.priorProposals ?? {}, madeRows: r.madeRows ?? [], text: what };
  L.sel = new Set();
  for (const [id] of body.op === "mapSet" ? body.pairs : []) L.moved.add(id);
  L.msg = null;
  render();
  return j;
}

export const askGo = () => {
  const a = L.ask;
  if (!a || Date.now() - a.armedAt < 500) return Promise.resolve(null); // a double click on the armed button does nothing
  const ids = [...new Set(a.confirms.flatMap(idsOfAlert))];
  L.ask = null;
  return act({ ...a.body, confirmOut: true, confirmMen: ids }, { label: "Go-ahead" });
};
