// The optimizer panel's click, input, slate-change and late-swap handlers with the low-rule helpers, moved out of panel.js.
import { enterLateSwap, lsInput, refresh, runClock, lsClick, lsReplace } from "./lateswap-panel.js?v=add2a475fa9d";
import { loadLate, keepNote, fetchLate, holdLate, waitLate, markSeated } from "./late-keep.js?v=add2a475fa9d";
import { clearLoad, readLoad } from "./late-load.js?v=add2a475fa9d";
import {
  readRaw,
  pinRaw,
  saveRaw,
  addLowRule,
  readOverridesByMode,
  readLogicByMode,
  saveLogicStore,
  readOpenBlocks,
  toggleOpenBlock,
} from "./settings-panel.js?v=add2a475fa9d";
import { readLogic } from "./logic-rules.js?v=add2a475fa9d";
import {
  blankDraft,
  ruleToDraft,
  draftToRule,
  putRule,
  editDraft,
  draftAt,
  addCond,
  addEffect,
  dropAt,
  addMan,
  dropMan,
  ruleSentence,
  canEdit,
  readShare,
  ruleWith,
  draftWith,
  blankQuick,
  quickKind,
  quickShow,
  quickRule,
  quickSay,
  quickSet,
  quickStep,
  quickPick,
  quickDrop,
  quickAddLine,
  quickDropLine,
  quickCardMan,
  quickAdded,
  quickBox,
  draftBox,
} from "./logic-screen.js?v=add2a475fa9d";
import { forgetFailedRead, noteOnSite, setsClick, setsInput } from "./rule-sets-ui.js?v=add2a475fa9d";
import { savedClick, readSaved, retrySaved, loadSavedNames, savedNameInput } from "./saved-panel.js?v=add2a475fa9d";
import { slotClick, readWork, retryWork, freshWork, clearLineup } from "./work-panel.js?v=add2a475fa9d";
import { readLimitsByMode, perModeLimits } from "./row-limits.js?v=add2a475fa9d";
import { freshOpt, optChanged, retireShared } from "./opt-store.js?v=add2a475fa9d";
import { ruleKey, textOf } from "./opt-change.js?v=add2a475fa9d";
import { nextExposureSort } from "./lineups-list.js?v=add2a475fa9d";
import { tabClick, readSpotsFor, retrySpots, readBuildsFor, retryBuilds } from "./lineups-panel.js?v=add2a475fa9d";
import { freshLt } from "./lineups-tab.js?v=add2a475fa9d";
import { stopBuild, abandonBuild } from "./build-progress.js?v=add2a475fa9d";
import {
  N,
  MODES,
  lateSwapStartMen,
  loadedStart,
  render,
  own,
  markBad,
  build,
  download,
  LX_KEY,
  typeLimit,
  applyAll,
  removeOverride,
} from "./panel.js?v=add2a475fa9d";

