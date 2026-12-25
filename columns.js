// The player table's columns (optimizer standard A1, A17): the standard's order, and Adam's own ticks and order, remembered
// per optimizer mode (Cash, GPP) in browser storage, a per-viewer convenience. The state helpers are pure and tested in node;
// columnsControl wires the Columns button and its list, whose listeners sit on the list's own element so they survive a redraw.
import { esc, keepFocus, remScale } from "./board-util.js";

// The player column is always on: a row with no name cannot be read.
export const COLUMNS = [
  // The row controls sit together at the far left (Adam, 11-13): star, thumbs, lock, NO (Adam 11-19, between the lock and the exclude), exclude, then Player.
  { key: "star", label: "Star" },
  { key: "thumbs", label: "Thumbs" },
  { key: "lock", label: "Lock" },
  { key: "no", label: "NO" },
  { key: "exclude", label: "Exclude" },
  { key: "name", label: "Player", required: true },
  { key: "pos", label: "Pos" },
  { key: "salary", label: "Salary" },
  // The Projections / Tonight block (Adam 2:29 PM 11-18): Proj and Value (calculated), then the typed inputs Min and DK/min, then Opp and Pace (Adam 3:21 PM 12-09, direction A: each one's effect on his DK/min, opp-view.js).
  { key: "projection", label: "Proj" },
  { key: "value", label: "Value" }, // the list and the phone's tile say "Value"; the table's head says Val (player-table.js)
  // The floor and its value (Adam 12:27 to 12:44 PM 12-18): the floor the server puts on each row, and that floor per $1K, each its own column beside Proj and Val
  { key: "floor", label: "Floor" },
  { key: "floor_value", label: "Floor val" },
  { key: "minutes", label: "Min" },
  { key: "new_min", label: "New min" }, // the separate learned minutes model's figure, view only, nothing reads it (Adam 4:48 PM 12-23, question M-100; minutes2/board-figure.js); a remembered state gets it after Min by cleanColumns
  { key: "dk_tonight", label: "DK/min Tonight" },
  { key: "min_swing", label: "Cons" }, // how much his minutes swing, beside DK/min, read-only (Adam 3:34 and 3:36 PM 12-17; minutes/minutes-swing.js)
  { key: "opp", label: "Opp" },
  { key: "pace", label: "Pace" },
  // Adam 1:23-1:38 PM 12-05 (item 1): Comb% (AB-Own%, ours mixed with TwoGun's) and AB% (AB-Own-Solo%, ours alone); TwoGun's TG Min, Usage %, Mins (usual) and the Min and Max Exp % boxes
  // moved to the player card (Adam 3:21 PM 12-09, direction A: card-figures.js), so a remembered state's keys for them are dropped (cleanColumns); TG% is back after AB% (Adam 2:10 PM 12-10)
  { key: "proj_own", label: "Comb%" },
  { key: "solo_own", label: "AB%" }, // our model alone, nothing of TwoGun's, read-only beside Comb% (Adam 1:10 PM 12-03)
  { key: "tg_own", label: "TG%" }, // TwoGun's projected ownership, read-only right after AB% (Adam 2:10 PM 12-10); also on the card
  // Stats, what happened: out of the default view since version 13 (Adam 12:27 to 12:44 PM 12-18), still in the Columns list; it stays last so its Season heading returns with it.
  { key: "dk_per_min", label: "DK/min Season" },
];
const BY_KEY = new Map(COLUMNS.map((c) => [c.key, c]));
const STANDARD = COLUMNS.map((c) => c.key);

/** The remembered state's version. 8 (Adam 2:23 PM 12-02): Own % is AB-Own%, and TG Own% (TwoGun's) takes AB-Own%'s place after it; 7 (Adam 9:58 AM 12-02): AB-Own% after Own %, so it shows for him; 6 (Adam 2:29 PM 11-18): Pos before Salary, then Proj, Value, Min, DK/min, Own %, TG Min, and Chg removed; 5 (Adam 4:34 PM 11-17): Proj, Min, DK/min, Value, Own %, TG Min; 4 (Adam, 11-13): the five controls first, then Player, the limits last; 3 (11-09) put projections, stats, then controls. A state from before the current version takes the standard's
 *  order once (its ticks kept, so what he hid stays hidden) and can be reordered from the Columns list afterwards. 2 (11-07) put Min and DK/m TON beside Val. */
