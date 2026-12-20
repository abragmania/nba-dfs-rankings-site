// The Late Swap panel's export, file read, upload and name-mapping flow, moved out of lsw-main.js.
import { scopeFor } from "./lsw-all.js";
import { loadSavedNames, namesOf as cardNames } from "./saved-panel.js";
import { fresh, L, epoch, request, take, load, act, idsOfAlert, render, landing } from "./lsw-main.js";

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
  } // a spot holds an Out man: said first, on every path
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
        text: `Nothing to export: ${x.heldBack.length ? `${x.heldBack.length} changed ${x.heldBack.length === 1 ? "entry" : "entries"} failed a check. ${x.heldBack[0].reasons?.[0] ?? ""}`.trim() : "no entry differs from the upload."}`,
      };
    else {
      L.lastFile = x.fileName;
      download(x.text, x.fileName);
      const where = x.savedPath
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
    L.svNames = cardNames(saved,loadSavedNames((fn) => fn(), slate));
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
/** A change of the map in one call (Fill, Number in order, Auto-fill): the answer says what it did and keeps what was there for Undo. */
export async function mapAction(body, label) {
  const j = await act({ ...body, mapFp: L.M.mapFp });
  if (!j || j.refused || !j.mapResult) return j;
  const r = j.mapResult,
    over = r.overwritten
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
