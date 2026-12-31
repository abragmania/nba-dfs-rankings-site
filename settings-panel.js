// The optimizer panel's settings (panel.js draws them in its settings block): reading the typed settings into the
// optimizer's settings, the per-viewer storage of what was typed, the team overrides read from storage, and the
// ownership rules (GPP only; own-rules.js). Everything here is pure or touches browser storage only; the clicks live in panel.js.
import { esc, tipMs, slateRefMs, logo } from "./board-util.js?v=c8ed8c278e9e";
import { SLOTS, DEFAULT_COUNT, MAX_COUNT } from "./slots.js?v=c8ed8c278e9e";
import { BUILD_ON } from "./floor.js?v=c8ed8c278e9e";
import { readLimits, sentLimits, probeJson, ABSENT } from "./row-limits.js?v=c8ed8c278e9e";
import { toRule, ruleWords, ruleChip, ownConflict, sameRule } from "./own-rules.js?v=c8ed8c278e9e";
import { readLogic } from "./logic-rules.js?v=c8ed8c278e9e";

const N = SLOTS.length;
// No min salary setting (Adam's ruling, 2026-10-29): an older stored minSalary is ignored because FIELDS leaves it out.
// Standard D9: 5 lineups, min unique 1, the per-team cap DraftKings' own rule (none short of the whole lineup), nothing on that blocks a build.
const DEFAULTS = {
  count: String(DEFAULT_COUNT),
  minUnique: "1",
  maxTotalOwn: "",
  teamMin: "0",
  teamMax: String(N),
  varOn: "",
  varPct: "10",
  buildOn: "floor", // Cash only: the number a Cash build is worked on (board/floor.js BUILD_ON); settings saved before the switch read as this
};
const FIELDS = Object.keys(DEFAULTS);
export const RAW_FIELDS = Object.freeze([...FIELDS]); // what the app keeps of the typed fields too (slate/opt-settings.js)
// Ownership rules (Adam, 2026-10-29: several rules working together, on one line of chips; 11-16: at least or at most, under or over).
// Four chips plus "+ rule" fit the 640px panel on one line; a fifth would wrap, so the panel stops at four (the optimizer takes eight).
export const MAX_LOW_RULES = 4;
/** The team overrides' stored map also holds the game limits, keyed by game ("ATL@WAS"); a team code has no @. */
const isGameKey = (k) => k.includes("@");
const warnedGames = new Set(); // the panel redraws often: a stale stored game is warned about once

/** The slate's games, sorted, from its players. */
export function slateGames(players) {
  return [...new Set((players ?? []).map((p) => p.game).filter(Boolean))].sort();
}

/** The slate's teams, sorted, from its players. */
export function slateTeams(players) {
  return [...new Set((players ?? []).map((p) => p.team).filter(Boolean))].sort();
}

/** The slate's games in tip order (each game's earliest tip read against the slate's date); sorted by name when any game has no readable tip. */
export function gameOrder(players, slateName = null) {
  const ref = slateRefMs(slateName) ?? Date.now(),
    first = new Map();
  for (const p of players ?? []) {
    if (!p.game) continue;
    const ms = p.tip ? tipMs(p.tip, ref) : null,
      had = first.get(p.game);
    if (!first.has(p.game) || (ms != null && (had == null || ms < had))) first.set(p.game, ms);
  }
  const games = [...first.keys()],
    timed = games.every((g) => first.get(g) != null);
  return games.sort((a, b) => (timed ? first.get(a) - first.get(b) : 0) || a.localeCompare(b));
}

/** The two teams of a game key ("SAS@NYK"): [away, home]. */
const gameTeams = (g) => g.split("@");

/** What readSettings needs to judge the team and game limits against the slate: its games, its teams, and the messages of the limit boxes
 *  holding text that was not saved (P.tlHeld, per mode), each of which stops a build until it is fixed or cleared. */
export function limitsOf(P, games = [], teams = []) {
  return { games, teams, held: Object.values(P.tlHeld?.[P.mode] ?? {}).map((h) => h.msg) };
}

/**
 * Why the team and game limits cannot make an 8-man lineup, in a plain sentence naming the team or game, or null. Read from the settings
 * readSettings makes (teamMax, teamOverrides, gameOverrides); a team's own min is a hard requirement and the Min per team binds only teams a
 * lineup uses (exact-search.js), so only a team's own min counts toward what must be filled. Pure.
 */
export function limitProblem(s, games = [], teams = []) {
  if (!teams.length || s.teamMax == null) return null;
  const ov = s.teamOverrides ?? {},
    gov = s.gameOverrides ?? {};
  const minOf = (t) => ov[t]?.min ?? 0,
    maxOf = (t) => ov[t]?.max ?? s.teamMax;
  const inGame = new Set(games.flatMap(gameTeams)),
    solo = teams.filter((t) => !inGame.has(t));
  const players = (c) => `${c} player${c === 1 ? "" : "s"}`;
  let need = 0,
    room = 0;
  for (const g of games) {
    const [a, h] = gameTeams(g),
      o = gov[g] ?? {};
    const teamRoom = maxOf(a) + maxOf(h),
      teamNeed = minOf(a) + minOf(h);
    if (o.min != null && o.min > teamRoom)
      return `The ${g} minimum of ${o.min} is more than ${a} and ${h} may hold together (${maxOf(a)} + ${maxOf(h)}).`;
    if (o.max != null && teamNeed > o.max)
      return `The ${a} and ${h} minimums need ${players(teamNeed)} from ${g}; its maximum is ${o.max}.`;
    need += Math.max(o.min ?? 0, teamNeed);
    room += Math.min(o.max ?? N, teamRoom);
  }
  for (const t of solo) {
    need += minOf(t);
    room += maxOf(t);
  }
  if (need > N) {
    const named = [
      ...games.filter((g) => gov[g]?.min > 0).map((g) => `${g} at least ${gov[g].min}`),
      ...teams.filter((t) => minOf(t) > 0).map((t) => `${t} at least ${minOf(t)}`),
    ];
    return `The minimums (${named.join(", ")}) need ${players(need)}; a lineup holds ${N}.`;
  }
  if (room < N) return `The maximums allow only ${players(room)} across the slate; a lineup holds ${N}.`;
  return null;
}

