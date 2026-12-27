// The Rules block's saved sets (Adam 11:45 PM 12-26): a chooser of his sets with Load, Save as and delete on one small line, and, while this slate's list for the mode is empty, one button
// bringing the rules of the newest earlier slate that has some. The app matches the men (server/slate/rule-sets.js, GET and POST /api/slate/<slate>/rule-sets) and answers with each set already
// put on this slate, so nothing here guesses a man. The panel's state: P.rs { slate, doc (the answer, or null), err } , P.rsPick (the set chosen), P.rsForm ({ name, msg } while a name is
// typed), P.rsNote ({ mode, text }: what a load left out). setLogic, the one door to a mode's rules, is handed in by panel-clicks.js.
import { esc } from "./board-util.js?v=add2a475fa9d";
import { freshOpt } from "./opt-store.js?v=add2a475fa9d";

const url = (slate) => `/api/slate/${encodeURIComponent(slate)}/rule-sets`;
const NAME_MAX = 40; // the app's own limit (slate/rule-men.js SET_NAME_MAX)
const plural = (n) => `${n} rule${n === 1 ? "" : "s"}`;
const listOf = (P) => P.logicByMode?.[P.mode] ?? [];
/** Whether the mode's list is known to be empty: one that could not be read is not. */
const isEmpty = (P) => !listOf(P).length && !P.logicBad?.[P.mode] && !(P.optBad ?? []).includes(P.mode);
const docOf = (P, slate) => (P.rs?.slate === slate ? P.rs.doc : null);

/** "Fri, Dec 25" for a slate's name, with its key when it is another slate of the same day. Pure. */
export function slateWords(slate, now) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  const text = day.format(new Date(`${slate.slice(0, 10)}T12:00:00Z`));
  return slate.slice(0, 10) === now.slice(0, 10) ? `${text} (${slate.slice(11)})` : text;
}

/** The sets' lines under the saved rules; "" before the app has answered, and while there is nothing to save, load or bring. Pure over the panel's state. */
export function setsHtml(P, slate) {
  const doc = docOf(P, slate),
    out = [],
    note = P.rsNote?.mode === P.mode ? P.rsNote.text : null,
    err = P.rs?.slate === slate ? P.rs.err : null;
  if (err) out.push(`<div class="tlmsg">${esc(err)}</div>`);
  if (doc) {
    const e = doc.earlier?.[P.mode];
    if (isEmpty(P) && e?.slate)
      out.push(
        `<div class="lgadd"><button data-op="rsbring">Bring ${plural(e.count)} from ${esc(slateWords(e.slate, slate))}</button></div>`,
      );
    else if (isEmpty(P) && e?.said) out.push(`<div class="tlmsg">${esc(e.said)}</div>`);
    if (doc.unreadable) out.push(`<div class="tlmsg">${esc(doc.unreadable)}</div>`);
    else out.push(lineHtml(P, doc));
    for (const n of doc.notes ?? []) out.push(`<div class="rsnote">${esc(n)}</div>`);
  }
  if (note) out.push(`<div class="rsnote">${esc(note)}</div>`);
  return out.join("");
}

const chosen = (P, doc) => doc.sets.find((s) => s.name === P.rsPick) ?? doc.sets[0] ?? null;

function lineHtml(P, doc) {
  const f = P.rsForm;
  if (f)
    return `<div class="lgline rsl"><input class="rsname" data-rsname value="${esc(f.name)}" maxlength="${NAME_MAX}" placeholder="Name this set" autocomplete="off" aria-label="Name this set"><button data-op="rssave">Save</button><button data-op="rscancel">Cancel</button>${f.msg ? `<span class="lgmsg">${esc(f.msg)}</span>` : ""}</div>`;
  const now = chosen(P, doc),
    canSave = listOf(P).length > 0;
  if (!now && !canSave) return "";
  const pick = now
    ? `<button data-op="rsload" title="Put this saved set in place of the rules above">Load</button><select data-rspick aria-label="Saved sets">${doc.sets
        .map((s) => `<option value="${esc(s.name)}"${s === now ? " selected" : ""}>${esc(s.name)}</option>`)
        .join("")}</select>`
    : "";
  const del = now
    ? `<button class="lgx" data-op="rsdel" title="Delete the set ${esc(now.name)}" aria-label="Delete the set ${esc(now.name)}">×</button>`
    : "";
  return `<div class="lgline rsl">${pick}${del}<button data-op="rssaveas"${canSave ? ' title="Save these rules as a set for any slate"' : ' disabled title="There are no rules to save"'}>${now ? "Save as" : "Save as a set"}</button></div>`;
}

/** Reads the sets for the slate on show; the answer, or null (the reason is shown). */
async function read(X, draw) {
  const slate = X.ctx().name;
  X.P.rs = { slate, doc: docOf(X.P, slate), err: null };
  try {
    const doc = await X.api(url(slate));
    if (!Array.isArray(doc?.sets)) throw new Error("the answer has no list of sets");
    if (slate !== X.ctx().name) return null;
    X.P.rs = { slate, doc, err: null };
  } catch (e) {
    if (slate !== X.ctx().name) return null;
    X.P.rs = { slate, doc: docOf(X.P, slate), err: `Your saved sets could not be read: ${e.message}` };
  }
  draw(X);
  return X.P.rs.err ? null : X.P.rs.doc;
}

/** Asked once a slate, when the Rules block first stands open on it; a read that failed is asked again when he opens the block again or presses one of its buttons. */
export function askSets(X, draw) {
  if (X.P.rs?.slate !== X.ctx().name) read(X, draw);
}
export const forgetFailedRead = (P) => {
  if (P.rs?.err) P.rs = null;
};

