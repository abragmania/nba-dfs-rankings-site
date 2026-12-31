// Named lineups (Entries page): a DraftKings file that already holds lineups opens with Cash, GPP #1, GPP #2 and on; whether a lineup may
// go in a name; two names' lineups swapped; one name split when its entries hold different started men. Pure: no DOM, no fs, no clock.
// A name is a spot of maps.js, so it stays with its Entry IDs through swaps and through a fresh file (reuploadEntries).
import { SLOTS } from "../../slots.js?v=42070e6728dc";
import { assignLineup } from "./actions.js?v=42070e6728dc";
import {
  contextFor,
  entryBlocks,
  frozenProblems,
  frozenWhy,
  holdsMen,
  lineupProblems,
  nameOf,
  slotsDiffering,
  spotDisagreements,
} from "./entry-state.js?v=42070e6728dc";
import {
  cleanName,
  lineupGroups,
  lineupOf,
  modeFromName,
  moveEntries,
  sameLineup,
  settleAtUpload,
  spotEntries,
  spotNames,
  unusableIn,
} from "./maps.js?v=42070e6728dc";
import { isCashContest } from "./shell.js?v=42070e6728dc";

const isFull = (lineup) =>
  Array.isArray(lineup) && lineup.length === SLOTS.length && lineup.every((id) => typeof id === "string" && id);
const menKey = (lineup) => [...lineup].sort().join("|");

/** An entry fee in dollars ("$5", "$1,500"), or null when it cannot be read. */
function feeOf(entry) {
  const m = /^\$?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)$/.exec(entry.entryFee.trim());
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

/** The groups with their entry fees added up, most money first, then file order. */
function byMoney(groups, entries) {
  const at = new Map(entries.map((e, i) => [e.entryId, i])),
    fee = new Map(entries.map((e) => [e.entryId, feeOf(e) ?? 0]));
  return groups
    .map((g) => ({ ...g, fees: g.entryIds.reduce((t, id) => t + fee.get(id), 0), first: at.get(g.entryIds[0]) }))
    .sort((a, b) => b.fees - a.fees || a.first - b.first);
}

/**
 * Names for the entries that have none: nameLineups(state, { places }). places is the app's saved places by name, as spots.json keeps them
 * ({ name: { slots: [8 dk_ids] | null } }). Entries holding the same eight men in the same slots are one lineup. A lineup a name of this
 * state already holds joins it; one saved in the app takes its place's name; else a lineup in a double up is Cash (then Cash #2) and the
 * others are the lowest free GPP numbers, most entry fees first, then file order.
 * { state, named: [{ name, entryIds, fees, from: "held" | "saved" | "new" }], noLineup: [entryId], unread: [{ entryId, reason }],
 * unreadFees: [{ entryId, fee }], clashes: [{ name, reason }], error }. noLineup, unread and entries already named get no name here;
 * unreadFees counted as $0; clashes are names given here that a saved place holds with a different lineup.
 */
