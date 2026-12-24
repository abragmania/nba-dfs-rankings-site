// The Lineups tab (Adam, 2026-11-04, mock-up Version 1): the lineups of the last build and the saved lineups side by side in one
// full-width screen, with a summary strip, a "This build" / "Saved" switch, Filter by player, sort, the exposure table on the
// left and the cards in as many columns as fit. A saved lineup has everything a built one has: the same exposure table, You vs
// field, Filter, sort, swap buttons and download, plus the mode filter. Everything here is pure (markup strings and lists);
// panel.js draws it and handles its clicks. A card row is the shared one (card-row.js) with the team logo leading, the team's
// tint, the slot as small muted text and a CORR chip on a game stack (corr.js).
import { esc, nameOpen, outNameOpen } from "./board-util.js";
import { totals } from "./card-row.js";
import { builtOnOf, effMode } from "./recent-builds.js";
import { savedLetterOf } from "./saved-panel.js";
import { MAX_SPOTS } from "./spot-name.js";
import { unavailableMen, unavailableLabel } from "./out-flags.js";
export {
  summaryCells,
  noLineHtml,
  builtAtText,
  compareLineups,
  figuresOf,
  viewModel,
  heldRow,
  countedText,
  lineupsTabHtml,
  modeLabel,
  lateSavedKeys,
  lockedInEveryText,
  kindOf,
  kindCounts,
} from "./lineups-tab-view.js";

/** The kinds the Lineups tab switches between; "Other" holds a saved lineup of no known mode so none is ever hidden (it has a button only when it holds some). */
export const KINDS = ["Cash", "GPP", "Late", "Other"];

/**
 * The kind on show. want: the one Adam clicked (null until he does, and again after a new build); view: "build" or "saved"; counts: { build, saved }, each
 * { Cash, GPP, Late, Other }; newest: the kind of the newest build, or null. Recently generated opens on the kind built last; Saved on the one
 * last looked at, else the newest build's kind when it has saved lineups, else the first kind that has some. Pure.
 */
export function resolveKind(want, view, counts, newest) {
  if (KINDS.includes(want)) return want;
  if (view === "build") return newest ?? "Cash";
  const here = counts.saved;
  if (newest && here[newest] > 0) return newest;
  return KINDS.find((k) => here[k] > 0) ?? newest ?? "Cash";
}

/** The one line for a kind with no lineups when the other kinds have some: "No GPP lineups. Cash has 150."; "" when every kind is empty. what: "" or "saved ". Pure. */
export function emptyKindLine(kind, here, what = "") {
  const others = KINDS.filter((k) => k !== kind && here[k] > 0).map((k) => `${k} has ${here[k]}`);
  return others.length ? `No ${what}${kind} lineups. ${others.join(", ")}.` : "";
}

/** The Lineups tab's badge: "155 · 3 saved", the built ones a bare number (Adam 4:47 PM 12-15); one part alone when the other is none; "" with neither. Pure. */
export const tabBadgeText = (built, saved) =>
  [built > 0 ? `${built}` : "", saved > 0 ? `${saved} saved` : ""].filter(Boolean).join(" · ");

export const SORTS = [
  ["proj", "Projection", "Most projected points first"],
  ["floor", "Floor", "Highest floor first"], // Cash only (sortsFor)
  ["sal", "Salary", "Most salary used first"],
  ["own", "Ownership", "Lowest total ownership first"],
  ["new", "Newest", "Newest first (a build's own order)"],
  ["label", "Label", "By label (no label last), then most projected points first"], // Saved only (sortsFor)
];
/** The sorts a kind has: the floor is a Cash number, so the other kinds have no button for it; the label is a saved lineup's, so only Saved has it,
 *  and there Newest reads Order, as lineups moved to the top come first (Adam 12-23). Pure. */
export const sortsFor = (kind, view = "build") =>
  SORTS.filter(([k]) => (k !== "floor" || kind === "Cash") && (k !== "label" || view === "saved")).map((s) =>
    s[0] === "new" && view === "saved"
      ? ["new", "Order", "Newest saved first, with lineups you moved to the top first"]
      : s,
  );
/**
 * The sort in force: { sort, rev }. The one he pressed stands; before he presses any, Cash goes by floor when its newest build was built on floors, and everything else by projection. A floor sort he
 * pressed in Cash reads as projection on a kind that has none, and a label sort reads so off the Saved view. Pure.
 */