/** Sends one change; true when it is saved. A refusal is said on the line; when another window changed the sets, they are read again first. */
async function send(X, body, draw) {
  const slate = X.ctx().name,
    { P } = X;
  try {
    const doc = await X.api(url(slate), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, base: docOf(P, slate)?.saved_at ?? null }),
    });
    if (slate === X.ctx().name) P.rs = { slate, doc, err: null };
    return true;
  } catch (e) {
    if (slate !== X.ctx().name) {
      X.toast(`The set "${body.name}" was not ${body.op === "delete" ? "deleted" : "saved"}: ${e.message}`, "err");
      return false;
    }
    if (e.code === "SETS_CHANGED") await read(X, draw);
    P.rs = { ...P.rs, err: e.message };
    draw(X);
    return false;
  }
}

/** Puts rules the app matched to this slate in the mode's list, asking first when it is not empty. what: `the set "X"`. */
async function lay(X, { rules, said }, what, setLogic, draw) {
  const { P } = X,
    { mode } = P,
    slate = X.ctx().name,
    here = () => P.mode === mode && X.ctx().name === slate,
    say = (text) => {
      P.rsNote = text ? { mode, text } : null;
      draw(X);
    };
  await freshOpt(X); // the app's own copy of his rules first: one made on another screen is never taken for none
  if (!here()) return;
  if (!rules.length) return say(`Nothing was loaded from ${what}. ${said ?? ""}`.trim());
  if (!isEmpty(P)) {
    const n = listOf(P).length;
    const yes = await X.confirm(`Replace your ${n ? `${plural(n)} in ${mode}` : `${mode} rules`} with ${what}?`, {
      ok: "Replace",
    });
    if (yes !== true || !here()) return;
  }
  if (setLogic(X, structuredClone(rules))) say(said);
}

async function load(X, setLogic, draw) {
  const { mode } = X.P,
    name = chosen(X.P, docOf(X.P, X.ctx().name) ?? { sets: [] })?.name;
  const doc = await read(X, draw); // matched to the slate as it is now
  if (!doc || !name || X.P.mode !== mode) return; // Cash or GPP was switched while it was read
  const set = doc.sets.find((s) => s.name === name);
  if (!set) {
    X.P.rs = { ...X.P.rs, err: `The set "${name}" is not there any more; it was deleted on another screen.` };
    return draw(X);
  }
  return lay(X, set, `the set "${name}"`, setLogic, draw);
}

async function bring(X, setLogic, draw) {
  const { mode } = X.P,
    slate = X.ctx().name,
    doc = await read(X, draw),
    e = doc?.earlier?.[mode];
  if (!e?.slate || X.P.mode !== mode) return;
  return lay(X, e, `the rules from ${slateWords(e.slate, slate)}`, setLogic, draw);
}

async function save(X, draw) {
  const { P } = X,
    f = P.rsForm,
    name = String(f?.name ?? "")
      .trim()
      .replace(/\s+/g, " ");
  if (!f) return;
  if (!name) {
    f.msg = "Type a name for the set.";
    return draw(X);
  }
  const slate = X.ctx().name,
    rules = listOf(P),
    had = docOf(P, slate)?.sets.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (had && (await X.confirm(`Replace the saved set "${had.name}"?`, { ok: "Replace" })) !== true) return;
  if (slate !== X.ctx().name || P.rsForm !== f) return;
  if (!(await send(X, { op: "save", name, rules, ...(had ? { replace: true } : {}) }, draw))) return;
  P.rsForm = null;
  P.rsPick = name;
  draw(X);
}

async function remove(X, draw) {
  const { P } = X,
    slate = X.ctx().name,
    set = chosen(P, docOf(P, slate) ?? { sets: [] });
  if (!set || (await X.confirm(`Delete the saved set "${set.name}"?`, { ok: "Delete" })) !== true) return;
  if (slate !== X.ctx().name || !(await send(X, { op: "delete", name: set.name }, draw))) return;
  P.rsPick = null;
  draw(X);
}

/** The lines' own presses; true when op was one of them. */
export function setsClick(X, op, setLogic, draw) {
  const { P } = X;
  const act = {
    rsload: () => load(X, setLogic, draw),
    rsbring: () => bring(X, setLogic, draw),
    rssave: () => save(X, draw),
    rsdel: () => remove(X, draw),
    rssaveas: () => {
      P.rsForm = { name: "", msg: null };
      draw(X);
      X.el.querySelector?.("[data-rsname]")?.focus?.();
    },
    rscancel: () => {
      P.rsForm = null;
      draw(X);
    },
  };
  if (!Object.hasOwn(act, op)) return false;
  act[op]();
  return true;
}

/** The name box and the chooser; true when the target was one of them. */
export function setsInput(P, target) {
  const d = target.dataset ?? {};
  if (d.rsname != null) {
    if (P.rsForm) P.rsForm = { name: target.value, msg: null };
    return true;
  }
  if (d.rspick == null) return false;
  P.rsPick = target.value;
  return true;
}

/** Enter saves the name being typed, Esc leaves it. */
export function setsKey(X, e, draw) {
  if (e.target.dataset?.rsname == null || (e.key !== "Enter" && e.key !== "Escape")) return;
  e.preventDefault?.();
  setsClick(X, e.key === "Enter" ? "rssave" : "rscancel", null, draw);
}

/** The public site only: the mode's changed list noted for its next slate (slate/rule-sets.js noteRules), since no file there holds a visitor's rules. */
export function noteOnSite(X, mode, rules) {
  if (!globalThis.nbadfsSitePull) return;
  X.api(url(X.ctx().name), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op: "note", mode, rules }),
  }).catch((e) => console.warn("These rules will not be offered on the next slate:", e.message));
}
