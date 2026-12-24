// The optimizer panel's Rules section (Adam's if-then order, 2:13 PM 12-24; stage 1 of claude-rules handoff/optimizer-rules-spec-2026-12-24.md): his rules
// as plain sentences, the editor that builds one as a sentence of choices, and what the last build did with each. The rule shape and its check are
// logic-rules.js (the engine's own copy). An editor draft holds what he has picked so far, incomplete parts included:
//   rule:  { id, name, on, kind: "group" | "if", dir, n, n2, set (group), when (if), then (if) }
//   set:   { by: "men" | "team" | "game" | "position" | "teampos" | "gamepos" | "saved", men: [dk_id], team, game, position, saved (a kept set no picker makes) }
//   cond:  { t: "has", not, man } | { t: "count", not, dir, n, n2, set } | { t: "all" | "any", not, of: [cond] }
//   effect:{ t: "atLeast" | "atMost" | "forbid", n, set }
// dir is "atLeast", "atMost", "exactly" or "between" (n to n2); counts are kept as typed text until the rule is saved. Pure but for the HTML strings.
import { esc } from "./board-util.js";
import { SLOTS } from "./slots.js";
import { readLogic, LOGIC_MAX_RULES, LOGIC_MAX_EFFECTS, LOGIC_MAX_PARTS, LOGIC_MAX_MEN } from "./logic-rules.js";

const N = SLOTS.length;
/** How deep the editor lets groups of conditions nest (the root group is level 1); the engine's own cap (LOGIC_MAX_DEPTH) is checked at Save. */
export const UI_MAX_LEVEL = 3;
const DIRS = [
  ["atLeast", "at least"],
  ["atMost", "at most"],
  ["exactly", "exactly"],
  ["between", "between"],
];
const BYS = [
  ["men", "these players"],
  ["team", "a team"],
  ["game", "a game"],
  ["position", "a position"],
  ["teampos", "a position on a team"],
  ["gamepos", "a position in a game"],
];
const EFFECTS = [
  ["atLeast", "require at least"],
  ["atMost", "allow at most"],
  ["forbid", "leave out"],
];

