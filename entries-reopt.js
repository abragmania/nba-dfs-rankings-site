// The Entries page's new lineups: a card a lineup being re-optimized, with what came in, padlocks, earlier versions and five to choose from; the
// one question before they replace what he has; and what changed once they did. Pure: HTML and the decisions behind it. What the presses do is
// entries-reopt-acts.js. ui is the page's own state (entries-main.js E); of it these are the rolls':
//   rolling    { name or null, of } from the press of a roll until the server has answered it
//   queue      { names (still to roll), done, of }: some of the lineups rolled again one after another
//   five       { name, was, picked, since, landed }: See 5 on one lineup. was: the version it showed before, which it goes on showing until he
//              picks; since: how many versions it had; landed: the five are here
//   touched    name -> menSign before his first padlock press since its last roll; last: the lineup of that press
//   refused    name -> why Confirm refused it
//   confirming the question is open; variance: what he typed, null for his own setting
//   reo        the settings for this re-optimize (entries-reo-settings.js); reoSigned: their sign at the last roll of all
//   done       after Confirm: { was: name -> the lineup it had, men: the payload's as he confirmed, taken: name -> the men he took out of it, names,
//              foot: [what is only good to know] }
import { esc } from "./lsw-common.js?v=05241f6dd694";
import { ICON, logo } from "./board-util.js?v=05241f6dd694";
import { shortName } from "./card-row.js?v=05241f6dd694";
import { cardHtml, kindOf } from "./entries-cards.js?v=05241f6dd694";
import { noteHtml, notesAt } from "./entries-notes.js?v=05241f6dd694";
import { cashInGpp, heldWhy, playsOf, plural } from "./entries-plan.js?v=05241f6dd694";
import { ruleSentence } from "./logic-screen.js?v=05241f6dd694";
import { ruleWords } from "./own-rules.js?v=05241f6dd694";
import { emptyReo, reoSign, settingsButton } from "./entries-reo-settings.js?v=05241f6dd694";

export const FIVE = 5; // the lineups one press of See 5 asks for
const CHIPS = 9; // the men taken out that their line names before "and 2 more"
const LINE = 46; // letters that fit on one line of a card

// ---------- what is worked out ----------
export const nameOf = (M, name) => M.names.find((n) => n.name === name) ?? null;
const has = (lineup, id) => lineup?.includes(id) === true;

/** The version a card shows: its index, or null for the lineup he has now. */
export const showingOf = (d, five = null) => (five?.name === d.name && !five.landed ? five.was : d.showing);
export const shownOf = (d, five) => {
  const at = showingOf(d, five);
  return at == null ? null : d.versions[at];
};

/** A lineup's padlocks and excludes as one text, to tell whether they changed. */
export const menSign = (d) => JSON.stringify([[...d.locks].sort(), [...d.excludes].sort()]);

export const GONE_MAN = "a man no longer listed";
/** A man's name as the cards write it. */
export const shortOf = (men, id) => (men[id]?.name ? shortName(men[id].name) : GONE_MAN);

/** What keeps a man from being moved or added now, in words, or null. */
function stuckWord(n, m, id) {
  if (m?.started) return "has started";
  if (m?.untimed) return "may have started";
  if (n.fixed?.includes(id)) return "is locked at DraftKings";
  return (m?.gone || m?.missing) && !has(n.lineup, id) ? "is off the slate" : null;
}

/**
 * Whether a version needs another roll: null, or { men: id -> "out" (taken out since) or "stuck" (he can no longer be added or moved, or stands
 * where a man must stay), what (why, in a few words) }. The server refuses it for the same reasons (lateswap/draft.js confirmDraft): a slot is
 * judged against what DraftKings holds there. His pick is his last word on the men he locked and took out, never on one whose game has started.
 */
