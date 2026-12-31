// The Entries page's list of lineups: a card a lineup, found by the men with and without and by a label or name, selected by a click (Shift for
// a run of them), and one button that re-optimizes the selected ones. Also the switch between the page's views and the line of his men who are Out.
// ui is the page's own state (entries-main.js E). Every button carries data-a, what it does (entries-acts.js), and data-v, what it does it to.
import { esc, isOutMan } from "./lsw-common.js?v=9162ceb0d5f7";
import { ICON, logo } from "./board-util.js?v=9162ceb0d5f7";
import { OUT_TAG, shortName } from "./card-row.js?v=9162ceb0d5f7";
import { cardHtml, kindOf } from "./entries-cards.js?v=9162ceb0d5f7";
import { noteHtml, notesAt } from "./entries-notes.js?v=9162ceb0d5f7";
import { settingsButton, settingsChanges } from "./entries-reo-settings.js?v=9162ceb0d5f7";
import {
  cashInGpp,
  heldWhy,
  listed,
  menHeld,
  menPlan,
  plain,
  playsOf,
  plural,
  reoptLabel,
  reoptPlan,
  savedInfo,
  selection,
  shortNames,
} from "./entries-plan.js?v=9162ceb0d5f7";

const SUB = 46; // letters of contest names that fit on one line of a card
const OUTS = 8; // the men the Out line names

/** The views he can go to. The new lineups have one only while there are some, and what Confirm changed (done) one once it did. */
export function switchHtml(M, view, next, done = null) {
  const tab = (to, words, bright) =>
    `<button class="en-tab${view === to ? " on" : ""}${bright && view !== to ? " go" : ""}" data-a="view" data-v="${to}" aria-pressed="${view === to}">${words}</button>`;
  return `<div class="en-switch">${tab("places", "Contests", next === "names" || next === "fill")}${tab("list", "Lineups", false)}${M.draft ? tab("rolls", `Re-optimizing ${M.draft.names.length}`, next === "draft") : ""}${done ? tab("changed", `Changed ${done.names.length}`, false) : ""}</div>`;
}

const manWords = (m) => `${m.team ? logo(m.team, "sm") : ""}${esc(shortName(m.name))}${isOutMan(m) ? OUT_TAG : ""}`;

/** His men who are Out and in a lineup that has not locked them, each a button to the lineups that hold him. */
export function outLineHtml(M) {
  const outs = menHeld(M).filter((x) => isOutMan(x.man));
  if (!outs.length) return "";
  return `<div class="en-outs"><span class="en-lead">Out in your lineups</span>${outs
    .slice(0, OUTS)
    .map(
      ({ man, n }) =>
        `<button data-a="only" data-v="${esc(man.dk_id)}" title="Show ${n === 1 ? "the lineup" : `the ${n} lineups`} with ${esc(man.name)}">${man.team ? logo(man.team, "sm") : ""}${esc(shortName(man.name))} <b>${n}</b></button>`,
    )
    .join(
      "",
    )}${outs.length > OUTS ? `<span class="en-lead">and ${outs.length - OUTS} more under Find a man</span>` : ""}</div>`;
}

