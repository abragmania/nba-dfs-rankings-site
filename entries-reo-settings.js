// "Settings for this re-optimize" on the Entries page: men to lock or leave out, how many from a team or a game, and which of his Build
// settings to ignore, each with its own switch. Temporary: it is page state for the slate, laid over a copy of his settings at each roll, and his
// saved Build settings are never written. Pure: HTML and the decisions behind it; the presses are entries-reopt-acts.js. ui.reo is
// { men: [{ id, name, team, as: "lock" | "exclude", on }], limits: [{ at: team or game, kind, min, max (as typed), on }], off: [mode|rule key] }.
import { esc, isOutMan } from "./lsw-common.js?v=6169bfb8fdba";
import { logo, money } from "./board-util.js?v=6169bfb8fdba";
import { OUT_TAG, shortName } from "./card-row.js?v=6169bfb8fdba";
import { plural } from "./entries-plan.js?v=6169bfb8fdba";
import { limitProblem } from "./settings-panel.js?v=6169bfb8fdba";
import { poolMen } from "./entries-one.js?v=6169bfb8fdba";
import { isRolling, nameFor, ruleItems } from "./entries-reopt.js?v=6169bfb8fdba";

const MODES = ["Cash", "GPP"];
const MOST = 8;

export const emptyReo = () => ({ men: [], limits: [], off: [] });

const count = (text) => (/^[0-8]$/.test(String(text ?? "").trim()) ? Number(text) : null);

/** A team or game row as a roll takes it: { min, max, why }. why: the words that keep the whole row out, or null. */
export function limitOf(row) {
  const typed = [row.min, row.max].map((t) => String(t ?? "").trim()),
    min = count(typed[0]),
    max = count(typed[1]);
  const why = typed.some((t) => t !== "" && count(t) === null)
    ? `Use a number from 0 to ${MOST}, so this row is not used.`
    : min !== null && max !== null && min > max
      ? "At least is more than At most, so this row is not used."
      : null;
  return { min, max, why };
}

/** The team and game rows that change a roll: switched on, readable and with a number in them. */
const usedLimits = (reo) =>
  (reo?.limits ?? [])
    .filter((r) => r.on)
    .map((r) => ({ ...r, ...limitOf(r) }))
    .filter((r) => !r.why && (r.min !== null || r.max !== null));

/** What a roll is made with, as one text, to tell whether it changed since the last roll of all. */
export const reoSign = (reo) =>
  JSON.stringify([
    (reo?.men ?? [])
      .filter((m) => m.on)
      .map((m) => `${m.id} ${m.as}`)
      .sort(),
    usedLimits(reo)
      .map((r) => `${r.at} ${r.min} ${r.max}`)
      .sort(),
    [...(reo?.off ?? [])].sort(),
  ]);

/**
 * These settings laid over a copy of his own (settings-panel.js refillState): a Build setting switched off goes to its neutral value, then each
 * team and game row is set in both modes; a side left empty keeps his own, and a number here wins over his.
 */
export function applyReo(rules, reo) {
  const out = structuredClone(rules),
    off = new Set(reo?.off ?? []);
  for (const mode of MODES) {
    const s = out.settings?.[mode];
    if (!s) continue;
    const drop = ruleItems(out, mode, String).filter((item) => item.drop && off.has(`${mode}|${item.key}`));
    for (const item of drop) item.drop(s, out.exposure?.[mode]);
    for (const r of usedLimits(reo)) {
      const key = r.kind === "game" ? "gameOverrides" : "teamOverrides",
        to = { ...s[key]?.[r.at] };
      if (r.min !== null) to.min = r.min;
      if (r.max !== null) to.max = r.max;
      s[key] = { ...s[key], [r.at]: to };
    }
  }
  return out;
}

/** The Build lines switched off that are still among his settings. */
function offNow(ui) {
  const off = ui.reo?.off ?? [];
  if (!off.length || !ui.rulesOf) return off;
  const state = ui.rulesOf(),
    have = new Set(MODES.flatMap((mode) => ruleItems(state, mode, String).map((i) => `${mode}|${i.key}`)));
  return off.filter((k) => have.has(k));
}