const listWords = (names, last = "and") =>
  names.length < 3 ? names.join(` ${last} `) : `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plainName = (nameOf) => (id) => nameOf?.(id) ?? `player ${id}`;

// ---------- sentences (from the saved rule) ----------

/** A set in words: named men, or "DEN PG players", "BOS@NYK players". */
export function setWords(set, nameOf, one = false) {
  if (set.men) return listWords(set.men.map(plainName(nameOf)));
  return `${[set.game, set.team, set.position].filter(Boolean).join(" ")} player${one ? "" : "s"}`;
}

/** A { min, max } count in words: "at least 2", "exactly 1", "between 1 and 3". */
export function rangeWords({ min = null, max = null }) {
  if (min != null && max == null) return `at least ${min}`;
  if (min == null) return `at most ${max}`;
  return min === max ? `exactly ${min}` : `between ${min} and ${max}`;
}

/** "at most 2 of A and B", "at least 1 DEN player": a count of 1 names one player. */
const countPhrase = (range, set, nameOf, one = false) =>
  `${range} ${set.men ? "of " : ""}${setWords(set, nameOf, one)}`;
const oneMan = (r) => (r.min ?? r.max) === 1 && (r.max ?? r.min) === 1;

/** A condition in words; a group inside another is put in brackets. */
export function condWords(c, nameOf, inner = false) {
  if (c.type === "has") return `${plainName(nameOf)(c.man)} is in the lineup`;
  if (c.type === "not" && c.of.type === "has") return `${plainName(nameOf)(c.of.man)} is not in the lineup`;
  if (c.type === "not") return `not (${condWords(c.of, nameOf)})`;
  if (c.type === "count")
    return `${countPhrase(rangeWords(c), c.set, nameOf, oneMan(c))} ${oneMan(c) && !c.set.men ? "is" : "are"} in the lineup`;
  const text = c.of.map((x) => condWords(x, nameOf, true)).join(c.type === "and" ? " and " : " or ");
  return inner && c.of.length > 1 ? `(${text})` : text;
}

/** An effect in words: "leave out Murray", "at least 2 DEN players". */
export function effectWords(e, nameOf) {
  if (e.type === "forbid") return `leave out ${setWords(e.set, nameOf)}`;
  return countPhrase(e.type === "atLeast" ? `at least ${e.n}` : `at most ${e.n}`, e.set, nameOf, e.n === 1);
}

/** A saved rule as one plain sentence. nameOf: a man's name from his dk_id. */
export function ruleSentence(rule, nameOf) {
  if (rule.kind === "group") return cap(countPhrase(rangeWords(rule), rule.set, nameOf, oneMan(rule)));
  return `If ${condWords(rule.when, nameOf)}, then ${listWords(rule.then.map((e) => effectWords(e, nameOf)))}`;
}

// ---------- drafts: the editor's state, to the rule and back ----------

/** Why a draft cannot be saved yet, thrown as a plain sentence. */
const refuse = (msg) => {
  throw Object.assign(new Error(msg), { draft: true });
};

export const blankSet = (by = "men", men = []) => ({ by, men: [...men], team: "", game: "", position: "" });
export const blankCond = (t, not = false) =>
  t === "count"
    ? { t, not, dir: "atLeast", n: "", n2: "", set: blankSet() }
    : t === "all" || t === "any"
      ? { t, not, of: [blankCond("has")] }
      : { t: "has", not, man: "" };
export const blankEffect = () => ({ t: "forbid", n: "", set: blankSet() });

/** An id no rule in the list has. */
export function newRuleId(list, now = Date.now()) {
  const ids = new Set((list ?? []).map((r) => r.id));
  for (let k = 0; ; k++) {
    const id = `r${now.toString(36)}${k ? `-${k}` : ""}`;
    if (!ids.has(id)) return id;
  }
}

/** "Rule 3": the first such name the list does not use. */
export function nextRuleName(list) {
  const names = new Set((list ?? []).map((r) => r.name));
  for (let k = (list?.length ?? 0) + 1; ; k++) if (!names.has(`Rule ${k}`)) return `Rule ${k}`;
}

/** A new rule's draft; man (a dk_id) is picked in it already: the group's set, or the if-then rule's first condition. */
export function blankDraft(kind, list, man = null, now = Date.now()) {
  const base = { id: newRuleId(list, now), name: nextRuleName(list), on: true, kind };
  if (kind === "group") return { ...base, dir: "atMost", n: "", n2: "", set: blankSet("men", man ? [man] : []) };
  return {
    ...base,
    when: { t: "all", not: false, of: [{ t: "has", not: false, man: man ?? "" }] },
    then: [blankEffect()],
  };
}

/** A typed count: a whole number from lo to 8, or refused naming what it counts. */
function whole(text, what, lo = 0) {
  const t = String(text ?? "").trim();
  if (!/^\d+$/.test(t) || +t < lo || +t > N) refuse(`Type ${what} as a whole number from ${lo} to ${N}.`);
  return +t;
}

/** A draft count as { min?, max? }. */
function rangeOf(d, what) {
  const n = whole(d.n, what);
  if (d.dir === "atLeast") return { min: n };
  if (d.dir === "atMost") return { max: n };
  if (d.dir === "exactly") return { min: n, max: n };
  const n2 = whole(d.n2, `the second number of ${what}`);
  if (n > n2) refuse(`In ${what}, the first number (${n}) is above the second (${n2}).`);
  return { min: n, max: n2 };
}

function rangeDraft({ min = null, max = null }) {
  if (min != null && max == null) return { dir: "atLeast", n: String(min), n2: "" };
  if (min == null) return { dir: "atMost", n: String(max), n2: "" };
  return min === max ? { dir: "exactly", n: String(min), n2: "" } : { dir: "between", n: String(min), n2: String(max) };
}

/** A draft set as the rule's set. */
export function setOf(s) {
  const need = (v, word) => v || refuse(`Pick ${word} for each set.`);
  if (s.by === "saved") return s.saved;
  if (s.by === "men") {
    if (!s.men.length) refuse("Pick at least one player for each set of players.");
    if (s.men.length > LOGIC_MAX_MEN) refuse(`A set holds at most ${LOGIC_MAX_MEN} players.`);
    return { men: [...s.men] };
  }
  if (s.by === "team") return { team: need(s.team, "a team") };
  if (s.by === "game") return { game: need(s.game, "a game") };
  if (s.by === "position") return { position: need(s.position, "a position") };
  if (s.by === "teampos") return { team: need(s.team, "a team"), position: need(s.position, "a position") };
  if (s.by === "gamepos") return { game: need(s.game, "a game"), position: need(s.position, "a position") };
  return refuse("Choose what each set is made of.");
}

/** A rule's set as a draft; a set no picker makes (a team and a game together) is kept as it is, shown in words. */
export function setDraft(set) {
  if (set.men) return blankSet("men", set.men);
  const has = (k) => set[k] != null;
  const by =
    has("team") && has("position") && !has("game")
      ? "teampos"
      : has("game") && has("position") && !has("team")
        ? "gamepos"
        : Object.keys(set).length === 1
          ? { team: "team", game: "game", position: "position" }[Object.keys(set)[0]]
          : null;
  if (!by) return { ...blankSet("saved"), saved: { ...set } };
  return { ...blankSet(by), team: set.team ?? "", game: set.game ?? "", position: set.position ?? "" };
}

/** A draft condition as the rule's condition: a group of one is that one; "not" wraps it (and two cancel). */
export function condOf(c) {
  let base;
  if (c.t === "has")
    base = { type: "has", man: c.man || refuse('Pick the player for each "is in the lineup" condition.') };
  else if (c.t === "count") base = { type: "count", set: setOf(c.set), ...rangeOf(c, "each count") };
  else {
    if (!c.of.length) refuse("Each group of conditions needs at least one condition.");
    if (c.of.length > LOGIC_MAX_PARTS) refuse(`A group holds at most ${LOGIC_MAX_PARTS} conditions.`);
    base = c.of.length === 1 ? condOf(c.of[0]) : { type: c.t === "all" ? "and" : "or", of: c.of.map(condOf) };
  }
  if (!c.not) return base;
  return base.type === "not" ? base.of : { type: "not", of: base };
}

/** A rule's condition as a draft. */
export function condDraft(c, not = false) {
  if (c.type === "not") return condDraft(c.of, !not);
  if (c.type === "has") return { t: "has", not, man: c.man };
  if (c.type === "count") return { t: "count", not, ...rangeDraft(c), set: setDraft(c.set) };
  return { t: c.type === "and" ? "all" : "any", not, of: c.of.map((x) => condDraft(x)) };
}

/** The if-then rule's condition as the editor's root group. */
const whenDraft = (c) => {
  const d = condDraft(c);
  return d.t === "all" || d.t === "any" ? d : { t: "all", not: false, of: [d] };
};

export function effectOf(e) {
  if (e.t === "forbid") return { type: "forbid", set: setOf(e.set) };
  return {
    type: e.t,
    n: whole(e.n, e.t === "atLeast" ? "each required count" : "each allowed count", e.t === "atLeast" ? 1 : 0),
    set: setOf(e.set),
  };
}

const effectDraft = (e) => ({ t: e.type, n: e.n != null ? String(e.n) : "", set: setDraft(e.set) });

/** A draft as the rule it saves: { rule } or { msg }, a plain sentence. The rule passes the engine's own check (readLogic) before it is offered. */
export function draftToRule(d) {
  try {
    const name = String(d.name ?? "").trim();
    if (name.length > 80) refuse("A rule's name is at most 80 characters.");
    const base = { id: d.id, name, on: d.on !== false, kind: d.kind };
    let rule;
    if (d.kind === "group") rule = { ...base, set: setOf(d.set), ...rangeOf(d, "the count") };
    else {
      if (!d.then.length) refuse("An if-then rule needs at least one THEN part.");
      if (d.then.length > LOGIC_MAX_EFFECTS) refuse(`An if-then rule holds at most ${LOGIC_MAX_EFFECTS} THEN parts.`);
      rule = { ...base, when: condOf(d.when), then: d.then.map(effectOf) };
    }
    const chk = readLogic([rule]);
    return chk.error ? { msg: chk.error } : { rule };
  } catch (e) {
    if (e.draft) return { msg: e.message };
    throw e;
  }
}

/** A saved rule as an editor draft. */
export function ruleToDraft(rule) {
  const base = { id: rule.id, name: rule.name, on: rule.on, kind: rule.kind };
  if (rule.kind === "group") return { ...base, ...rangeDraft(rule), set: setDraft(rule.set) };
  return { ...base, when: whenDraft(rule.when), then: rule.then.map(effectDraft) };
}

/**
 * A rule list with one rule put in or replaced, found by its id (never its place: another screen may have moved the list since): editId null adds it at the
 * end, else the rule with that id is replaced. { list } or { msg }: the rule is gone from the list, or the whole list would not pass the engine's check.
 */
export function putRule(list, editId, rule) {
  if (editId == null && list.length >= LOGIC_MAX_RULES) return { msg: `At most ${LOGIC_MAX_RULES} rules can be kept.` };
  if (editId != null && !list.some((r) => r.id === editId))
    return { msg: "That rule is no longer in your list (it was deleted, maybe on another screen); not saved." };
  const next = editId == null ? [...list, rule] : list.map((r) => (r.id === editId ? rule : r));
  const chk = readLogic(next);
  return chk.error ? { msg: chk.error } : { list: next };
}

// ---------- editing a draft by path ("when.of.0.set.by") ----------

const steps = (path) => (path === "" ? [] : path.split(".").map((k) => (/^\d+$/.test(k) ? +k : k)));
export function draftAt(d, path) {
  return steps(path).reduce((o, k) => o?.[k], d);
}

/** The draft with one choice made at path (a copy; the old draft is left as it was). A condition's kind replaced starts that condition afresh. */
export function editDraft(d, path, value) {
  const out = structuredClone(d),
    ks = steps(path),
    key = ks.pop();
  const node = ks.reduce((o, k) => o[k], out);
  if (key === "t" && (value === "has" || value === "count") && "not" in node) {
    const fresh = blankCond(value, node.not);
    const parent = ks.slice(0, -1).reduce((o, k) => o[k], out);
    parent[ks.at(-1)] = fresh;
  } else if (key === "not") node.not = value === true || value === "1";
  else node[key] = value;
  return out;
}

/** The draft with a condition added to the group at path: kind "has" or a nested group. */
export function addCond(d, path, kind = "has") {
  const out = structuredClone(d);
  draftAt(out, path).of.push(kind === "group" ? blankCond("all") : blankCond("has"));
  return out;
}

/** The draft without the item at path (a condition in a group, or an effect). */
export function dropAt(d, path) {
  const out = structuredClone(d),
    ks = steps(path),
    at = ks.pop();
  ks.reduce((o, k) => o[k], out).splice(at, 1);
  return out;
}

export function addEffect(d) {
  const out = structuredClone(d);
  out.then.push(blankEffect());
  return out;
}

/** The draft with a man picked at path: a set of players gains him, an "is in" condition takes him. */
export function addMan(d, path, id) {
  const out = structuredClone(d),
    node = draftAt(out, path);
  if (node.t === "has") node.man = id;
  else if (!node.men.includes(id)) node.men.push(id);
  return out;
}

export function dropMan(d, path, id) {
  const out = structuredClone(d),
    node = draftAt(out, path);
  if (node.t === "has") node.man = "";
  else node.men = node.men.filter((x) => x !== id);
  return out;
}

/** The men whose names hold the typed text, best first (the name's start before its middle), without those picked: at most `max`. */
export function manMatches(players, text, picked = [], max = 8) {
  const q = String(text ?? "")
    .trim()
    .toLowerCase();
  if (!q) return [];
  const taken = new Set(picked);
  return (players ?? [])
    .filter((p) => p.dk_id && p.name && !taken.has(p.dk_id))
    .map((p) => ({ p, at: p.name.toLowerCase().indexOf(q) }))
    .filter((x) => x.at >= 0)
    .sort(
      (a, b) =>
        (b.at === 0) - (a.at === 0) || (b.p.salary ?? 0) - (a.p.salary ?? 0) || a.p.name.localeCompare(b.p.name),
    )
    .slice(0, max)
    .map((x) => x.p);
}

// ---------- what the last build did ----------

/**
 * A rule's line after a build, from the engine's result.logic row for it ({ state, why, touched, collides }): { cls, text }, or null when there is nothing
 * to say (no build since, or the rule was off). rows: every row of that build; built: how many lineups it made.
 */
export function resultWords(row, rows, built) {
  if (!row || row.state === "off") return null;
  if (row.state === "switched_off") return { cls: "warn", text: `Switched off for the last build: ${row.why}` };
  if (row.state === "held_won")
    return { cls: "warn", text: `Set aside in the last build, your held men won: ${row.why}` };
  if (row.collides) {
    const others = rows.filter((r) => r.collides && r.id !== row.id).map((r) => `"${r.name || r.id}"`);
    return {
      cls: "err",
      text: others.length
        ? `Collides with ${listWords(others)}: no lineup could meet them together.`
        : "No lineup could meet it with these settings.",
    };
  }
  if (!built) return { cls: "", text: "The last build made no lineups." };
  if (!row.touched) return { cls: "", text: "Touched no lineup in the last build." };
  return { cls: "ok", text: `Touched ${row.touched} of ${built} lineup${built === 1 ? "" : "s"} in the last build.` };
}

// ---------- HTML ----------

const opt = (pairs, now) =>
  pairs.map(([v, w]) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(w)}</option>`).join("");