export function onClick(X, e) {
  if (!X.P.ls) retryWork(X, own); // any panel click retries a working-lineup read that has not succeeded (work-panel.js)
  retrySaved(X, own); // and a saved-list read that failed
  retrySpots(X, own); // and a spots read that failed
  retryBuilds(X, own); // and a read of the recently generated builds
  const box = e.target.closest("[data-qrq],[data-lgq]")?.dataset;
  if (box?.qrq != null || box?.lgq != null) return pressBox(X, box);
  const t = e.target.closest("[data-op]");
  if (!t || t.disabled) return;
  if (X.P.pick && !PICK_KEEPS.has(t.dataset.op)) endPick(X);
  const nm = e.target.closest("[data-dk-id],[data-out-name]");
  if (nm && nm !== t && t.contains?.(nm)) return; // a man's name inside a row or card opens his card (board.js) and never fires the row's own action
  const { P } = X,
    d = t.dataset,
    res = P.results[P.mode];
  P.lgSh = null; // a rule's share box left blank or unread closes with the next press
  const set = (patch) => {
    Object.assign(P, patch);
    render(X);
  };
  // Late swap mode: its own switcher, unpin, save and load (lateswap-panel.js); build, CSV and the settings are shared below.
  if (P.ls && lsClick(X, d, own)) return;
  if (savedClick(X, d, own)) return; // save, load and delete (saved-panel.js)
  if (tabClick(X, d, own)) return; // the Lineups tab's own clicks (lineups-panel.js)
  if (setsClick(X, d.op, setLogic, render)) return; // his saved rule sets (rule-sets-ui.js)
  switch (d.op) {
    case "setopen":
      return set({ setOpen: !P.setOpen });
    // Team limits or Rules opened or closed in place, kept in this browser (settings-panel.js toggleOpenBlock).
    case "blk":
      if (d.k === "lg") forgetFailedRead(P); // saved sets that could not be read are asked for again
      return set({ blkOpen: toggleOpenBlock(X.tryStore, P.blkOpen ?? readOpenBlocks(X.tryStore), d.k) });
    // The newest build per mode (recent-builds.js); the board's mode picks which build and saved lineups the Lineups tab lists, and which working lineup shows (work-panel.js perModeWork, Adam 11-14/11-20: Cash and GPP keep separate lineups).
    case "mode":
      if (P.running) return X.toast("A build is running; switch Cash or GPP after it finishes.");
      // The quick forms are one pair for both modes; an "Added" line or a refusal belongs to the mode it was said in, so it goes with the switch.
      set({ mode: d.m, showSkipped: false, swap: null, qr: P.qr ? { ...P.qr, msg: null, done: null } : null });
      return X.onWork(); // off during a build, as the late swap switch is (review 11-20, money)
    case "build":
      return build(X);
    case "stop":
      return stopBuild(X);
    case "clearwork":
      return clearLineup(X, own);
    // A filled slot empties on a click; its lock button (board.js) is a control of its own.
    case "wslot":
      if (!e.target.closest("button, select, input")) slotClick(X, +d.i, own);
      return;
    // A card's own Save, Discard and Late swap are on the Lineups tab (lineups-panel.js tabClick).
    case "expsort":
      set({ expSort: nextExposureSort(P.expSort, d.key) });
      return X.onMemory();
    case "exppos":
      set({ expPos: d.pos });
      return X.onMemory();
    // Phone and iPad Lineups: Lineups or Exposure on show, kept per browser (Adam 6:15 PM 12-05, G96 look only).
    case "lxview":
      X.tryStore(() => localStorage.setItem(LX_KEY, d.v === "exposure" ? "exposure" : "lineups"));
      return set({ lx: d.v === "exposure" ? "exposure" : "lineups" });
    // Kept on the Build's own result, so each mode has its own and a new Build starts with every card on show.
    case "skipped":
      return set({ showSkipped: !P.showSkipped });
    case "csv":
      return download(X, d.which === "all" ? "all" : "sel");
    // The ownership rule's small form (its Cancel keeps the older name); the team and game limits are boxes of their own (typeLimit, Apply all).
    case "ovcancel":
      return set({ lrOpen: false, lrMsg: null, lrForm: {} });
    case "tlall":
      return applyAll(X);
    case "ovdel":
      return removeOverride(X, d.team, d.b);
    case "lropen":
      return set({ lrOpen: true, lrMsg: null, lrForm: {} });
    case "lradd":
      return addLowRuleFromForm(X);
    case "lrdir":
      P.lrForm = { ...P.lrForm, dir: d.v };
      return render(X); // the form's at least / at most toggle
    case "lrside":
      P.lrForm = { ...P.lrForm, side: d.v };
      return render(X); // and its under / over toggle
    case "lrdel": {
      const gone = P.raw.GPP.lowRules[+d.i];
      if (!gone) return;
      return setLowRules(
        X,
        P.raw.GPP.lowRules.filter((r) => r !== gone),
        { [ruleKey(gone)]: null },
      );
    }
    // The Rules section (logic-screen.js): his rules per mode, the editor as a sentence of choices.
    case "lgnew":
      return openRule(X, blankDraft(d.k === "if" || d.k === "stack" ? d.k : "group", logicList(P)), null);
    case "lgedit": {
      const rule = logicList(P).find((r) => r.id === d.id);
      return rule && canEdit(rule) ? openRule(X, ruleToDraft(rule), rule.id) : undefined;
    }
    case "lgshare":
      return openShare(X, d.id ?? null);
    case "lgcancel":
      P.lgEd = null;
      return render(X);
    case "lgsave":
      return saveRule(X);
    case "lgon": {
      const rule = logicList(P).find((r) => r.id === d.id);
      return rule ? patchRule(X, d.id, { on: !rule.on }) : undefined;
    }
    case "lgdel":
      return deleteRule(X, d.id);
    case "lgreset":
      return setLogic(X, []);
    case "lgnot":
      return editRule(X, (dr) => editDraft(dr, `${d.p}.not`, !draftAt(dr, d.p).not));
    case "lgaddc":
      return editRule(X, (dr) => addCond(dr, d.p, "has"));
    case "lgaddg":
      return editRule(X, (dr) => addCond(dr, d.p, "group"));
    case "lgadde":
      return editRule(X, addEffect);
    case "lgdrop":
      return editRule(X, (dr) => dropAt(dr, d.p));
    case "lgmanadd":
      if (!P.lgEd) return; // a stale pick list with no editor open
      P.lgEd.q = null;
      return editRule(X, (dr) => addMan(dr, d.p, d.id));
    case "lgset": // a team picked by its logo (logic-screen.js teamPick)
      return editRule(X, (dr) => editDraft(dr, d.p, d.v));
    case "lgmanx":
      return editRule(X, (dr) => dropMan(dr, d.p, d.id));
    // Quick rules (logic-screen.js quickHtml): the short forms, one on show, saved through the long editor's own draft.
    case "qrtab":
      return quick(X, (q) => quickShow(q, d.k));
    case "qrstep":
      return quick(X, (q) => quickStep(q, d.p, +d.v));
    case "qrman":
      return quick(X, (q) => quickPick(q, d.p, d.id));
    case "qrmanx":
      return quick(X, (q) => quickDrop(q, d.p, d.id));
    case "qrline":
      return quick(X, quickAddLine);
    case "qrlinex":
      return quick(X, (q) => quickDropLine(q, +d.p));
    case "qradd":
      return saveQuick(X, d.k === "if" || d.k === "stack" ? d.k : "group");
    case "varsw":
      P.raw.GPP.varOn = d.v;
      saveRaw(X.tryStore, "GPP", P.raw.GPP, X.ctx().name);
      optChanged(X, "GPP", { raw: { varOn: d.v } });
      return render(X);
    // Cash only (settings-panel.js buildOnHtml): the number the next Build, Late optimize and Constellation finish work on.
    case "buildon":
      P.raw.Cash.buildOn = d.v;
      saveRaw(X.tryStore, "Cash", P.raw.Cash, X.ctx().name);
      optChanged(X, "Cash", { raw: { buildOn: d.v } });
      return render(X);
  }
}