export function whyAgain(M, d, v = shownOf(d), picked = d.picked) {
  const n = nameOf(M, d.name);
  if (!v || !n) return null;
  const men = new Map(),
    stuck = new Map(); // the man in the way -> what he is
  v.lineup.forEach((id, i) => {
    const holds = n.lineup?.[i],
      was = n.dk ? n.dk[i] : n.fixed?.includes(holds) ? holds : null;
    if (id === was) return;
    for (const man of [was, id]) {
      const word = man == null ? null : stuckWord(n, M.men[man], man);
      if (!word) continue;
      stuck.set(man, word);
      men.set(id, "stuck");
      break;
    }
  });
  const out = picked ? [] : d.excludes.filter((id) => v.lineup.includes(id)),
    without = picked ? [] : d.locks.filter((id) => !v.lineup.includes(id));
  for (const id of out) if (!men.has(id)) men.set(id, "out");
  const say = (ids, one, many) =>
    ids.length === 1 ? `${shortOf(M.men, ids[0])} ${one}` : `${people(ids.length)} ${many}`;
  const words = [...new Set(stuck.values())];
  const what = stuck.size
    ? say(
        [...stuck.keys()],
        words[0],
        words.length === 1 ? words[0].replace(/^has/, "have").replace(/^is/, "are") : "can no longer change",
      )
    : out.length
      ? say(out, "is taken out", "are taken out")
      : without.length
        ? say(without, "is not in it", "you locked are not in it")
        : null;
  return what === null ? null : { men, what };
}

const isRefused = (d, ui) => d.why != null && ui.refused?.get(d.name) === d.why;
/** Why a lineup must be rolled again before Confirm can take it, or null: whyAgain's answer, or Confirm refused it. One that cannot change is not asked for. */
export function rollWhy(M, ui, d) {
  const n = nameOf(M, d.name);
  if (!n || heldWhy(n)) return null;
  return whyAgain(M, d, shownOf(d, ui.five)) ?? (isRefused(d, ui) ? { men: new Map(), what: null } : null);
}
/** Whether his padlocks or excludes on a lineup changed since its last roll. */
export const isTouched = (d, ui) => {
  const was = ui.touched?.get(d.name);
  return was != null && was !== menSign(d);
};

/** The lineups to roll before he confirms: rollWhy's, those whose padlocks changed since the roll, and those never rolled. */
export const toRoll = (M, ui) =>
  M.draft.names
    .filter((d) => {
      const n = nameOf(M, d.name);
      if (!n || heldWhy(n)) return false;
      return rollWhy(M, ui, d) || isTouched(d, ui) || (!d.versions.length && !d.heldBest && !d.why);
    })
    .map((d) => d.name);

/** Whether every lineup here is to be rolled, at one press: one he picked is rolled only by itself, since a roll of all passes it by. */
const rollsAll = (M, due) => due.length === M.draft.names.length && !M.draft.names.some((d) => d.picked);

/** The lineups Confirm would replace: they can change, show one that differs from what he has, and need no other roll. */
export const toReplace = (M, ui) =>
  M.draft.names
    .filter((d) => {
      const v = shownOf(d, ui.five),
        n = nameOf(M, d.name);
      return v && n && !heldWhy(n) && !rollWhy(M, ui, d) && v.lineup.some((id, i) => id !== n.lineup?.[i]);
    })
    .map((d) => d.name);

export const confirmLabel = (n) => (n ? `Confirm ${plural(n, "new lineup")}` : "Nothing to confirm");

/** Whether the question before Confirm is open; it closes by itself once there is nothing left to replace. */
const asking = (M, ui) => ui.confirming === true && toReplace(M, ui).length > 0;

export const isRolling = (M, ui) => M.run?.running === true || ui.rolling != null || ui.queue != null;

/** How far a roll is, in words. */
export function runWords(M, ui) {
  const run = M.run?.running ? M.run : { done: 0, ...ui.rolling };
  if (ui.queue) return `${ui.queue.done} of ${ui.queue.of}`;
  return run.name ? `Rolling ${run.name}` : `${run.done} of ${run.of ?? M.draft.names.length}`;
}

/**
 * The one bright thing among the new lineups: "yes" (the question is open), "asked" (a message waits for his answer), "run" (how far a roll is),
 * "roll:<name>" (that card's Roll), "rollThese" (several need it), "rollAll" (none has been rolled), "confirm", or "discard" (nothing new
 * to confirm).
 */
export function rollsBright(M, ui) {
  if (asking(M, ui)) return "yes";
  if (ui.notes?.rolls?.buttons?.length) return "asked";
  if (isRolling(M, ui)) return "run";
  if (settingsStale(M, ui)) return "rollAll";
  const due = toRoll(M, ui);
  if (due.includes(ui.last)) return `roll:${ui.last}`;
  if (due.length === 1) return `roll:${due[0]}`;
  if (due.length) return rollsAll(M, due) ? "rollAll" : "rollThese";
  return toReplace(M, ui).length ? "confirm" : "discard";
}