/**
 * One limit box typed: key a team or a game, side "min" or "max", text as typed (blank takes the side off). { overrides, change } with the
 * change to send ({ [key]: { [side]: value or null } }, null when nothing changed), or { msg } saying why it cannot be saved: not a whole number
 * from 0 to 8, or a min above the max beside it (the app refuses that pair, opt-change.js clashesOf). Pure.
 */
export function limitEdit(overrides, key, side, text) {
  const t = String(text ?? "").trim(),
    had = overrides?.[key] ?? {};
  if (t === "") {
    if (had[side] == null) return { overrides, change: null };
    const o = { ...had };
    delete o[side];
    const next = { ...overrides };
    if (o.min == null && o.max == null) delete next[key];
    else next[key] = o;
    return { overrides: next, change: { [key]: { [side]: null } } };
  }
  if (!/^\d+$/.test(t) || +t > N)
    return { msg: `The ${key} ${side} must be a whole number from 0 to ${N}, or blank for none.` };
  const v = +t;
  if (had[side] === v) return { overrides, change: null };
  const o = { ...had, [side]: v };
  if (o.min != null && o.max != null && o.min > o.max)
    return { msg: `The ${key} minimum of ${o.min} is more than its maximum of ${o.max}; not saved.` };
  return { overrides: { ...overrides, [key]: o }, change: { [key]: { [side]: v } } };
}

/**
 * Apply all: the Max per team as typed written into every team's own max, replacing what was there (Adam 2:07 PM 12-24); he then edits any
 * team by hand. { overrides, change } or { msg }: refused whole, naming the teams, when a team's own min is above the number. Pure.
 */
export function applyAllMax(overrides, teams, text) {
  const t = String(text ?? "")
    .replace(/,/g, "")
    .trim();
  const n = /^\d+$/.test(t) ? +t : NaN;
  if (!(n >= 0 && n <= N)) return { msg: `Type a Max per team from 0 to ${N} to apply it to every team.` };
  if (!teams.length) return { msg: "This slate has no teams to apply it to." };
  const over = teams.filter((tm) => overrides?.[tm]?.min != null && overrides[tm].min > n);
  if (over.length)
    return {
      msg: `Not applied: ${over.map((tm) => `the ${tm} minimum of ${overrides[tm].min}`).join(", ")} ${over.length === 1 ? "is" : "are"} above ${n}. Lower ${over.length === 1 ? "it" : "them"} first.`,
    };
  const next = { ...overrides },
    change = {};
  for (const tm of teams) {
    next[tm] = { ...overrides?.[tm], max: n };
    change[tm] = { max: n };
  }
  return { overrides: next, change };
}

/** The stored games not on this slate; with no games known yet, none. */
const staleGames = (overrides, games) =>
  games?.length ? Object.keys(overrides).filter((k) => isGameKey(k) && !games.includes(k)) : [];

/** The stored overrides without a game that is not on this slate, with a console warning; settingsHtml shows each one dropped. */
export function liveOverrides(overrides, games) {
  const stale = staleGames(overrides, games);
  if (!stale.length) return overrides;
  for (const g of stale) {
    if (!warnedGames.has(g)) console.warn(`Stored game limit ${g} is not on this slate; ignored`);
    warnedGames.add(g);
  }
  return Object.fromEntries(Object.entries(overrides).filter(([k]) => !stale.includes(k)));
}

/**
 * Reads the settings as typed (strings) into the optimizer's settings. Returns { settings, bad } where bad maps a field to
 * its message; a bad field is never sent. Commas are allowed in numbers ("48,000"). Build on is Cash only; Max total own and Ownership are GPP only;
 * the ownership rules come as raw.lowRules, a list of own-rules.js rules already checked when added or loaded, sent as lowOwned.
 * lim (limitsOf: the slate's games and teams, the limit boxes holding unsaved text): given, a box holding unsaved text, or limits that cannot
 * make a lineup (limitProblem), is bad.teams, so nothing is built until it is fixed; the settings sent are the same either way.
 * logic: the mode's logic rules (logic-screen.js), sent whole as settings.logic, the off ones too (the engine reads `on` and reports every rule); a list the
 * engine's own check (logic-rules.js readLogic) refuses is bad.logic, so nothing is sent until it is fixed.
 */