// ---------- a player box of the Rules taking men from the Player list (Adam 11:45 PM 12-26) ----------
// P.pick: { q: the box's attribute ("data-qrq" a quick form's, "data-lgq" the long editor's), path } of the box he last pressed, or null. While it is on, a press on a man's row puts him in
// that box (board.js, pickMan) and does nothing to the working lineup. It ends on Esc, a second press on the box, any other button of the panel, or the block closing or leaving the screen.

/** The presses that leave it on: the box's own men, and the counts beside it. */
const PICK_KEEPS = new Set(["qrman", "qrmanx", "lgmanadd", "lgmanx", "qrstep"]);

/** Taken off and drawn; nothing when it was not on. */
export function endPick(X) {
  if (!X.P.pick) return;
  X.P.pick = null;
  render(X);
}

/** A press on a player box: it takes men from the list, or stops when it was the one doing so. The phone never shows the list and the Optimizer together, so nothing changes there. */
function pressBox(X, d) {
  if (globalThis.document?.body?.classList?.contains("phone")) return;
  const at = d.qrq != null ? { q: "data-qrq", path: d.qrq } : { q: "data-lgq", path: d.lgq },
    was = X.P.pick;
  X.P.pick = was?.q === at.q && was.path === at.path ? null : at;
  render(X);
}

/** The box taking men now: { q, path, many, used } (logic-screen.js quickBox, draftBox); null when none is, or it is not on the screen (the block shut, the panel hidden, its man already in). */
export function pickSpot(X) {
  const { P } = X,
    at = P.pick;
  if (!at || !P.setOpen || P.blkOpen?.lg !== true) return null;
  const ed = P.lgEd?.mode === P.mode ? P.lgEd : null;
  const box = at.q === "data-qrq" ? quickBox(P.qr ?? blankQuick(), at.path) : ed ? draftBox(ed.draft, at.path) : null;
  if (!box) return null;
  const el = X.el.querySelector?.(`[${at.q}="${at.path}"]`);
  return el?.getClientRects && !el.getClientRects().length ? null : { ...at, ...box };
}