const pickOne = (path, list, now, word) =>
  `<select data-lge="${path}" aria-label="${esc(word)}">${now ? "" : `<option value="" selected>${esc(word)}</option>`}${opt(
    list.map((x) => [x, x]),
    now,
  )}</select>`;
const numBox = (path, v, word) =>
  `<input class="lgn" data-lge="${path}" value="${esc(v ?? "")}" inputmode="numeric" autocomplete="off" placeholder="#" aria-label="${esc(word)}">`;
const xBtn = (op, attrs, title) =>
  `<button class="lgx" data-op="${op}" ${attrs} title="${esc(title)}" aria-label="${esc(title)}">×</button>`;

/** The search box adding men at path, with the men matching what is typed under it. */
function searchHtml(path, ed, V, picked) {
  const q = ed.q?.path === path ? ed.q.text : "";
  const hits = q ? manMatches(V.players, q, picked) : [];
  const list = hits.length
    ? `<div class="lgpick">${hits.map((p) => `<button data-op="lgmanadd" data-p="${path}" data-id="${esc(p.dk_id)}">${esc(p.name)} <i>${esc(p.team ?? "")} ${esc((p.positions ?? []).join("/"))}</i></button>`).join("")}</div>`
    : q
      ? `<div class="lgpick"><span>No player on this slate by that name.</span></div>`
      : "";
  return `<span class="lgq"><input data-lgq="${path}" value="${esc(q)}" placeholder="Add a player" autocomplete="off" aria-label="Find a player">${list}</span>`;
}