export function sortInForce(lt, kind, builds, view = "build") {
  const cash = kind === "Cash";
  if (lt.sort && (cash || lt.sort !== "floor") && (view === "saved" || lt.sort !== "label"))
    return { sort: lt.sort, rev: !!lt.rev };
  const onFloors = builtOnOf((builds ?? []).find((b) => b.mode === "Cash")) === "floor";
  return { sort: cash && onFloors ? "floor" : "proj", rev: false };
}
/** The arrow on the sort in force: up is low to high, down is high to low (Projection, Floor and Salary start down, Ownership starts up). */
export const sortArrow = (key, rev) => ((key === "own" || key === "label") !== !!rev ? "▲" : "▼");

/** The tab's own state: view null means "this build when there is one, else saved". */
export const freshLt = () => ({
  view: null,
  kind: null, // Cash, GPP or Late; null until he picks one: the build view then opens on the kind built last (resolveKind)
  show: "cards",
  q: "",
  sort: null, // null until he presses one: sortInForce picks it
  rev: false,
  men: [],
  without: [],
  spot: "All",
  replace: false,
  openOther: [],
  outOnly: false,
  all: false, // "Show all N": the cards drawn past the first CARD_CAP (Adam, walk-through 12-14)
  sel: [], // the ticked cards' keys (Adam 12-23); cleared when the view or kind changes
  anchor: null, // the last tick clicked, where a Shift-click range starts
  tag: "All", // the label filter on Saved: "All", "None" or a label
  tagText: "", // what is typed in the bar's label box
});

/** How many lineup cards the tab draws before "Show all N" (150 cards of eight rows made the tab slow and long). */
export const CARD_CAP = 20;
/** The cards to draw: the first CARD_CAP lineups of each build (of the saved list as one), or all once "Show all" is pressed, so a small Cash or Late build is never
 *  hidden behind a 150-lineup one. `hidden` is how many wait behind the button. Pure. */
export function cardsToDraw(shown, all) {
  if (all) return { draw: shown, hidden: 0 };
  const seen = new Map();
  const draw = shown.filter((e) => {
    const k = e.bid ?? "saved",
      n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n < CARD_CAP;
  });
  return { draw, hidden: shown.length - draw.length };
}

// ---- spots (Adam's contest entries; spots.json on the server): a saved lineup holds none, one or several ----
const SPOT_COLOURS = ["#7ee787", "#79c0ff", "#d2a8ff", "#f778ba", "#56d4dd", "#b6e354", "#9ea8ff", "#e6edf3"]; // eight, so a card's spots never share one
// A spots object is replaced, never changed in place, so its sorted names and each name's place are worked out once per object.
const byName = new Intl.Collator("en", { numeric: true }).compare,
  sortedCache = new WeakMap();
const sortedOf = (spots) => {
  if (!spots || typeof spots !== "object") return { names: [], at: new Map() };
  let s = sortedCache.get(spots);
  if (!s) {
    const names = Object.keys(spots).sort(byName);
    s = { names, at: new Map(names.map((n, i) => [n, i])) };
    sortedCache.set(spots, s);
  }
  return s;
};
export const spotNames = (spots) => sortedOf(spots).names;
const spotColour = (name, spots) => SPOT_COLOURS[(sortedOf(spots).at.get(name) ?? 0) % SPOT_COLOURS.length];
/** The spots a saved lineup holds, in name order. */
export const heldSpots = (spots, id) => spotNames(spots).filter((n) => spots[n]?.lineup_id === String(id));
/** The next unused "GPP #n". */
export function nextGppName(spots) {
  let n = 1;
  while (Object.hasOwn(spots ?? {}, `GPP #${n}`)) n++;
  return `GPP #${n}`;
}
/** A saved lineup's name as its card shows it: the name Adam gave it, else "Lineup A" by the letter of its place saved (as on main). */
export const savedLabel = (l, names, saved) => names?.[l.id] ?? `Lineup ${savedLetterOf(l, saved)}`;

/** Who holds a spot now, in words, for the menu. */
function holderText(spots, name, id, saved, names) {
  const hold = spots[name]?.lineup_id;
  if (hold == null) return "empty";
  if (String(hold) === String(id)) return "this lineup";
  const l = saved.find((x) => String(x.id) === String(hold));
  return l ? savedLabel(l, names, saved) : "a deleted lineup";
}

const normName = (n) =>
  String(n ?? "")
    .trim()
    .toLowerCase();
/** The names on the slate's out list (men who are Out leave the slate's players and appear only there, with no dk_id). */
export const outNameSet = (outList) => new Set((outList ?? []).map((o) => normName(o?.name)).filter(Boolean));
/** The same from the page's context: the slate's out list, and the Set of Out names the board keeps (slate-refresh.js outNamesOf). */
export const outNamesOfCtx = (c) => new Set([...outNameSet(c.outList), ...[...(c.outNames ?? [])].map(normName)]);