export function nameLineups(state, args) {
  const { places = {} } = args ?? {};
  const open = state.entries.filter((e) => state.entrySpots[e.entryId] == null);
  const noLineup = open.filter((e) => !holdsMen(e) && !e.readFlags.length).map((e) => e.entryId);
  const unread = open
    .filter((e) => e.readFlags.length || (holdsMen(e) && !isFull(e.uploaded)))
    .map((e) => ({
      entryId: e.entryId,
      reason: e.readFlags[0] ?? `Only ${e.uploaded.filter((id) => id != null).length} of its 8 slots are filled.`,
    }));
  const entries = open.filter((e) => !e.readFlags.length && isFull(e.uploaded));
  const cashIds = new Set(entries.filter((e) => isCashContest(e.contestName)).map((e) => e.entryId));
  const saved = Object.entries(places).filter(([name, p]) => cleanName(name) === name && isFull(p?.slots));
  const taken = new Set(spotNames(state)),
    named = [];
  const give = (g, name, from) => {
    taken.add(name);
    named.push({ name, entryIds: g.entryIds, fees: g.fees, from, lineup: g.lineup });
  };
  const nextFree = (nameAt) => {
    let n = 1;
    while (taken.has(nameAt(n))) n++;
    return nameAt(n);
  };
  const savedName = (g, same, cash) => {
    const fits = saved.filter(([name, p]) => !taken.has(name) && same(p.slots, g.lineup)).map(([name]) => name);
    return fits.find((name) => (modeFromName(name) === "Cash") === cash) ?? fits[0];
  };
  const sameMen = (a, b) => menKey(a) === menKey(b);

  let left = byMoney(lineupGroups(entries), entries).filter((g) => {
    const name = Object.keys(state.spots).find((s) => sameLineup(lineupOf(state, s), g.lineup));
    if (name !== undefined) give(g, name, "held");
    return name === undefined;
  });
  // The double ups choose first, so a lineup of another contest saved as Cash cannot take that name from them.
  for (const cash of [true, false]) {
    let mine = left.filter((g) => g.entryIds.some((id) => cashIds.has(id)) === cash);
    left = left.filter((g) => !mine.includes(g));
    for (const same of [sameLineup, sameMen])
      mine = mine.filter((g) => {
        const name = savedName(g, same, cash);
        if (name !== undefined) give(g, name, "saved");
        return name === undefined;
      });
    for (const g of mine)
      give(g, nextFree(cash ? (n) => (n === 1 ? "Cash" : `Cash #${n}`) : (n) => `GPP #${n}`), "new");
  }

  let next = state;
  for (const g of named) {
    const moved = moveEntries(next, { entryIds: g.entryIds, spot: g.name, derive: true });
    if (moved.error) return { state, named: [], noLineup, unread, unreadFees: [], clashes: [], error: moved.error };
    next = moved.state;
  }
  const clashes = named
    .filter((g) => saved.some(([name, p]) => name === g.name && !sameMen(p.slots, g.lineup)))
    .map((g) => ({
      name: g.name,
      reason: `${g.name} in the app is saved with a different lineup than ${g.name} in this file.`,
    }));
  return {
    state: next,
    named: named.map(({ name, entryIds, fees, from }) => ({ name, entryIds, fees, from })),
    noLineup,
    unread,
    unreadFees: entries.filter((e) => feeOf(e) == null).map((e) => ({ entryId: e.entryId, fee: e.entryFee })),
    clashes,
    error: null,
  };
}

/** A started or untimed man's plain words: "X has started". */
function frozenWords(id, ctx, entry) {
  const name = nameOf(id, ctx, [entry]);
  if (ctx.started.has(id)) return `${name} has started`;
  if (ctx.untimed.has(id)) return `${name}'s tip time cannot be read, so he may have started`;
  return `${name} is locked in the DraftKings file`;
}

/** The first of this entry's frozenProblems in plain words, naming the player. */
function frozenSentence(entry, lineup, ctx, confirmed) {
  const [problem] = frozenProblems(entry, lineup, ctx, confirmed);
  if (!problem) return null;
  for (const i of slotsDiffering(entry.uploaded, lineup)) {
    const was = entry.uploaded[i],
      now = lineup[i];
    if (was != null && frozenWhy(was, ctx, entry))
      return `${frozenWords(was, ctx, entry)} and must stay at ${SLOTS[i]}.`;
    if (now != null && frozenWhy(now, ctx, entry)) return `${frozenWords(now, ctx, entry)}, so he cannot be added.`;
  }
  return problem;
}

/** Why the lineup may not go in the name, one sentence, or null: the tests assignLineup makes, in its order. */
function whyNot(state, name, lineup, ctx, confirmed) {
  const entries = spotEntries(state, name);
  const [block] = entries.flatMap((e) => entryBlocks(e, ctx));
  if (block) return block;
  const [split] = spotDisagreements(state, name, ctx);
  if (split)
    return `${split.name} has a locked slot in some of ${name}'s entries and not in others, so split it first.`;
  for (const e of entries.filter(holdsMen)) {
    const why = frozenSentence(e, lineup, ctx, confirmed);
    if (why) return why;
  }
  return lineupProblems(lineup, ctx)[0] ?? null;
}

