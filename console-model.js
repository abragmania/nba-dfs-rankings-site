// The console's state for one slate: the teams from the inputs route, his saved work per team (ST) and the calculations on them,
// through console-engine.js. No page here, so the tests can run it in node.
import { keyOf, outsOf, emptyPins, scenario, scenarioKept, teamFor } from "./console-engine.js?v=8192947a615c";

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
/** His last name, a generational suffix aside. */
export const lastName = (name) => {
  const words = String(name).trim().split(/\s+/);
  while (words.length > 1 && SUFFIX.test(words.at(-1))) words.pop();
  return words.at(-1);
};
/** "T. Varga": first initial and the rest of the name. */
export const shortName = (name) => {
  const words = String(name).trim().split(/\s+/);
  return words.length > 1 ? `${words[0][0]}. ${words.slice(1).join(" ")}` : words[0];
};
/** A man's name in the table, side panel and sweep: short, or his whole name when another man on the team has the same short one. */
export const tableName = (T, p) =>
  T.pl.filter((x) => shortName(x.name) === shortName(p.name)).length > 1 ? p.name : shortName(p.name);
/** A man's name on a chip, in a scenario's name and in the history: his last name, or his whole name when another man shares it. */
export const chipName = (T, p) =>
  T.pl.filter((x) => lastName(x.name) === lastName(p.name)).length > 1 ? p.name : lastName(p.name);
/** Lowercase with accents gone, for the command box's matching. */
export const plain = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
export const sgn = (x) => (Math.abs(x) < 0.05 ? "0.0" : (x > 0 ? "+" : "") + f1(x));
export const dcls = (x) => (Math.abs(x) < 0.05 ? "dim" : x > 0 ? "up" : "dn");

/** What the team's teams object becomes: T per team (men by usual minutes, byId, tonightKey) and ST (his work). Each team opens on the scenario
 *  on show when his work was last saved (rec.on), else the one an Apply last sent (`appliedKeys`: { key, tonight }, or the key alone in an older record),
 *  else Tonight. rec.on is saved with every change, so it is never older than the applied key: a change whose send never landed is not lost on a reload.
 *  Each is rebased from the Tonight it was made on onto this one (moveTo), his pins carried across; an id no longer on the team drops. */
export function buildModel(inputs, saved, appliedKeys = {}) {
  const TEAMS = {},
    ST = {};
  for (const [code, input] of Object.entries(inputs.teams))
    ({ T: TEAMS[code], S: ST[code] } = buildTeam(input, saved?.[code], appliedKeys?.[code]));
  return { TEAMS, ST };
}

/** One team's T and S from its inputs, its saved record and its applied key (buildModel's rules). Also how a page takes another page's newer record for a team.
 *  A record's old `source` (the retired TwoGun / Ours switch, Adam 10:36 AM 12-08) is never read and is not written back (recordOf). */
export function buildTeam(input, rec, ak) {
  const T = shapeTeam(input),
    S = stateFor(T, rec);
  pruneFlips(T, S);
  const recTonight = typeof rec?.tonight === "string" ? rec.tonight : T.tonightKey;
  const applied =
    ak === undefined || ak === null ? null : typeof ak === "string" ? { key: ak, tonight: recTonight } : ak;
  if (typeof rec?.on === "string") moveTo(T, S, outsOf(rec.on), recTonight);
  else if (applied)
    moveTo(T, S, outsOf(applied.key), typeof applied.tonight === "string" ? applied.tonight : recTonight);
  else moveTo(T, S, outsOf(recTonight), recTonight);
  S.sticky = Boolean(applied) || typeof rec?.on === "string"; // keeps saving where he is, so a reload never falls back to an older applied key
  return { T, S };
}

