// What the two answers of /api/slate/<slate>/lateswap share: the old screens' (lateswap-route.js) and the Entries page's (entries-route.js).
import { error } from "../../site/shim/log.js?v=dda6e0ce46cf";
import { throwIfCodeFault } from "../lib/bad-input.js?v=dda6e0ce46cf";
import { SLATE_NAME, listSlates, readLineups, readSlate } from "./store.js?v=dda6e0ce46cf";
import { readSpotsShown } from "./spots.js?v=dda6e0ce46cf";
import { slateFor } from "../lateswap/screen-ops.js?v=dda6e0ce46cf";
import { readSalaryTable } from "../lateswap/salary-table.js?v=dda6e0ce46cf";

/** The spots of a spots.json map that hold a lineup; an emptied spot ({ lineup_id: null }) holds none. */
export const heldOf = (spots) => Object.fromEntries(Object.entries(spots).filter(([, r]) => r.lineup_id !== null));

/** The Lineups tab's spots that hold a lineup, { name: { lineup_id, slots, assigned_at } }: its own code (spots.js) reads them. An unreadable
 *  file throws, never an empty map. */
export const heldSpots = (slate) => heldOf(readSpotsShown(slate).spots);

/** The saved lineups when a spot's lineup is about to land here (a row not applied yet, or an op that names a lineup): a Late one's Started and
 *  Lock men are locked with it (lateswap/late-locks.js). Nothing is read otherwise. An unreadable file throws: a lineup never lands without its locks unsaid. */
export function landing(slate, slateData, saved, spotsFile, op = null) {
  const waits = Object.entries(spotsFile).some(([n, r]) => saved?.spotSync?.[n] !== r.assigned_at);
  return waits || op === "setLineup" || op === "syncConfirm" ? readLineups(slate, slateData).lineups : [];
}

export const BOOT = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; // this server start: the count below begins again at 1 with each, and the page must know
let revision = 0; // counts the answers in the order the server made them (one request is handled whole at a time), so the page can tell a newer state from an older one
export const nextRevision = () => ++revision;

/** The one place the screen reads the slate: the newest pull's effective players (overrides applied), its Out list as the file has it and
 *  its games. A refreshed board shows here on the next request. Returns the slate or null after answering 500. */
export function slateNow(res, ctx, name, slateData) {
  const players = ctx.effectivePlayers(res, name, slateData);
  if (!players) return null;
  return { ...slateFor(name, players, slateData.out ?? []), games: slateData.games ?? [] };
}

export const mergeNotes = (saved, notes) =>
  notes.length ? { ...saved, syncNotes: [...new Set([...(saved.syncNotes ?? []), ...notes])] } : saved;

/** For a file refused because none of its men is on this slate: the sentence naming the day's other slate that has them (a man's DraftKings id differs by slate), or null when none does. */
export function otherSlateWords(slate, text, refusal) {
  if (!refusal.startsWith("No man in this file is on the slate")) return null;
  const ids = new Set((readSalaryTable(text).men ?? []).map((p) => p.dk_id));
  try {
    for (const { slate: name } of listSlates()) {
      if (name === slate || !SLATE_NAME.test(name) || name.slice(0, 11) !== slate.slice(0, 11)) continue;
      if (readSlate(name)?.players.some((p) => ids.has(p.dk_id)))
        return `These entries are for the ${name.slice(11)} slate. Choose it in the slate menu and drop the file again.`;
    }
  } catch (e) {
    throwIfCodeFault(e); // another slate that cannot be read leaves the plain refusal standing
    error("late swap: the day's other slates could not be read", { slate, error: e.message });
  }
  return null;
}
