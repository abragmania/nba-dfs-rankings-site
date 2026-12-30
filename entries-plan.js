// What the Entries page works out for itself from the server's answer (entries-model.js): the contests by price, which name each entry of a
// contest would get, what the Download button says and what is left to do. Pure: no page, no clock, nothing saved.
import { gppNumber } from "./assign-order.js?v=7a84b685dd42";
import { isCashSpot } from "./spot-name.js?v=7a84b685dd42";

export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** Money with cents only when there are any: "$18", "$84.10", "$0.50". */
export const cash = (n) =>
  Number.isFinite(n) ? `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}` : "—";

/** The contests in price groups, dearest first, Cash on its own at the top; a contest whose fee could not be read is last. */
export function priceGroups(contests) {
  const top = contests.filter((c) => !c.cash && c.fee >= 1 && c.fee < 5).reduce((m, c) => Math.max(m, c.fee), 0);
  const groups = [
    { key: "cash", title: "Cash", has: (c) => c.cash },
    { key: "high", title: "GPP $5 and up", has: (c) => c.fee >= 5 },
    { key: "mid", title: top > 4 ? "GPP $1 to $4.99" : "GPP $1 to $4", has: (c) => c.fee >= 1 },
    { key: "low", title: "GPP under $1", has: (c) => c.fee != null },
    { key: "none", title: "Entry fee not read", has: () => true },
  ].map((g) => ({ ...g, contests: [] }));
  for (const c of contests) groups.find((g) => g.has(c)).contests.push(c);
  return groups
    .filter((g) => g.contests.length)
    .map(({ key, title, contests: list }) => ({ key, title, contests: list.sort((a, b) => b.fee - a.fee) }));
}

/** Each contest's name without the "NBA" and the bracket DraftKings adds, by its full name; whole where two would read the same. */
export function shortNames(contests) {
  const cut = (n) =>
    n
      .replace(/^NBA\s+/i, "")
      .replace(/\s*\[[^\]]*\]\s*$/, "")
      .trim() || n;
  const full = [...new Set(contests.map((c) => c.name))],
    short = full.map(cut);
  return new Map(full.map((n, i) => [n, short.filter((s) => s === short[i]).length > 1 ? n : short[i]]));
}

/** One GPP name after another over a contest's entries, from number `first`: the pairs nameEntries takes. */
export const spread = (contest, first = 1) => contest.entries.map((e, i) => [e.entryId, `GPP #${first + i}`]);

/** Every name there is, Cash first and numbers in order, with the next GPP name that is not used yet. */
export function nameList(M) {
  const names = [...new Set(["Cash", ...M.names.map((n) => n.name), ...M.places.map((n) => n.name)])].sort(
    (a, b) => isCashSpot(b) - isCashSpot(a) || a.localeCompare(b, "en", { numeric: true }),
  );
  return { names, next: `GPP #${Math.max(0, ...names.map((n) => gppNumber(n) ?? 0)) + 1}` };
}

export const isEmpty = (lineup) => !lineup || lineup.every((id) => id == null);
const menKey = (lineup) => [...lineup].sort().join("|");

/** The names that hold the same eight men as another one: [[name, ...]]. */
export function sameMen(M) {
  const by = new Map();
  for (const n of M.names) {
    if (isEmpty(n.lineup)) continue;
    const key = menKey(n.lineup);
    by.set(key, [...(by.get(key) ?? []), n]);
  }
  return [...by.values()].filter((list) => list.length > 1);
}

/** The page's counts: entries, those with no name, names with no lineup, and the money (unread fees apart). */
export function countsOf(M) {
  const entries = M.contests.flatMap((c) => c.entries.map((e) => ({ ...e, fee: c.fee })));
  const cents = entries.reduce((sum, e) => sum + Math.round((e.fee ?? 0) * 100), 0);
  return {
    entries: entries.length,
    contests: M.contests.length,
    noName: entries.filter((e) => e.name == null).length,
    noLineup: M.names.filter((n) => isEmpty(n.lineup)).length,
    money: cents / 100,
    unreadFees: entries.filter((e) => e.fee == null).length,
  };
}

