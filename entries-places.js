// The Entries page's two panels and the lineup beside them, as HTML. Panel 1 says which contests each name plays and never moves a lineup;
// panel 2 says which lineup each name has and never moves an entry. ui is the page's own state (entries-main.js E). Every button carries
// data-a, what it does (entries-acts.js), and data-v, what it does it to.
import { esc } from "./lsw-common.js?v=b799add9a32c";
import { gppNumber } from "./assign-order.js?v=b799add9a32c";
import { isCashSpot } from "./spot-name.js?v=b799add9a32c";
import { cardHtml, kindOf as kind, num } from "./entries-cards.js?v=b799add9a32c";
import {
  cash,
  cashInGpp,
  countsOf,
  isEmpty,
  nameList,
  playsOf,
  plural,
  priceGroups,
  sameMen,
  shortNames,
} from "./entries-plan.js?v=b799add9a32c";
import { noteHtml, notesAt } from "./entries-notes.js?v=b799add9a32c";

const WIDE = 10; // a contest with more entries than this has them under its name, across the panel
const PICK = 5; // the GPP names shown at once to choose from

const step = (n, title, on, done, text) =>
  `<span class="en-step${on ? " on" : ""}">${n}</span><h2>${title}</h2><span class="en-done${done ? " ok" : ""}">${done ? "✓ " : ""}${text}</span>`;

/** The names to choose from: Cash, the GPP names around the chosen one, and the next new one. */
function pickerHtml(M, ui) {
  const { names, next } = nameList(M),
    chosen = ui.chosen;
  const all = names.includes(chosen) ? names : [...names, chosen],
    apart = all.filter((n) => kind(n) === "cash"),
    rest = all.filter((n) => kind(n) !== "cash");
  const at = ui.pickFrom ?? Math.max(0, Math.min(rest.indexOf(chosen) - 3, rest.length - PICK)),
    from = Math.max(0, Math.min(at, rest.length - PICK));
  const chip = (n, extra = "") =>
    `<button class="en-chip ${kind(n)}${n === chosen ? " on" : ""}${extra}" data-a="choose" data-v="${esc(n)}" aria-pressed="${n === chosen}">${esc(n)}</button>`;
  const more = (to, sign, words, off) =>
    rest.length > PICK
      ? `<button class="en-page" data-a="page" data-v="${to}" aria-label="${words}" title="${words}"${off ? " disabled" : ""}>${sign}</button>`
      : "";
  return `<div class="en-pick"><span class="en-lead">Placing</span>${apart.map((n) => chip(n)).join("")}${more(from - PICK, "‹", "Earlier names", from === 0)}${rest
    .slice(from, from + PICK)
    .map((n) => chip(n))
    .join(
      "",
    )}${more(from + PICK, "›", "Later names", from + PICK >= rest.length)}${all.includes(next) ? "" : chip(next, " new")}<span class="en-lead">${ui.onPhone?.() ? "tap" : "click"} a contest to add it</span></div>`;
}

/** One entry's box; "+" while it has no name of his choosing (open), also when DraftKings' file put his Cash lineup in it. */
function entryHtml(e, chosen, open) {
  const say = e.unread ? ` ${e.unread}` : "";
  return open
    ? `<button class="en-chip none" data-a="entry" data-v="${esc(e.entryId)}" title="Give this entry ${esc(chosen)}.${esc(say)}" aria-label="Give this entry ${esc(chosen)}">+</button>`
    : `<button class="en-chip ${kind(e.name)}${e.name === chosen ? " on" : ""}" data-a="entry" data-v="${esc(e.entryId)}" title="${e.name === chosen ? `Take ${esc(chosen)} off this entry.` : `Change this entry to ${esc(chosen)}.`}${esc(say)}">${esc(e.name)}</button>`;
}

function contestHtml(c, short, chosen, isOpen, bright) {
  const n = c.entries.length,
    wide = n > WIDE,
    from = gppNumber(chosen) ?? 1;
  const run = (first) =>
    `<button class="en-btn${bright && first === 1 ? " go" : ""}" data-a="spread" data-v="${esc(c.key)}" data-n="${first}" title="GPP #${first} to GPP #${first + n - 1}, one each">${first} to ${first + n - 1}</button>`;
  const runs = n > 1 && !c.cash ? `${run(1)}${from > 1 ? run(from) : ""}` : "";
  return `<div class="en-con${wide ? " wide" : ""}"><button class="en-cname" data-a="contest" data-v="${esc(c.key)}" title="${esc(c.name)}: give ${n === 1 ? "it" : `all ${n} entries`} ${esc(chosen)}">${esc(short.get(c.name))}</button><span class="en-fee">${c.fee == null ? esc(c.feeText || "—") : cash(c.fee)}</span><div class="en-chips">${c.entries.map((e) => entryHtml(e, chosen, isOpen(e))).join("")}</div><div class="en-runs">${runs}</div></div>`;
}