/** The men out of every lineup here: those he started without, and those he took out since. */
export function outOf(M) {
  const [first, ...rest] = M.draft.names,
    since = first.excludes.filter((id) => rest.every((d) => d.excludes.includes(id)));
  return [...new Set([...M.draft.takeOut, ...since])];
}

/** The men he can still take out: everybody in a lineup shown here whose game has not started, most lineups first. */
export function canTakeOut(M) {
  const n = new Map(),
    out = outOf(M);
  for (const d of M.draft.names)
    for (const id of shownOf(d)?.lineup ?? nameOf(M, d.name)?.lineup ?? [])
      if (id != null) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n]
    .map(([id, count]) => ({ man: M.men[id], n: count }))
    .filter((x) => x.man && !x.man.started && !x.man.missing && !out.includes(x.man.dk_id))
    .sort((a, b) => b.n - a.n || a.man.name.localeCompare(b.man.name, "en"));
}

/** The variance typed, as a percent from 0 to 100; null when it is not one. */
export function varianceOf(text) {
  const t = String(text ?? "").trim();
  if (t === "") return 0;
  return /^\d+(\.\d+)?$/.test(t) && Number(t) <= 100 ? Number(t) : null;
}

const people = (n) => plural(n, "man", "men");
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * His Build settings that a roll of this mode follows: [{ key, text, drop }]. state: settings-panel.js refillState. manName: a man's name from
 * his id. drop(settings, exposure) sets that one setting back to no limit on the objects it is given; a line with no drop only says something.
 */
export function ruleItems(state, mode, manName) {
  const s = state.settings?.[mode] ?? {},
    items = [],
    add = (key, text, drop) => items.push({ key, text, drop });
  if (state.settingsRefuse?.[mode]) return [{ key: "refuse", text: state.settingsRefuse[mode] }];
  const cap = s.teamMax;
  if (s.minUnique > 1)
    add("unique", `Each lineup differs from the others by at least ${people(s.minUnique)}`, (t) => (t.minUnique = 1));
  if (s.teamMin > 1) add("teamMin", `At least ${people(s.teamMin)} from any team it uses`, (t) => (t.teamMin = 0));
  if (s.teamMax < 8)
    add("teamMax", `At most ${people(s.teamMax)} from one team`, (t) => {
      t.teamMax = 8;
      // "Apply all" writes the same number as every team's own max, which this line stands for
      for (const [at, o] of Object.entries(t.teamOverrides ?? {})) {
        if (o.max === cap) delete o.max;
        if (o.min == null && o.max == null) delete t.teamOverrides[at];
      }
    });
  const limits = new Map(); // the same limit on many teams is one line
  for (const [at, o] of Object.entries({ ...s.teamOverrides, ...s.gameOverrides })) {
    const team = s.teamOverrides?.[at] === o,
      same = team && o.max === s.teamMax, // says no more than the general limit does
      min = o.min > 0 ? `at least ${o.min}` : "",
      max = o.max != null && !same ? `at most ${o.max}` : "",
      words = [min, max].filter(Boolean).join(", ");
    if (!words) continue;
    const line = limits.get(words) ?? { at: [], sides: [] };
    line.at.push(at);
    line.sides.push({ at, key: team ? "teamOverrides" : "gameOverrides", min, max });
    limits.set(words, line);
  }
  for (const [words, { at, sides }] of limits)
    add(`limit:${words}:${at.join()}`, `${at.join(", ")}: ${words}${at.length > 1 ? " each" : ""}`, (t) => {
      for (const side of sides) {
        const o = t[side.key]?.[side.at];
        if (!o) continue;
        if (side.min) delete o.min;
        if (side.max) delete o.max;
        if (o.min == null && o.max == null) delete t[side.key][side.at];
      }
    });
  if (s.maxTotalOwn != null)
    add("own", `At most ${s.maxTotalOwn}% owned, all eight added up`, (t) => delete t.maxTotalOwn);
  for (const r of s.lowOwned ?? [])
    add(`own:${ruleWords(r)}`, capital(ruleWords(r)), (t) => (t.lowOwned = t.lowOwned.filter((x) => x !== r)));
  for (const r of s.logic ?? [])
    if (r.on) add(`logic:${JSON.stringify(r)}`, ruleSentence(r, manName), () => (r.on = false));
  for (const [id, lim] of Object.entries(state.exposure?.[mode] ?? {}))
    if (lim.max != null)
      add(`max:${id}`, `${manName(id)} in at most ${lim.max}% of lineups`, (_, exposure) => {
        delete exposure[id].max;
        if (exposure[id].min == null) delete exposure[id];
      });
  const bad = [...new Set(state.settingsBad?.[mode] ?? [])];
  if (bad.length)
    add(
      "bad",
      `${plural(bad.length, "setting")} could not be read and ${bad.length === 1 ? "is" : "are"} not followed`,
    );
  return items;
}