/**
 * The GPP entries that are in a Cash name only because DraftKings' file had one lineup in all of them: they still need a GPP name. Once that
 * name has a lineup of his own choosing they are his decision, and so is each entry he put in Cash himself (kept, a Set of entry ids).
 */
export function cashInGpp(M, kept = new Set()) {
  const fromFile = new Set(M.names.filter((n) => isCashSpot(n.name) && n.source.kind === "upload").map((n) => n.name));
  return new Set(
    M.contests
      .filter((c) => !c.cash)
      .flatMap((c) => c.entries.filter((e) => fromFile.has(e.name) && !kept.has(e.entryId)).map((e) => e.entryId)),
  );
}

/** What a name plays: its contests with how many entries each, the entries and their money. Entries that still need a GPP name (open) are not counted. */
export function playsOf(M, name, open = new Set()) {
  const contests = M.contests
    .map((c) => ({
      name: c.name,
      fee: c.fee,
      n: c.entries.filter((e) => e.name === name && !open.has(e.entryId)).length,
    }))
    .filter((c) => c.n);
  return {
    contests,
    count: contests.reduce((s, c) => s + c.n, 0),
    fees: contests.reduce((s, c) => s + c.n * Math.round((c.fee ?? 0) * 100), 0) / 100,
  };
}

/** Every man in his lineups: [{ man, n (how many hold him) }], most lineups first. */
export function menHeld(M) {
  const n = new Map();
  for (const id of M.names.flatMap((x) => x.lineup ?? [])) if (id != null) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n]
    .map(([id, count]) => ({ man: M.men[id] ?? { dk_id: id, name: id, missing: true }, n: count }))
    .sort((a, b) => b.n - a.n || String(a.man.name).localeCompare(String(b.man.name), "en"));
}

/** The names the list shows: all of them, or those whose lineup holds the man. */
export const listed = (M, man = null) => (man == null ? M.names : M.names.filter((n) => n.lineup?.includes(man)));

/** Why a lineup cannot be re-optimized now, or null. */
export const heldWhy = (n) =>
  n.block ?? (n.fixed?.length === 8 ? "Every man in it has started, so nothing can change." : null);

/** Of the names shown, those that can change now, and those of them he selected: nothing unseen or held is ever in either. */
export function selection(M, man, sel) {
  const free = listed(M, man).filter((n) => !heldWhy(n));
  return { free, picked: free.filter((n) => sel.has(n.name)) };
}

export const reoptLabel = (n) => (n ? `Re-optimize ${n.toLocaleString("en-US")}` : "Re-optimize");

/** What Re-optimize sends: the selected names, and the man he filtered by, to be taken out unless his game has started or he left the slate (nobody not on it can be named, or picked). */
export function reoptOp(M, man, sel) {
  const m = man == null ? null : M.men[man];
  return {
    op: "draftStart",
    names: selection(M, man, sel).picked.map((n) => n.name),
    takeOut: !m || m.started || m.missing ? [] : [man],
  };
}

/** Whether nothing was done yet to the lineups being re-optimized, so they can be let go without asking him. */
export const isUntouched = (M) =>
  M.draft.takeOut.length === 0 &&
  M.draft.names.every(
    (d) =>
      !d.versions.length &&
      !d.picked &&
      !d.why &&
      !d.heldBest &&
      !d.excludes.length &&
      d.locks.every((id) => M.names.find((n) => n.name === d.name)?.locks?.includes(id)),
  );

/** Which view opens first: a waiting draft's, else the contests while an entry has no name, else the lineups once a game has started or a file has gone through. */
export function firstView(M, through = false) {
  if (M.draft && !isUntouched(M)) return "rolls";
  if (countsOf(M).noName) return "places";
  return through || M.games.some((g) => g.started) ? "list" : "places";
}

/**
 * The one bright button: "reopt" (lineups are selected), "all" (he filtered by a man and selected none yet), "draft" (lineups being re-optimized
 * wait; not those Confirm left over, each of which has its why), else nextStep's.
 */