const chip = (path, id, V) =>
  `<span class="ovc">${esc(V.nameOf(id))}${xBtn("lgmanx", `data-p="${path}" data-id="${esc(id)}"`, `Take ${V.nameOf(id)} out`)}</span>`;

/** A set's picker at path. */
function setHtml(path, s, ed, V) {
  const by =
    s.by === "saved"
      ? `<select data-lge="${path}.by" aria-label="Set made of"><option value="saved" selected>as saved</option>${opt(BYS, null)}</select>`
      : `<select data-lge="${path}.by" aria-label="Set made of">${opt(BYS, s.by)}</select>`;
  const team = () => pickOne(`${path}.team`, V.teams, s.team, "team");
  const game = () => pickOne(`${path}.game`, V.games, s.game, "game");
  const pos = () => pickOne(`${path}.position`, SLOTS, s.position, "position");
  const parts = {
    men: () =>
      `${s.men.map((id) => chip(path, id, V)).join("")}${s.men.length < LOGIC_MAX_MEN ? searchHtml(path, ed, V, s.men) : ""}`,
    team,
    game,
    position: pos,
    teampos: () => `${pos()}<span>on</span>${team()}`,
    gamepos: () => `${pos()}<span>in</span>${game()}`,
    saved: () => `<span>${esc(s.saved ? setWords(s.saved, V.nameOf) : "")}</span>`,
  };
  return `${by}${(parts[s.by] ?? (() => ""))()}`;
}