/** The same, the sentences alone. */
export const ruleLines = (state, mode, manName) => ruleItems(state, mode, manName).map((i) => i.text);

// ---------- the header ----------
const manButton = (M, id, extra = "") => {
  const team = M.men[id]?.team;
  return `${team ? logo(team, "sm") : ""}${esc(shortOf(M.men, id))}${extra}`;
};

/** The men to take out, under the box, by what he has typed. */
export function takeOutMenHtml(M, ui) {
  const plain = (s) =>
    String(s ?? "")
      .normalize("NFD")
      .replace(/[^\p{L}\p{N} ]/gu, "")
      .toLowerCase();
  const want = plain(ui.find).trim(),
    men = canTakeOut(M).filter((x) => plain(x.man.name).includes(want));
  return men.length
    ? men
        .map(
          ({ man, n }) =>
            `<button data-a="takeOut" data-v="${esc(man.dk_id)}"><span>${manButton(M, man.dk_id)}</span><b>${plural(n, "lineup")}</b></button>`,
        )
        .join("")
    : `<p class="en-lead">No man by that name in these lineups</p>`;
}

const modesOf = (M) =>
  ["Cash", "GPP"].filter((mode) => M.draft.names.some((d) => kindOf(d.name) === mode.toLowerCase()));

export const nameFor = (M, ui) => (id) => M.men[id]?.name ?? ui.rowOf(id).name ?? GONE_MAN;

/** The settings for this re-optimize changed since the last roll of all, and a roll of all would make something of it. */
export const settingsStale = (M, ui) =>
  ui.reo != null &&
  reoSign(ui.reo) !== (ui.reoSigned ?? reoSign(emptyReo())) &&
  M.draft.names.some((d) => d.versions.length) &&
  M.draft.names.some((d) => {
    const n = nameOf(M, d.name);
    return n && !d.picked && !heldWhy(n);
  });

/** What a roll follows besides the men: the variance box (GPP only) and the settings for this re-optimize. */
export const varianceHtml = (ui, modes) =>
  modes.includes("GPP")
    ? `<label class="en-lead en-var" title="How far each man's projection is moved at random for a new GPP lineup; 0 for the best by projection">Variance <input type="text" inputmode="decimal" data-variance="1" value="${esc(ui.varianceText())}" autocomplete="off"> %</label>`
    : "";

/** How far a roll is, with its Stop. */
export const runHtml = (M, ui, bright) =>
  `<span class="en-run${bright ? " go" : ""}" id="enRun" role="status">${esc(runWords(M, ui))}</span><button class="en-btn ol" data-a="stop">Stop</button>`;

function headHtml(M, ui, bright) {
  const rolling = isRolling(M, ui),
    off = rolling ? " disabled" : "",
    out = outOf(M),
    due = toRoll(M, ui),
    count = toReplace(M, ui).length,
    some = due.length > 1 && !rollsAll(M, due) && !settingsStale(M, ui);
  const go = (what) => (bright === what ? " go" : " ol");
  const chips = out
    .slice(0, CHIPS)
    .map(
      (id) =>
        `<button class="en-btn ol en-man" data-a="putBack" data-v="${esc(id)}" title="Let him in again"${off}>${manButton(M, id)} <span aria-hidden="true">×</span></button>`,
    )
    .join("");
  const more = out.length - CHIPS;
  const again = rolling
    ? runHtml(M, ui, bright === "run")
    : some
      ? `<button class="en-btn${go("rollThese")}" data-a="rollThese">Roll ${due.length} again</button>`
      : `<button class="en-btn${go("rollAll")}" data-a="rollAll">${M.draft.names.some((d) => d.versions.length) ? "Roll all again" : "Roll all"}</button>`;
  const line =
    out.length > 1
      ? `<div class="en-outs en-taken"><span class="en-lead">Taken out</span>${chips}${more > 0 ? `<span class="en-lead">and ${more} more</span>` : ""}</div>`
      : ""; // one stands in the strip; more have a line of their own, so the strip never runs past the screen
  return `<div class="en-strip en-rolls"><button class="en-btn" data-a="view" data-v="list">‹ Back</button><h2>Re-optimize ${plural(M.draft.names.length, "lineup")}</h2><span class="en-lead">Take out</span>${out.length === 1 ? chips : ""}<div class="en-find en-add"><input type="text" data-find="1" placeholder="${out.length ? "Another man" : "A man"}" aria-label="Take a man out of these lineups" autocomplete="off" spellcheck="false" value="${esc(ui.find)}"${off}><div class="en-men" id="enMen" data-keep="men"${ui.finding ? "" : " hidden"}>${ui.finding ? takeOutMenHtml(M, ui) : ""}</div></div>${varianceHtml(ui, modesOf(M))}${settingsButton(M, ui, modesOf(M))}${again}<button class="en-btn${bright === "discard" ? " go" : ""}" data-a="discard">Discard</button><span class="en-gap"></span>${ui.lockHtml()}<button class="en-btn en-dl${go("confirm")}" data-a="ask"${count && !rolling ? "" : " disabled"}>${confirmLabel(count)}</button></div>${line}`;
}