export const COLUMNS_VERSION = 13; // 13 (Adam 12:27 to 12:44 PM 12-18): Floor and Floor val after Val, shown once, and the season DK/min out of the default view (an older state has it unticked once); his order and other ticks kept. 12 (Adam 3:36 PM 12-17): Cons after DK/min, shown once, his order and other ticks kept. 11 (Adam 2:10 PM 12-10): TG% back after AB%, shown once (a saved hidden list from before cannot hide it), his order and other ticks kept. 10(Adam 3:21 PM 12-09, direction A): Opp and Pace after DK/min, six columns moved to the card; the standard's order once, his ticks kept. 9 (Adam 2:07 PM 12-05): Comb%, AB% and TG% shown once
const BESIDE_VAL = ["minutes", "dk_tonight"];
/** The ownership columns a state from before version 9 shows once (Comb% and AB%; TG% left in version 10 and came back after AB% in version 11, shown once: TG_ONCE). */
export const OWN_TRIO = Object.freeze(["proj_own", "solo_own"]);
const TG_ONCE = "tg_own"; // a state from before version 11 shows it once (Adam 2:10 PM 12-10)
const SWING_ONCE = "min_swing"; // a state from before version 12 shows it once (Adam 3:36 PM 12-17)
/** The columns the standard view leaves out: ticked off in the default, and in a state from before version 13 once (it stays on the Columns list to tick back). */
export const OFF_BY_DEFAULT = Object.freeze(["dk_per_min"]);
const REORDER_BEFORE = 10; // a state older than this takes the standard's order once (versions 2 to 9)

/** The standard's order with every column ticked. */
export const defaultColumns = () => ({ v: COLUMNS_VERSION, order: [...STANDARD], hidden: [...OFF_BY_DEFAULT] });

/** A remembered state made safe: unknown and repeated keys dropped, a column it does not know put back after its standard
 *  neighbour, a required column never hidden. A state from before COLUMNS_VERSION takes the standard's order, once, with its ticks kept
 *  (before version 2 Min and DK/m TON were also ticked on). Anything that is not a state gives the standard's. */
export function cleanColumns(saved) {
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.order)) return defaultColumns();
  let order = [...new Set(saved.order)].filter((k) => BY_KEY.has(k));
  STANDARD.forEach((k, i) => {
    if (order.includes(k)) return;
    const prev = i === 0 ? -1 : order.indexOf(STANDARD[i - 1]);
    order.splice(prev + 1, 0, k);
  });
  if (!(saved.v >= REORDER_BEFORE)) order = [...STANDARD];
  const showBeside = !(saved.v >= 2),
    showOwn = !(saved.v >= 9),
    showTg = !(saved.v >= 11),
    showSwing = !(saved.v >= 12);
  const kept = Array.isArray(saved.hidden)
    ? [...new Set(saved.hidden)].filter(
        (k) =>
          BY_KEY.has(k) &&
          !BY_KEY.get(k).required &&
          !(showBeside && BESIDE_VAL.includes(k)) &&
          !(showOwn && OWN_TRIO.includes(k)) &&
          !(showTg && k === TG_ONCE) &&
          !(showSwing && k === SWING_ONCE),
      )
    : [];
  const hidden = saved.v >= 13 ? kept : [...new Set([...kept, ...OFF_BY_DEFAULT])]; // version 13 takes the season DK/min off once; a later tick of it stays
  return { v: COLUMNS_VERSION, order, hidden };
}

/** The columns an iPad's list starts without (Adam 11:57 PM 12-24): the ones between Val and Comb%, so Player, Pos, Salary, Proj, Val, Min and Comb% fit an upright iPad
 *  with no sideways scroll; each stays on the Columns list to tick back, and the iPad remembers its own choice apart from the desktop's. */