/** A field's path under path ("" is the draft itself, a group limit's own count). */
const under = (path, k) => (path ? `${path}.${k}` : k);
const countHtml = (path, c, word) =>
  `<select data-lge="${under(path, "dir")}" aria-label="${esc(word)}">${opt(DIRS, c.dir)}</select>${numBox(under(path, "n"), c.n, word)}${c.dir === "between" ? `<span>and</span>${numBox(under(path, "n2"), c.n2, `${word}, second number`)}` : ""}`;

const notBtn = (path, on) =>
  `<button class="lgnot${on ? " on" : ""}" data-op="lgnot" data-p="${path}" aria-pressed="${on}" title="Turn this into its opposite">not</button>`;

/** One condition at path; level: how deep its group sits (the root group is 1). */
function condHtml(path, c, ed, V, level, removable) {
  const del = removable ? xBtn("lgdrop", `data-p="${path}"`, "Remove this condition") : "";
  if (c.t === "all" || c.t === "any") {
    const kids = c.of.map((x, i) => condHtml(`${path}.of.${i}`, x, ed, V, level + 1, c.of.length > 1)).join("");
    const more =
      c.of.length < LOGIC_MAX_PARTS
        ? `<div class="lgadd"><button data-op="lgaddc" data-p="${path}">+ condition</button>${level < UI_MAX_LEVEL ? `<button data-op="lgaddg" data-p="${path}">+ group</button>` : ""}</div>`
        : "";
    return `<div class="lgg${level > 1 ? " sub" : ""}"><div class="lgline">${notBtn(path, c.not)}<select data-lge="${path}.t" aria-label="All or any">${opt(
      [
        ["all", "all of"],
        ["any", "any of"],
      ],
      c.t,
    )}</select><span>these hold:</span>${del}</div>${kids}${more}</div>`;
  }
  const kind = `<select data-lge="${path}.t" aria-label="Condition kind">${opt(
    [
      ["has", "a player"],
      ["count", "a count of"],
    ],
    c.t,
  )}</select>`;
  if (c.t === "has") {
    const man = c.man ? chip(path, c.man, V) : searchHtml(path, ed, V, []);
    return `<div class="lgline">${kind}${man}<select data-lge="${path}.not" aria-label="In or not in">${opt(
      [
        ["", "is in"],
        ["1", "is not in"],
      ],
      c.not ? "1" : "",
    )}</select><span>the lineup</span>${del}</div>`;
  }
  return `<div class="lgline">${notBtn(path, c.not)}${kind}${countHtml(path, c, "count")}<span>of</span>${setHtml(`${path}.set`, c.set, ed, V)}<span>in the lineup</span>${del}</div>`;
}