/** A man's row pressed while a box is taking men: he goes in it; a box for one man is then done, one for several goes on. */
export function pickMan(X, id) {
  const spot = pickSpot(X);
  if (!spot || !X.ctx().byId.has(id)) return;
  if (spot.used.includes(id)) return X.toast(`${quickName(X)(id)} is in this rule already.`);
  if (!spot.many) X.P.pick = null;
  if (spot.q === "data-qrq") return quick(X, (q) => quickPick(q, spot.path, id));
  X.P.lgEd.q = null;
  editRule(X, (dr) => addMan(dr, spot.path, id));
}

/** rules: the list now; change: the one rule added or taken off, all the app is sent (opt-change.js). */
function setLowRules(X, rules, change) {
  X.P.raw.GPP.lowRules = rules;
  saveRaw(X.tryStore, "GPP", X.P.raw.GPP, X.ctx().name);
  optChanged(X, "GPP", { rules: change });
  render(X);
}

function addLowRuleFromForm(X) {
  const { P, el } = X;
  const val = (k) => el.querySelector(`[data-lr="${k}"]`).value;
  const out = addLowRule(
    P.raw.GPP.lowRules,
    val("count"),
    val("pct"),
    P.lrForm?.dir ?? "min",
    P.lrForm?.side ?? "under",
  );
  if (out.msg) {
    P.lrMsg = out.msg;
    const m = el.querySelector(".ovmsg");
    if (m) m.textContent = out.msg;
    return;
  }
  P.lrOpen = false;
  P.lrMsg = null;
  P.lrForm = {};
  const added = out.rules.at(-1);
  setLowRules(X, out.rules, { [ruleKey(added)]: added });
}

/** The mode's logic rules as the panel holds them. */
const logicList = (P) => P.logicByMode?.[P.mode] ?? [];

/**
 * The mode's rules replaced by `list`: checked whole by the engine's own check first (a list it refuses is not kept, the sentence said under Rules), then
 * written to this browser (settings-panel.js saveLogicStore, beside the team limits) and sent to the app whole (opt-store.js optChanged { logic }), so
 * every computer builds with them. redraw false: a name box being typed in keeps its caret, only the bad marks follow. True when kept.
 */
export function setLogic(X, list, { redraw = true } = {}) {
  const { P } = X,
    mode = P.mode,
    chk = readLogic(list);
  if (chk.error) {
    P.lgMsg = { mode, text: `Not saved: ${chk.error}` };
    render(X);
    return false;
  }
  // The list this edit started from goes with it (logicBase): the app refuses the change when its kept list is no longer that one, so an older list
  // never lays itself over a newer one saved on another screen (opt-change.js clashesOf; review 12-24).
  const base = textOf(logicList(P));
  P.logicByMode = { ...P.logicByMode, [mode]: list };
  if (P.logicBad?.[mode]) P.logicBad = Object.fromEntries(Object.entries(P.logicBad).filter(([m]) => m !== mode)); // a list saved whole replaces one that could not be read
  P.lgMsg = null;
  P.rsNote = null; // what the last loaded set left out, said until his next change
  saveLogicStore(X.tryStore, X.ctx().name, mode, list);
  optChanged(X, mode, { logic: list, logicBase: base });
  noteOnSite(X, mode, list);
  if (redraw) render(X);
  else markBad(X);
  return true;
}

/** One saved rule's name, on or share changed (a share of null: all lineups), kept; the open editor's draft of that rule takes the change too, so its Save never puts the old one back. */
function patchRule(X, id, patch, opts) {
  const { P } = X,
    ed = P.lgEd;
  const kept = setLogic(
    X,
    logicList(P).map((r) => (r.id === id ? ruleWith(r, patch) : r)),
    opts,
  );
  if (kept && ed && ed === P.lgEd && ed.mode === P.mode && ed.editId === id) {
    ed.draft = draftWith(ed.draft, patch);
    if (opts?.redraw !== false) render(X);
  }
  return kept;
}

/** "in all lineups" pressed, on a saved rule (id) or in the open editor (null): the box for its percent of the lineups opens with the caret in it. */
function openShare(X, id) {
  if (id == null) editRule(X, (dr) => editDraft(dr, "share", ""));
  else {
    X.P.lgSh = { mode: X.P.mode, id, text: "" };
    render(X);
  }
  const boxes = [...(X.el.querySelectorAll?.(id == null ? '[data-lge="share"]' : "[data-lgshare]") ?? [])];
  boxes.find((b) => id == null || b.dataset.lgshare === id)?.focus?.();
}