export const IPAD_OFF = Object.freeze(["floor", "floor_value", "new_min", "dk_tonight", "min_swing", "opp", "pace"]);
/** The standard's order with an iPad's columns ticked: IPAD_OFF and the standard's own off ones unticked. */
export const ipadColumns = () => ({ ...defaultColumns(), hidden: [...OFF_BY_DEFAULT, ...IPAD_OFF] });

/** The stored text to a state; missing or unreadable text gives the standard's (an iPad's: `fallback` ipadColumns). */
export function parseColumns(text, fallback = defaultColumns) {
  if (typeof text !== "string") return fallback();
  try {
    return cleanColumns(JSON.parse(text));
  } catch {
    return fallback(); // a damaged remembered choice is only a lost convenience: the standard's order stands
  }
}

/** The keys the table draws, in order. `force` lists columns drawn even when unticked. */
export const shownKeys = (st, { force = [] } = {}) =>
  st.order.filter((k) => !st.hidden.includes(k) || force.includes(k));

/** The keys the table draws for the page's state: in late swap mode the lock column always draws, as it holds the row's slot picker. */
export const tableKeys = (st, { lateSwap = false } = {}) => shownKeys(st, { force: lateSwap ? ["lock"] : [] });

/** Beside the player count when the sort's own column is hidden, so the row order still has a reason on screen; "" otherwise. */
export const sortNote = (keys, sort) =>
  keys.includes(sort.key) || !BY_KEY.has(sort.key) ? "" : ` · sorted by ${BY_KEY.get(sort.key).label}`;

/** True when a click fell outside `wrap`. The path is the one the click took, so a control the click's own handler has just
 *  redrawn away still counts as inside. */
export const clickedOutside = (e, wrap) => !e.composedPath().includes(wrap);

/** Which edge of the row under a drag the dropped column lands on (moveColumn's rule): "bottom" dragging down, "top" dragging
 *  up, null over itself. */
export function dropEdge(st, key, over) {
  const from = st.order.indexOf(key),
    to = st.order.indexOf(over);
  return from < 0 || to < 0 || from === to ? null : from < to ? "bottom" : "top";
}

/** The Columns list's entries, in order. */
export const listedColumns = (st) => st.order.map((k) => ({ ...BY_KEY.get(k), on: !st.hidden.includes(k) }));

/** Ticks or unticks a column; a required one stays on. */
export function toggleColumn(st, key) {
  if (!BY_KEY.has(key) || BY_KEY.get(key).required) return st;
  return { ...st, hidden: st.hidden.includes(key) ? st.hidden.filter((k) => k !== key) : [...st.hidden, key] };
}

/** Moves `key` to the place of `over`: below it when dragged down, above it when dragged up. */
export function moveColumn(st, key, over) {
  const from = st.order.indexOf(key),
    to = st.order.indexOf(over);
  if (from < 0 || to < 0 || from === to) return st;
  const order = [...st.order];
  order.splice(from, 1);
  order.splice(to, 0, key);
  return { ...st, order };
}

/** The Columns list's markup. */
export function columnsListHtml(st) {
  const rows = listedColumns(st)
    .map(
      (c) =>
        `<li class="colrow" data-col="${esc(c.key)}"><span class="hnd" draggable="true" tabindex="0" role="button" data-col-handle="${esc(c.key)}" title="Drag to move ${esc(c.label)}; the up and down arrow keys move it too" aria-label="Move ${esc(c.label)}">⠿</span>` +
        `<label><input type="checkbox" data-col-tick="${esc(c.key)}"${c.on ? " checked" : ""}${c.required ? ` disabled title="The player column stays on"` : ""}> ${esc(c.label)}</label></li>`,
    )
    .join("");
  return `<ul class="collist">${rows}</ul><button class="colreset" data-col-reset>Reset columns</button>`;
}