// ---------- the cards ----------
/** Who went out on one line of a card: as many names as fit, then how many more. */
export function outLine(names) {
  const shown = [],
    words = () => {
      const rest = names.length - shown.length;
      return `Taken out: ${shown.join(", ")}${rest ? ` and ${rest} more` : ""}`;
    };
  for (const n of names) {
    shown.push(n);
    if (shown.length > 1 && words().length > LINE) {
      shown.pop();
      break;
    }
  }
  return words();
}
export const goneFrom = (was, now) => (was ?? []).filter((id) => id != null && !has(now, id));
export const cameTo = (was, now) => new Set((now ?? []).filter((id) => id != null && !has(was, id)));

export function brokenHtml(v) {
  const broke = v?.broke ?? [],
    isMax = (t) => / your max (is|of) /.test(t), // says by itself what is wrong (lateswap/reopt.js rulesOf)
    rules = broke.filter((t) => !isMax(t));
  const lines = [
    ...(rules.length ? [`Breaks ${rules.join("; ")}`] : []),
    ...broke.filter(isMax),
    ...(v?.uniqueWhy ? [v.uniqueWhy] : []),
  ];
  return lines.map((t) => `<p class="en-broke">${esc(t)}</p>`).join("");
}

/** That the version shown needs another roll, and why. */
export const againHtml = (again) => (again?.what ? `<p class="en-broke">Roll again: ${esc(again.what)}.</p>` : "");

/** A sentence of the server's with these men's names as the cards write them, so it fits on one. */
export function shortWords(text, men, ids) {
  let t = text;
  for (const id of ids) if (men[id]?.name) t = t.replaceAll(men[id].name, shortName(men[id].name));
  return t;
}

/** The names of the men who went out, for a hint. */
export const goneNames = (M, ids) => ids.map((id) => M.men[id]?.name ?? "").join(", ");

function pagerHtml(d, ui, off) {
  if (!d.versions.length) return "";
  const at = showingOf(d, ui.five),
    of = d.versions.length,
    to = (i, sign, words, stop) =>
      `<button class="en-page" data-a="version" data-v="${esc(d.name)}" data-n="${i}" aria-label="${words}" title="${words}"${stop || off ? " disabled" : ""}>${sign}</button>`;
  return `<span class="en-ver">${to(at === 0 ? "now" : (at ?? 0) - 1, "‹", at === 0 ? "The lineup you have now" : "The version before", at == null)}<b title="${at == null ? "The lineup you have now" : `Version ${at + 1} of ${of}`}">${at == null ? "Yours" : `${at + 1}/${of}`}</b>${to(at == null ? 0 : at + 1, "›", "The next version", at === of - 1)}</span>`;
}