/** The open editor: a sentence of choices for the draft, Save and Cancel, and why it could not be saved. */
export function editorHtml(ed, V) {
  const d = ed.draft;
  const head = `<div class="lgeh">${ed.editId == null ? (d.kind === "group" ? "New group limit" : "New if-then rule") : `Edit "${esc(d.name || d.id)}"`}</div>`;
  let body;
  if (d.kind === "group")
    body = `<div class="lgline">${countHtml("", d, "count")}<span>of</span>${setHtml("set", d.set, ed, V)}<span>in every lineup</span></div>`;
  else {
    const effects = d.then
      .map(
        (e, i) =>
          `<div class="lgline"><select data-lge="then.${i}.t" aria-label="Effect">${opt(EFFECTS, e.t)}</select>${e.t === "forbid" ? "" : numBox(`then.${i}.n`, e.n, "count")}${e.t === "forbid" ? "" : "<span>of</span>"}${setHtml(`then.${i}.set`, e.set, ed, V)}${d.then.length > 1 ? xBtn("lgdrop", `data-p="then.${i}"`, "Remove this part") : ""}</div>`,
      )
      .join("");
    const moreEff =
      d.then.length < LOGIC_MAX_EFFECTS ? `<div class="lgadd"><button data-op="lgadde">+ effect</button></div>` : "";
    body = `<div class="lgkw">IF</div>${condHtml("when", d.when, ed, V, 1, false)}<div class="lgkw">THEN</div><div class="lgg">${effects}${moreEff}</div>`;
  }
  return `<div class="lge">${head}${body}<div class="lgeb"><button class="lgsave" data-op="lgsave">Save rule</button><button data-op="lgcancel">Cancel</button>${ed.msg ? `<span class="lgmsg">${esc(ed.msg)}</span>` : ""}</div></div>`;
}

