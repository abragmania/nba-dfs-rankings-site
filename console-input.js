// The Console's click and key handling: the box commit, the row restore, the minute steps, the click handler and the undo and redo keys, moved out of console.js.
import { calc } from "./console-model.js?v=3bb7914d49c2";
import {
  clearStanding,
  dropMark,
  jumpTeam,
  redo,
  setMinutes,
  setPin,
  toggleOut,
  toggleStarter,
  undo,
} from "./console-moves.js?v=3bb7914d49c2";
import { PIN_MAX } from "./override-limits.js?v=3bb7914d49c2";
import { stepMinutes } from "./min-step.js?v=3bb7914d49c2";
import { keyOf } from "./console-engine.js?v=3bb7914d49c2";
import { chartClick } from "./console-chart-ui.js?v=3bb7914d49c2";
import { setPick } from "./console-picks.js?v=3bb7914d49c2";
import { FILTER_KEY, dismissKey, writeStore, readDismissed } from "./console-store.js?v=3bb7914d49c2";
import { afterBoard, render } from "./console.js?v=3bb7914d49c2";

/** A typed minutes or DK/min box closed with a new number: it becomes his mark; an empty box drops the mark. A bad number is refused, said, and put back. */
export function commitBox(c, inp) {
  if (inp.dataset.done) return; // Enter has sent it; the change event that follows is the same commit
  inp.dataset.done = "1";
  const shown = inp.defaultValue;
  inp.defaultValue = inp.value; // what he typed is now committed text, so the redraw this commit causes is not held back as half-typed (render)
  const { team, id, k } = inp.dataset,
    text = inp.value.trim();
  const T = c.model.TEAMS[team];
  if (!T) return;
  const S = c.model.ST[team],
    pn = S.pins[keyOf(S.outs)],
    had = k === "m" ? (pn?.a?.[id] ?? pn?.m?.[id]) : pn?.[k]?.[id]; // his minutes are his adjustment, or an older file's typed number
  if (text === "") {
    if (had !== undefined) afterBoard(c, id, k, () => dropMark(c, team, id, k));
    else render(c);
    return;
  }
  const v = /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  if (!(v >= 0 && v <= PIN_MAX[k])) {
    c.toast(`${k === "m" ? "Minutes" : "DK/min"} must be a number from 0 to ${PIN_MAX[k]}.`, "err");
    render(c);
    return;
  }
  const exact = inp.dataset.exact; // minutes show rounded, so the stored figure is the one compared: typing the shown 31 over 31.4 is a change
  if (shown !== "" && (exact !== undefined && exact !== "" ? Number(exact) : Number(shown)) === v) {
    delete inp.dataset.done;
    return;
  } // unchanged as shown
  afterBoard(c, id, k, () => (k === "m" ? setMinutes(c, team, id, v) : setPin(c, team, id, k, v))); // minutes are kept as his adjustment on the model (console-moves.js setMinutes)
}
/** A - or + press beside a Min box: the shown whole minute moved by one, kept as his typed minutes exactly as a typed number is. */
function stepBox(c, btn) {
  const { team, id, mstep } = btn.dataset;
  return stepPin(c, team, id, Number(mstep));
}
/** His minutes on the console now (the scenario on show), or null. */
const minNow = (c, team, id) => {
  const T = c.model?.TEAMS?.[team],
    S = c.model?.ST?.[team];
  return T && S ? (calc(T, S, S.outs).rows.find((r) => r.id === id)?.min ?? null) : null;
};
/** One step, worked out when it is written, from the console's figure then (review 11-21 round 2, item 6): two presses while a board number lands are two
 *  minutes, never one from a stale box. minOf and set stand in for the model's figure and setPin in tests. */
export function stepPin(c, team, id, dir, { minOf = minNow, set = (v) => setMinutes(c, team, id, v) } = {}) {
  return afterBoard(c, id, "m", () => {
    const v = stepMinutes(minOf(c, team, id), dir);
    if (v === null) {
      c.toast("There is no minutes figure to step from; type his minutes.", "err");
      return false;
    }
    return set(v);
  });
}

export function onClick(c, e) {
  if (c.model && chartClick(c, e)) return; // the depth chart's chips and bar (console-chart-ui.js)
  const t = e.target.closest?.("button");
  if (!t || !c.model || t.disabled) return;
  const d = t.dataset;
  if (d.teamGo) jumpTeam(c, d.teamGo);
  else if (d.goAll) {
    c.G.view = "all";
    c.G.teamPages = false; // the phone's team bar starts folded each time the list is opened
    render(c);
  } else if (d.caPages) {
    c.G.teamPages = !c.G.teamPages;
    render(c);
  } else if (d.caMan) {
    c.G.newsOpen ??= new Set();
    if (!c.G.newsOpen.delete(d.caMan)) c.G.newsOpen.add(d.caMan);
    render(c);
  } else if ("caFilter" in d) {
    c.G.newsTeam = d.caFilter;
    writeStore(FILTER_KEY, d.caFilter);
    render(c);
  } // "" is All
  else if (d.caDismiss) {
    writeStore(dismissKey(c.slate), JSON.stringify({ ...readDismissed(c.slate), [d.caDismiss]: d.caSig ?? "" }));
    render(c);
  } else if (d.help) {
    c.G.help = !c.G.help;
    render(c);
  } else if (d.mstep)
    stepBox(c, t); // the - and + beside a Min box (min-step.js)
  else if (d.undo) {
    if (d.undo === "m" || d.undo === "d") afterBoard(c, d.id, d.undo, () => dropMark(c, d.team, d.id, d.undo));
    else dropMark(c, d.team, d.id, d.undo);
  } // a typed number's undo: after a board number of the same kind (F10)
  else if (d.clearMark)
    clearStanding(c, d.team, d.clearMark); // a standing role mark off, back to the rule (Undo brings it back)
  else if (d.rpick !== undefined)
    setPick(c, d.team, d.ri, d.rpick || null); // whom his Starter mark replaces (console-picks.js); "" returns to the rule's choice
  else if (d.s) toggleStarter(c, d.team, d.s);
  else if (d.out) toggleOut(c, d.team, d.out);
  else if (d.hist) (d.hist === "-1" ? undo : redo)(c);
}

/** Whether a Ctrl+Z / Ctrl+Y typed at `target` is the Console's (item 1, 11-21): only while the Console is shown, and never from a text box, textarea or editable element outside it. Pure. */
export function undoKeyApplies(el, target, on = true) {
  if (!on || !el || el.hidden) return false;
  if (target && el.contains?.(target)) return true;
  const t = target?.tagName?.toLowerCase?.();
  const textual =
    t === "textarea" ||
    (t === "input" &&
      !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color", "image"].includes(
        String(target.type ?? "text").toLowerCase(),
      )) ||
    t === "select" ||
    target?.isContentEditable === true ||
    target?.contentEditable === "true";
  return !textual;
}

export function onKey(c, e) {
  if (!c.on || !c.model) return;
  const inBox = e.target.matches?.("input.fin");
  if (inBox && e.key === "Escape") {
    e.preventDefault();
    e.target.value = e.target.defaultValue;
    e.target.blur();
    return;
  }
  if (inBox && e.key === "Enter") {
    e.preventDefault();
    commitBox(c, e.target);
    return;
  }
  if (inBox || !(e.ctrlKey || e.metaKey)) return;
  if (!undoKeyApplies(c.el, e.target, c.on)) return; // an undo typed in another tab's input is that input's own
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) {
    e.preventDefault();
    undo(c);
  } else if (k === "y" || (k === "z" && e.shiftKey)) {
    e.preventDefault();
    redo(c);
  }
}