/** A saved team record in one canonical text (default sections filled, every key sorted), so two pages' records compare by what they hold, not by how they were written. */
export function canonRecord(rec) {
  const sort = (v) =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, sort(v[k])]),
          )
        : v;
  const { his_at: _stamp, source: _retired, ...held } = rec ?? {}; // his_at (when he saved) is the sync's stamp, not part of what the record says; source: the retired minutes switch, never read (Adam 10:36 AM 12-08)
  return JSON.stringify(sort({ saved: [], pins: {}, handouts: {}, combos: {}, ...held }));
}
/** Whether two saved team records differ: another page wrote one of them. */
export const recordsDiffer = (a, b) => canonRecord(a) !== canonRecord(b);
/** A short fixed hash of a text (cyrb53, 14 hex digits). Pure; runs in the browser too. */
export function textSig(text) {
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}
/** A team record's `seen` (11-13 audit, state 1): the hash of what it holds (canonRecord, his_at aside). A page sends back the one it last read or wrote with each save and send, so the server
 *  refuses one made on an older copy whatever wrote since, the news pass, a what-if or a resend included (they carry his_at, which the base check alone compares). */
export const recordSig = (rec) => textSig(canonRecord(rec));

/** What is in the box he is typing in (an input with a value other than its shown default), else null. A redraw puts it back (console.js keepInput). */
export const typedText = (a) => (a && typeof a.value === "string" && a.value !== a.defaultValue ? a.value : null);

/**
 * Who is out on a Tonight (Adam, 11-07): its outs, plus the men he or the news put Out, minus the men he put back in. `mine` is the explicit record of those
 * ({ out: [ids], in: [ids] }, kept by noteOuts as each change is made), so a later pull can never undo his Out. A man newly Out on Tonight (our feeds) is Out, never "back in". Pure.
 */
export function rebaseOuts(tonight, mine) {
  const next = new Set(outsOf(tonight));
  for (const id of mine.out) next.add(id);
  for (const id of mine.in) next.delete(id);
  return [...next];
}

/** The record seeded from a scenario and the Tonight it was made on, for work saved before `mine` was kept. */
const seedMine = (outs, old) => {
  const t = new Set(outsOf(old)),
    now = new Set(outs);
  return { out: outs.filter((id) => !t.has(id)), in: [...t].filter((id) => !now.has(id)) };
};

/** A change of who is out goes in the record: a man put Out beyond Tonight is his Out (a man Tonight already has Out is only no longer his back-in, so browsing scenarios marks nobody); a man taken off the list is no longer his Out, and if Tonight has him Out he is his back-in. `wasKey`: the scenario before the change. */
export function noteOuts(T, S, wasKey) {
  const was = new Set(outsOf(wasKey)),
    now = new Set(S.outs),
    tonight = new Set(outsOf(T.tonightKey)),
    mine = (S.mine ??= { out: [], in: [] });
  for (const id of now)
    if (!was.has(id)) {
      if (!tonight.has(id) && !mine.out.includes(id)) mine.out.push(id);
      mine.in = mine.in.filter((x) => x !== id);
    }
  for (const id of was)
    if (!now.has(id)) {
      mine.out = mine.out.filter((x) => x !== id);
      if (tonight.has(id) && !mine.in.includes(id)) mine.in.push(id);
    }
}

/** The team onto the current Tonight: new Tonight + his outs - his ins (`old` only seeds the record for older work), men off the team dropped, and the pins on the scenario
 *  he was on carried to the one he lands on, his entries winning over any already there (moved, or copied from a saved scenario so it stays saved). */
export function moveTo(T, S, outs, old) {
  const from = keyOf(outs);
  S.mine ??= seedMine(outs, old);
  S.outs = rebaseOuts(T.tonightKey, S.mine).filter((id) => T.byId[id]);
  S.tonight = T.tonightKey;
  const to = keyOf(S.outs);
  if (from === to || !hasPins(S.pins[from])) return;
  const moved = S.saved.includes(from) ? structuredClone(S.pins[from]) : S.pins[from],
    there = S.pins[to] ?? {};
  S.pins[to] = Object.fromEntries(
    [...new Set([...Object.keys(there), ...Object.keys(moved)])].map((k) => [k, { ...there[k], ...moved[k] }]),
  );
  moveStamps(S, from, to); // each moved pin keeps its own stamp (typed-stamp.js)
  if (!S.saved.includes(from)) delete S.pins[from];
  S.shown = (S.shown ?? []).filter((k) => k !== from && k !== to);
}