/**
 * The Rules section, under the Team and game limits. V: { list (the mode's rules), bad (the saved list could not be read: the sentence, or null),
 * ed (the open editor, or null), msg (why a change was not saved, or null), rows (the last build's result.logic, or null), built (its lineup count),
 * nameOf, players, teams, games }.
 */
export function rulesHtml(V) {
  const byId = new Map((V.rows ?? []).map((r) => [r.id, r]));
  const rows = V.list
    .map((r) => {
      const said = resultWords(byId.get(r.id), V.rows ?? [], V.built ?? 0);
      const text = ruleSentence(r, V.nameOf),
        id = esc(r.id); // every control names its rule by id, never its place in the list
      return (
        `<div class="lgr${r.on ? "" : " off"}"><button class="lgsw${r.on ? " on" : ""}" data-op="lgon" data-id="${id}" aria-pressed="${r.on}" title="${r.on ? "On: builds obey it. Click to turn it off" : "Off: builds ignore it. Click to turn it on"}">${r.on ? "On" : "Off"}</button>` +
        `<input class="lgnm" data-lgname="${id}" value="${esc(r.name)}" maxlength="80" placeholder="${id}" autocomplete="off" aria-label="Rule name">` +
        `<span class="lgtx" title="${esc(text)}">${esc(text)}</span><button class="lged" data-op="lgedit" data-id="${id}">Edit</button>${xBtn("lgdel", `data-id="${id}"`, `Delete ${r.name || r.id}`)}</div>` +
        (said ? `<div class="lgres ${said.cls}">${esc(said.text)}</div>` : "")
      );
    })
    .join("");
  const full = V.list.length >= LOGIC_MAX_RULES ? ` disabled title="At most ${LOGIC_MAX_RULES} rules"` : "";
  return (
    `<div class="tlim lgs"><div class="tltop"><span class="tlt">Rules</span><button data-op="lgnew" data-k="group"${full}>+ Group limit</button><button data-op="lgnew" data-k="if"${full}>+ If-then rule</button></div>` +
    (V.bad
      ? `<div class="tlmsg">${esc(V.bad)}</div><div class="lgadd"><button data-op="lgreset" title="Save an empty rule list in place of the one that could not be read">Start a new list</button></div>`
      : "") +
    (rows || (V.ed ? "" : `<div class="tlmsg nil">No rules yet.</div>`)) +
    (V.msg ? `<div class="tlmsg">${esc(V.msg)}</div>` : "") +
    (V.ed ? editorHtml(V.ed, V) : "") +
    `</div>`
  );
}