export function readSettings(raw, mode, overrides = {}, lim = null, logic = null) {
  const bad = {};
  const take = (f, label, lo, hi, { optional = false, decimal = false } = {}) => {
    const t = String(raw?.[f] ?? "")
      .replace(/,/g, "")
      .trim();
    if (t === "") {
      if (!optional) bad[f] = `${label} is needed.`;
      return null;
    }
    const v = (decimal ? /^\d+(\.\d+)?$/ : /^\d+$/).test(t) ? Number(t) : NaN;
    if (Number.isNaN(v) || v < lo || v > hi) {
      bad[f] =
        `${label} must be ${decimal ? "a number" : "a whole number"} from ${lo} to ${hi.toLocaleString("en-US")}.`;
      return null;
    }
    return v;
  };
  const settings = {
    count: take("count", "Lineups", 1, MAX_COUNT),
    minUnique: take("minUnique", "Min unique", 1, N),
    teamMin: take("teamMin", "Min per team", 0, N),
    teamMax: take("teamMax", "Max per team", 0, N),
  };
  if (settings.teamMin != null && settings.teamMax != null && settings.teamMin > settings.teamMax)
    bad.teamMin = "Min per team is more than max per team.";
  const ov = {},
    gameOv = {};
  for (const [t, o] of Object.entries(overrides ?? {})) {
    const e = {};
    if (o?.min != null) e.min = o.min;
    if (o?.max != null) e.max = o.max;
    if (e.min == null && e.max == null) continue;
    const game = isGameKey(t); // the per-team fields bind a team, not a game
    if (e.min != null && e.min > (e.max ?? (game ? N : (settings.teamMax ?? N))))
      bad.teams = `The ${t} minimum is more than its maximum.`;
    (game ? gameOv : ov)[t] = e;
  }
  if (Object.keys(ov).length) settings.teamOverrides = ov;
  if (Object.keys(gameOv).length) settings.gameOverrides = gameOv;
  if (lim && !bad.teams && lim.held?.length) bad.teams = lim.held[0];
  if (lim && !bad.teams && !bad.teamMin && !bad.teamMax) {
    const why = limitProblem(settings, lim.games ?? [], lim.teams ?? []);
    if (why) bad.teams = why;
  }
  if (mode === "Cash") {
    const on = raw?.buildOn ?? DEFAULTS.buildOn;
    if (BUILD_ON.includes(on)) settings.buildOn = on;
    else bad.buildOn = "Build on must be Projection or Floor: press one.";
  }
  if (mode === "GPP") {
    const own = take("maxTotalOwn", "Max total own", 0, N * 100, { optional: true, decimal: true });
    if (own != null) settings.maxTotalOwn = own;
    // The rules were checked when added or loaded (panelRule); every one binds at once.
    const rules = Array.isArray(raw?.lowRules) ? raw.lowRules.map(panelRule).filter(Boolean) : [];
    if (rules.length) settings.lowOwned = rules;
    // The variance switch (GPP only): on with 0 is the same as off, so nothing is sent.
    if (raw?.varOn === "1") {
      const pct = take("varPct", "Variance", 0, 100, { decimal: true });
      if (pct) settings.variancePct = pct;
    }
  }
  if (logic != null) {
    const got = readLogic(logic);
    if (got.error) bad.logic = got.error;
    else if (got.rules.length) settings.logic = got.rules;
  }
  for (const k of Object.keys(settings)) if (settings[k] == null) delete settings[k];
  return { settings, bad };
}

/** Storage: settings per mode and slate (nbaboard.opt.<mode>.<slate>, standard A9); a slate with none of its own starts from the
 *  defaults, never another slate's (Adam, 11-13); team overrides per mode and slate (nbaboard.opt.teams.<mode>.<slate>). These are per-viewer
 *  conveniences, the one thing browser storage may hold here: the viewer's own inputs, never a figure. A missing or unreadable
 *  entry falls back to the defaults (tryStore warns in the console when storage throws). */
export const loadRaw = (tryStore, mode, slate = null) => readRaw(tryStore, mode, slate).raw;

/**
 * { raw, unreadable, rulesDropped }. Absent (getItem null) gives the defaults. An entry that cannot
 * be read gives the defaults and unreadable true, never another slate's settings in its place; the panel says so.
 * rulesDropped: how many stored ownership rules (GPP) could not be used and are not applied.
 */
export function readRaw(tryStore, mode, slate = null) {
  let unreadable = false,
    saved = null;
  const got = slate ? probeJson(tryStore, `nbaboard.opt.${mode}.${slate}`) : ABSENT;
  if (got === null) unreadable = true;
  else if (got !== ABSENT && got.value != null) {
    if (typeof got.value !== "object" || Array.isArray(got.value)) unreadable = true;
    else saved = got.value;
  }
  if (unreadable) console.warn(`nbaboard.opt.${mode}${slate ? `.${slate}` : ""} cannot be read; the defaults are used`);
  saved ??= {};
  const raw = Object.fromEntries(FIELDS.map((f) => [f, typeof saved[f] === "string" ? saved[f] : DEFAULTS[f]]));
  // Every save wrote every field, so an older stored 1 is the old default, not a choice: it takes D9's once (d9 marks a save
  // from here on, where a 1 was typed).
  if (saved.count === "1" && !saved.d9) raw.count = DEFAULTS.count;
  raw.d9 = true;
  let rulesDropped = 0;
  if (mode === "GPP") ({ rules: raw.lowRules, dropped: rulesDropped } = readLowRules(saved));
  return { raw, unreadable, rulesDropped };
}

/** Writes a mode's typed settings (and, in GPP, its ownership rules) back to storage: a per-viewer convenience. */
export function saveRaw(tryStore, mode, raw, slate = null) {
  if (!slate) {
    console.warn(`${mode} settings not saved: no slate given`);
    return;
  }
  tryStore(() => localStorage.setItem(`nbaboard.opt.${mode}.${slate}`, JSON.stringify(raw)));
}

/** A slate's settings as it opens. A slate with none of its own opens at the defaults and keeps them from now on. */
export function pinRaw(tryStore, mode, slate) {
  const { raw, unreadable } = readRaw(tryStore, mode, slate);
  const key = `nbaboard.opt.${mode}.${slate}`;
  if (!unreadable)
    tryStore(() => {
      if (localStorage.getItem(key) == null) localStorage.setItem(key, JSON.stringify(raw));
    }); // defaults stood in for an unreadable entry are not kept as if they were Adam's
  return raw;
}

/** A rule the panel can hold, in its one shape (own-rules.js; the older { count, underPct } reads as at least, under), or null:
 *  an at least of 1 to 8 men or an at most of 0 to 8, on a line from 0 to 100 percent. */
export function panelRule(r) {
  const rule = toRule(r);
  if (!rule || rule.count > N || (rule.dir === "min" && rule.count < 1) || rule.pct > 100) return null;
  return rule;
}

/** The stored ownership rules: { rules, dropped }. The list, or an older single rule (lowCount and lowPct as typed) moved into one. A
 *  malformed rule, or one past the panel's four, is left out and counted in dropped (global G62: settingsHtml and refillState say so),
 *  with a console warning; a stored value that is not a list counts as one. An older empty count or count of 0 meant no rule. */