/** A saved rule's percent of the lineups as he types it: one that reads is kept (blank is all), another is said under the rule and changes nothing. */
function typeShare(X, id, text) {
  const { P } = X;
  if (!logicList(P).some((r) => r.id === id)) return;
  P.lgSh = { mode: P.mode, id, text };
  const out = readShare(text);
  if (out.msg || !patchRule(X, id, { share: out.share })) render(X);
}

/** The editor opened on a draft: editId, the id of the rule it edits (null: a new rule). */
function openRule(X, draft, editId) {
  X.P.setOpen = true;
  X.P.blkOpen = { ...(X.P.blkOpen ?? readOpenBlocks(X.tryStore)), lg: true }; // the editor shows where he asked for it; kept open only for this visit unless he opens the block himself
  X.P.lgEd = { mode: X.P.mode, editId, draft, msg: null, q: null };
  render(X);
  X.el.querySelector?.(".lge")?.scrollIntoView?.({ block: "nearest" });
}

/** One change to the open draft (logic-screen.js), drawn at once; a draft of the other mode is left alone. */
function editRule(X, fn) {
  const ed = X.P.lgEd;
  if (!ed || ed.mode !== X.P.mode) return;
  ed.draft = fn(ed.draft);
  ed.msg = null;
  render(X);
}

/** Save rule: the draft as a rule (refused with a plain sentence when a part is missing or the engine's check says no), put in the list, kept. */
function saveRule(X) {
  const { P } = X,
    ed = P.lgEd;
  if (!ed || ed.mode !== P.mode) return;
  const out = draftToRule(ed.draft);
  const put = out.msg ? out : putRule(logicList(P), ed.editId, out.rule);
  if (put.msg) {
    ed.msg = put.msg;
    return render(X);
  }
  P.lgEd = null;
  setLogic(X, put.list);
}

/** One change to the quick forms (P.qr, one pair for the visit; Add saves into the mode on show), drawn at once. */
function quick(X, fn) {
  X.P.qr = fn(X.P.qr ?? blankQuick());
  render(X);
}

/** A man's name for the quick forms' sentences. */
const quickName = (X) => (id) => X.ctx().byId.get(id)?.name ?? X.ctx().knownName?.(id) ?? `player ${id}`;

/** Add rule on a quick form: the rule the long editor would make from it, put at the end of the mode's list and kept (setLogic), or why not under it. */
function saveQuick(X, kind) {
  const { P } = X,
    qr = P.qr ?? blankQuick(),
    list = logicList(P);
  const out = quickRule(kind, qr, list, Date.now(), P.mode);
  const put = out.msg ? out : putRule(list, null, out.rule);
  if (put.msg) {
    P.qr = { ...qr, msg: put.msg, msgKind: kind, done: null };
    return render(X);
  }
  P.qr = quickAdded(qr, kind, out.rule);
  if (setLogic(X, put.list)) return;
  P.qr = { ...qr, msg: "Not saved: see the Rules list below.", msgKind: kind, done: null };
  render(X);
}

async function deleteRule(X, id) {
  const rule = logicList(X.P).find((r) => r.id === id);
  if (!rule) return;
  const yes = await X.confirm(
    `Delete the rule "${rule.name || rule.id}"? ${ruleSentence(rule, (id) => X.ctx().byId.get(id)?.name ?? `player ${id}`)}.`,
    {
      ok: "Delete",
    },
  );
  if (yes !== true) return;
  const list = logicList(X.P);
  if (!list.some((r) => r.id === id)) return; // gone meanwhile (another screen)
  if (X.P.lgEd?.mode === X.P.mode && X.P.lgEd.editId === id) X.P.lgEd = null; // the rule being edited is the one deleted
  setLogic(
    X,
    list.filter((r) => r.id !== id),
  );
}

/** "+ Rule" on a player's card: with a rule open in the long editor in this mode, he joins its first set of players (a has condition still empty takes him
 *  first); else the Build settings open on the Rules block's quick forms with him in the form on show, the group form ("at most 1 of") unless the IF form is (Adam 2:32 to
 *  2:34 PM 12-26). */