function shapeTeam(input) {
  const byId = {};
  for (const p of input.men) byId[p.id] = p;
  return { ...input, pl: input.men, byId, tonightKey: keyOf(input.tonight) };
}

/** His saved record as the working state, on Tonight. A scenario holding pins but not on his list (an earlier Tonight) shows for this session only; it is not written into saved. */
function stateFor(T, rec) {
  const saved = [...(rec?.saved ?? [])],
    shown = [];
  for (const [key, p] of Object.entries(rec?.pins ?? {})) {
    if (key !== "" && key !== T.tonightKey && !saved.includes(key) && hasPins(p)) shown.push(key);
  }
  return {
    outs: outsOf(T.tonightKey),
    tonight: T.tonightKey,
    saved,
    shown,
    pins: structuredClone(rec?.pins ?? {}),
    handouts: structuredClone(rec?.handouts ?? {}),
    combos: structuredClone(rec?.combos ?? {}),
    news: structuredClone(rec?.news ?? {}),
    stamps: structuredClone(rec?.stamps ?? {}),
    ...(rec?.mine ? { mine: structuredClone(rec.mine) } : {}),
    ...(rec?.whatif_used ? { whatif_used: structuredClone(rec.whatif_used) } : {}),
    ...depthOf(T),
    ...rolesOf(T),
  }; // whatif_used rides with his work so every save keeps it beside the pins it wrote (scenarios.js badWhatifUsed)
}

/** His depth-chart moves as the page starts them (Adam 11-17): the standing chart's saved list from the inputs. Kept in his work so Undo and Redo carry them; never in the scenarios file (recordOf leaves them
 *  out): the chart file is their one store (console-moves.js saveDepth). Nothing when the inputs carry no chart. */
export const depthOf = (T) =>
  Array.isArray(T.tier?.depth?.moves) ? { depth_moves: structuredClone(T.tier.depth.moves) } : {};
/** His standing role marks as the page starts them (Adam 10:25 AM 11-18): { id: role } from the inputs, kept in his work so Undo and Redo carry them, never in the scenarios file (recordOf leaves them out):
 *  the chart file is their one store (console-moves.js saveRoles). Nothing when the inputs carry no engine inputs. */
