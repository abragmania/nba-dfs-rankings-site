// The saved lineups' page side (the cards are drawn by lineups-tab.js): the not-legal tag, Load, Delete and the tick for Download DK
// CSV, a card's name and letter, and the read of a slate's saved list from the server. The panel's own render, POST helper and CSV step come in as `own`, so this file never imports panel.js back.
import { esc, isoToEastern } from "./board-util.js?v=3bb7914d49c2";
import { CONFIRM } from "./confirm.js?v=3bb7914d49c2";

/** A saved lineup the server judged not legal against tonight's slate file (its `legal` and `reasons`); "" when legal. */
export function illegalTag(l) {
  if (l?.legal !== false) return "";
  return `<em class="unp ill" title="${esc((l.reasons ?? []).join(" "))}">${l.stale ? "off this slate" : "not legal now"}</em>`;
}

/** The saved lineups ticked for the DK file, as they are listed; a tick on a lineup no longer saved counts for nothing. */
export const pickedSaved = (P) => [...P.saved].reverse().filter((l) => P.savedPick?.has(l.id));

// A saved card's name and letter (standard D8). The name is the viewer's own words, kept with the lineup on the server (slate/store.js
// nameLineups), so it follows him to his other computer; this browser's storage keeps a copy, and a name it held from before the server kept
// them goes up once. The letter follows the order saved. An unnamed card reads Lineup and its letter.
export const NAME_MAX = 40;
/** The longest label put on many lineups at once (Adam 12-23): a short chip on each card. The server checks it with this same number (slate/store.js). */
export const TAG_MAX = 20;
const namesKey = (slate) => `nbaboard.saved.names.${slate}`;
/** The stored names made safe: only short text under an id. */
export function cleanSavedNames(saved) {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  return Object.fromEntries(
    Object.entries(saved).filter(([, n]) => typeof n === "string" && n.trim() && n.length <= NAME_MAX),
  );
}
export const loadSavedNames = (tryStore, slate) =>
  cleanSavedNames(tryStore(() => JSON.parse(localStorage.getItem(namesKey(slate)) ?? "null")));

/** The names of the saved lineups by id: the one kept with the lineup (none when he took it off there), else this browser's. Pure. */
export const namesOf = (lineups, kept) =>
  Object.fromEntries(
    lineups.map((l) => [l.id, typeof l.label === "string" ? l.label : kept?.[l.id]]).filter(([, n]) => n),
  );

/** The tag for the card at place i in the order saved: A to Z, then AA, AB. */
export function savedLetter(i) {
  const first = Math.floor(i / 26);
  return (first ? String.fromCharCode(64 + first) : "") + String.fromCharCode(65 + (i % 26));
}

/** A saved lineup's letter: from the server's id, never reused, so a delete moves no other card's letter; an id that is not a
 *  number falls back to its place in the list. */
export const savedLetterOf = (l, saved) =>
  savedLetter(/^[1-9]\d*$/.test(String(l.id)) ? Number(l.id) - 1 : saved.indexOf(l));

/** The saved list as the server answered it, with the page-only swaps kept (by id): a swap made on a saved card stays until it is
 *  saved or the page is left, however often the list is read again. `orig` is the server's copy as it is now (a Late save may have
 *  updated its slots, 12-15). A lineup the server no longer has is gone. */
export function keepSwaps(prev, next) {
  const swapped = new Map((prev ?? []).filter((l) => l.swapped).map((l) => [String(l.id), l]));
  return next.map((l) =>
    swapped.has(String(l.id)) ? { ...l, slots: swapped.get(String(l.id)).slots, orig: l.slots, swapped: true } : l,
  );
}

/** Closes the name box: "save" keeps what was typed (an empty box goes back to the plain name), anything else drops it. */
function endName(X, how) {
  const { P } = X,
    e = P.svEdit;
  if (!e) return;
  P.svEdit = null;
  if (how !== "save") return;
  const text = e.text.trim().slice(0, NAME_MAX),
    next = { ...P.svNames };
  if (text) next[e.id] = text;
  else delete next[e.id];
  P.svNames = next;
  X.tryStore(() => localStorage.setItem(namesKey(X.ctx().name), JSON.stringify(next)));
  sendNames(X, { names: { [e.id]: text } });
}