export function ruleFor(X, id) {
  const { P } = X;
  P.pick = null;
  if (P.lgEd?.mode === P.mode) {
    const path = firstManSpot(P.lgEd.draft);
    if (path == null) {
      X.toast("The open rule has no set of players to add him to: save or cancel it first.");
      return openRule(X, P.lgEd.draft, P.lgEd.editId);
    }
    P.lgEd.draft = addMan(P.lgEd.draft, path, id);
    return openRule(X, P.lgEd.draft, P.lgEd.editId);
  }
  P.setOpen = true;
  P.blkOpen = { ...(P.blkOpen ?? readOpenBlocks(X.tryStore)), lg: true }; // shown where he asked for it; kept open only for this visit unless he opens the block himself
  P.qr = quickCardMan(P.qr, id);
  render(X);
  X.el.querySelector?.(".qrs")?.scrollIntoView?.({ block: "nearest" });
}

/** The path of the open draft's first place a man can go: an empty "is in" condition, else the first set of players (a max exposure's too, a group draft). Null when it
 *  has none, as a stack never has. */
function firstManSpot(d) {
  const spots = [];
  const walk = (c, path) => {
    if (c.t === "has" && !c.man) spots.push([0, path]);
    else if (c.t === "count" && c.set.by === "men") spots.push([1, `${path}.set`]);
    else if (c.of) c.of.forEach((x, i) => walk(x, `${path}.of.${i}`));
  };
  if (d.kind === "stack") return null;
  if (d.kind === "group") return d.set.by === "men" ? "set" : null;
  walk(d.when, "when");
  d.then.forEach((e, i) => {
    if (e.set.by === "men") spots.push([1, `then.${i}.set`]);
  });
  spots.sort((a, b) => a[0] - b[0]);
  return spots[0]?.[1] ?? null;
}

export function onInput(X, e) {
  if (savedNameInput(X, e.target) || lsInput(X, e.target)) return; // lsInput: Late Optimize's own Lineups box
  if (setsInput(X.P, e.target)) return; // a rule set's name, or the set chosen (rule-sets-ui.js)
  const { tl, b, lr, lge, lgq, lgname, lgshare, qr, qrq } = e.target.dataset ?? {};
  if (lgshare != null) return typeShare(X, lgshare, e.target.value);
  // Quick rules: a choice redraws; a typed count or percent keeps its caret and only its form's sentence follows.
  if (qr != null) {
    X.P.qr = quickSet(X.P.qr ?? blankQuick(), qr, e.target.value);
    if (e.target.tagName === "SELECT") return render(X);
    const kind = quickKind(qr),
      say = X.el.querySelector?.(`[data-qrsay="${kind}"]`);
    if (say) say.textContent = quickSay(kind, X.P.qr, quickName(X));
    return;
  }
  if (qrq != null) {
    X.P.qr = { ...(X.P.qr ?? blankQuick()), q: { path: qrq, text: e.target.value } };
    return render(X); // the men matching what is typed, under the box
  }
  if (lge != null) {
    const ed = X.P.lgEd;
    if (!ed || ed.mode !== X.P.mode) return;
    ed.draft = editDraft(ed.draft, lge, e.target.value);
    ed.msg = null;
    if (e.target.tagName === "SELECT") render(X); // a choice can change what the line asks for next; a typed number keeps its caret
    return;
  }
  if (lgq != null) {
    if (!X.P.lgEd) return;
    X.P.lgEd.q = { path: lgq, text: e.target.value };
    return render(X); // the men matching what is typed, under the box
  }
  if (lgname != null) {
    if (logicList(X.P).some((r) => r.id === lgname))
      patchRule(X, lgname, { name: e.target.value.slice(0, 80) }, { redraw: false });
    return;
  }
  if (tl && (b === "min" || b === "max")) return typeLimit(X, tl, b, e.target.value, e.target);
  if (lr) {
    X.P.lrForm = { ...X.P.lrForm, [lr]: e.target.value };
    return;
  }
  const f = e.target.dataset?.f;
  if (!f) return;
  const { P } = X;
  P.raw[P.mode][f] = e.target.value;
  saveRaw(X.tryStore, P.mode, P.raw[P.mode], X.ctx().name); // this browser's copy (see saveOverrides)
  optChanged(X, P.mode, { raw: { [f]: e.target.value } }); // and the app's (opt-store.js; landmine 5, 12-15)
  markBad(X);
}

/** A new slate: nothing built, its own settings and team overrides (standard A9), its saved lineups read from the server. Late
 *  swap mode stays on, with every slot of the new slate open. `view`: what the page remembers for this slate (view-memory.js). */