/** One text for a team's role marks ({ id: role }), whatever order they were set in: what the page saved and what the server holds are compared by it. */
/** picks ({ id: whom his Starter mark replaces }) join a Starter mark's entry, so a new pick is a change to save; with none the text is as before. */
export const rolesText = (marks, picks = null) =>
  JSON.stringify(
    Object.entries(marks ?? {})
      .map(([id, r]) => (r === "starter" && picks?.[id] != null ? [id, r, picks[id]] : [id, r]))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
export const rolesOf = (T) =>
  T.tier?.role_marks && typeof T.tier.role_marks === "object"
    ? { role_marks: structuredClone(T.tier.role_marks), role_picks: structuredClone(T.tier.role_picks ?? {}) }
    : {};

/** New inputs on the same work (a pull landed): his pins stay and everything he did not pin moves. Every team is rebased on the new Tonight
 *  (moveTo): a team with nothing of his stays on Tonight, his own Outs and back-ins stay his through any number of pulls, and his pins go with the scenario; a man who left is dropped. */
export function refreshTeams(model, inputs) {
  const TEAMS = {};
  for (const [code, input] of Object.entries(inputs.teams)) {
    TEAMS[code] = shapeTeam(input);
    const S = model.ST[code];
    if (!S) {
      model.ST[code] = stateFor(TEAMS[code], null);
      continue;
    }
    if (!Array.isArray(S.depth_moves)) Object.assign(S, depthOf(TEAMS[code])); // a chart that arrived with these inputs (his own list stays: console.js refresh takes another page's)
    if (!S.role_marks) Object.assign(S, rolesOf(TEAMS[code])); // his role marks, the same way
    moveTo(TEAMS[code], S, S.outs, model.TEAMS[code]?.tonightKey ?? TEAMS[code].tonightKey);
    pruneFlips(TEAMS[code], S);
  }
  model.TEAMS = TEAMS;
}

/** Role flips on men no longer on the team come off, so a stale starter never counts toward the server's five. */
export function pruneFlips(T, S) {
  for (const p of Object.values(S.pins ?? {})) {
    if (!p?.r) continue;
    for (const id of Object.keys(p.r)) if (!T.byId[id]) delete p.r[id];
  }
}

export const hasPins = (p) => Boolean(p) && Object.values(p).some((sec) => Object.keys(sec ?? {}).length > 0);

/** Whether the file still holds an older form of this team's work than the model just built from it: rebased onto a newer Tonight (a pull landed since it was saved).
 *  Such a team is written on the next save, so the server's pins sit under the scenario the console sends. */
export const savedBehind = (rec, S) => typeof rec?.tonight === "string" && rec.tonight !== S.tonight;

/** A scenario's pins as one text, empty sections left out: two scenarios with the same text hold the same marks. */
const pinsText = (p) =>
  JSON.stringify(
    ["m", "u", "d", "p", "r", "a"].map((k) => Object.entries(p?.[k] ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))),
  );
/** Whether two scenarios' pins hold the same marks (empty sections ignored). The one compare, here and on the server (console-apply.js). */
export const pinsSame = (a, b) => pinsText(a) === pinsText(b);

/**
 * The copies he leaves behind by clicking men Out and back (S.left: the scenarios he moved off, with their pins carried along): one that is neither Tonight, Healthy, saved nor on show and holds
 * exactly the marks of the scenario on show is dropped, since going to it again carries the same marks again. A scenario he did not leave by moving (one he retyped by hand, one on file
 * from an earlier session) is never dropped here; the server does not call an equal copy held back (console-apply.js). True when any was dropped.
 */
export function dropCopies(S) {
  const here = keyOf(S.outs);
  let any = false;
  if (hasPins(S.pins[here])) {
    for (const key of S.left ?? []) {
      if (
        key === here ||
        key === "" ||
        key === S.tonight ||
        S.saved.includes(key) ||
        !S.pins[key] ||
        !pinsSame(S.pins[key], S.pins[here])
      )
        continue;
      delete S.pins[key];
      S.shown = (S.shown ?? []).filter((k) => k !== key);
      any = true;
    }
  }
  S.left = (S.left ?? []).filter((k) => k !== here && S.pins[k]); // a scenario he stands on is his own from then on
  return any;
}

/** The team's scenarios in the order he reads them: Healthy, Tonight, then his saved ones whose men are all still on the team. */
export function savedFor(T, S) {
  const list = [""];
  if (T.tonightKey !== "") list.push(T.tonightKey);
  for (const key of [...S.saved, ...(S.shown ?? [])])
    if (!list.includes(key) && outsOf(key).every((id) => T.byId[id])) list.push(key);
  return list;
}

const outNames = (T, ids) =>
  ids
    .map((i) => T.byId[i])
    .filter(Boolean)
    .sort((a, b) => (usualMin(b) ?? 0) - (usualMin(a) ?? 0))
    .map((p) => chipName(T, p));

/** A scenario's whole name: Tonight, Healthy, or every man out, the biggest first. */
export function fullLabel(T, key) {
  if (key === T.tonightKey) return "Tonight";
  if (key === "") return "Healthy";
  return `${outNames(T, outsOf(key)).join(" + ")} out`;
}