/** How many team, game and Build changes a roll takes; the men are named on the Re-optimize button by themselves. */
export const settingsChanges = (ui) => usedLimits(ui.reo).length + offNow(ui).length;

const onCount = (ui) =>
  (ui.reo?.men ?? []).filter((m) => m.on).length +
  (ui.reo?.limits ?? []).filter((r) => r.on).length +
  offNow(ui).length;

// ---------- the panel ----------
const manWords = (m) => `${m.team ? logo(m.team, "sm") : ""}${esc(shortName(m.name))}${isOutMan(m) ? OUT_TAG : ""}`;
const poolMan = (ui, id) => ui.reoPool?.men?.find((m) => m.dk_id === id);
const waiting = (ui) =>
  `<p class="en-lead">${ui.reoPool?.failed ? "The players could not be read." : "Finding the players"}</p>`;

/** The men that answer to what he typed, each with Lock and Leave out; also drawn alone as he types. */
export function reoMenHtml(ui, busy = false) {
  if (!String(ui.reoFind ?? "").trim()) return "";
  if (!ui.reoPool?.men) return waiting(ui);
  const men = poolMen(ui.reoPool.men, { find: ui.reoFind });
  const row = (m) => {
    const why = m.started
        ? "His game has started"
        : m.frozen
          ? "His game may have started"
          : m.gone
            ? "He is off the slate"
            : null,
      press = (a, words, stop, hint) =>
        `<button class="en-btn" data-a="${a}" data-v="${esc(m.dk_id)}" title="${esc(hint)}"${stop || busy ? " disabled" : ""}>${words}</button>`;
    return `<div class="en-reoman"><span class="en-who">${manWords(m)}</span><b>${m.salary == null ? "—" : money(m.salary)}</b><b>${m.proj == null ? "—" : m.proj.toFixed(1)}</b>${press("reoLock", "Lock", why, why ?? `Lock ${m.name} in`)}${press("reoOut", "Leave out", false, `Leave ${m.name} out`)}</div>`;
  };
  return men.length
    ? `<div class="en-reofound" data-keep="reofound">${men.map(row).join("")}</div>`
    : `<p class="en-lead">No player like that on this slate</p>`;
}

const toggle = (a, v, n, on, label, stop = false) =>
  `<button class="en-sw${on ? " on" : ""}" data-a="${a}" data-v="${esc(v)}" data-n="${n}" aria-pressed="${on}" aria-label="${esc(label)}"${stop ? " disabled" : ""}>${on ? "On" : "Off"}</button>`;
const remove = (v, n, label, stop = false) =>
  `<button class="en-x" data-a="reoRemove" data-v="${esc(v)}" data-n="${n}" aria-label="Remove ${esc(label)}" title="Remove"${stop ? " disabled" : ""}>×</button>`;

function menRows(ui, busy) {
  return (ui.reo.men ?? [])
    .map((m) => {
      const man = poolMan(ui, m.id) ?? m,
        words = m.as === "lock" ? "Lock" : "Leave out";
      return `<div class="en-reorow${m.on ? "" : " off"}${m.as === "lock" ? "" : " wo"}">${toggle("reoSwitch", m.id, "man", m.on, `${words} ${m.name}`, busy)}<em>${words}</em><span class="en-who">${manWords(man)}</span>${remove(m.id, "man", m.name, busy)}</div>`;
    })
    .join("");
}