function rollCard(M, ui, d, bright, open) {
  const n = nameOf(M, d.name) ?? { name: d.name, lineup: null, fixed: [] },
    v = shownOf(d, ui.five),
    lineup = v?.lineup ?? n.lineup,
    held = heldWhy(n),
    rolling = isRolling(M, ui),
    mine = rolling && (M.run?.name ?? ui.rolling?.name) === d.name,
    gone = goneFrom(n.lineup, lineup),
    { count } = playsOf(M, d.name, open),
    five = ui.five?.name === d.name,
    name = esc(d.name);
  const inIt = d.picked && v ? d.excludes.filter((id) => v.lineup.includes(id)) : [];
  const again = rollWhy(M, ui, d),
    old = again?.what && (isRefused(d, ui) || /\b(has|may have) started\b/.test(d.why)); // Confirm's reason, here or before a reload, is the one the card gives in short
  const said = d.why && !old && !(five && !ui.five.landed) ? (v ? d.why : `No new lineup: ${d.why}`) : null,
    why = shortWords(held ?? said ?? "", M.men, [...(n.lineup ?? []), ...(lineup ?? []), ...(n.dk ?? [])]);
  const ctl = (id, m) => {
    const on = d.locks.includes(id);
    if (!m || m.missing) return "";
    return `<button class="en-pad${on ? " on" : ""}" data-a="padlock" data-v="${name}" data-n="${esc(id)}" aria-pressed="${on}" aria-label="${on ? "Let" : "Keep"} ${esc(m.name)} ${on ? "go" : "in"}" title="${on ? "Kept in the next roll. Click to let him go." : "Keep him in the next roll"}"${rolling || held ? " disabled" : ""}>${ICON.lock}</button>`;
  };
  const off = rolling || held ? " disabled" : "";
  const buttons = `<div class="en-acts"><button class="en-btn${bright === `roll:${d.name}` ? " go" : " ol"}" data-a="roll" data-v="${name}"${off}>${mine ? "Rolling…" : "Roll"}</button><button class="en-btn" data-a="five" data-v="${name}"${five ? (rolling ? " disabled" : "") : off}>${five ? "Close" : "See 5"}</button><button class="en-btn" data-a="open" data-v="${name}" title="Lock and leave out men, then choose from new lineups"${held ? " disabled" : ""}>Open</button><button class="en-btn${d.picked ? " picked" : ""}" data-a="pickThis" data-v="${name}" aria-pressed="${d.picked}" title="${d.picked ? "Picked, so no roll changes it. Click to take the pick off." : "Pick this one, so no roll changes it"}"${rolling ? " disabled" : ""}>${d.picked ? "✓ Picked" : "Pick"}</button></div>`;
  return cardHtml(
    {
      title: d.name,
      kind: kindOf(d.name),
      lineup,
      men: M.men,
      proj: v ? v.proj : n.proj,
      salary: v ? v.salary : n.salary,
      fixed: n.fixed,
      came: cameTo(n.lineup, lineup),
      again: again?.men,
      ctl,
      right: `${pagerHtml(d, ui, rolling)}${plural(count, "entry", "entries")}`,
      sub: `${againHtml(again)}${brokenHtml(v)}${inIt.length ? `<p class="en-broke">You picked this one, so ${esc(inIt.map((id) => shortOf(M.men, id)).join(", "))} ${inIt.length === 1 ? "stays" : "stay"} in it.</p>` : ""}${why ? `<p class="en-broke">${esc(why)}</p>` : ""}${notesAt(M, ui, `card:${d.name}`).map(noteHtml).join("")}`,
      foot: v
        ? `<span title="${esc(goneNames(M, gone))}">${gone.length ? `${gone.length} out` : "No man changed"}</span>`
        : "",
      after: buttons,
      cls: `roll${five ? " open" : ""}${d.picked ? " kept" : ""}${mine || (rolling && !ui.queue && (M.run?.name ?? ui.rolling?.name) == null && !d.picked) ? " wait" : ""}`,
    },
    ui,
  );
}

/** One version of a lineup as a choice, under the number it was first given. go: its Pick is the one bright thing. */
export function choiceCard(M, ui, d, at, go = false) {
  const n = nameOf(M, d.name),
    v = d.versions[at],
    on = d.picked && showingOf(d, ui.five) === at,
    gone = goneFrom(n?.lineup, v.lineup),
    again = whyAgain(M, d, v, on);
  return cardHtml(
    {
      title: `Choice ${at + 1}`,
      kind: kindOf(d.name),
      lineup: v.lineup,
      men: M.men,
      proj: v.proj,
      salary: v.salary,
      fixed: n?.fixed,
      came: cameTo(n?.lineup, v.lineup),
      again: again?.men,
      sub: `${again ? `<p class="en-broke">${esc(capital(again.what))}.</p>` : ""}${brokenHtml(v)}`,
      foot: `<span title="${esc(goneNames(M, gone))}">${gone.length} out</span>`,
      after: `<div class="en-acts"><button class="en-btn${on ? " picked" : go ? " go" : " ol"}" data-a="choice" data-v="${esc(d.name)}" data-n="${at}" aria-pressed="${on}"${isRolling(M, ui) ? " disabled" : ""}>${on ? "✓ Picked" : "Pick"}</button></div>`,
      cls: `choice${on ? " kept" : ""}`,
    },
    ui,
  );
}