/** The name on a button: the whole name for one or two men out; past that, what differs from Tonight when that is shorter, else the two biggest and a count. */
export function label(T, key) {
  const ids = outsOf(key);
  if (key === T.tonightKey || ids.length <= 2) return fullLabel(T, key);
  const tonight = outsOf(T.tonightKey),
    extra = ids.filter((i) => !tonight.includes(i)),
    back = tonight.filter((i) => !ids.includes(i));
  if (extra.length + back.length <= 2)
    return `Tonight${extra.length ? ` + ${outNames(T, extra).join(" + ")} out` : ""}${back.length ? `, ${outNames(T, back).join(" + ")} in` : ""}`;
  const names = outNames(T, ids);
  return `${names.slice(0, 2).join(" + ")} +${names.length - 2} out`;
}

/** The pins of a scenario (made when he first pins there). */
export function pinsOf(S, key) {
  if (!S.pins[key]) S.pins[key] = emptyPins();
  for (const k of ["m", "a", "u", "d", "p", "r"]) S.pins[key][k] ??= {};
  return S.pins[key];
}

/** The scenario's numbers: rows joined with each man, plus a saved pin never made into an empty record. */
export function calc(T, S, outs) {
  const key = keyOf(outs);
  const res = scenario(teamFor(T, S), outs, S.pins[key] ?? emptyPins());
  return { ...res, rows: res.rows.map((r) => ({ ...r, p: T.byId[r.id] })) };
}

const keptCalcs = new WeakMap(); // a team of the page's model -> its scenarios as worked; a new read of the inputs or a chart move makes a new team (refreshTeams, depth-lay.js withMoves)
/** calc for a reader that goes over every team after each change of his (the board's marks, the lineup view, a send's compare): only a team whose work or inputs moved is worked again. */
export function calcKept(T, S, outs) {
  if (!keptCalcs.has(T)) keptCalcs.set(T, new Map());
  const res = scenarioKept(keptCalcs.get(T), T, S, outs, S.pins[keyOf(outs)] ?? emptyPins());
  return { ...res, rows: res.rows.map((r) => ({ ...r, p: T.byId[r.id] })) };
}

/** A team's work as it is stored: no empty pin sections. Once he has pins or has been off Tonight it also keeps `on` (the scenario on show) and
 *  `tonight` (the Tonight it was made on), so a reload opens where he was, rebased on a newer pull. */
export function recordOf(S) {
  const pins = {};
  for (const [key, p] of Object.entries(S.pins)) {
    const kept = {};
    for (const [k, sec] of Object.entries(p)) if (Object.keys(sec).length) kept[k] = sec;
    if (Object.keys(kept).length) pins[key] = kept;
  }
  const offTonight = S.tonight !== undefined && keyOf(S.outs) !== S.tonight;
  const where =
    (Object.keys(pins).length || offTonight || S.sticky) && S.tonight !== undefined
      ? { tonight: S.tonight, on: keyOf(S.outs) }
      : {};
  const mine = S.mine?.out.length || S.mine?.in.length ? { mine: S.mine } : {};
  const stamps = stampsKept(S.stamps, pins);
  return {
    saved: S.saved,
    pins,
    handouts: S.handouts,
    combos: S.combos,
    ...where,
    ...mine,
    ...(Object.keys(S.news ?? {}).length ? { news: S.news } : {}),
    ...(stamps ? { stamps } : {}),
    ...(S.whatif_used ? { whatif_used: S.whatif_used } : {}),
  };
}