/** The men a lineup holds who left the board and have not started: they go in only on his yes. */
const askMen = (lineup, ctx) => lineup.filter((id) => ctx.departedById.has(id) && !frozenWhy(id, ctx));

function check(state, name, lineup, ctx, confirmOut) {
  const row = Object.hasOwn(state.spots, name) ? state.spots[name] : null;
  const confirmed = row?.confirmedOut ?? [],
    asks = askMen(lineup, ctx).filter((id) => !confirmed.includes(id));
  const why = whyNot(state, name, lineup, ctx, [...confirmed, ...asks]);
  if (why) return { ok: false, why, ask: false };
  if (asks.length && !confirmOut)
    return { ok: false, why: `${nameOf(asks[0], ctx)} is no longer on the newest pull.`, ask: true };
  return { ok: true, why: null, ask: false };
}

/**
 * May this lineup go in this name now: canGoIn(state, { name, lineup (8 dk_ids in slot order), confirmOut?, slate, nowMs }) -> { ok, why,
 * ask }. why is one sentence, null when it may. ask is true when his yes is all it needs: a man who left the board and has not started
 * (the same call with confirmOut: true, as assignLineup). A name with no entries yet is checked for a legal lineup only.
 */
export function canGoIn(state, args) {
  const { name: raw, lineup, confirmOut = false, slate, nowMs } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return { ok: false, why: error, ask: false };
  const name = cleanName(raw);
  if (name == null) return { ok: false, why: `${JSON.stringify(raw ?? null)} is not a usable name.`, ask: false };
  if (!isFull(lineup)) return { ok: false, why: "This lineup does not have 8 players.", ask: false };
  return check(state, name, lineup, ctx, confirmOut);
}

/**
 * The lineups of two names trade places: swapLineups(state, { a, b, confirmOut?, slate, nowMs }) -> { state, ok, why, ask }. Both must be
 * allowed or neither moves; why and ask as canGoIn, why naming which lineup cannot go where. No entry changes its name.
 */
export function swapLineups(state, args) {
  const { a, b, confirmOut = false, slate, nowMs } = args ?? {};
  const no = (why, ask = false) => ({ state, ok: false, why, ask });
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return no(error);
  const missing = [a, b].find((n) => !spotNames(state).includes(n));
  if (missing !== undefined || a == null || b == null) return no(`No such name: ${JSON.stringify(missing ?? null)}.`);
  if (a === b) return no("Pick two different names.");
  const empty = [a, b].find((n) => !isFull(lineupOf(state, n)));
  if (empty !== undefined) return no(`${empty} has no full lineup to swap.`);
  const moves = [
    { from: a, to: b },
    { from: b, to: a },
  ].map((m) => ({ ...m, lineup: lineupOf(state, m.from), proven: state.spots[m.from].proven }));
  let ask = null;
  for (const m of moves) {
    const r = check(state, m.to, m.lineup, ctx, confirmOut);
    if (!r.ok && !r.ask) return no(`${m.from}'s lineup cannot go in ${m.to}: ${r.why}`);
    if (r.ask) ask ??= r.why;
  }
  if (ask) return no(ask, true);
  let next = state;
  for (const { to, lineup, proven } of moves) {
    const r = assignLineup(next, { spot: to, lineup, proven, confirmOut: true, slate, nowMs });
    const failed = r.error ?? (r.outcomes[0].status === "flagged" ? r.outcomes[0].reason : null);
    if (failed) return no(failed);
    next = r.state;
  }
  return { state: next, ok: true, why: null, ask: false };
}