function teamsHtml(ui) {
  const men = ui.reoPool?.men,
    have = new Set(ui.reo.limits.map((r) => r.at)),
    of = (key) => [...new Set((men ?? []).map((m) => m[key]).filter(Boolean))].sort(),
    group = (label, kind, list) =>
      `<optgroup label="${label}">${list
        .filter((at) => !have.has(at))
        .map((at) => `<option value="${kind}:${esc(at)}">${esc(at)}</option>`)
        .join("")}</optgroup>`;
  const pick = men
    ? `<select data-reoadd="1" aria-label="Add a team or a game"><option value="">Add a team or a game</option>${group("Teams", "team", of("team"))}${group("Games", "game", of("game"))}</select>`
    : waiting(ui);
  const box = (r, side, words) =>
    `<label>${words} <input type="text" inputmode="numeric" maxlength="1" data-reolim="${esc(r.at)}" data-side="${side}" value="${esc(r[side])}" autocomplete="off"></label>`;
  const rows = ui.reo.limits
    .map((r) => {
      const { why } = limitOf(r),
        teams = r.at.split("@");
      return `<div class="en-reorow${r.on ? "" : " off"}">${toggle("reoSwitch", r.at, "limit", r.on, `Limit for ${r.at}`)}<span class="en-who">${teams.map((t) => logo(t, "sm")).join("")}${esc(r.at)}</span>${box(r, "min", "At least")}${box(r, "max", "At most")}${remove(r.at, "limit", r.at)}</div>${why ? `<p class="en-broke">${why}</p>` : ""}`;
    })
    .join("");
  const used = usedLimits(ui.reo),
    overrides = (kind) =>
      Object.fromEntries(
        used
          .filter((r) => r.kind === kind)
          .map((r) => [r.at, { ...(r.min !== null && { min: r.min }), ...(r.max !== null && { max: r.max }) }]),
      ),
    clash = limitProblem(
      { teamMax: MOST, teamOverrides: overrides("team"), gameOverrides: overrides("game") },
      of("game"),
      of("team"),
    );
  return `${pick}${rows}${clash ? `<p class="en-broke">${esc(clash)}</p>` : ""}`;
}

function buildHtml(M, ui, modes) {
  const state = ui.rulesOf(),
    off = new Set(ui.reo.off),
    name = nameFor(M, ui);
  const part = (mode) => {
    const rows = ruleItems(state, mode, name).map(({ key, text, drop }) => {
      const k = `${mode}|${key}`,
        on = !off.has(k);
      return drop
        ? `<div class="en-reorow${on ? "" : " off"}">${toggle("reoRule", k, "rule", on, text)}<span>${esc(text)}</span></div>`
        : `<div class="en-reorow"><span>${esc(text)}</span></div>`;
    });
    return `${modes.length > 1 ? `<h5>${mode}</h5>` : ""}${rows.join("") || `<p class="en-lead">None set for ${mode}</p>`}`;
  };
  if (modes.every((mode) => !ruleItems(state, mode, name).length)) return `<p class="en-lead">None set</p>`;
  return `${modes.map(part).join("")}<p class="en-lead">Your saved Build settings never change from here.</p>`;
}

function panelHtml(M, ui, modes) {
  const busy = ui.view !== "list" && isRolling(M, ui),
    rows = [...ui.reo.men, ...ui.reo.limits],
    picked = ui.view === "list" ? 0 : (M.draft?.names.filter((d) => d.picked).length ?? 0);
  const all = rows.some((r) => r.on) ? "All off" : "All on";
  return `<div class="en-reobox" data-keep="reo" role="dialog" aria-label="Settings for this re-optimize"><header><h3>Settings for this re-optimize</h3><button class="en-btn" data-a="reoAll"${rows.length && !busy ? "" : " disabled"}>${all}</button><button class="en-btn" data-a="reoClear"${(rows.length || ui.reo.off.length) && !busy ? "" : " disabled"}>Clear</button></header><h4>Players</h4><input type="text" data-reoseek="1" placeholder="Search a player" aria-label="Search a player to lock or leave out" autocomplete="off" spellcheck="false" value="${esc(ui.reoFind ?? "")}"><div id="enReoMen">${reoMenHtml(ui, busy)}</div>${menRows(ui, busy)}<h4>Teams and games</h4>${teamsHtml(ui)}<h4>Your Build settings</h4>${buildHtml(M, ui, modes)}${picked ? `<p class="en-lead">A roll of all passes by the ${plural(picked, "lineup")} you picked.</p>` : ""}</div>`;
}

/** The button that opens the panel, saying how many are on. modes: the modes of the lineups in play. */
export function settingsButton(M, ui, modes) {
  const n = onCount(ui);
  return `<div class="en-reo"><button class="en-btn${n ? " ol" : ""}" data-a="reo" aria-expanded="${ui.reoOpen === true}" title="Settings for this re-optimize">Settings${n ? ` · ${n}` : ""} ▾</button>${ui.reoOpen ? panelHtml(M, ui, modes) : ""}</div>`;
}