export function brightOf(M, { view = "places", man = null, sel = new Set(), sent = true, kept } = {}) {
  if (view === "list") {
    const { free, picked } = selection(M, man, sel);
    if (picked.length) return "reopt";
    if (man != null && free.length) return "all";
  }
  if (M.draft?.names.some((n) => !n.why) && !isUntouched(M)) return "draft";
  return nextStep(M, { sent, kept });
}

/**
 * The one thing to do next: "names" (an entry has no name, or its file put it in Cash), "fill" (a name has no lineup, or several still hold the one lineup his DraftKings
 * file came with), "confirm" (a downloaded file waits for his word), "download", or null when nothing is left. sent: what the last download
 * held is still what the page shows. kept: as cashInGpp's.
 */
export function nextStep(M, { sent = true, kept } = {}) {
  const c = countsOf(M);
  if (c.noName || cashInGpp(M, kept).size) return "names";
  if (c.noLineup) return "fill";
  if (sameMen(M).some((list) => list.every((n) => n.source.kind === "upload"))) return "fill";
  if (M.waiting && sent) return "confirm";
  return M.changed.entryIds.length ? "download" : null;
}

/** What the next file holds, to tell whether it changed since the last download. */
export const fileSign = (M) =>
  JSON.stringify([M.changed.entryIds, M.names.filter((n) => M.changed.names.includes(n.name)).map((n) => n.lineup)]);

/** The Download button's words: what is in the file. */
export const downloadLabel = (M) =>
  M.changed.entryIds.length
    ? `Download ${plural(M.changed.names.length, "lineup")}, ${plural(M.changed.entryIds.length, "entry", "entries")}`
    : "Nothing to download";

/** "1:48:20" to a time, "0:00" once it is past. */
export function countdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)),
    two = (n) => String(n).padStart(2, "0"),
    h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** What he is told about a file just opened: only what is not as it should be, or is new since the last one. [] when all is well. */
export function openedLines(o, { first = true } = {}) {
  const lines = [];
  if (!first && o.added.length) lines.push(`${plural(o.added.length, "new entry", "new entries")} in this file.`);
  if (o.gone.length)
    lines.push(
      `${plural(o.gone.length, "entry is", "entries are")} no longer in the file: ${o.gone.map((g) => `${g.contestName}${g.spot ? ` (${g.spot})` : ""}`).join(", ")}.`,
    );
  for (const reason of new Set(o.unread.map((u) => u.reason)))
    lines.push(
      `${plural(o.unread.filter((u) => u.reason === reason).length, "entry", "entries")} could not be read: ${reason}`,
    );
  if (o.unreadFees.length)
    lines.push(
      `The entry fee of ${plural(o.unreadFees.length, "entry", "entries")} could not be read, so the money leaves it out.`,
    );
  if (o.clashes.length) {
    const names = o.clashes.map((c) => c.name),
      more = names.length > 4 ? names.length - 3 : 0;
    lines.push(
      `${names.length === 1 ? `${names[0]} has` : `${names.length} names have`} a different lineup on your Lineups page than in this file${names.length === 1 ? "" : `: ${names.slice(0, more ? 3 : 4).join(", ")}${more ? ` and ${more} more` : ""}`}. This page uses the file's.`,
    );
  }
  if (o.oddIds.length)
    lines.push(
      `${plural(o.oddIds.length, "row was", "rows were")} skipped: the Entry ID is not a number (${o.oddIds.join(", ")}).`,
    );
  return lines;
}

/** What Fill in order did, one sentence each: what went in, what was refused and why, and the saved lineups left over. */
export function filledLines(f, nameOf) {
  const lines = [];
  if (f.put.length)
    lines.push(
      `${plural(f.put.length, "lineup")} put in${f.put.length > 1 ? `, ${f.put[0].name} to ${f.put.at(-1).name}` : ` ${f.put[0].name}`}.`,
    );
  for (const r of f.refused) lines.push(`${nameOf(r.lineupId)} did not go in ${r.name}: ${r.why}`);
  for (const s of f.skipped) lines.push(`${nameOf(s.lineupId)} was left out: ${s.why}`);
  if (f.noPlace.length) lines.push(`${plural(f.noPlace.length, "saved lineup")} left over: every GPP name has one.`);
  return lines;
}
