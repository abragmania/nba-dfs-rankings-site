// A lineup that holds a man who is now Out, said where Adam builds and swaps (Adam 8:01 PM 12-02: lineups built before 7 PM still showed Karl-Anthony Towns, Out at 7:00 PM):
// the Lineups tab's line "N lineups hold a man who is now Out" with its filter, each card's build time ("built 6:52 PM", Adam 8:02 PM) and, beside the card's Out banner,
// "built before the 7:00 PM news" when the man went Out after the card was made. The Out truth is the board's own (figures.js outFor with the engine: his own call, then our
// feeds), never DraftKings' status fields or TwoGun's call; when he went Out is the change log's (server/slate/change-log.js out_in lines). Pure: markup and lists, tested in node.
import { esc, isoToEastern } from "./board-util.js";
import { outFor } from "./figures.js";

/** The men of a lineup who cannot play tonight (Adam's ruling): Out, or no longer on the board. Questionable does not count. Each
 *  is { name, id, why }. men: slate players, or { dk_id, stale, name?, out? } stubs for a man who left the players (his name kept with
 *  the saved lineup; out when the slate's out list names him). The one copy (lineups-tab.js re-exports it). Pure. */
export function unavailableMen(men) {
  return men
    .filter((p) => p && (p.stale || outFor(p, { engine: true })))
    .map((p) =>
      !p.stale
        ? { name: p.name, id: p.dk_id, why: "Out" }
        : p.name
          ? { name: p.name, id: p.dk_id, team: p.team, why: p.out ? "Out" : "off the board", stale: true }
          : { name: `a man off the board (id ${p.dk_id})`, id: p.dk_id, why: "off the board", unnamed: true },
    );
}
/** One unavailable man in words: "Name is Out", "Name is off the board". */
export const unavailableLabel = (b) =>
  b.unnamed ? b.name : `${b.name} is ${b.why === "Out" ? "Out" : "off the board"}`;

/** The men of one lineup who are Out now (unavailableMen's Out, never "off the board"), each { name, id }. men: the card's men as the board has them now. Pure. */
export const outMenOf = (men) => unavailableMen(men).filter((b) => b.why === "Out" && !b.unnamed);

/** The card's men as the board has them now: a built card holds its men as built, so each is read again from the live rows (a man off them is a stub with his name). Pure. */
export const liveMenOf = (e, live) =>
  e.kind === "build" && live
    ? e.men.map((p) => (p && !p.stale ? (live.get(p.dk_id) ?? { dk_id: p.dk_id, stale: true, name: p.name }) : p))
    : e.men;

/** The keys of the lineups holding a man who is now Out. entries: prepped entries ({ key, kind, men }); live: the board's rows now. Pure. */
export const outKeys = (entries, live) =>
  new Set(entries.filter((e) => outMenOf(liveMenOf(e, live)).length).map((e) => e.key));

/** When each man last went Out, from the change log's rows (any order): Map dk_id -> ms of his newest out_in line to Out. A line with no time or no man is passed over. Pure. */
export function outTimesOf(rows) {
  const at = new Map();
  for (const r of rows ?? []) {
    if (r?.kind !== "out_in" || r.to !== "Out" || r.dk_id == null) continue;
    const ms = Date.parse(r.at ?? "");
    if (Number.isFinite(ms) && !(at.get(String(r.dk_id)) >= ms)) at.set(String(r.dk_id), ms);
  }
  return at;
}

/** A time as the card says it, Eastern without the zone ("6:52 PM"); null when unknown. Pure. */
export const clockText = (ms) =>
  Number.isFinite(ms) ? (isoToEastern(new Date(ms).toISOString()) ?? "").replace(/ ET$/, "") || null : null;

/** The card's own time: "built 6:52 PM" for a built lineup, "saved 6:52 PM" for a saved one (a saved lineup keeps only its save time); null with none. Pure. */
export function madeText(e) {
  const ms = e.kind === "build" ? e.builtAt : Date.parse(e.savedAt ?? "");
  const t = clockText(ms);
  return t ? `${e.kind === "build" ? "built" : "saved"} ${t}` : null;
}

/** The newest time one of these Out men went Out after `madeMs`, or null (none did, or the log has none for them). outAt: outTimesOf. Pure. */
export function newsAfter(outMen, outAt, madeMs) {
  if (!Number.isFinite(madeMs) || !outAt) return null;
  const after = outMen.map((m) => outAt.get(String(m.id))).filter((ms) => Number.isFinite(ms) && ms > madeMs);
  return after.length ? Math.max(...after) : null;
}

/** "built before the 7:00 PM news" (or "saved before"), or "" when the card was made after every Out it holds or the times are not known. Pure. */
export function beforeNewsText(e, outMen, outAt) {
  const made = e.kind === "build" ? e.builtAt : Date.parse(e.savedAt ?? "");
  const t = clockText(newsAfter(outMen, outAt, made));
  return t ? `${e.kind === "build" ? "built" : "saved"} before the ${t} news` : "";
}

/** The Lineups tab's line: how many lineups hold a man who is now Out, with the one-click filter to them (and back); "" with none. n: in the view; on: the filter is on. Pure. */
export function outBarHtml(n, on) {
  if (!n && !on) return "";
  const words = `${n} lineup${n === 1 ? "" : "s"} hold${n === 1 ? "s" : ""} a man who is now Out`;
  const btn = on
    ? `<button class="ol sm" data-op="ltout" title="Show every lineup again">Show all</button>`
    : `<button class="ol sm lt-outgo" data-op="ltout" title="Show only these lineups; each card's Late swap button swaps the Out man">Show them</button>`;
  return `<div class="lt-outbar" role="alert"><b>${n ? esc(words) : "No lineup holds a man who is now Out"}</b>${btn}</div>`;
}
