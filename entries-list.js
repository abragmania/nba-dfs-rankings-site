// The Entries page's list of lineups: a card a lineup, found by a man in it, selected by a click, and one button that re-optimizes the selected
// ones. Also the switch between the page's views and the line of his men who are Out.
// ui is the page's own state (entries-main.js E). Every button carries data-a, what it does (entries-acts.js), and data-v, what it does it to.
import { esc, isOutMan } from "./lsw-common.js?v=5590d42824dc";
import { ICON, logo } from "./board-util.js?v=5590d42824dc";
import { OUT_TAG, shortName } from "./card-row.js?v=5590d42824dc";
import { cardHtml, kindOf } from "./entries-cards.js?v=5590d42824dc";
import { noteHtml, notesAt } from "./entries-notes.js?v=5590d42824dc";
import {
  cashInGpp,
  heldWhy,
  listed,
  menHeld,
  playsOf,
  plural,
  reoptLabel,
  selection,
  shortNames,
} from "./entries-plan.js?v=5590d42824dc";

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
        `<button data-a="man" data-v="${esc(man.dk_id)}" title="Show ${n === 1 ? "the lineup" : `the ${n} lineups`} with ${esc(man.name)}">${man.team ? logo(man.team, "sm") : ""}${esc(shortName(man.name))} <b>${n}</b></button>`,
    )
    .join(
      "",
    )}${outs.length > OUTS ? `<span class="en-lead">and ${outs.length - OUTS} more under Find a man</span>` : ""}</div>`;
}

const plain = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .toLowerCase();

/** The men to choose from under the box, by what he has typed. */
export function menHtml(M, ui) {
  const want = plain(ui.find).trim(),
    men = menHeld(M).filter((x) => plain(x.man.name).includes(want));
  return men.length
    ? men
        .map(
          ({ man, n }) =>
            `<button data-a="man" data-v="${esc(man.dk_id)}"><span>${manWords(man)}</span><b>${plural(n, "lineup")}</b></button>`,
        )
        .join("")
    : `<p class="en-lead">No man by that name in your lineups</p>`;
}

function barHtml(M, ui, next, names) {
  const { free, picked } = selection(M, ui.man, ui.sel),
    man = ui.man == null ? null : (M.men[ui.man] ?? { dk_id: ui.man, name: ui.man }),
    all = free.length > 0 && picked.length === free.length,
    stuck = names.length - free.length;
  const find = man
    ? `<button class="en-btn ol en-man" data-a="unman" title="Show every lineup again">${manWords(man)} <span aria-hidden="true">×</span></button><span class="en-lead"><b>${names.length}</b> ${names.length === 1 ? "lineup has" : "lineups have"} him${man.started ? ". His game has started, so he stays" : ""}</span>`
    : `<div class="en-find"><input type="text" data-find="1" placeholder="Find a man" aria-label="Find a man in your lineups" autocomplete="off" spellcheck="false" value="${esc(ui.find)}"><div class="en-men" id="enMen" data-keep="men"${ui.finding ? "" : " hidden"}>${ui.finding ? menHtml(M, ui) : ""}</div></div><span class="en-lead"><b>${names.length}</b> ${names.length === 1 ? "lineup" : "lineups"}</span>`;
  const label = all
    ? `✓ ${free.length === 1 ? "Selected" : `All ${free.length} selected`}`
    : `Select all${free.length ? ` ${free.length}` : ""}`;
  return `<div class="en-bar"><div class="en-barrow">${find}<button class="en-btn${next === "all" ? " go" : " ol"}${all ? " all" : ""}" data-a="all" aria-pressed="${all}"${free.length ? "" : " disabled"}>${label}</button>${stuck ? `<span class="en-lead">${stuck} cannot change now</span>` : ""}<span class="en-gap"></span><button class="en-btn en-dl${next === "reopt" ? " go" : ""}" data-a="reopt"${picked.length ? "" : " disabled"}>${reoptLabel(picked.length)}</button></div>${notesAt(M, ui, "list").map(noteHtml).join("")}</div>`;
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
  const names = listed(M, ui.man),
    short = shortNames(M.contests),
    open = cashInGpp(M, ui.kept);
  const card = (n) => {
    const { contests, count } = playsOf(M, n.name, open),
      why = heldWhy(n),
      on = !why && ui.sel.has(n.name);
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
        right: plural(count, "entry", "entries"),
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
  return `${barHtml(M, ui, next, names)}<div class="en-cards" data-parts="list">${names.map(card).join("")}</div>${names.length ? "" : `<p class="en-lead">${ui.man == null ? "No lineups yet" : "None of your lineups has him now"}</p>`}`;
}