function readLowRules(saved) {
  const warn = (what) => console.warn(`nbaboard.opt.GPP: ${what}; ignored`);
  if (saved.lowRules != null) {
    if (!Array.isArray(saved.lowRules)) {
      warn("lowRules is not a list");
      return { rules: [], dropped: 1 };
    }
    const good = saved.lowRules.map(panelRule).filter(Boolean);
    if (good.length < saved.lowRules.length) warn(`${saved.lowRules.length - good.length} malformed ownership rule(s)`);
    if (good.length > MAX_LOW_RULES) warn(`ownership rules past the first ${MAX_LOW_RULES}`);
    const rules = good.slice(0, MAX_LOW_RULES);
    return { rules, dropped: saved.lowRules.length - rules.length };
  }
  const text = (v) => (typeof v === "string" ? v.replace(/,/g, "").trim() : "");
  const c = text(saved.lowCount),
    u = text(saved.lowPct);
  if (c === "" || c === "0") return { rules: [], dropped: 0 }; // no count (empty or 0) was no rule before, whatever the % field held
  const rule = panelRule({ count: /^\d+$/.test(c) ? +c : NaN, underPct: /^\d+(\.\d+)?$/.test(u) ? +u : NaN });
  if (rule) return { rules: [rule], dropped: 0 };
  warn(`the older low-owned rule (${c || "no count"} under ${u || "no %"}) is malformed`);
  return { rules: [], dropped: 1 };
}

/**
 * Adds a rule typed in the form: dir "min" (at least) or "max" (at most), side "under" or "over", count and % as text. { rules } with
 * the rule added, or { msg } saying why not; a rule that plainly contradicts one already on is refused naming both (own-rules.js).
 */
export function addLowRule(rules, countText, pctText, dir = "min", side = "under") {
  const c = String(countText ?? "")
      .replace(/,/g, "")
      .trim(),
    u = String(pctText ?? "")
      .replace(/,/g, "")
      .trim();
  const count = /^\d+$/.test(c) ? +c : NaN,
    pct = /^\d+(\.\d+)?$/.test(u) ? +u : NaN;
  if (dir === "min" && !(count >= 1)) return { msg: `The count is a whole number from 1 to ${N}.` };
  if (dir === "max" && !(count >= 0 && count <= N)) return { msg: `The count is a whole number from 0 to ${N}.` };
  if (!(pct >= 0 && pct <= 100)) return { msg: "The ownership line is a percentage from 0 to 100." };
  const rule = toRule({ dir, side, count, pct });
  if (!rule) return { msg: "Choose at least or at most, and under or over." };
  if (rules.some((r) => sameRule(r, rule))) return { msg: "That rule is already on." };
  if (rules.length >= MAX_LOW_RULES) return { msg: `At most ${MAX_LOW_RULES} ownership rules.` };
  const clash = ownConflict([...rules, rule]);
  return clash ? { msg: clash } : { rules: [...rules, rule] };
}

/** The Ownership line (GPP only): a chip per rule with × to remove, and under it the add form with its two toggles, always shown so the rule is seen without a press (Adam 1:13 PM 12-31: he could not find it behind "+ rule"). At the limit the form gives way to one line saying so. */
export function lowOwnedHtml(rules, { open = false, msg = null, typed = {} } = {}) {
  const box = (k) => (typed[k] ? ` value="${esc(typed[k])}"` : ""); // what he has typed in the open form survives a redraw
  const words = (r) => ruleWords(r).replace(/^./, (ch) => ch.toUpperCase());
  const chips = rules
    .map(
      (r, i) =>
        `<span class="ovc" title="${esc(words(r))}">${esc(ruleChip(r))}<button data-op="lrdel" data-i="${i}" title="Remove ${esc(ruleWords(r))}">×</button></span>`,
    )
    .join("");
  const dir = typed.dir === "max" ? "max" : "min",
    side = typed.side === "over" ? "over" : "under";
  // Each of the two choices is one button that shows what is chosen and flips on a press: two-button toggles made the row wider than the panel.
  const flip = (op, now, pairs) => {
    const [, word] = pairs.find(([v]) => v === now),
      [other, otherWord] = pairs.find(([v]) => v !== now);
    return `<button class="ovt" data-op="${op}" data-v="${other}" title="Press for ${otherWord}">${word} ▾</button>`;
  };
  const full = rules.length >= MAX_LOW_RULES;
  const form = full
    ? `<div class="ovf own"><span class="ovmsg">At most ${MAX_LOW_RULES} ownership rules</span></div>`
    : `<div class="ovf own">${flip("lrdir", dir, [
        ["min", "at least"],
        ["max", "at most"],
      ])}<input data-lr="count" inputmode="numeric" placeholder="—"${box("count")}><span>men</span>${flip(
        "lrside",
        side,
        [
          ["under", "under"],
          ["over", "over"],
        ],
      )}<input data-lr="pct" inputmode="decimal" placeholder="—"${box("pct")}><span>% owned</span><button class="ol sm" data-op="lradd">Add</button><span class="ovmsg">${esc(msg ?? "")}</span></div>`;
  // Folded to one line like Team limits and Rules: the title, the rules that are set, the arrow. Open, the rules stand with their removes over the form with its boxes showing.
  const sum = rules.length ? rules.map(ruleChip).join(", ") : "none";
  return `<div class="tlim blk own${open ? " open" : ""}">${blockHead("ow", "Ownership", sum, open)}<div class="blkb"${open ? "" : " hidden"}>${chips ? `<div class="ovs">${chips}</div>` : ""}${form}</div></div>`;
}
/** Storage key of a mode's team and game limits for a slate (Adam, 11-13: Cash and GPP each keep their own). */
export const overridesKey = (slate, mode) => `nbaboard.opt.teams.${mode}.${slate}`;
const LEGACY_OV_MODES = ["Cash", "GPP"];