/** Five to choose from, right after their card; the newest first once he asks for more. */
function fiveHtml(M, ui, d) {
  const rolling = isRolling(M, ui),
    list = d.versions.map((v, at) => ({ v, at })).slice(ui.five.since);
  list.sort((a, b) => b.v.roll - a.v.roll || a.at - b.at);
  const words = list.length
    ? `pick your favorite of ${list.length}`
    : rolling
      ? "finding 5"
      : `no other lineup found${d.why ? `: ${d.why}` : ""}`;
  return `<section class="en-five ${kindOf(d.name)}" data-part="five"><header><b>${esc(d.name)}</b><span class="en-lead">${esc(words)}</span><button class="en-btn ol" data-a="fiveMore" data-v="${esc(d.name)}"${rolling ? " disabled" : ""}>5 more</button><button class="en-btn" data-a="five" data-v="${esc(d.name)}"${rolling ? " disabled" : ""}>Close</button></header><div class="en-choices">${list.map(({ at }) => choiceCard(M, ui, d, at)).join("")}</div></section>`;
}

// ---------- the question ----------
const spoken = (names) =>
  names.length === 1
    ? names[0]
    : names.length === 2
      ? names.join(" and ")
      : `${names[0]} and ${names.length - 1} others`;

function questionHtml(M, ui) {
  const names = toReplace(M, ui),
    open = cashInGpp(M, ui.kept),
    entries = names.reduce((s, n) => s + playsOf(M, n, open).count, 0),
    rest = M.names.length - names.length,
    stay = M.draft.names.filter((d) => rollWhy(M, ui, d)).map((d) => d.name);
  const one = names.length === 1;
  return `<div class="en-veil"><div class="en-question" role="dialog" aria-modal="true" aria-labelledby="enQ"><h2 id="enQ">Replace the ${one ? "lineup" : `${names.length} lineups`} you have now?</h2><p>${esc(spoken(names))}, <b>${plural(entries, "entry", "entries")}</b>.</p>${rest ? `<p class="en-dim">The other ${rest === 1 ? "lineup stays as it is" : `${rest} lineups stay as they are`}.</p>` : ""}${stay.length ? `<p class="en-broke">${esc(spoken(stay))} ${stay.length === 1 ? "needs" : "need"} another roll and ${stay.length === 1 ? "is" : "are"} not replaced.</p>` : ""}<div class="en-acts"><button class="en-btn en-dl go" data-a="confirmYes">Yes, replace and download</button><button class="en-btn en-dl" data-a="unask">Keep looking</button></div></div></div>`;
}

/**
 * A note of the optimizer's in this page's words, or "" when it says nothing he needs: how variance works is in its box's hint, and a rule reads
 * as under My rules. rules: his rules for that mode; manName: a man's name from his id.
 */
export function rollNote(text, rules, manName) {
  const said = (label) => {
    const rule = rules.find((r) => (r.name || r.id) === label);
    return rule ? `"${ruleSentence(rule, manName)}"` : `Rule "${label}"`;
  };
  const why = (t) => t.replace(/ is excluded\b/g, " is left out");
  return text
    .replace(
      /Variance ±[\d.]+%: each lineup was searched on varied projections; the numbers shown are the real ones\./,
      "",
    )
    .trim()
    .replace(/Rule "([^"]*)" stays on without (.+?) for this build: (.+?)\.(?= Rule "|$)/g, (_, label, men, t) =>
      why(t).startsWith(`${men} is `)
        ? `${said(label)} is followed without ${men}, who ${why(t).slice(men.length + 1)}.`
        : `${said(label)} is followed without ${men}: ${why(t)}.`,
    )
    .replace(
      /Rule "([^"]*)" is off for this build: (.+?)\.(?= Rule "|$)/g,
      (_, label, t) => `${said(label)} is not followed: ${why(t)}.`,
    )
    .replace(
      /Rule "([^"]*)" is set aside for this build, since your held men win over it: (.+?)\.(?= Rule "|$)/g,
      (_, label, t) => `${said(label)} is not followed, since the men you locked come first: ${why(t)}.`,
    );
}