/** An iPad either way up: a touch screen 600 to 1399 px wide and over 500 px tall (narrower or shorter is the phone view, phone-model.js PHONE_QUERY). ui-sweep.css's iPad block uses the same query. */
export const IPAD_QUERY = "(pointer:coarse) and (min-width:600px) and (min-height:501px) and (max-width:1399px)";
const onIpad = () => Boolean(globalThis.matchMedia?.(IPAD_QUERY).matches);
const storeKey = (mode) => `nbaboard.columns.${mode}${onIpad() ? ".ipad" : ""}`;

/** Wires the Columns button and its list. mode() is the optimizer's mode now; onChange() redraws the table. */
export function columnsControl({ btn, pop, mode, tryStore, onChange }) {
  const fallback = () => (onIpad() ? ipadColumns() : defaultColumns());
  const load = (m) =>
    parseColumns(
      tryStore(() => localStorage.getItem(storeKey(m))),
      fallback,
    );
  let forMode = mode(),
    st = load(forMode),
    dragging = null;
  const draw = () =>
    keepFocus(pop, () => {
      pop.innerHTML = columnsListHtml(st);
    });
  const set = (next) => {
    if (next === st) return;
    st = next;
    tryStore(() => localStorage.setItem(storeKey(forMode), JSON.stringify(st)));
    draw();
    onChange();
  };
  const wrap = btn.closest(".colsw");
  const close = () => {
    pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
  };
  btn.addEventListener("click", () => {
    if (!pop.hidden) return close();
    draw();
    pop.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    pop.querySelector(".hnd")?.focus({ preventScroll: true }); // Esc and the arrows work however the list was opened
  });
  document.addEventListener("click", (e) => {
    if (!pop.hidden && clickedOutside(e, wrap)) close();
  });
  pop.addEventListener("change", (e) => {
    const k = e.target.dataset?.colTick;
    if (k) set(toggleColumn(st, k));
  });
  pop.addEventListener("click", (e) => {
    if (!e.target.closest?.("[data-col-reset]")) return;
    st = fallback();
    tryStore(() => localStorage.removeItem(storeKey(forMode)));
    draw();
    pop.querySelector("[data-col-reset]").focus({ preventScroll: true });
    onChange();
  });
  // Dragging moves a column on the drop only, as a redraw during a drag would end it. No pointer position is read, so the
  // wide-screen body zoom cannot put a column in the wrong place.
  const clearOver = () => pop.querySelectorAll(".colrow.over").forEach((r) => r.classList.remove("over", "down"));
  pop.addEventListener("dragstart", (e) => {
    const k = e.target.dataset?.colHandle;
    if (!k) {
      e.preventDefault();
      return;
    }
    dragging = k;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", k);
    e.dataTransfer.setDragImage(e.target.closest(".colrow"), 8 * remScale(), 8 * remScale());
  });
  pop.addEventListener("dragover", (e) => {
    const row = e.target.closest?.(".colrow");
    if (!dragging || !row) return;
    e.preventDefault();
    clearOver();
    const edge = dropEdge(st, dragging, row.dataset.col);
    if (edge) row.classList.add("over", ...(edge === "bottom" ? ["down"] : []));
  });
  pop.addEventListener("drop", (e) => {
    const row = e.target.closest?.(".colrow");
    if (!dragging || !row) return;
    e.preventDefault();
    const k = dragging;
    dragging = null;
    clearOver();
    set(moveColumn(st, k, row.dataset.col));
  });
  pop.addEventListener("dragend", () => {
    dragging = null;
    clearOver();
  });
  wrap.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !pop.hidden) {
      e.stopPropagation();
      close();
      btn.focus();
    }
  });
  pop.addEventListener("keydown", (e) => {
    const k = e.target.dataset?.colHandle;
    if (!k || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const list = listedColumns(st).map((c) => c.key);
    const next = list[list.indexOf(k) + (e.key === "ArrowUp" ? -1 : 1)];
    if (next) set(moveColumn(st, k, next));
  });
  return {
    keys: (opts) => tableKeys(st, opts),
    /** The optimizer's mode changed: its own remembered columns take over. */
    setMode(next) {
      if (next === forMode) return;
      forMode = next;
      st = load(next);
      if (!pop.hidden) draw();
      onChange();
    },
  };
}