/** A mode's stored limits; a mode with none of its own takes the one set older versions saved for both (nbaboard.opt.teams.<slate>). */
export const loadOverrides = (tryStore, slate, mode = null) => readOverrides(tryStore, slate, mode).overrides;

/**
 * { overrides, unreadable }. A key that is absent (getItem null) differs from one that cannot be read (storage throws, bad JSON, not a team map):
 * absent falls back to the old shared set; unreadable applies none ({}) and says so (unreadable true), never a stale set in its place.
 */
export function readOverrides(tryStore, slate, mode = null) {
  const ABSENT = { absent: true };
  const read = (key) =>
    tryStore(() => {
      const t = localStorage.getItem(key);
      return t == null ? ABSENT : { value: JSON.parse(t) };
    }); // tryStore gives null when this throws
  const bad = (key, why) => {
    console.warn(`${key} ${why}; none of its limits are applied`);
    return { overrides: {}, unreadable: true };
  };
  let key = mode ? overridesKey(slate, mode) : `nbaboard.opt.teams.${slate}`;
  let got = read(key);
  if (got === ABSENT && mode) {
    key = `nbaboard.opt.teams.${slate}`;
    got = read(key);
  }
  if (got === null) return bad(key, "cannot be read");
  if (got === ABSENT) return { overrides: {}, unreadable: false };
  const saved = got.value;
  if (saved == null) return { overrides: {}, unreadable: false };
  if (typeof saved !== "object" || Array.isArray(saved)) return bad(key, "is not a team map");
  const ok = (v) => v == null || (Number.isInteger(v) && v >= 0 && v <= N);
  return {
    overrides: Object.fromEntries(
      Object.entries(saved).filter(([, o]) => o && typeof o === "object" && ok(o.min) && ok(o.max)),
    ),
    unreadable: false,
  };
}

/** Both modes' limits for a slate: { byMode: { Cash, GPP }, bad: [modes whose stored limits could not be read] }. */
export function readOverridesByMode(tryStore, slate) {
  const byMode = {},
    bad = [];
  for (const m of LEGACY_OV_MODES) {
    const r = readOverrides(tryStore, slate, m);
    byMode[m] = r.overrides;
    if (r.unreadable) bad.push(m);
  }
  return { byMode, bad };
}

/** Both modes' limits for a slate: { Cash, GPP }. */
export const loadOverridesByMode = (tryStore, slate) => readOverridesByMode(tryStore, slate).byMode;

/** Storage key of a mode's logic rules for a slate, beside its team and game limits (Cash and GPP each keep their own list). */
export const logicKey = (slate, mode) => `nbaboard.opt.logic.${mode}.${slate}`;

/**
 * A mode's stored logic rules: { logic, unreadable }. Absent is none. An entry that cannot be read, or a list the engine's check refuses, is none with
 * unreadable set to the reason (never part of it: the list stands or falls whole), warned in the console; the panel says so and refuses a build in
 * that mode until a rule is saved (logicRefusal), as his rules are unknown.
 */
export function readLogicStore(tryStore, slate, mode) {
  const key = logicKey(slate, mode),
    got = probeJson(tryStore, key);
  if (got === ABSENT || got?.value == null) return { logic: [], unreadable: null };
  const r = got === null ? { error: "this browser's storage could not be read" } : readLogic(got.value);
  if (!r.error) return { logic: r.rules, unreadable: null };
  console.warn(`${key} cannot be used (${r.error}); no rule of it is applied`);
  return { logic: [], unreadable: r.error };
}

/** Writes a mode's logic rules for a slate to this browser; an empty list is kept as one, so it is never read as missing. */
export function saveLogicStore(tryStore, slate, mode, list) {
  if (!slate) return;
  tryStore(() => localStorage.setItem(logicKey(slate, mode), JSON.stringify(list)));
}

/** Both modes' stored logic rules: { byMode: { Cash, GPP }, bad: { mode: why } for the modes whose list could not be used }. */
export function readLogicByMode(tryStore, slate) {
  const byMode = {},
    bad = {};
  for (const m of LEGACY_OV_MODES) {
    const r = readLogicStore(tryStore, slate, m);
    byMode[m] = r.logic;
    if (r.unreadable) bad[m] = r.unreadable;
  }
  return { byMode, bad };
}

/** Why a build in `mode` must not start because its saved logic rules could not be read (P.logicBad), or null. */
export const logicRefusal = (P, mode) => (P.logicBad?.[mode] ? logicRefusalWords(mode, P.logicBad[mode]) : null);

/** The one sentence for a mode whose saved logic rules could not be read: a build, and the Entries re-fill of that mode's spots, refuse with it. */
export const logicRefusalWords = (mode, why) =>
  `Your saved ${mode} rules could not be read (${why}), so nothing was built. Press "Start a new list" under Rules in the Build settings, or add a rule, then build.`;

/** Gives the panel state P its limits per mode: P.ovByMode holds both sets, and P.overrides reads and writes the set of the mode in force (P.mode). */
export function perModeOverrides(P, byMode = { Cash: {}, GPP: {} }, bad = []) {
  P.ovBad = [...bad]; // the modes whose stored limits could not be read (settingsHtml says so)
  Object.defineProperty(P, "ovByMode", { value: { ...byMode }, writable: true, enumerable: false, configurable: true });
  Object.defineProperty(P, "overrides", {
    get() {
      return this.ovByMode[this.mode] ?? {};
    },
    set(v) {
      this.ovByMode[this.mode] = v;
    },
    enumerable: true,
    configurable: true,
  });
  return P;
}

/** The number Cash builds on now: P's own setting as a build would send it, null in a mode that has none (GPP) or when it cannot be used. Pure. */
export const buildOnNow = (P) => readSettings(P.raw?.[P.mode], P.mode).settings.buildOn ?? null;