export function setSlate(X, name, view = null) {
  abandonBuild(X);
  if (X.P.ls) {
    // The new slate's own marks kept in this browser (late-keep.js) come back at once, else every slot is open; the server's copy follows.
    seatLate(X, name, loadLate(X, name));
    X.P.ls.serverPending = true; // nothing is sent to the server until its copy is read, so this browser's older copy never overwrites it
    readLateFromServer(X, name, X.P.ls);
  }
  if (view) Object.assign(X.P, { mode: view.mode ?? X.P.mode, expSort: view.expSort, expPos: view.expPos });
  retireShared(X.tryStore, name); // the old team limits kept for both modes at once (opt-store.js; landmine 5, 12-15)
  const ovRead = readOverridesByMode(X.tryStore, name),
    limRead = readLimitsByMode(X.tryStore, name),
    logicRead = readLogicByMode(X.tryStore, name), // his logic rules per mode, kept beside the team limits; the app's copy follows (freshOpt)
    rawBad = MODES.filter((m) => readRaw(X.tryStore, m, name).unreadable);
  perModeLimits(X.P, limRead.byMode, limRead.bad, limRead.damaged); // P.limits: the Min % and Max % of the mode in force; Cash and GPP each keep their own (Adam 1:22 PM 11-20)
  X.P.rulesDropped = readRaw(X.tryStore, "GPP", name).rulesDropped; // saved ownership rules that could not be used: said under the Ownership line
  Object.assign(X.P, {
    raw: Object.fromEntries(MODES.map((m) => [m, pinRaw(X.tryStore, m, name)])),
    svNames: loadSavedNames(X.tryStore, name),
    svEdit: null,
    ovByMode: ovRead.byMode,
    ovBad: ovRead.bad,
    logicByMode: logicRead.byMode,
    logicBad: logicRead.bad,
    lgEd: null,
    lgSh: null, // the rule whose share box he pressed open: { mode, id, text }
    lgMsg: null,
    qr: null, // the quick forms name this slate's men; a new slate starts them afresh
    pick: null,
    rs: null, // his saved sets, put on this slate: asked again for each (rule-sets-ui.js)
    rsForm: null,
    rsNote: null,
    rawBad,
    optBad: [],
    results: {},
    swap: null,
    lt: freshLt(),
    spots: {},
    spotsReady: false,
    spotsError: null,
    spotsReading: null,
    spotQueue: null,
    spotPending: 0,
    spotGen: (X.P.spotGen ?? 0) + 1,
    spotMenu: null,
    spotWarn: null,
    spotMove: null,
    spotUndo: null,
    orderWarn: null,
    builds: [],
    buildsReady: false,
    buildsError: null,
    buildsReading: null,
    buildQueue: null,
    buildGen: (X.P.buildGen ?? 0) + 1,
    cmp: null,
    loaded: null,
    saved: [],
    savedPick: new Set(),
    savedError: null,
    savedReady: false,
    savedReading: null,
    running: false,
    showSkipped: false,
    tlHeld: {},
    tlMsg: null,
    lrOpen: false,
    lrMsg: null,
    ...freshWork(),
  });
  render(X);
  readSaved(X, name, own);
  readSpotsFor(X, name, own); // the slate's spots (lineups-panel.js)
  readBuildsFor(X, name, own); // and its recently generated builds
  readWork(X, name, own); // the slate's saved working lineup (work-panel.js)
  freshOpt(X); // the app's copy of the settings and the Min % and Max %, over this browser's (opt-store.js)
}

/** Seats slate `name`'s kept marks (loadLate's answer) in the mode's state, every slot open when none are kept; what could not be used is
 *  the panel's message. Restored marks are his entry as he left it: the snapshot is taken from them, so a man whose game tipped keeps his
 *  slot (review 12-14, money). The other slate's built lineups and snapshot never carry over. */
function seatLate(X, name, kept) {
  const own = kept.keep;
  X.P.ls = {
    ...X.P.ls,
    slate: name,
    slots: own?.slots ?? new Array(N).fill(null),
    userPins: own?.userPins ?? [],
    handStarted: own?.handStarted ?? [],
    marks: own?.marks ?? {},
    waiting: own?.waiting ?? null, // the slate's own waiting men, never the slate left behind's (late-keep.js)
    res: null,
    msg: [keepNote(kept.bad, kept.gone) ?? kept.note, kept.waitNote].filter(Boolean).join(" ") || null,
    snap: null,
  };
  markSeated(X, name, kept.unsent); // restored marks keep their own unsent mark; nothing else makes them unsent (money review 12-15)
  refresh(X, own ? { declare: true } : {});
}

