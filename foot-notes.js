// The tabs' explaining text (Adam 10:00 AM 12-01: "all the footer text and explanatory stuff is not going to be read, ever"): a tab draws only what he must act on (a warning,
// kept short in the tab) and hands every other line here; the pull dropdown's Notes section (foot-sections.js, pull-now.js) shows them, counted by tab, so nothing is dropped (G62, G64).
// An explanation tied to one figure is a tap-to-reveal "i" beside it (whyHtml), never a standing block. Pure strings plus one small registry (no browser needed to test it).
import { esc } from "./board-util.js?v=6b753c418168";

/** Whether a line says something went wrong or was left out (G62): it stays visible in its tab. Everything else is background. Pure. */
export const WARNING_RE =
  /could not|cannot|can't|not read|unreadable|failed|problem|refus|left out|missing|stale|too old|no longer|no open slot|disagree/i;
export const isWarning = (text) => WARNING_RE.test(String(text ?? ""));

/** Splits lines into { warn, rest } by isWarning, empty lines dropped. Pure. */
export function splitLines(lines) {
  const all = (lines ?? []).map((l) => String(l ?? "").trim()).filter(Boolean);
  return { warn: all.filter(isWarning), rest: all.filter((l) => !isWarning(l)) };
}

/** The tap-to-reveal "i" beside a figure: the button and its one line, hidden until tapped (installWhy toggles it). Pure. */
export const whyHtml = (text) =>
  text
    ? `<button type="button" class="why" data-why aria-label="How this is worked out" title="How this is worked out">i</button><span class="whyline" hidden>${esc(text)}</span>`
    : "";

/**
 * A cut-short tag's full words (its title), in a small box under it: a finger has no hover. One box for the page; a second tap on its tag, a press anywhere else, Escape or a scroll shuts it.
 * The box is shut by hand (popover "manual"): the browser's own shutting fires on the press, so the second tap would open it again.
 */
function sayTitle(doc, el) {
  let box = doc.getElementById("sayPop");
  if (!box) {
    box = doc.createElement("div");
    box.id = "sayPop";
    box.popover = "manual";
    doc.body.append(box);
    const shut = () => box.matches(":popover-open") && box.hidePopover();
    doc.addEventListener("scroll", shut, true);
    doc.addEventListener("keydown", (e) => e.key === "Escape" && shut());
    // the press, not the click: a tap on bare page sends no click on an iPad
    doc.addEventListener("pointerdown", (e) => !box.contains(e.target) && e.target !== box.tag && shut(), true);
  }
  if (box.tag === el && box.matches(":popover-open")) return box.hidePopover();
  box.tag = el;
  box.textContent = el.title;
  box.showPopover?.();
  const at = el.getBoundingClientRect(),
    root = doc.documentElement,
    under = at.bottom + 4;
  box.style.left = `${Math.max(4, Math.min(at.left, root.clientWidth - box.offsetWidth - 4))}px`;
  box.style.top = `${under + box.offsetHeight > root.clientHeight ? at.top - box.offsetHeight - 4 : under}px`;
}

/** One document click handler for every "i" (opens its line, closes any other) and every short tag under a name or word standing for a figure (says its full words). Called once by the page. */
export function installWhy(doc = globalThis.document) {
  doc?.addEventListener?.("click", (e) => {
    const tag = e.target?.closest?.("button.smp,button.nofig");
    if (tag) sayTitle(doc, tag);
    const b = e.target?.closest?.("[data-why]");
    for (const l of doc.querySelectorAll?.(".whyline:not([hidden])") ?? [])
      if (l !== b?.nextElementSibling) l.hidden = true;
    if (b?.nextElementSibling) b.nextElementSibling.hidden = !b.nextElementSibling.hidden;
  });
}

/** The registry: each tab sets its background lines (and the warning lines it also shows) under its name; the page redraws the dropdown on change. */
export function createFootNotes() {
  const by = new Map();
  let hear = () => {};
  return {
    /** tab: "Scenario", rest: background lines, warn: lines also shown in the tab (they count amber in the dropdown). Draws again only when something changed. */
    set(tab, rest = [], warn = []) {
      const next = JSON.stringify([rest, warn]);
      if (by.get(tab)?.key === next) return;
      if (!rest.length && !warn.length) by.delete(tab);
      else by.set(tab, { rest: [...rest], warn: [...warn], key: next });
      hear();
    },
    all: () => [...by].map(([tab, v]) => ({ tab, rest: v.rest, warn: v.warn })),
    onChange(fn) {
      hear = fn;
    },
  };
}
export const footNotes = createFootNotes();