/** Panel 1: the contests by price, one box an entry. */
export function contestsPanel(M, ui, next) {
  const c = countsOf(M),
    contests = M.contests.map((x) => ({ ...x, key: x.id || x.name })),
    short = shortNames(contests),
    inCash = cashInGpp(M, ui.kept),
    isOpen = (e) => e.name == null || inCash.has(e.entryId),
    left = c.noName + inCash.size;
  // one is lit: the contest with the most entries of those still waiting for names
  const waits = contests.filter((x) => !x.cash && x.entries.length > 1 && x.entries.some(isOpen)),
    largest = waits.reduce((a, b) => (b.entries.length > a.entries.length ? b : a), waits[0]),
    every = waits.length > 1; // more than one still waits: one press numbers them all
  return `<section class="en-panel en-one"><header>${step(1, "Which contests each one plays", next === "names", !left, `${c.entries - left} of ${c.entries}`)}${contests.length > 1 ? `<button class="en-btn${every ? " go" : " ol"}" data-a="everyone" title="Every GPP contest from GPP #1 up, one name an entry; cash contests to Cash. Undo takes it back.">Number every contest</button>` : ""}${ui.undo ? `<button class="en-btn" data-a="undo">Undo</button>` : ""}</header>
${notesAt(M, ui, "names").map(noteHtml).join("")}${inCash.size ? `<p class="en-twins">${plural(inCash.size, "GPP entry has", "GPP entries have")} your Cash lineup in the DraftKings file. Give ${inCash.size === 1 ? "it a GPP name" : "them GPP names"}.</p>` : ""}${pickerHtml(M, ui)}
<div class="en-cons">${priceGroups(contests)
    .map((g) => {
      const to = g.key === "cash" ? "Cash" : ui.chosen; // the cash contests are only ever filled with Cash at one press
      return `<button class="en-group" data-a="group" data-v="${g.key}" title="Give every entry here ${esc(to)}">${g.title}<span>all to ${esc(to)}</span></button>${g.contests.map((x) => contestHtml(x, short, ui.chosen, isOpen, !every && x.key === largest?.key)).join("")}`;
    })
    .join("")}</div></section>`;
}

/** The saved lineups for one name, the one in it now first: a click puts one in; one that cannot go in says why. */
function changeHtml(ui) {
  const { name, lineups } = ui.change;
  if (!lineups) return `<div class="en-list"><p>Reading your saved lineups…</p></div>`;
  if (!lineups.length)
    return `<div class="en-list"><p>You have no saved lineups yet. Save some on your Lineups page first.</p></div>`;
  const whys = new Set(lineups.map((l) => (l.ok || l.ask ? null : l.why))),
    all = whys.size === 1 && !whys.has(null) ? [...whys][0] : null;
  const fits = (l) => (l.mode === "Cash") === isCashSpot(name),
    inIt = (l) => l.holds.includes(name),
    list = [...lineups].sort((a, b) => inIt(b) - inIt(a) || fits(b) - fits(a));
  const row = (l) => {
    const off = !l.ok && !l.ask,
      here = inIt(l),
      others = l.holds.filter((n) => n !== name);
    const where = here
      ? "in it now"
      : others.length
        ? `in ${others[0]}${others.length > 1 ? ` and ${others.length - 1} more` : ""}`
        : "";
    return `<button class="en-opt${here ? " here" : ""}" data-a="put" data-v="${esc(l.id)}" data-opt="${esc(l.id)}"${off || here ? ' aria-disabled="true"' : ""}><b>${esc(ui.labelOf(l.id))}</b><span class="en-tag">${esc([l.mode, l.tag].filter(Boolean).join(" · "))}</span><span class="en-where">${esc(where)}</span><span class="en-n">${num(l.proj)}</span><span class="en-n">${cash(l.salary)}</span>${off && !all ? `<em>${esc(l.why)}</em>` : ""}</button>`;
  };
  return `<div class="en-list" data-keep="list">${all ? `<p class="en-why">${esc(all)}</p>` : ""}${list.map(row).join("")}</div>`;
}

/** What a name's lineup is called on his Lineups page when it is one of his saved ones, else where it came from. */
function lineupWords(n, ui) {
  const id = n.source?.lineupId ?? n.lineupId ?? ui.savedLike(n.lineup);
  if (id != null) return ui.labelOf(id);
  return n.source?.kind === "upload" ? "From DraftKings" : (n.source?.label ?? "Saved lineup");
}

/** The name whose lineup shows at the side: the one clicked in panel 2, else the one being placed. */
const looking = (ui) => ui.looking ?? ui.chosen;