/** The switch between the two numbers a Cash build can be worked on; "" in GPP, which is always built on projections. It sits beside the Lineups box and in Late Optimize's row. Pure. */
export function buildOnHtml(P) {
  if (P.mode !== "Cash") return "";
  const now = buildOnNow(P),
    one = (v, word, title) =>
      `<button data-op="buildon" data-v="${v}" class="${v === now ? "on" : ""}" aria-pressed="${v === now}" title="${title}">${word}</button>`;
  return `<div class="bon"><span>Build on</span><div class="seg">${one("projection", "Projection", "Find the lineups with the most projected points")}${one("floor", "Floor", "Find the lineups with the highest floor: each man's projection at the minutes he falls to on his worst 1 night in 4")}</div></div>`;
}

/** The Lineups count box on its own with the Build on switch beside it (they sit over Build on the player list; settingsHtml leaves the box out there). */
export function countHtml(P, games = [], teams = [], build = "") {
  const raw = P.raw[P.mode],
    { bad } = readSettings(
      raw,
      P.mode,
      liveOverrides(P.overrides, games),
      limitsOf(P, games, teams),
      P.logicByMode?.[P.mode] ?? null,
    );
  const msg = Object.values(bad)[0] ?? "";
  return (
    `<div class="cntrow${build ? " bld" : ""}"><label>Lineups<input data-f="count" value="${esc(raw.count)}" inputmode="decimal" autocomplete="off"${bad.count ? ` class="bad" title="${esc(bad.count)}"` : ""}></label>${buildOnHtml(P)}${build}` +
    `<div class="cntmsg"${msg && !P.setOpen ? "" : " hidden"} title="${esc(msg)}">${esc(msg)}</div></div>`
  );
}

/** Under the Ownership line: how many saved rules could not be read (readRaw's rulesDropped), in the unreadable-settings style; "" with none. */
const droppedRulesHtml = (n, line) =>
  n > 0
    ? line(
        `${n} saved ownership rule${n === 1 ? " could not be read and is" : "s could not be read and are"} not applied.`,
      )
    : "";

/** A team's placeholder in a blank box: the default it falls back to (the Min per team, the Max per team), as typed. */
const fallbackText = (raw, side) => {
  const t = String(raw?.[side === "min" ? "teamMin" : "teamMax"] ?? "").trim();
  return t === "" ? (side === "min" ? "0" : String(N)) : t;
};

// Which of the settings' two folding blocks (Team limits "tl", Rules "lg", which holds the quick forms too) stand open: closed until he opens one (Adam 12:04 AM
// 12-25: "they should not always be visible"), kept per browser under its own key, never in the saved settings, so his saved settings load unchanged. Any
// other key kept there (a "qr" from the short-lived separate Quick rules block) is not read, and the next toggle writes it away.
const OPEN_KEY = "nbaboard.opt.open";
export const BLOCKS = Object.freeze(["tl", "lg", "ow"]); // "ow" is the Ownership rules block (GPP), folded like the other two (Adam 1:26 PM 12-31)

/** { tl, lg }: true for a block he left open in this browser; anything unreadable is closed. */
export function readOpenBlocks(tryStore) {
  const got = probeJson(tryStore, OPEN_KEY),
    v = got && got !== ABSENT ? got.value : null;
  return Object.fromEntries(BLOCKS.map((k) => [k, v?.[k] === true]));
}

/** The open blocks with block k turned over; only block k's new state is written to this browser (a block opened for him, by + Rule, is not kept). The new set. */
export function toggleOpenBlock(tryStore, open, k) {
  if (!BLOCKS.includes(k)) return open;
  const next = { ...open, [k]: !open?.[k] },
    kept = { ...readOpenBlocks(tryStore), [k]: next[k] };
  tryStore(() => localStorage.setItem(OPEN_KEY, JSON.stringify(kept)));
  return next;
}

/**
 * The closed Team limits line: what is set, short ("max 2, 3 changed", "none"). raw: the mode's typed settings; overrides: the live team and game limits;
 * held: P.tlHeld of the mode. A team counts as changed when its own min or max differs from the Min and Max per team; a game when it has any. { text, bad }. Pure.
 */
export function limitsSummary(raw, overrides = {}, held = {}) {
  const num = (f, dflt) => {
    const t = String(raw?.[f] ?? "")
      .replace(/,/g, "")
      .trim();
    return /^\d+$/.test(t) ? +t : dflt;
  };
  const lo = num("teamMin", 0),
    hi = num("teamMax", N);
  const parts = [];
  if (lo !== 0) parts.push(`min ${lo}`);
  if (hi !== N) parts.push(`max ${hi}`);
  const changed = Object.entries(overrides ?? {}).filter(([k, o]) =>
    isGameKey(k)
      ? o?.min != null || o?.max != null
      : (o?.min != null && o.min !== lo) || (o?.max != null && o.max !== hi),
  ).length;
  if (changed) parts.push(`${changed} changed`);
  const unsaved = Object.keys(held ?? {}).length;
  if (unsaved) parts.push(`${unsaved} not saved`);
  return { text: parts.length ? parts.join(", ") : "none", bad: unsaved > 0 };
}

/** What the folded Build settings line says is set: the limits, GPP's ownership rules and his rules, only those he has; "" with nothing set. limits: limitsSummary's; own: how many ownership rules;
 *  rules: rulesSummary's. { text, bad }. Pure. */