/** The next free letter name of the same number: "GPP #1" -> "GPP #1b", then c, and after z, aa. Another name takes a space first. */
function letterName(name, taken) {
  const m = /^(.*#\d+)[a-z]*$/.exec(name),
    base = m ? m[1] : `${name} `;
  for (let n = 2; ; n++) {
    let letters = "";
    for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) letters = String.fromCharCode(97 + ((k - 1) % 26)) + letters;
    const next =
      base.length + letters.length <= 40 ? base + letters : `${name.slice(0, 39 - letters.length)} ${letters}`;
    if (!taken.has(next)) return next;
  }
}

/** Members in groups by a key, in file order: [[entry]]. */
function groupBy(entries, key) {
  const out = new Map();
  for (const e of entries) out.set(key(e), [...(out.get(key(e)) ?? []), e]);
  return [...out.values()];
}

/**
 * Every name whose entries hold different started men becomes a name for each: splitNames(state, { slate, nowMs }) -> { state, splits:
 * [{ from, to, entryIds, reason }], error }. The entries that can still take the name's lineup keep the name and that lineup; when none
 * can, those with the most entry fees keep it. The others get GPP #1b, GPP #1c and on, holding what DraftKings has for them, so splitting
 * writes nothing new to a file; entries of one started man that hold different lineups there get a name each. The mode and the men
 * taken out go along. Entries with no lineup stay in the name.
 */
export function splitNames(state, args) {
  const { slate, nowMs } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return { state, splits: [], error };
  let next = state;
  const splits = [];
  for (const name of spotNames(state)) {
    const apart = spotDisagreements(state, name, ctx);
    if (!apart.length) continue;
    const members = spotEntries(state, name).filter(holdsMen),
      lineup = lineupOf(state, name),
      confirmed = Object.hasOwn(state.spots, name) ? state.spots[name].confirmedOut : [];
    const byStarted = groupBy(members, (e) => apart.map((d) => (d.holding.includes(e.entryId) ? 1 : 0)).join(""));
    const money = (g) => g.reduce((t, e) => t + (feeOf(e) ?? 0), 0);
    const richest = (groups) => groups.reduce((best, g) => (money(g) > money(best) ? g : best));
    const byRow = (groups) => groups.flatMap((g) => groupBy(g, (e) => e.uploaded.join("|")));
    const empty = lineup.every((id) => id == null);
    const stays = empty
      ? richest(byRow(byStarted))
      : (byStarted.find((g) => g.every((e) => !frozenProblems(e, lineup, ctx, confirmed).length)) ??
        richest(byStarted));
    const leaving = byRow(byStarted.map((g) => g.filter((e) => !stays.includes(e)))).filter((g) => g.length);
    for (const group of leaving) {
      const to = letterName(name, new Set(spotNames(next))),
        entryIds = group.map((e) => e.entryId);
      const moved = moveEntries(next, { entryIds, spot: to, derive: true });
      if (moved.error) return { state, splits: [], error: moved.error };
      next = moved.state;
      const mode = Object.hasOwn(state.spots, name) ? state.spots[name].mode : modeFromName(name);
      next = { ...next, spots: { ...next.spots, [to]: { ...next.spots[to], mode } } };
      const out = unusableIn(state, name);
      if (out.length) next = { ...next, unusable: { ...next.unusable, [to]: [...out] } };
      const men = [...new Set(apart.map((d) => d.name))].join(", ");
      splits.push({
        from: name,
        to,
        entryIds,
        reason: `Not every entry of ${name} holds the same started men: ${men}.`,
      });
    }
    if (!Object.hasOwn(next.spots, name)) continue;
    const { spots } = settleAtUpload(next, [name]);
    // a name that had no lineup, because its entries disagreed, now holds what the entries left in it hold
    if (empty && spots[name].atUpload) spots[name] = { ...spots[name], lineup: [...spots[name].atUpload] };
    next = { ...next, spots };
  }
  return { state: next, splits, error: null };
}