function nameRow(n, M, ui, next, fillHelps) {
  const empty = isEmpty(n.lineup),
    open = ui.change?.name === n.name,
    { count, fees } = playsOf(M, n.name, cashInGpp(M, ui.kept));
  const bright = next === "fill" && empty && !(fillHelps && kind(n.name) === "gpp");
  return `<div class="en-row${n.name === looking(ui) ? " on" : ""}${count ? "" : " idle"}" data-a="look" data-v="${esc(n.name)}" data-row="${esc(n.name)}"><button class="en-chip ${kind(n.name)}" data-a="look" data-v="${esc(n.name)}">${esc(n.name)}</button><span class="en-n">${count}</span><span class="en-n">${cash(fees)}</span><span class="en-lu${empty ? " none" : ""}">${empty ? "No lineup yet" : esc(lineupWords(n, ui))}</span><span class="en-n">${empty ? "" : num(n.proj)}</span><span class="en-n">${empty ? "" : cash(n.salary)}</span><button class="en-btn${bright ? " go" : ""}" data-a="change" data-v="${esc(n.name)}" aria-expanded="${open}"${n.block ? ` title="${esc(n.block)}"` : ""}>${open ? "Close" : empty ? "Choose" : "Change"}</button></div>${open ? changeHtml(ui) : ui.onPhone?.() && ui.looking === n.name ? `<div class="en-peek">${sideHtml(M, { ...ui, hover: null })}</div>` : ""}`;
}

/** The names in a list, short: "GPP #1 to GPP #10", or each one. */
const spoken = (names) =>
  names.length > 4 ? `${names[0]}, ${names[1]} and ${names.length - 2} more` : names.join(", ");

/** Panel 2: a row a name, with its lineup. */
export function lineupsPanel(M, ui, next) {
  const c = countsOf(M),
    of = M.names.length,
    idle = M.places.filter((p) => !isEmpty(p.lineup)),
    gppEmpty = M.names.some((n) => kind(n.name) === "gpp" && isEmpty(n.lineup)),
    same = sameMen(M),
    fillOn = next === "fill" && ui.savedGpp > 0 && (gppEmpty || !c.noLineup);
  const twins = same.map((list) => `${spoken(list.map((n) => n.name))} have the same eight men.`);
  return `<section class="en-panel en-two"><header>${step(2, "Which lineup goes in each", next === "fill", of > 0 && !c.noLineup, `${of - c.noLineup} of ${of}`)}<button class="en-btn${fillOn ? " go" : " ol"}" data-a="fill" title="Your saved GPP lineups into GPP #1, GPP #2 and on">Fill in order</button></header>
${notesAt(M, ui, "lineups").map(noteHtml).join("")}${twins.map((t) => `<p class="en-twins">${esc(t)}</p>`).join("")}
<div class="en-rows"><div class="en-row en-head"><span></span><span class="en-n">Entries</span><span class="en-n">Money</span><span>Lineup</span><span class="en-n">Proj</span><span class="en-n">Salary</span><span></span></div>
${[...M.names, ...idle].map((n) => nameRow(n, M, ui, next, ui.savedGpp > 0)).join("")}</div></section>`;
}

/** The lineup at the side: the hovered saved lineup, the hovered name, or the chosen one. */
export function sideHtml(M, ui) {
  const opt = ui.hover?.opt != null ? ui.change?.lineups?.find((l) => l.id === ui.hover.opt) : null,
    name = opt ? ui.change.name : (ui.hover?.name ?? looking(ui)),
    n = [...M.names, ...M.places].find((x) => x.name === name);
  const short = shortNames(M.contests),
    plays = playsOf(M, name, cashInGpp(M, ui.kept));
  const contests = plays.contests.map(
    (c) => `<span title="${esc(c.name)}">${esc(short.get(c.name))}${c.n > 1 ? ` × ${c.n}` : ""}</span>`,
  );
  const listed =
    contests.length > 5
      ? [...contests.slice(0, 4), `<span>and ${plural(contests.length - 4, "more contest")}</span>`]
      : contests;
  return cardHtml(
    {
      title: opt ? ui.labelOf(opt.id) : name,
      kind: kind(name),
      lineup: opt?.lineup ?? n?.lineup,
      men: opt ? ui.change.men : M.men,
      proj: opt?.proj ?? n?.proj,
      salary: opt?.salary ?? n?.salary,
      fixed: opt ? undefined : n?.fixed,
      right: opt
        ? `for ${esc(name)}`
        : `${plural(plays.count, "entry", "entries")}${plays.count ? ` · ${cash(plays.fees)}` : ""}`,
      sub: opt ? "" : `<div class="en-plays">${listed.join("")}</div>`,
    },
    ui,
  );
}