export { unavailableMen, unavailableLabel }; // their one copy is out-flags.js (no import cycle, review 12-02); kept here for the files that read them from this one
// before: "built before the 7:00 PM news" (out-flags.js beforeNewsText), beside the names, when the man went Out after the card was made (Adam 8:02 PM 12-02).
export const badTag = (men, before = "") => {
  const bad = unavailableMen(men);
  return bad.length
    ? `<div class="lt-bad" title="This lineup holds a man who cannot play">${bad.map((b) => (b.unnamed ? esc(unavailableLabel(b)) : `${b.stale ? (b.why === "Out" && b.team ? outNameOpen(b.name, b.team) : esc(b.name)) : nameOpen(b.name, b.id)} is ${b.why === "Out" ? "Out" : "off the board"}`)).join(" · ")}${before ? `<em class="lt-before">${esc(before)}</em>` : ""}</div>`
    : "";
};

function spotMenuHtml(e, { spots, saved, names, warn, text }) {
  const id = esc(e.id);
  const alert =
    warn?.id === String(e.id)
      ? `<div class="spwarn">${warn.names.map((n) => esc(n)).join(", ")}. Give <b>${esc(warn.spot)}</b> to this lineup anyway?<span><button data-op="spotforce" data-id="${id}" data-spot="${esc(warn.spot)}">Assign anyway</button><button data-op="spotcancel">Cancel</button></span></div>`
      : "";
  const rows = spotNames(spots)
    .map((n) => {
      const mine = spots[n]?.lineup_id === String(e.id),
        empty = spots[n]?.lineup_id === null;
      return (
        `<span class="spr"><button class="spm${mine ? " mine" : ""}" data-op="spotset" data-id="${id}" data-spot="${esc(n)}" title="${mine ? "Take this spot off this lineup" : "Give this spot to this lineup"}"><i style="color:${spotColour(n, spots)}">${mine ? "✓" : "●"}</i><b>${esc(n)}</b><em>${esc(holderText(spots, n, e.id, saved, names))}</em></button>` +
        (empty
          ? `<button class="spx" data-op="spotdrop" data-spot="${esc(n)}" title="Remove the empty spot ${esc(n)}">×</button>`
          : "") +
        `</span>`
      );
    })
    .join("");
  // The list scrolls inside the menu; the ways to make a new spot stay under it, always in view (lineups-panel.js placeSpotMenu). At
  // MAX_SPOTS the slate holds as many spots as the server takes, so no new one is offered, only a line saying so.
  const full = Object.keys(spots ?? {}).length >= MAX_SPOTS,
    gpp = nextGppName(spots);
  const add = full
    ? `<div class="spnone spfull">Spot limit reached (${MAX_SPOTS}). Remove an empty spot to add one.</div>`
    : `<button class="spm new" data-op="spotset" data-id="${id}" data-spot="${esc(gpp)}">+ new <b>${esc(gpp)}</b></button>` +
      (Object.hasOwn(spots, "Cash")
        ? ""
        : `<button class="spm new" data-op="spotset" data-id="${id}" data-spot="Cash">+ new <b>Cash</b></button>`) +
      `<div class="spadd"><input data-spotname="${id}" maxlength="40" placeholder="or type a name" value="${esc(text?.id === String(e.id) ? text.text : "")}" autocomplete="off"><button data-op="spotadd" data-id="${id}">Add</button></div>`;
  return `<div class="spmenu">${alert}<div class="splist">${rows || `<div class="spnone">No spots yet.</div>`}</div><div class="spfoot">${add}</div></div>`;
}

export const spotChipHtml = (e, ctx) => {
  if (!ctx.ready) return ""; // the spots have not been read: unknown, so no chip and no menu
  const held = heldSpots(ctx.spots, e.id);
  const tags = held.length
    ? held.map((n) => `<span class="spt" style="--sc:${spotColour(n, ctx.spots)}">${esc(n)}</span>`).join("")
    : `<span class="spt none">No spot</span>`;
  // A swapped lineup that is not saved cannot take a spot: the spot file keeps the saved men.
  if (e.swapped)
    return `<span class="spw"><span class="spchip locked" title="Save this lineup first: a spot holds a saved lineup">${tags}<i>Save first</i></span></span>`;
  return `<span class="spw"><button class="spchip${ctx.spotMenu === e.id ? " on" : ""}" data-op="spotmenu" data-id="${esc(e.id)}" title="Spots (your contest entries) this lineup holds; click to change">${tags}<i>▾</i></button>${ctx.spotMenu === e.id ? spotMenuHtml(e, ctx) : ""}</span>`;
};