/**
 * The names of many lineups from one typed name, in the order given: "GPP #1" counts up from its number (GPP #1, GPP #2 ...), a name with no number at
 * its end gets one (Embiid 1, Embiid 2 ...), and one lineup alone takes the name as typed. { names: { id: text } }, or { problem } when the last one would be too long. Pure.
 */
export function seriesNames(ids, typed) {
  const text = String(typed ?? "").trim();
  if (!text) return { problem: "Type a name first." };
  const [, stem, num] = /^(.*?)(\d{1,6})?$/.exec(text),
    first = num ? Number(num) : 1,
    lead = num ? stem : /[#-]$/.test(text) ? text : `${text} `;
  const nameAt = (i) => (ids.length === 1 ? text : `${lead}${first + i}`);
  if (ids.length && nameAt(ids.length - 1).length > NAME_MAX)
    return { problem: `A name is at most ${NAME_MAX} characters, its number included.` };
  return { names: Object.fromEntries(ids.map((id, i) => [id, nameAt(i)])) };
}

/** The name Rename gives with nothing typed: "GPP #1", or the number after the highest one a lineup that is not picked (ids) already has; "Cash #1" in the same way for Cash. Pure. */
export function plainSeries(names, ids, mode = "GPP") {
  const picked = new Set(ids.map(String)),
    lead = mode === "Cash" ? "Cash" : "GPP";
  const taken = Object.entries(names ?? {})
    .filter(([id]) => !picked.has(id))
    .map(([, n]) => Number(new RegExp(`^${lead} ?#?(\\d{1,6})$`, "i").exec(n)?.[1] ?? 0));
  return `${lead} #${Math.max(0, ...taken) + 1}`;
}

/** Gives the picked lineups their names in one save, GPP #1 and on when nothing is typed; true when it was sent. */
export function renameMany(X, ids, typed, mode) {
  const { names, problem } = seriesNames(ids, String(typed ?? "").trim() || plainSeries(X.P.svNames, ids, mode));
  if (problem) {
    X.toast(problem);
    return false;
  }
  X.P.svEdit = null;
  X.P.svNames = { ...X.P.svNames, ...names };
  X.tryStore(() => localStorage.setItem(namesKey(X.ctx().name), JSON.stringify(X.P.svNames)));
  sendNames(X, { names });
  const first = names[ids[0]];
  X.toast(ids.length === 1 ? `Renamed ${first}` : `${ids.length} lineups renamed ${first} to ${names[ids.at(-1)]}`);
  return true;
}

/** Names sent to be kept with their lineups; the answer's list is taken in. A refusal is said; the name stays in this browser. Never rejects. */
async function sendNames(X, body) {
  const name = X.ctx().name;
  try {
    const out = await X.api(`/api/slate/${encodeURIComponent(name)}/lineups`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (name !== X.ctx().name || !Array.isArray(out?.lineups)) return;
    X.P.saved = keepSwaps(X.P.saved, out.lineups);
    takeNames(X, out.lineups);
  } catch (e) {
    X.toast(`The lineup's name is kept in this browser only: the app did not save it (${e.message}).`, "err");
  }
}

/** What is typed in a name box is kept on the panel, so a redraw never loses it. True when `el` is one. */
export function savedNameInput(X, el) {
  if (!el.dataset?.svname || !X.P.svEdit) return false;
  X.P.svEdit.text = el.value;
  return true;
}

/** A name box's keys (standard A3): Enter saves, Esc cancels. */
export function savedNameKey(X, e, { render }) {
  if (!e.target.dataset?.svname || (e.key !== "Enter" && e.key !== "Escape")) return;
  e.preventDefault();
  e.stopPropagation();
  const id = e.target.dataset.svname;
  endName(X, e.key === "Enter" ? "save" : "drop");
  render(X);
  (X.lel ?? X.el).querySelector?.(`[data-op="svrename"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

/** A click away saves (standard A3). A redraw lifting the box away is no click away: it is put back with what was typed. The
 *  redraw this causes waits for the press to end, as one now would take away what is being clicked. */
export function savedNameBlur(X, e, { render }) {
  if (!e.target.dataset?.svname || !X.P.svEdit || X.P.drawing) return;
  endName(X, "save");
  (X.settle ?? ((fn) => fn()))(() => render(X));
}

/** After the server's answer: the names kept with the lineups are the ones on show, and the names of lineups no longer saved go. Only from a list that was read, never a failed read. */
function takeNames(X, lineups) {
  const { P } = X;
  if (!P.svNames) return;
  const next = namesOf(lineups, P.svNames);
  if (JSON.stringify(Object.entries(next).sort()) === JSON.stringify(Object.entries(P.svNames).sort())) return;
  P.svNames = next;
  X.tryStore(() => localStorage.setItem(namesKey(X.ctx().name), JSON.stringify(next)));
}

/** A saved lineup in a message, by what its card shows. */
export const savedName = (l) => `${l.mode} saved ${isoToEastern(l.saved_at) ?? "at an unknown time"}`;

// ---- a Late save whose men are already saved (store.js lateOnCopy, 12-15): the server brings that copy the new slots, or leaves it and says why ----
/** A saved lineup by its id in a save's answer, as its card shows it. */
const labelIn = (out, P) => (id) => {
  const l = (out.lineups ?? []).find((x) => String(x.id) === String(id));
  return P.svNames?.[id] ?? (l ? `Lineup ${savedLetterOf(l, out.lineups)}` : `lineup ${id}`);
};
const few = (list, n = 5) => `${list.slice(0, n).join(", ")}${list.length > n ? ` and ${list.length - n} more` : ""}`;

/** What one Late save did to a copy already saved, as { text, bad }, or null when it touched none. bad: the copy was left as it is. Pure. */
export function lateCopyLine(out, P) {
  const name = labelIn(out, P),
    kept = out.kept?.[0];
  if (kept) {
    const held = `Not saved: ${name(kept.id)} has the same men in other slots`;
    return {
      bad: true,
      text: kept.spots
        ? `${held} and is on ${few(kept.spots)}, so it was left as it is. Take it off ${kept.spots.length === 1 ? "that spot" : "those spots"} and save again to use these slots.`
        : `${held}, and the spots could not be read, so it was left as it is. Save again once they can be.`,
    };
  }
  if (out.updated?.length)
    return {
      bad: false,
      text: `${name(out.updated[0])} had the same men in other slots; it was updated to these slots.`,
    };
  if (out.recorded?.length)
    return {
      bad: false,
      text: `${name(out.recorded[0])} already had these slots; its Started and Lock men were added to it.`,
    };
  return null;
}

/** Save all's line, what it did first (third walkthrough 12-15): "17 saved, 2 updated to the new slots (Lineup C, Lineup D), 8 already saved", then
 *  the ones left alone on a spot. out: { lineups, saved, already, updated, recorded, kept } over every batch. Pure. */
export function saveAllText(out, P) {
  const name = labelIn(out, P),
    { saved = 0, already = 0, updated = [], recorded = [], kept = [] } = out;
  const onSpot = kept.filter((k) => k.spots),
    unread = kept.filter((k) => !k.spots);
  const did = [
    updated.length ? `${updated.length} updated to the new slots (${few(updated.map(name))})` : "",
    recorded.length
      ? `${recorded.length} given ${recorded.length === 1 ? "its" : "their"} Started and Lock men (${few(recorded.map(name))})`
      : "",
  ].filter(Boolean);
  const head = [
    saved > 0 || !did.length ? `${saved} saved` : "",
    ...did,
    already > 0 ? `${already} already saved` : "",
  ];
  return (
    head.filter(Boolean).join(", ") +
    (onSpot.length
      ? `; ${onSpot.length} NOT saved, on a spot with other slots: ${few(onSpot.map((k) => `${name(k.id)} (${few(k.spots, 3)})`))}`
      : "") +
    (unread.length
      ? `; ${unread.length} NOT saved, saved before in other slots and the spots could not be read: ${few(unread.map((k) => name(k.id)))}`
      : "")
  );
}

/** A copy's slots changed on the server: the offer to undo a spot change is gone, as it would put the copy's old slots back on a spot. */
function dropOldUndo(P, out) {
  if (out.updated?.length) P.spotUndo = null;
}

/** Sends a save or delete to the server and shows the saved list it answers with (for the slate still on show). `done` runs
 *  only when the server took it, so a failed delete changes nothing on the page. Answers true when the server took it. */
export async function savedCall(X, body, what, { render, post }, done = null) {
  const name = X.ctx().name;
  try {
    const out = await post(X, "lineups", body);
    if (name !== X.ctx().name) return false;
    Object.assign(X.P, { saved: keepSwaps(X.P.saved, out.lineups), savedError: null, savedReady: true });
    dropOldUndo(X.P, out);
    const said = done?.(out) === true; // `done` reads the server's answer; true when it has said the outcome itself (Late's save line, fault 6 12-15)
    takeNames(X, out.lineups);
    render(X);
    const copy = said ? null : lateCopyLine(out, X.P);
    if (copy) X.toast(copy.text, ...(copy.bad ? ["err"] : []));
    else if (out.already > 0 && !said) X.toast(`${out.saved} saved, ${out.already} already saved`); // the default toast is the amber one
    return true;
  } catch (e) {
    X.toast(`Could not ${what}: ${e.message}`, "err");
    return false;
  }
}

/** Does `act` once the server has been asked which builds another window has marked old (lineups-send.js readMarks), if the page is still on the
 *  slate. A caller with no such step (own.readMarks) acts at once. */
export function asked(X, own, act) {
  if (!own.readMarks) return act();
  own
    .readMarks(X)
    .then((here) => here && act())
    .catch((e) => X.toast(`That did not work: ${e.message}`, "err"));
}

export const SAVE_BATCH = 150; // the server's most lineups in one batch (store.js MAX_BATCH)

/** Save all: `items` [{ slots, mode }] sent in batches of SAVE_BATCH, then one message: how many saved and how many were already
 *  saved. A batch the server refuses stops the rest and says what had been saved before it. True when every batch was taken. left: the
 *  words for lineups the caller left out (old ones, landmine 1 12-15), added to the message. */
export async function saveBatch(X, items, { render, post }, left = "") {
  const name = X.ctx().name;
  let saved = 0,
    already = 0;
  const copies = { lineups: [], updated: [], recorded: [], kept: [] }; // the Late lineups whose men were saved before, over every batch
  try {
    for (let i = 0; i < items.length; i += SAVE_BATCH) {
      const out = await post(X, "lineups", { batch: items.slice(i, i + SAVE_BATCH) });
      if (name !== X.ctx().name) return false;
      saved += out.saved;
      already += out.already;
      copies.lineups = out.lineups;
      for (const k of ["updated", "recorded", "kept"]) copies[k].push(...(out[k] ?? []));
      dropOldUndo(X.P, out);
      Object.assign(X.P, { saved: keepSwaps(X.P.saved, out.lineups), savedError: null, savedReady: true });
      takeNames(X, out.lineups);
    }
    render(X);
    X.toast(saveAllText({ ...copies, saved, already }, X.P) + left, ...(copies.kept.length || left ? ["err"] : []));
    return true;
  } catch (e) {
    render(X);
    const some = saved || already || copies.updated.length || copies.recorded.length || copies.kept.length;
    X.toast(
      `Could not save all the lineups: ${e.message}${some ? ` (${saveAllText({ ...copies, saved, already }, X.P)} before that)` : ""}`,
      "err",
    );
    return false;
  }
}

/** A delete, once Adam has said yes. */
async function deleteSaved(X, id, own) {
  const { P } = X;
  // A lineup that holds a spot (Adam's contest entry) asks first and names it; the server empties the spot before the lineup goes
  // (the spot file keeps what it held under `last`), and the page reads the spots again after.
  const held = Object.entries(P.spots ?? {})
    .filter(([, s]) => s?.lineup_id === String(id))
    .map(([n]) => n);
  const text = held.length
    ? `${CONFIRM.deleteSaved} It holds ${held.join(" and ")}; ${held.length === 1 ? "that spot" : "those spots"} will be left empty.`
    : CONFIRM.deleteSaved;
  if (!(await X.confirm(text, { ok: "Delete" }))) return;
  await savedCall(X, { remove: id }, "delete the lineup", own, () => {
    if (P.loaded?.id === id) P.loaded = null;
    P.savedPick?.delete(id);
  });
  await own.readSpots?.(X);
}

/** Outside late swap mode: save the lineup on show (built, or a full working lineup: own.saveIds), load a saved one (it
 *  becomes the working lineup: own.loadSaved), delete one, tick one for the DK file, write that file. True when the click
 *  was one of these (late swap mode has its own save and load, lateswap-panel.js; the others are shared). */
export function savedClick(X, d, own) {
  const { P } = X;
  switch (d.op) {
    case "save": {
      const ids = own.saveIds(X),
        no = own.saveNo?.(X) ?? null,
        pinned = own.savePins?.(X) ?? null, // a Late run's card: its held men keep their slots in the store's seating (money review 12-15, item 2)
        late = own.saveLate?.(X) ?? null, // and its Started and Lock men are kept with the saved lineup
        on = own.saveBuiltOn?.(X) ?? null; // the number a Cash build was worked on (recent-builds.js builtOnOf)
      if (ids)
        savedCall(
          X,
          {
            slots: ids,
            mode: own.saveMode?.(X) ?? P.mode,
            ...(no?.length ? { no } : {}),
            ...(pinned ? { pinned } : {}),
            ...(late ? { late } : {}),
            ...(on ? { built_on: on } : {}),
          },
          "save the lineup",
          own,
        );
      return true;
    } // no: a built lineup's NO line goes with it (Adam 11-19)
    case "load": {
      const l = P.saved.find((x) => x.id === d.id);
      if (l) own.loadSaved(X, l);
      return true;
    }
    case "del":
      deleteSaved(X, d.id, own);
      return true;
    case "svrename":
      P.svEdit = { id: d.id, text: P.svNames?.[d.id] ?? "" };
      own.render(X);
      (X.lel ?? X.el).querySelector?.(`[data-svname="${CSS.escape(d.id)}"]`)?.focus({ preventScroll: true });
      return true;
    case "svpick":
      P.savedPick ??= new Set();
      if (P.savedPick.has(d.id)) P.savedPick.delete(d.id);
      else P.savedPick.add(d.id);
      own.render(X);
      return true;
    case "svcsv":
      own.downloadSaved(X);
      return true;
  }
  return false;
}

/** Reads a slate's saved lineups from the server into the panel (only while that slate is still on show). One read at a time. */
export function readSaved(X, name, { render }) {
  const read = X.api(`/api/slate/${encodeURIComponent(name)}/lineups`)
    .then((out) => {
      if (name === X.ctx().name) {
        Object.assign(X.P, { saved: keepSwaps(X.P.saved, out.lineups), savedError: null, savedReady: true });
        takeNames(X, out.lineups);
        render(X);
        const held = out.lineups.filter((l) => l.label === undefined && X.P.svNames?.[l.id]);
        if (held.length)
          sendNames(X, { names: Object.fromEntries(held.map((l) => [l.id, X.P.svNames[l.id]])), first: true });
      }
    })
    .catch((e) => {
      if (name === X.ctx().name) {
        X.P.savedError = e.message;
        render(X);
      }
    })
    .finally(() => {
      if (X.P.savedReading === read) X.P.savedReading = null;
    });
  X.P.savedReading = read;
  return read;
}

/** A panel click after a failed read of the saved list tries it again. */
export function retrySaved(X, own) {
  if (X.P.savedError && !X.P.savedReading && X.ctx().name) readSaved(X, X.ctx().name, own);
}
