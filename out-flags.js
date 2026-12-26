// The men of a lineup who have left the board, and the card's build time. A man who is Out is never warned about, counted or held back anywhere (Adam 2:59 PM 12-24: "mark the guy out, it's my issue"):
// he carries the red name and OUT tag on his own row (card-row.js OUT_TAG) and nothing else. Pure: lists and words, tested in node.
import { isoToEastern } from "./board-util.js?v=c79ac4434beb";
import { outFor } from "./figures.js?v=c79ac4434beb";

/** The men of a lineup who are off the board. A man who is Out (his row on the board, or a stub the slate's out list names: out) is not one. Each
 *  is { name, id }. men: slate players, or { dk_id, stale, name?, out? } stubs for a man who left the players (his name kept with
 *  the saved lineup). The one copy (lineups-tab.js re-exports it). Pure. */
export function offBoardMen(men) {
  return men
    .filter((p) => p && p.stale && !(p.name && (p.out || outFor(p, { engine: true }))))
    .map((p) =>
      p.name
        ? { name: p.name, id: p.dk_id }
        : { name: `a man off the board (id ${p.dk_id})`, id: p.dk_id, unnamed: true },
    );
}
/** One man off the board in words: "Name is off the board". */
export const offBoardLabel = (b) => (b.unnamed ? b.name : `${b.name} is off the board`);

/** The card's men as the board has them now: a built card holds its men as built, so each is read again from the live rows (a man off them is a stub with his name). Pure. */
export const liveMenOf = (e, live) =>
  e.kind === "build" && live
    ? e.men.map((p) => (p && !p.stale ? (live.get(p.dk_id) ?? { dk_id: p.dk_id, stale: true, name: p.name }) : p))
    : e.men;

/** A time as the card says it, Eastern without the zone ("6:52 PM"); null when unknown. Pure. */
export const clockText = (ms) =>
  Number.isFinite(ms) ? (isoToEastern(new Date(ms).toISOString()) ?? "").replace(/ ET$/, "") || null : null;

/** The card's own time: "built 6:52 PM" for a built lineup, "saved 6:52 PM" for a saved one (a saved lineup keeps only its save time); null with none. Pure. */
export function madeText(e) {
  const ms = e.kind === "build" ? e.builtAt : Date.parse(e.savedAt ?? "");
  const t = clockText(ms);
  return t ? `${e.kind === "build" ? "built" : "saved"} ${t}` : null;
}
