// The Late Swap panel's click, change and input handlers, moved out of lsw-main.js.
import { livePicks } from "./lsw-common.js?v=fb2d0c339fe3";
import { backupLabels, backupMode } from "./lsw-all.js?v=fb2d0c339fe3";
import { rangeBetween, numberInOrder, screenOrder, emptyRowIds, contestGroups } from "./lsw-maps.js?v=fb2d0c339fe3";
import { gameToggleBody } from "./lsw-games.js?v=fb2d0c339fe3";
import { byLineupClick, byLineupChange } from "./lsw-lineups.js?v=fb2d0c339fe3";
import { resetFlow } from "./lsw-reset.js?v=fb2d0c339fe3";
import {
  $,
  L,
  root,
  fileInput,
  open,
  noApi,
  boardState,
  load,
  act,
  idsOfAlert,
  render,
  askSpot,
  doExport,
  beforeMap,
  afterUpload,
  loadSaved,
  scopeOf,
  manName,
  mapAction,
  fillSpots,
  undoFillSpots,
  askGo,
} from "./lsw-main.js?v=fb2d0c339fe3";

export async function onClick(e) {
  const t = e.target.closest("[data-lsw]");
  if (!t || !open) return;
  const d = t.dataset,
    M = L.M,
    a = d.lsw;
  const go = (s) => {
    L.screen = s;
    L.msg = null;
    L.banner = null;
    L.ask = null;
    L.exportAsk = null;
    render();
    window.scrollTo(0, 0);
    if (s === "lineups") loadSaved().then(render);
  };
  switch (a) {
    case "go":
      return go(d.s);
    case "goMaps":
      return go("entries");
    case "goAll":
      return go("all");
    case "chooseFile":
      return fileInput.click();
    case "useUpload": {
      const before = beforeMap();
      const j = await act({ op: "useUpload", file: d.file });
      if (j && !j.refused) afterUpload(j, before);
      return;
    }
    case "dismissMsg":
      L.msg = null;
      return render();
    case "dismissBanner":
      L.banner = null;
      return render();
    case "dismissNotes":
      return void (await act({ op: "dismissNotes", notes: L.drawnNotes ?? [] })); // the notes on the screen, not any that came after
    case "askGo":
      return void (await askGo());
    case "askCancel":
      L.ask = null;
      return render();
    case "syncGo": {
      const p = M.pendingSpots.find((x) => x.spot === d.spot);
      if (!p) return;
      return void (await act(
        { op: "syncConfirm", spot: d.spot, confirmOut: true, confirmMen: idsOfAlert(p) },
        { label: `Lineups tab lineup for ${d.spot}` },
      ));
    }
    case "keepTaken":
      return void (await act({ op: "keepTakenBack", spot: d.spot }, { label: `Keep ${d.spot} as it is` }));
    case "keepAllTaken": {
      for (const p of M.pendingSpots.filter((x) => x.takenBack)) {
        const j = await act({ op: "keepTakenBack", spot: p.spot }, { label: `Keep ${p.spot} as it is` });
        if (!j || j.refused) return; // the refusal is on the screen; the spots not reached still ask
      }
      return;
    }
    case "resetAllTaken": {
      const all = M.pendingSpots.filter((x) => x.takenBack && x.canReset),
        asks = [],
        stuck = [];
      let done = 0;
      for (const p of all) {
        const body = { op: "undoSpot", spot: p.spot };
        const j = await act(body);
        if (!j || j.refused) return;
        L.ask = null; // collected here: one question left on the screen would hide the others
        const o = j.outcomes?.[0];
        if (j.confirms?.length) asks.push({ body, confirm: j.confirms[0] });
        else if (o?.status === "flagged") stuck.push(`${p.spot}: ${o.reason}`);
        else done += 1;
      }
      L.askMany = asks;
      const names = asks.map((q) => q.body.spot);
      const need = names.length
        ? `; ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} need` : `${names[0]} needs`} your answer`
        : "";
      L.msg = {
        kind: names.length || stuck.length ? "warn" : "ok",
        text: `Reset ${done} of ${all.length}${need}${stuck.length ? `; not reset: ${stuck.join("; ")}` : ""}.`,
      };
      return render();
    }
    case "askOne": {
      const q = (L.askMany ?? []).find((x) => x.body.spot === d.spot);
      if (!q) return;
      L.askMany = L.askMany.filter((x) => x !== q);
      return void (await act(
        { ...q.body, confirmOut: true, confirmMen: idsOfAlert(q.confirm) },
        { label: `Reset ${d.spot} to its upload` },
      ));
    }
    case "unassignAll": {
      const held = M.entries.filter((x) => !x.noSpot);
      if (!held.length) return;
      return void (await mapAction(
        { op: "mapSet", pairs: held.map((x) => [x.entryId, null]), newSpots: [] },
        `Unassigned all ${held.length} ${held.length === 1 ? "row" : "rows"}`,
      ));
    }
    case "confirmMan":
      return void (await act({ op: "confirmMan", spot: d.spot, man: d.man }));
    case "reload":
      return load();
    case "pick": {
      if (e.shiftKey && L.lastPick != null)
        for (const id of rangeBetween(screenOrder(M), L.lastPick, d.id)) L.sel.add(id); // a range in the order the rows are drawn, from the last row clicked
      else L.sel.has(d.id) ? L.sel.delete(d.id) : L.sel.add(d.id);
      L.lastPick = d.id;
      return render();
    }
    case "pickAll": {
      const all = M.entries.every((x) => L.sel.has(x.entryId));
      L.sel = all ? new Set() : new Set(M.entries.map((x) => x.entryId));
      return render();
    }
    case "pickGroup": {
      const g = contestGroups(M).find((x) => x.key === d.key);
      if (!g) return;
      const all = g.entries.every((x) => L.sel.has(x.entryId));
      for (const x of g.entries) all ? L.sel.delete(x.entryId) : L.sel.add(x.entryId);
      return render();
    }
    case "selectUnmapped":
      L.sel = new Set(emptyRowIds(M));
      return render();
    case "fill":
    case "numberInOrder": {
      const byId = new Map(M.entries.map((x) => [x.entryId, x]));
      const rows = screenOrder(M)
        .filter((id) => L.sel.has(id))
        .map((id) => byId.get(id)); // the order the rows are drawn, not the file's
      if (!rows.length) return;
      let spot = $("lswFill").value,
        newSpots = [];
      if (!spot) {
        L.msg = { kind: "warn", text: "Choose a spot first." };
        return render();
      }
      if (spot === "__new") {
        spot = askSpot();
        if (!spot) return;
        if (!M.spots.some((s) => s.name === spot)) newSpots = [spot];
      }
      const none = spot === "__none"; // Unassign: the selected rows lose their spots in one click
      if (!none) L.fillSpot = spot;
      let pairs;
      if (a === "fill") pairs = rows.map((x) => [x.entryId, none ? null : spot]);
      else {
        // consecutive spots in row order, from the spot picked: only spots that exist, and none are made
        const n = numberInOrder(
          rows.map((x) => x.entryId),
          M.spots.map((s) => s.name),
          spot,
        );
        if (n.unknown) {
          L.msg = { kind: "warn", text: `${spot} is a new name; Number in order uses spots that already exist.` };
          return render();
        }
        if (n.short) {
          L.msg = {
            kind: "warn",
            text: `There ${n.short === 1 ? "is 1 spot" : `are ${n.short} spots`} too few: ${rows.length} rows from ${spot} need ${rows.length} spots and only ${n.have} exist. Nothing was changed.`,
          };
          return render();
        }
        pairs = n.pairs;
        newSpots = n.created;
      }
      return void (await mapAction(
        { op: "mapSet", pairs, newSpots },
        a !== "fill"
          ? `Numbered ${rows.length} rows from ${spot}${newSpots.length ? `; new spots: ${newSpots.join(", ")}` : ""}`
          : none
            ? `Unassigned ${rows.length} ${rows.length === 1 ? "row" : "rows"}`
            : `Filled ${rows.length} into ${spot}`,
      ));
    }
    case "fillSpots":
      return void (await fillSpots());
    case "autoFill":
      return void (await mapAction({ op: "autoFill" }, "Auto-filled"));
    case "reassignAll":
    case "resetEntries":
      return void (await resetFlow(a, { L, act, render })); // Adam 6:30 PM 11-19; each asks first (lsw-reset.js)
    case "undoFill": {
      const u = L.fillUndo;
      if (!u) return;
      if (u.lineups) return void (await undoFillSpots());
      const j = await act({
        op: "mapSet",
        pairs: u.prior,
        restoreProposals: u.priorProposals,
        dropRows: u.madeRows,
        mapFp: L.M.mapFp,
        newSpots: [...new Set(u.prior.map((p) => p[1]).filter(Boolean))],
      }); // the exact earlier map, even a spot that has since emptied
      if (j && !j.refused) {
        L.fillUndo = null;
        L.msg = { kind: "ok", text: "Undone: every row has the spot it had before the fill." };
        render();
      }
      return;
    }
    case "acceptProposals":
      return void (await act({ op: "acceptProposals" }));
    case "newSpot": {
      const n = askSpot();
      if (n) {
        L.ask = null;
        L.assignFor = n;
        await loadSaved();
        L.msg = { kind: "ok", text: `${n} is new: pick a lineup for it below, then assign entries to it on the left.` };
        render();
      }
      return;
    }
    case "changeLineup":
      L.ask = null;
      L.assignFor = L.assignFor === d.spot ? null : d.spot;
      if (L.assignFor) await loadSaved();
      return render();
    case "useLineup": {
      if (L.ask?.body.op === "setLineup" && String(L.ask.body.lineupId) === d.id) return void (await askGo()); // the same lineup again is the go-ahead
      L.ask = null;
      const spot = L.assignFor;
      if (!spot) return;
      await act({ op: "setLineup", spot, lineupId: d.id }, { label: `${spot} and saved lineup ${d.id}` });
      return render();
    }
    case "scope":
      L.blunt.scope = d.scope;
      return render();
    case "filter":
      L.filter = d.f;
      return render();
    case "spotPage":
      L.spotPage = Math.max(0, (L.spotPage ?? 0) + Number(d.dir));
      return render(); // the by-spot tables show 12 spots at a time (lsw-all.js)
    case "remove":
    case "removeBackup": {
      const scope = scopeOf(L.blunt, M);
      if (!scope) {
        L.msg = { kind: "warn", text: "No spot on the screen holds that man now; pick him again." };
        return render();
      }
      const lab =
        a === "removeBackup" ? backupLabels(M, backupMode(M, L.blunt)).find((x) => x.label === L.backupText) : null;
      if (a === "removeBackup" && !lab) {
        L.msg = { kind: "warn", text: "Pick the backup from the list." };
        return render();
      }
      return void (await act(
        { op: "remove", man: L.blunt.man, ...(lab ? { backup: lab.id } : {}), scope, ...boardState() },
        { label: lab ? `Remove ${manName(L.blunt.man)}, lock ${lab.label}` : `Remove ${manName(L.blunt.man)}` },
      ));
    }
    case "gameToggle":
      return void (await act(gameToggleBody(M, d.game)));
    case "undoAll":
      return void (await act({ op: "undoAll" }, { label: "Undo all" }));
    case "undoSpot":
      return void (await act({ op: "undoSpot", spot: d.spot }, { label: `Undo ${d.spot}` }));
    case "allow":
      return void (await act({ op: "allow", spot: d.spot, man: d.man }));
    case "openSpot":
      L.spot = d.spot;
      L.swapSlot = null;
      return go("spot");
    case "swapOpen":
      L.swapSlot = d.slot;
      return render();
    case "swapClose":
      L.swapSlot = null;
      return render();
    case "swapSort":
      L.swapSort = d.k;
      return render();
    case "swapUse": {
      const slot = L.swapSlot,
        spot = d.spot;
      const j = await act({ op: "swap", spot, slot, inId: d.id }, { label: `Swap ${slot} in ${spot}` });
      if (j && !j.refused && !j.confirms?.length && j.outcomes?.[0]?.status !== "flagged") L.swapSlot = null;
      return render();
    }
    case "slotReset": {
      const s = M.spots.find((x) => x.name === d.spot)?.slots.find((x) => x.slot === d.slot);
      if (s?.at_upload_id == null) return;
      return void (await act(
        { op: "swap", spot: d.spot, slot: d.slot, inId: s.at_upload_id },
        { label: `Reset ${d.slot} in ${d.spot}` },
      ));
    }
    case "resetSpot":
      return void (await act({ op: "undoSpot", spot: d.spot }, { label: `Reset ${d.spot} to its upload` }));
    case "exportChanged":
      return doExport("changed");
    case "exportAll":
      return doExport("all");
    case "pickSpot":
      L.exportPick.has(d.spot) ? L.exportPick.delete(d.spot) : L.exportPick.add(d.spot);
      return render();
    case "exportSpots": {
      const live = livePicks(L.exportPick, L.M.spots);
      L.exportPick = new Set(live);
      if (!live.length) {
        L.msg = { kind: "warn", text: "Pick a spot that is still on the screen." };
        return render();
      }
      return doExport("changed", live);
    } // a spot removed since it was picked is not sent
    case "exportGo": {
      const x = L.exportAsk;
      if (x && Date.now() - x.armedAt >= 500) return doExport(x.kind, x.spots, { confirmed: true });
      return;
    } // armed half a second, like the other go-aheads
    case "exportCancel":
      L.exportAsk = null;
      return render();
    default:
      await byLineupClick(a, d, { L, M, act, render, boardState, noApi });
  }
}

export async function onChange(e) {
  const t = e.target;
  if (t.tagName === "SELECT") t.blur(); // a menu is let go of when it has been used, so polls and redraws are not held back by it
  if (t.dataset.lswIn) return void (await byLineupChange(t, { L, M: L.M, act, render, boardState }));
  if (t.dataset.lswSel === "entrySpot") {
    let spot = t.value;
    if (spot === "__new" && !(spot = askSpot())) return render();
    L.moved.add(t.dataset.id);
    return void (await act({ op: "assign", entryIds: [t.dataset.id], spot: spot || null }));
  }
  if (t.id === "lswMan") {
    L.blunt.man = t.value;
    const m = L.M.spots.filter((s) => s.slots.some((x) => x.dk_id === t.value));
    L.blunt.spot = m[0]?.name ?? L.blunt.spot;
    return render();
  }
  if (t.id === "lswScopeSpot") {
    L.blunt.spot = t.value;
    return render();
  }
  if (t.id === "lswFill") L.fillSpot = t.value;
  if (t.dataset.lswSel === "lineupPick") {
    // a saved lineup picked for a spot: the engine decides, and asks first about an Out man
    if (!t.value) return;
    L.ask = null;
    L.assignFor = t.dataset.spot;
    return void (await act(
      { op: "setLineup", spot: t.dataset.spot, lineupId: t.value },
      { label: `${t.dataset.spot} and saved lineup ${t.value}` },
    ));
  }
}

export function onInput(e) {
  if (e.target.dataset?.lswIn) return void byLineupChange(e.target, { L, M: L.M, act, render, boardState });
  if (e.target.id !== "lswBackup") return;
  L.backupText = e.target.value;
  const lab = backupLabels(L.M, backupMode(L.M, L.blunt)).find((x) => x.label === L.backupText);
  L.blunt.backup = lab?.id ?? "";
  const b = root.querySelector('[data-lsw="removeBackup"]'); // the button's state follows the box without a redraw, which would lose the caret
  if (b) b.disabled = !(lab && L.blunt.man && !L.busy);
}
