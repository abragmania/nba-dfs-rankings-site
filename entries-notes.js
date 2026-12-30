// What the Entries page tells him, beside what it is about: the answer to his last press there (ui.notes, by place) and what the server's
// answer says still stands. Places: "top" (under the header strip), "names" (panel 1) and "lineups" (panel 2). Each can be closed.
import { esc } from "./lsw-common.js?v=024758a55451";
import { plural } from "./entries-plan.js?v=024758a55451";

const SHOWN = 4; // sentences shown before the rest fold

/** One message: { key, kind ("ok", "warn" or "err"), lines, buttons: [{ a, v, words, go (the bright one) }] }. */
export function noteHtml(n) {
  const line = (t) => `<div>${esc(t)}</div>`,
    more = n.lines.slice(SHOWN);
  return `<div class="en-note ${n.kind}" role="status"><div class="en-said">${n.lines.slice(0, SHOWN).map(line).join("")}${more.length ? `<details><summary>${more.length} more</summary>${more.map(line).join("")}</details>` : ""}</div>${(n.buttons ?? []).map((b) => `<button class="en-btn${b.go ? " go" : ""}" data-a="${b.a}" data-v="${esc(b.v ?? "")}">${esc(b.words)}</button>`).join("")}<button class="en-x" data-a="close" data-v="${esc(n.key)}" aria-label="Close this message" title="Close">×</button></div>`;
}

/** Why a lineup of his Lineups page could not go in, short: the server's reason names every man, slot and entry. */
function keepsWhy(why, label) {
  if (/hold different men/.test(why)) return "its entries hold different men who cannot be moved";
  if (/ must stay at .*?: (his game has started|his tip time)/.test(why)) return "its games have started";
  if (/ must stay at .*?: the file marks him LOCKED/.test(why)) return "DraftKings has locked men in it";
  if (/: (his game has started|his tip time)/.test(why)) return `a man in ${label} has started`;
  return why.split("\n")[0].replace(/\.$/, "");
}

/**
 * What the server noted as the Lineups page's lineups went in (screen-ops.js syncSpots), one short line in this page's names, or null when there
 * is nothing to say: an empty place was filled, which the table shows. labelOf: a saved lineup's name from its id. Any other note stays as it is.
 */
export function placeNote(text, labelOf) {
  const went = /^(.+?) now holds saved lineup (\S+) from (?:the|your) Lineups (?:tab|page)(?: \((.*)\))?\.$/.exec(text);
  if (went) {
    const [, name, id, moves = ""] = went;
    return moves.split("; ").every((m) => !m || / empty out, /.test(m))
      ? null
      : `${name} now has ${labelOf(id)} from your Lineups page.`;
  }
  const no = /^(.+?): saved lineup (\S+) (?:was )?not applied: ([\s\S]*)$/.exec(text);
  if (no) return `${no[1]} keeps its lineup: ${keepsWhy(no[3], labelOf(no[2]))}.`;
  const short = /^(.+?): (?:the|your) Lineups (?:tab|page)'s lineup (\S+) does not hold 8 men/.exec(text);
  if (short) return `${short[1]} keeps its lineup: ${labelOf(short[2])} does not have 8 players.`;
  return text;
}

/** What still stands by the server's own answer, by place. A closed one stays closed until its words change. */
function standing(M, ui, at) {
  if (at === "lineups")
    return M.waitingPlaces.map((w) => ({
      kind: "warn",
      lines: [w.why],
      buttons: w.incomplete
        ? []
        : w.takenBack
          ? [
              { a: "keepBack", v: w.name, words: "Keep it" },
              { a: "dkBack", v: w.name, words: "Put back what DraftKings has" },
            ]
          : [{ a: "useSaved", v: w.name, words: "Use the saved one" }],
    }));
  if (at !== "top") return [];
  const out = [],
    held = new Map();
  for (const h of M.changed.heldBack)
    for (const said of h.reasons.slice(0, 1)) {
      const why = said.replace(/ in entry \d+/g, ""); // the same reason for many entries is one line
      held.set(why, [...(held.get(why) ?? []), h.name]);
    }
  if (held.size)
    out.push({
      kind: "warn",
      lines: [...held].map(
        ([why, names]) =>
          `${plural(names.length, "entry stays", "entries stay")} out of the file (${[...new Set(names)].join(", ")}): ${why}`,
      ),
    });
  if (M.changed.unsure) out.push({ kind: "warn", lines: [M.changed.unsure.why] });
  if (M.changed.error) out.push({ kind: "err", lines: [M.changed.error] });
  const notes = M.notes.map((t) => placeNote(t, ui.labelOf)).filter((t) => t !== null);
  if (notes.length) out.push({ kind: "warn", lines: [...new Set(notes)], server: true });
  return out;
}

export function notesAt(M, ui, at) {
  const still = standing(M, ui, at)
    .map((n) => ({ ...n, key: `${n.server ? "server" : "still"}:${n.lines.join("|")}` }))
    .filter((n) => !ui.closed.has(n.key));
  return [...(ui.notes[at] ? [{ ...ui.notes[at], key: `said:${at}` }] : []), ...still];
}