// ---- labels (Adam 12-23): a short label put on many saved lineups at once, a chip on each card and a filter; kept with the lineup on the server (store.js tagLineups) ----
/** An entry's label, "" for none (a built lineup has none). */
export const tagOf = (e) => (e?.kind === "saved" && typeof e.l?.tag === "string" ? e.l.tag : "");
/** The labels a list holds, each once, in name order. Pure. */
export const tagsOf = (list) => [...new Set(list.map(tagOf).filter(Boolean))].sort(byName);
/** A list after the label filter: "All" (or a label no lineup holds now), "None" (no label) or a label. Pure. */
export function byTag(list, filter) {
  if (filter == null || filter === "All") return list;
  if (filter === "None") return list.filter((e) => !tagOf(e));
  return tagsOf(list).includes(filter) ? list.filter((e) => tagOf(e) === filter) : list;
}

// ---- picking many lineups at once (Adam 12-23): a tick on each card; the bar's actions work on the ticked lineups that are on show ----
/** The ticked entries among those shown, in the order shown. sel: the ticked keys. Pure. */
export const pickedOf = (shown, sel) => {
  const s = new Set(sel ?? []);
  return shown.filter((e) => s.has(e.key));
};
/**
 * The ticks after a click on one card's tick: it turns that card on or off; with Shift held and an earlier click on show, every card between the two
 * takes the clicked card's new state. Returns { sel, anchor }. Pure.
 */
export function nextPick(sel, key, shownKeys, { shift = false, anchor = null } = {}) {
  const s = new Set(sel ?? []);
  const on = !s.has(key);
  const a = shift && anchor != null ? shownKeys.indexOf(anchor) : -1,
    b = shownKeys.indexOf(key);
  const range = a >= 0 && b >= 0 ? shownKeys.slice(Math.min(a, b), Math.max(a, b) + 1) : [key];
  for (const k of range) on ? s.add(k) : s.delete(k);
  return { sel: [...s], anchor: key };
}

/** Saved lineups after the spot filter: "All", "None" (holds no spot) or a spot's name. */
export const bySpot = (list, spots, filter) =>
  filter === "All" || filter == null
    ? list
    : list.filter((e) =>
        filter === "None" ? heldSpots(spots, e.id).length === 0 : spots?.[filter]?.lineup_id === String(e.id),
      );

export const stampET = (iso) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms)
    ? `${new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET`
    : null;
};

/** The two lists the tab switches between, each entry { key, kind, ids, mode, ... } (key "b:<index>" or "s:<saved id>"). */
export function entriesOf(P, every = false) {
  // The slate's latest build of each mode (P.builds holds one per mode: a new build replaces only its mode's); a lineup's key names its build and its place in it.
  // The board's mode is the filter (Adam, 11-12): a held build of the other mode is not listed; `buildOther` says it is there.
  // every: the Lineups tab and its badge list every build, Cash, GPP and Late, each under its own heading, in any mode (Adam, walk-through 12-14, item 1);
  // the phone's Build screen and the panel keep the mode's own list.
  const cur = !every && (P.mode === "Cash" || P.mode === "GPP") ? P.mode : null;
  // A Late Optimize run (mode "Late") belongs to the board mode it was built for (effMode), so it lists, saves and exports like any build there.
  const held = (P.builds ?? []).filter((b) => cur == null || effMode(b) === cur),
    away = (P.builds ?? []).find((b) => cur != null && effMode(b) !== cur);
  const buildOther = away ? { mode: effMode(away), n: away.lineups.length } : null;
  const build = held.flatMap((b) =>
    b.lineups.map((l, i) => ({
      key: `b:${b.id}:${i}`,
      kind: "build",
      bid: b.id,
      b,
      i,
      n: i + 1,
      total: b.lineups.length,
      ids: l.ids,
      mode: effMode(b),
      builtAt: b.built_at,
    })),
  );
  // Saved lineups split by mode (Adam, 11-12): the board's mode is the list; the other mode, and any lineup with no mode, go in `other` and are never dropped.
  const entry = (l) => {
    const base = l.orig ?? l.slots; // the men as saved: the names kept with the lineup line up with these ids
    return {
      key: `s:${l.id}`,
      kind: "saved",
      id: l.id,
      n: l.id,
      l,
      ids: l.slots,
      nameById: new Map(base.map((id, i) => [id, l.names?.[i] ?? null])),
      mode: l.mode,
      savedAt: l.saved_at,
      swapped: l.swapped === true,
      stale: l.stale === true,
      legal: l.legal,
      reasons: l.reasons,
    };
  };
  const all = [...(P.saved ?? [])].reverse();
  const other = { Cash: [], GPP: [], none: [] };
  for (const l of all)
    if (cur != null && l.mode !== cur) other[l.mode === "Cash" || l.mode === "GPP" ? l.mode : "none"].push(entry(l));
  return { build, saved: all.filter((l) => cur == null || l.mode === cur).map(entry), other, buildOther };
}