/** His stamps (scenarios.js badStamps: { m: { scenario key: { id: { at, role } } }, r: { scenario key: { id: at } } }) kept only where a kept pin of that kind in that scenario still names the man; null when none is left. */
function stampsKept(st, pins) {
  const out = {};
  for (const k of ["m", "r"]) {
    const sec = {};
    for (const [key, byId] of Object.entries(st?.[k] ?? {})) {
      const kept = Object.fromEntries(
        Object.entries(byId ?? {}).filter(([id]) => Object.hasOwn(pins[key]?.[k] ?? {}, id)),
      );
      if (Object.keys(kept).length) sec[key] = kept;
    }
    if (Object.keys(sec).length) out[k] = sec;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The stamps of a scenario's pins go with them to another scenario (moveTo, console-moves.js carryPins): the moved ones win, as the pins do, and a man whose moved pin carries no stamp loses the one the target
 * held for its own older pin, so his moved number is judged unstamped, never by another number's stamp. Call after the pins have moved. Mutates S.
 */
export function moveStamps(S, from, to) {
  if (from === to || !S.stamps) return;
  for (const k of ["m", "r"]) {
    const moved = Object.keys(S.pins?.[from]?.[k] ?? {}),
      src = S.stamps[k]?.[from] ?? {},
      dst = { ...(S.stamps[k]?.[to] ?? {}) };
    for (const id of moved)
      if (Object.hasOwn(src, id)) dst[id] = structuredClone(src[id]);
      else delete dst[id];
    if (Object.keys(dst).length) (S.stamps[k] ??= {})[to] = dst;
    else if (S.stamps[k]) delete S.stamps[k][to];
  }
}

const PIN_KIND_WORD = { m: "minutes", a: "minutes adjustment", d: "DK/min", u: "usage", p: "projection" };
/**
 * G62 (the money review of 11-20, round 2, item 3): the numbers and role flips he typed on a man the Console's Tonight has Out (our feeds, or his Minutes page) in the scenario on show are kept (moveTo
 * carried them; they come back when he plays) but not used (console-engine.js pinsOnPlaying): one team-foot sentence per man naming what and why, joined, or null. His own Outs beyond Tonight are not named. Pure.
 */
export function outPinsNote(T, S) {
  const pins = S.pins?.[keyOf(S.outs)] ?? {},
    tonight = new Set(T.tonight ?? []),
    lines = [];
  for (const id of S.outs ?? []) {
    if (!tonight.has(id) || !T.byId?.[id]) continue;
    const what = [
      ...Object.keys(PIN_KIND_WORD)
        .filter((k) => Object.hasOwn(pins[k] ?? {}, id))
        .map((k) => PIN_KIND_WORD[k]),
      ...(Object.hasOwn(pins.r ?? {}, id) ? [pins.r[id] === "starter" ? "S" : "role flip"] : []),
    ];
    if (!what.length) continue;
    const words = what.length === 1 ? what[0] : `${what.slice(0, -1).join(", ")} and ${what.at(-1)}`;
    lines.push(
      `Your typed ${words} on ${T.byId[id].name} ${what.length === 1 ? "is" : "are"} kept, not used: he is Out on Tonight (${T.feed_why?.[id] ?? "your Out on the Minutes page"}).`,
    );
  }
  return lines.length ? lines.join(" ") : null;
}

/** His usual minutes: min_healthy where the pull has it, else Tonight's. */
export function usualMin(p) {
  return typeof p.healthy === "number" ? p.healthy : p.min;
}
/** His usual projection: usual minutes times Tonight's rate; null when either is missing. */
export const usualProj = (p) =>
  typeof usualMin(p) === "number" && typeof p.rate === "number" ? usualMin(p) * p.rate : null;
/** Tonight's figures, which the Chg column, the sweep and the moved colour compare against. A man out Tonight is on 0. */
export const tonightMin = (T, p) => (T.tonight.includes(p.id) ? 0 : p.min);
export const tonightUsg = (T, p) => (T.tonight.includes(p.id) ? 0 : p.usg);
export const tonightProj = (T, p) =>
  T.tonight.includes(p.id) ? 0 : typeof p.min === "number" && typeof p.rate === "number" ? p.min * p.rate : null;