/** The labels on his lineups, each with how many carry it, most first. */
function labelsHeld(M, ui) {
  const n = new Map();
  for (const x of M.names) {
    const { tag } = savedInfo(x, ui);
    if (tag) n.set(tag, (n.get(tag) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en", { numeric: true }));
}

/** What is under the box, by what he has typed: his labels, the men (with, or Without), and every lineup whose name or label has the words. */
export function menHtml(M, ui) {
  const want = plain(ui.find).trim(),
    taken = new Set((ui.filter ?? []).map((f) => f.id)),
    labels = labelsHeld(M, ui).filter(([tag]) => plain(tag).includes(want)),
    men = menHeld(M).filter((x) => !taken.has(x.man.dk_id) && plain(x.man.name).includes(want)),
    named = want ? listed(M, { ...ui, filter: [], words: { kind: "find", text: ui.find } }).length : 0;
  const rows = [
    ...labels.map(
      ([tag, n]) =>
        `<button data-a="tag" data-v="${esc(tag)}"><span><i class="en-lbl">${esc(tag)}</i></span><b>${plural(n, "lineup")}</b></button>`,
    ),
    ...men.map(
      ({ man, n }) =>
        `<div class="en-manrow"><button data-a="man" data-v="${esc(man.dk_id)}"><span>${manWords(man)}</span><b>${plural(n, "lineup")}</b></button><button class="en-wo" data-a="without" data-v="${esc(man.dk_id)}" title="Show the lineups without ${esc(man.name)}">Without</button></div>`,
    ),
    named
      ? `<button data-a="word" data-v="${esc(ui.find.trim())}"><span>Names and labels with “${esc(ui.find.trim())}”</span><b>${plural(named, "lineup")}</b></button>`
      : "",
  ].join("");
  return rows || `<p class="en-lead">Nothing by that name in your lineups</p>`;
}

/** A man filtered, with what Re-optimize does with him. A With man has a switch, unless there is nothing to choose. */
function pillHtml({ id, how, man, does, fixed }) {
  const x = `<button class="en-x" data-a="unman" data-v="${esc(id)}" title="Take ${esc(man.name)} out of the filter" aria-label="Take ${esc(man.name)} out of the filter">×</button>`;
  if (how === "without")
    return `<span class="en-pill wo"><em>Without</em><span class="en-who">${manWords(man)}</span>${x}</span>`;
  const side = (a, words, on) =>
    `<button class="en-side2${on ? " on" : ""}" data-a="${a}" data-v="${esc(id)}" aria-pressed="${on}"${fixed ? " disabled" : ""}>${words}</button>`;
  const say =
    fixed === "started"
      ? `<em>started, so he stays</em>`
      : fixed === "gone"
        ? `<em>not on this slate</em>`
        : `<span class="en-switch2">${side("keepman", "Keep", does === "keep")}${side("takeman", "Take out", does === "take")}</span>`;
  return `<span class="en-pill"><span class="en-who">${manWords(man)}</span>${say}${x}</span>`;
}

function barHtml(M, ui, next, names) {
  const { free, picked } = selection(M, ui, ui.sel),
    plan = menPlan(M, ui),
    all = free.length > 0 && picked.length === free.length,
    stuck = names.length - free.length;
  const words = ui.words
    ? `<span class="en-pill"><span class="en-who">${ui.words.kind === "tag" ? `<i class="en-lbl">${esc(ui.words.text)}</i>` : `“${esc(ui.words.text)}”`}</span><button class="en-x" data-a="unword" title="Take this out of the filter" aria-label="Take this out of the filter">×</button></span>`
    : "";
  const count =
    plan.length || ui.words
      ? `<b>${names.length}</b> of ${plural(M.names.length, "lineup")}`
      : `<b>${names.length}</b> ${names.length === 1 ? "lineup" : "lineups"}`;
  const find = `<div class="en-find"><input type="text" data-find="1" placeholder="Find a man or label" aria-label="Find a man, a label or a name in your lineups" autocomplete="off" spellcheck="false" value="${esc(ui.find)}"><div class="en-men" id="enMen" data-keep="men"${ui.finding ? "" : " hidden"}>${ui.finding ? menHtml(M, ui) : ""}</div></div>${plan.map(pillHtml).join("")}${words}<span class="en-lead">${count}</span>`;
  const label = all
    ? `✓ ${free.length === 1 ? "Selected" : `All ${free.length} selected`}`
    : `Select all${free.length ? ` ${free.length}` : ""}`;
  const kinds = new Set((picked.length ? picked : M.names).map((n) => kindOf(n.name))),
    modes = ["Cash", "GPP"].filter((m) => kinds.has(m.toLowerCase())),
    settings = ui.reo ? settingsButton(M, ui, modes) : "";
  return `<div class="en-bar"><div class="en-barrow">${find}<button class="en-btn${next === "all" ? " go" : " ol"}${all ? " all" : ""}" data-a="all" aria-pressed="${all}"${free.length ? "" : " disabled"}>${label}</button>${stuck ? `<span class="en-lead">${stuck} cannot change now</span>` : ""}<span class="en-gap"></span>${settings}<button class="en-btn en-dl${next === "reopt" ? " go" : ""}" data-a="reopt"${picked.length ? "" : " disabled"}>${esc(reoptLabel(picked.length, reoptPlan(M, ui), settingsChanges(ui)))}</button></div>${notesAt(M, ui, "list").map(noteHtml).join("")}</div>`;
}

/** The contests a lineup plays on one line: as many as fit, then how many more; the button's hint has them all. */
function playsLine(contests, short) {
  const words = contests.map((c) => `${short.get(c.name)}${c.n > 1 ? ` × ${c.n}` : ""}`),
    shown = [];
  for (const w of words) if ([...shown, w].join(" · ").length <= SUB - 8) shown.push(w);
  const rest = words.length - shown.length;
  const text = !shown.length
    ? words.length === 1
      ? words[0]
      : plural(words.length, "contest")
    : `${shown.join(" · ")}${rest ? ` · ${rest} more` : ""}`;
  return `<div class="en-plays" title="${esc(contests.map((c) => c.name).join("\n"))}">${esc(text) || "&nbsp;"}</div>`;
}

/** The list: the bar, then a card a lineup. A click anywhere on a card selects it; one that cannot change says why on the card. */
export function listView(M, ui, next) {
  const names = listed(M, ui),
    short = shortNames(M.contests),
    open = cashInGpp(M, ui.kept);
  const card = (n) => {
    const { contests, count } = playsOf(M, n.name, open),
      why = heldWhy(n),
      on = !why && ui.sel.has(n.name),
      { tag } = savedInfo(n, ui);
    return cardHtml(
      {
        title: n.name,
        kind: kindOf(n.name),
        lineup: n.lineup,
        men: M.men,
        proj: n.proj,
        salary: n.salary,
        fixed: n.fixed,
        lead: `<button class="en-box" role="checkbox" aria-checked="${on}" aria-label="Select ${esc(n.name)}" data-a="pick" data-v="${esc(n.name)}">${why ? ICON.lock : on ? "✓" : ""}</button>`,
        right: `${tag ? `<i class="en-lbl" title="${esc(tag)}">${esc(tag)}</i> ` : ""}${plural(count, "entry", "entries")}`,
        sub: `${playsLine(contests, short)}${notesAt(M, ui, `card:${n.name}`).map(noteHtml).join("")}`,
        foot: why
          ? ""
          : `<button class="en-btn en-open" data-a="open" data-v="${esc(n.name)}" title="Lock and leave out men, then choose from new lineups">Open</button>`,
        cls: `pick${on ? " on" : ""}${why ? " held" : ""}`,
        attrs: `data-a="pick" data-v="${esc(n.name)}"`,
      },
      ui,
    );
  };
  return `${barHtml(M, ui, next, names)}<div class="en-cards" data-parts="list">${names.map(card).join("")}</div>${names.length ? "" : `<p class="en-lead">${M.names.length ? "None of your lineups matches" : "No lineups yet"}</p>`}`;
}