export const spotOf = (P, view) => (view === "saved" && P.spotsReady ? P.lt.spot : "All");

export const viewOf = (P, lists) => P.lt.view ?? (lists.build.length ? "build" : "saved");

/** Seats an entry's men as the card draws them and takes its totals. men[k] is a slate player or a { dk_id, stale } stub. */
export function prep(e, { byId, seat, outNames = new Set(), knownName = null }) {
  // A man who left the slate's players is a stub that keeps the name saved with the lineup (or the one the board remembers), and is
  // Out when the slate's out list names him.
  const stub = (id) => {
    const name = e.nameById?.get(id) ?? knownName?.(id) ?? null;
    return { dk_id: id, stale: true, name, out: name != null && outNames.has(normName(name)) };
  };
  const men = seat(e.ids.map((id) => byId.get(id) ?? stub(id))).men;
  return { ...e, men, t: totals(men.map((p) => (p?.stale ? null : p))) };
}

/** The sort state after a click on a sort button: the same key reverses, a new key starts in its natural direction. */
export const nextLtSort = (lt, key) => (lt.sort === key ? { sort: key, rev: !lt.rev } : { sort: key, rev: false });

/** Sorts by a total, a missing one last either way. Every key sorts both ways: `rev` turns the key's natural direction round
 *  (natural: Projection, Floor and Salary high to low, Ownership low to high, Newest the order given). Anything unknown keeps the order given. A new array. */
export function sortEntries(list, key, rev = false) {
  if (key === "label") {
    // A to Z by label (rev: Z to A), a lineup with no label last either way, then the most projected first inside each label.
    const proj = sortEntries(list, "proj");
    return proj
      .map((e, i) => [e, i])
      .sort(([a, i], [b, j]) => {
        const x = tagOf(a),
          y = tagOf(b);
        return !x - !y || (x && y ? (rev ? -1 : 1) * byName(x, y) : 0) || i - j;
      })
      .map(([e]) => e);
  }
  const f = { proj: (x) => x.t.projection, floor: (x) => x.t.floor, sal: (x) => x.t.salary, own: (x) => x.t.own }[key];
  if (!f) return rev && key === "new" ? [...list].reverse() : [...list];
  const dir = (key === "own" ? 1 : -1) * (rev ? -1 : 1);
  return [...list].sort((a, b) => {
    const x = f(a),
      y = f(b);
    return (x == null) - (y == null) || (x == null ? 0 : dir * (x - y));
  });
}

/** Filter by player (any man whose name holds the text), by the exposure table's men (Filter: holding all; Without: holding none,
 *  Adam 4:52 PM 11-19), and (saved) by mode. */
export function filterEntries(list, { q = "", men = [], without = [], mode = "All" }, useMode) {
  const text = q.trim().toLowerCase();
  return list.filter(
    (e) =>
      (!useMode || mode === "All" || e.mode === mode) &&
      men.every((m) => e.ids.includes(m)) && // the men filtered: only lineups holding every one of them (an AND)
      !without.some((m) => e.ids.includes(m)) && // the men left out: only lineups holding none of them
      (!text ||
        e.men.some((p) =>
          String(p?.name ?? "")
            .toLowerCase()
            .includes(text),
        )),
  );
}

/** The filter after a Filter or Without click on a man: on that side he is added, or taken off when he is on it; a man is never on both sides. A new object. */
export function nextManFilter(lt, side, id) {
  const men = lt.men ?? [],
    without = lt.without ?? [];
  if (side === "without")
    return without.includes(id)
      ? { men, without: without.filter((x) => x !== id) }
      : { men: men.filter((x) => x !== id), without: [...without, id] };
  return men.includes(id)
    ? { men: men.filter((x) => x !== id), without }
    : { men: [...men, id], without: without.filter((x) => x !== id) };
}

export const range = (vals, f) => {
  const v = vals.filter((x) => typeof x === "number");
  if (!v.length) return null;
  const lo = Math.min(...v),
    hi = Math.max(...v);
  return f(lo) === f(hi) ? f(lo) : `${f(lo)} to ${f(hi)}`;
};