/** What the last rolls had to say of the lineups, at the foot of the page: each sentence once, with the lineups it is about. */
export function footHtml(M, ui, about = M.draft.names) {
  const by = new Map(),
    settings = about.some((d) => d.notes.some((t) => t.includes('Rule "'))) ? ui.rulesOf().settings : {};
  for (const d of about) {
    const rules = settings?.[kindOf(d.name) === "cash" ? "Cash" : "GPP"]?.logic ?? [];
    for (const t of d.notes.map((x) => rollNote(x, rules, nameFor(M, ui))).filter(Boolean))
      by.set(t, [...(by.get(t) ?? []), d.name]);
  }
  return by.size
    ? `<div class="en-foot">${[...by].map(([t, names]) => `<div>${names.length === about.length ? "" : `${esc(names.length > 4 ? plural(names.length, "lineup") : names.join(", "))}: `}${esc(t)}</div>`).join("")}</div>`
    : "";
}

// ---------- the views ----------
/** What is said of the rolls as a whole: a message of the server's, the answer to a press, and why a roll ended early. */
export function toldHtml(M, ui) {
  const { note, notes } = M.draft;
  const told = [
    ...(M.run?.error ? [{ kind: "err", lines: [M.run.error] }] : []),
    ...(note || notes.length ? [{ kind: "warn", lines: [note, ...notes].filter(Boolean) }] : []),
  ]
    .map((n) => ({ ...n, key: `still:${M.draft.rolls}:${n.lines.join("|")}` }))
    .filter((n) => !ui.closed.has(n.key));
  const said = [
    ...notesAt(M, ui, "top").filter((n) => n.key.startsWith("said:")),
    ...notesAt(M, ui, "started"), // what could not be set as the lineups were opened: a roll's own answer does not take it away
    ...notesAt(M, ui, "rolls"),
    ...told,
  ];
  return said.map(noteHtml).join("");
}

export function rollsView(M, ui, bright) {
  const open = cashInGpp(M, ui.kept);
  return `${headHtml(M, ui, bright)}${toldHtml(M, ui)}<div class="en-cards en-rollcards" data-parts="rolls">${M.draft.names
    .map((d) => `${rollCard(M, ui, d, bright, open)}${ui.five?.name === d.name ? fiveHtml(M, ui, d) : ""}`)
    .join("")}</div>${footHtml(M, ui)}${asking(M, ui) ? questionHtml(M, ui) : ""}`;
}

/** The men who went out, those he took out himself first. */
export const takenFirst = (gone, taken = []) => [
  ...gone.filter((id) => taken.includes(id)),
  ...gone.filter((id) => !taken.includes(id)),
];

/** After Confirm: each lineup that was replaced, with who came in and who went out. */
export function changedView(M, ui) {
  const open = cashInGpp(M, ui.kept),
    names = M.names.filter((n) => ui.done.names.includes(n.name));
  const card = (n) => {
    const was = ui.done.was.get(n.name),
      gone = takenFirst(goneFrom(was, n.lineup), ui.done.taken.get(n.name)),
      men = { ...M.men, ...ui.done.men };
    return cardHtml(
      {
        title: n.name,
        kind: kindOf(n.name),
        lineup: n.lineup,
        men: M.men,
        proj: n.proj,
        salary: n.salary,
        fixed: n.fixed,
        came: cameTo(was, n.lineup),
        right: plural(playsOf(M, n.name, open).count, "entry", "entries"),
        sub: `<div class="en-plays" title="${esc(gone.map((id) => men[id]?.name ?? GONE_MAN).join("\n"))}">${gone.length ? esc(outLine(gone.map((id) => shortOf(men, id)))) : "The same men in other slots"}</div>`,
        cls: "roll",
      },
      ui,
    );
  };
  return `${notesAt(M, ui, "changed").map(noteHtml).join("")}<h2 class="en-title">${plural(names.length, "lineup")} replaced</h2><div class="en-cards" data-parts="changed">${names.map(card).join("")}</div>${ui.done.foot?.length ? `<div class="en-foot">${ui.done.foot.map((t) => `<div>${esc(t)}</div>`).join("")}</div>` : ""}`;
}