/** After a slate change in Late Optimize: the server's copy of the marks (late-keep.js fetchLate) replaces this browser's when it keeps one
 *  and nothing was changed or built meanwhile; a change he made meanwhile wins and is sent. Either way sending resumes. */
export async function readLateFromServer(X, name, ls0) {
  const rev = ls0.rev ?? 0;
  await waitLate(X); // a send of his still on its way lands first, so the read sees it (money review 12-15)
  const server = await fetchLate(X, name);
  const ls = X.P.ls;
  if (!ls?.serverPending || ls.slate !== name || X.ctx().name !== name) return; // left the slate, or the mode was switched off or on again
  ls.serverPending = false;
  if (server.rec && ls.rev === rev && !ls.res && !X.P.running) seatLate(X, name, loadLate(X, name, server));
  else if (server.err) {
    if (ls.rev === rev) holdLate(X, name); // this browser's copy may be older than the server's: not sent until he changes a mark (money review 12-15)
    if (!ls.msg) ls.msg = `${server.err}; this browser's copy is used.`;
  }
  bringLoad(X, name, X.P.ls, rev, server);
  render(X);
  X.onLateSwap?.();
}

/** Back on a slate with the mode on: a lineup he loaded there before the mode was switched on elsewhere is newer than the slate's marks, so it comes
 *  in over them with the same line as the switch (third money review 12-15, item 3), unless he changed a mark since he came back, or marks
 *  saved elsewhere are newer. */
function bringLoad(X, name, ls, rev, server) {
  const load = readLoad(X, name);
  if (!load || load.mode !== X.P.mode) return;
  const loaded =
    (ls.rev ?? 0) === rev && !ls.res && !X.P.running && !(server.at > load.at) ? loadedStart(X.P, X.ctx(), load) : null;
  clearLoad(X, name);
  if (!loaded) return;
  lsReplace(X, loaded.men, loaded.late);
  if (loaded.say) X.P.ls.msg = [X.P.ls.msg, loaded.say].filter(Boolean).join(" ");
  if (server.err) holdLate(X, name);
}

/** Late swap switch: on reads now from the server and starts from the lineup on show; off drops the mode's state. */
export async function toggleLateSwap(X, idx = null, from = null, late = null) {
  // late: the card's Late run { started, lock } (money review 12-15, item 1): its held men come back seated, as his marks
  // Not while a build runs: switching off and on would declare a new entry that the old build's result could overwrite.
  if (X.P.running) {
    X.toast("A build is running; switch late swap after it finishes.");
    return;
  }
  X.P.pick = null; // a row press in Late Optimize is the row's lock again, never a man for a rule (review 12-27)
  X.P.swap = null; // Late swap has its own lineup block; an open swap would come back stale
  const chosen = idx != null || from != null; // Late swap on a lineup: that lineup, never a switch off (walkthrough 12-15, fault 4)
  if (X.P.ls && chosen && X.P.ls.slate === X.ctx().name)
    lsReplace(X, from ?? lateSwapStartMen(X.P, X.ctx(), idx) ?? [], late);
  else if (X.P.ls) X.P.ls = null;
  else {
    // The switch on a loaded saved lineup brings its Started and Lock men too (second money review 12-15, item 1), over the kept marks when the
    // Load came after them (late-load.js, which outlives a reload and a slate change).
    const loaded = chosen ? null : loadedStart(X.P, X.ctx(), readLoad(X, X.ctx().name));
    const men = from ?? loaded?.men ?? lateSwapStartMen(X.P, X.ctx(), idx);
    try {
      await enterLateSwap(X, men ?? null, {
        chosen,
        loadedAt: loaded?.at ?? null,
        late: late ?? loaded?.late ?? null,
        say: loaded?.say ?? null,
      });
    } catch (e) {
      X.toast(`Late swap needs the server's time and could not read it: ${e.message}`, "err");
    }
  }
  // The clock keeps the mode current (started rows dim, frozen slots appear) without a click; runClock stops when it is off.
  runClock(X, () => {
    render(X);
    X.onLateSwap();
  });
  render(X);
  X.onLateSwap();
  if (X.P.ls && (idx != null || from)) X.onView("list"); // late swap from a card: its lineup block is on the player list tab
}