export function setLine(limits, own, rules) {
  const has = (s) => s.text !== "none";
  return {
    text: [
      has(limits) ? `limits: ${limits.text}` : "",
      own ? `ownership: ${own}` : "",
      has(rules) ? `rules: ${rules.text}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    bad: limits.bad || rules.bad,
  };
}
/** A block's one-line header, a button that opens and closes it in place: the title, what is set, the arrow. */
export function blockHead(k, title, sum, open, bad = false) {
  return `<button class="blkh" data-op="blk" data-k="${k}" aria-expanded="${open}" title="${esc(title)}: ${open ? "hide" : "show"}"><span class="blkt">${esc(title)}</span><span class="blks${bad ? " bad" : ""}" data-sum="${k}">${esc(sum)}</span><i>${open ? "▾" : "▸"}</i></button>`;
}

/**
 * The Team and game limits section (Adam 2:07 PM 12-24; a tight grid since 12-25): Apply all, which writes the Max per team (on the settings row) into every
 * team's own box, then one row per game in tip order: each team's logo, code, min and max, then the game's own min and max. A blank box has no limit of
 * its own: a team falls back to the defaults (its placeholder), a game has none. A box holding text that could not be saved shows that text, marked.
 */
function limitsHtml(P, raw, overrides, teams, order, teamMax) {
  const held = P.tlHeld?.[P.mode] ?? {};
  const box = (key, side, game) => {
    const h = held[`${key}|${side}`],
      v = h ? h.text : (overrides[key]?.[side] ?? "");
    const o = overrides[key] ?? {},
      over = side === "min" && o.min != null && o.min > (o.max ?? (game ? N : teamMax));
    const ph = game ? "" : fallbackText(raw, side);
    const why = h?.msg ?? (over ? `The ${key} minimum is more than its maximum.` : "");
    return `<input data-tl="${esc(key)}" data-b="${side}" value="${esc(String(v))}" placeholder="${esc(ph)}" inputmode="numeric" autocomplete="off" aria-label="${esc(key)} ${side}"${why ? ` class="bad" title="${esc(why)}"` : ` title="${game ? `${esc(key)} ${side}: blank for no limit` : `${esc(key)} ${side}: blank uses the ${side === "min" ? "Min" : "Max"} per team`}"`}>`;
  };
  const team = (t) =>
    `<span class="tlc" title="${esc(t)}: min and max players">${logo(t, "xs")}<b>${esc(t)}</b>${box(t, "min", false)}${box(t, "max", false)}</span>`;
  const game = (g) =>
    `<span class="tlc g" title="${esc(gameTeams(g).join(" @ "))}: min and max from the game, both teams together"><u>@</u>${box(g, "min", true)}${box(g, "max", true)}</span>`;
  const inGame = new Set(order.flatMap(gameTeams));
  const rows = [
    ...order.map((g) => {
      const [a, h] = gameTeams(g);
      return `<div class="tlr">${team(a)}${team(h)}${game(g)}</div>`;
    }),
    ...teams.filter((t) => !inGame.has(t)).map((t) => `<div class="tlr">${team(t)}</div>`),
  ];
  const hcell = (g) => `<span class="tlc${g ? " g" : ""}">${g ? "<u></u>" : "<s></s>"}<i>min</i><i>max</i></span>`;
  const head = `<div class="tlr tlh">${hcell(false)}${hcell(false)}${hcell(true)}</div>`;
  // Closed to one line until he opens it (blockHead); the boxes stay in the markup, hidden, so a held box keeps its text and its mark.
  const open = P.blkOpen?.tl === true,
    sum = limitsSummary(raw, overrides, held);
  return (
    `<div class="tlim blk${open ? " open" : ""}">${blockHead("tl", "Team limits", sum.text, open, sum.bad)}<div class="blkb"${open ? "" : " hidden"}>` +
    (rows.length
      ? `<div class="tlist">${head}${rows.join("")}</div>`
      : `<div class="tlmsg nil">No games on this slate yet.</div>`) +
    `</div></div>`
  );
}

/** Apply all beside the Team max box it copies (applyAllMax), with why it last refused, if it did: on the settings row, so it works with Team limits closed. */
function applyAllHtml(P, raw) {
  const note = P.tlMsg?.mode === P.mode ? `<div class="tlmsg">${esc(P.tlMsg.text)}</div>` : "";
  return {
    btn: `<button class="ol sm tlall" data-op="tlall" title="Write the Team max (${esc(fallbackText(raw, "max"))}) into every team's own max box, replacing what is there">Apply all</button>`,
    note,
  };
}

/** The settings block: the typed fields, the Ownership line in GPP, the Team and game limits section (limitsHtml), then the Rules section as drawn by the caller (`rules`, logic-screen.js rulesHtml).
 *  `count: false` leaves the Lineups box out (countHtml draws it elsewhere); `order`: the games in tip order (gameOrder), else `games` sorted. */
export function settingsHtml(P, teams, games = [], { count = true, order = null, rules = "" } = {}) {
  const raw = P.raw[P.mode],
    overrides = liveOverrides(P.overrides, games);
  const { settings, bad } = readSettings(
    raw,
    P.mode,
    overrides,
    limitsOf(P, games, teams),
    P.logicByMode?.[P.mode] ?? null,
  );
  const input = (f, ph = "") =>
    `<input data-f="${f}" value="${esc(raw[f])}" inputmode="decimal" autocomplete="off"${ph ? ` placeholder="${ph}"` : ""}${bad[f] ? ` class="bad" title="${esc(bad[f])}"` : ""}>`;
  const gpp = P.mode === "GPP";
  const limits = limitsHtml(P, raw, overrides, teams, order ?? [...games].sort(), settings.teamMax ?? N);
  const msg = Object.values(bad)[0] ?? "";
  // A stored game limit the slate has lost: said in the block, one line per bound, each with × to remove it.
  const gone = staleGames(P.overrides, games)
    .sort()
    .flatMap((g) =>
      ["min", "max"]
        .filter((b) => P.overrides[g][b] != null)
        .map(
          (b) =>
            `<div class="teams"><span class="ovs"><span class="ovc">${esc(g)} ${b} ${P.overrides[g][b]} ignored: that game is no longer on this slate<button data-op="ovdel" data-team="${esc(g)}" data-b="${b}" title="Remove ${esc(g)} ${b} ${P.overrides[g][b]}">×</button></span></span></div>`,
        ),
    )
    .join("");
  const unreadable = (P.ovBad ?? []).includes(P.mode)
    ? `<div class="teams"><span class="ovc" title="The saved limits could not be read from this browser, so none are applied">Your saved ${esc(P.mode)} team and game limits could not be read; none are applied.</span></div>`
    : "";
  const line = (text) =>
    `<div class="teams"><span class="ovc" title="The saved entry could not be read from this browser">${esc(text)}</span></div>`;
  const unreadableAll =
    unreadable +
    ((P.optBad ?? []).includes(P.mode)
      ? line(`Your saved ${P.mode} settings could not be read; change any setting to save these, then build.`)
      : "") + // the app's copy (opt-store.js optRefusal: nothing is built in the mode until then)
    ((P.rawBad ?? []).includes(P.mode)
      ? line(`Your typed ${P.mode} settings could not be read; the defaults are shown.`)
      : "") +
    ((P.limBad ?? []).includes(P.mode)
      ? line(
          `Your saved ${P.mode} Min % and Max % could not be read; ${(P.limDamaged ?? []).includes(P.mode) ? `${P.mode} builds refuse until you set or clear one` : "none are applied"}.`,
        )
      : ""); // per mode (row-limits.js): Cash obeys its own
  const varOn = raw.varOn === "1";
  const variance = `<div class="teams"><span class="tl" title="Each lineup is searched on every player's projection varied at random; the numbers shown stay the real ones">Variance</span><div class="seg">${[
    ["", "Off"],
    ["1", "On"],
  ]
    .map(
      ([v, w]) => `<button data-op="varsw" data-v="${v}" class="${(raw.varOn ?? "") === v ? "on" : ""}">${w}</button>`,
    )
    .join(
      "",
    )}</div><span class="tl">± <input data-f="varPct" value="${esc(raw.varPct ?? "")}" inputmode="decimal" autocomplete="off"${varOn ? "" : " disabled"}${varOn && bad.varPct ? ` class="bad" title="${esc(bad.varPct)}"` : ""}> % on all players</span></div>`;
  // One row of small boxes sized to their numbers: the short label over each, its full meaning in the title. Max total own is GPP's only, so Cash has three.
  const field = (f, word, title, ph = "") =>
    `<label class="f-${f}" title="${esc(title)}">${word}${input(f, ph)}</label>`;
  const all = applyAllHtml(P, raw);
  return (
    `<div class="set row">${count ? field("count", "Lineups", "How many lineups to build") : ""}` +
    field("minUnique", "Unique", "Min unique: how many players each lineup must differ by from every other") +
    (gpp
      ? field(
          "maxTotalOwn",
          "Max own",
          "Max total own: the most projected ownership a lineup may add up to, in percent; blank for none",
          "none",
        )
      : "") +
    field("teamMin", "Team min", "Min per team: the fewest players a lineup takes from any team it uses") +
    field("teamMax", "Team max", "Max per team: the most players a lineup takes from one team") +
    `${all.btn}</div>${all.note}` +
    (gpp
      ? lowOwnedHtml(raw.lowRules ?? [], { open: P.blkOpen?.ow === true, msg: P.lrMsg, typed: P.lrForm ?? {} }) +
        droppedRulesHtml(P.rulesDropped, line) +
        variance
      : `<div class="teams ownoff">Ownership limits: GPP only</div>`) +
    `${limits}${rules}${unreadableAll}${gone}` +
    `<div class="setmsg"${msg ? "" : " hidden"} title="${esc(msg)}">${esc(msg)}</div>`
  );
}

/**
 * What a Late swap screen re-optimize sends of the board's own state, read from the same browser storage the optimizer panel uses: each mode's
 * typed settings with its own team and game limits and logic rules ({ Cash, GPP }), and each mode's own Min % and Max % ({ Cash, GPP }, applied server-side to that mode's spots).
 * A field that cannot be read is left out and named in settingsBad ({ Cash: [names], GPP: [names] }) so the server can say so. A mode whose saved logic rules cannot be
 * read is in settingsRefuse ({ mode: sentence }, logicRefusalWords): its spots are not re-filled at all, as its builds refuse, since his rules are unknown.
 * { settings, settingsBad, settingsRefuse, exposure } (exposure null with none).
 */
export function refillState(tryStore, slate) {
  const settings = {},
    settingsBad = {},
    settingsRefuse = {};
  for (const mode of LEGACY_OV_MODES) {
    const ov = readOverrides(tryStore, slate, mode),
      typed = readRaw(tryStore, mode, slate),
      logic = readLogicStore(tryStore, slate, mode); // his logic rules bind a re-fill as they bind a build (review 12-24)
    const { settings: s, bad } = readSettings(typed.raw, mode, ov.overrides, null, logic.logic);
    settingsBad[mode] = [
      ...Object.keys(bad).filter((f) => !["count", "minUnique", "varPct", "buildOn"].includes(f)), // a re-fill builds one lineup, on projections, so these are never used
      ...(typed.unreadable ? ["typed settings"] : []),
      ...(ov.unreadable ? ["team and game limits"] : []),
      ...(typed.rulesDropped > 0 ? ["ownership rules"] : []),
    ];
    if (logic.unreadable) settingsRefuse[mode] = logicRefusalWords(mode, logic.unreadable);
    delete s.buildOn; // the Entries screen always re-fills on projections
    settings[mode] = s;
  }
  // Each mode's own set (row-limits.js, per mode since 11-20): Cash spots obey Cash's and GPP spots GPP's, as in the main build (landmine 8, 12-15).
  const exposure = {};
  for (const mode of LEGACY_OV_MODES) {
    const lim = readLimits(tryStore, slate, mode);
    if (lim.unreadable) settingsBad[mode].push("Max %");
    exposure[mode] = sentLimits(lim.limits, { has: () => true });
  }
  return { settings, settingsBad, settingsRefuse, exposure: exposure.Cash || exposure.GPP ? exposure : null };
}
