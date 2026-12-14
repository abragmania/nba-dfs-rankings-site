// The board's box score line and its place in the Data warnings count, from the slate route's box_freshness (server/boxes/freshness.js). Pure strings, tested in node; board.js
// draws them. With no box_freshness (the public site, which does not carry the boxes) nothing is said; ok with a clean night says nothing; stale, unknown or a bad
// overnight run is one line and one data warning.
import { warningText } from "./board-util.js";

const NAMED = 10; // teams named on the line; the rest are counted, all of them in the title
const md = (day) => String(day ?? "").slice(5); // "2026-11-09" -> "11-09"
const listed = (a, n) => `${a.slice(0, n).join(", ")}${a.length > n ? ` and ${a.length - n} more` : ""}`;

/** The one line, or "" when there is nothing to say: { text, title, counted }. The nightly job's bad or missing night (f.nightly, server/boxes/nightly.js) comes first,
 *  even when the boxes are fresh; a night the pull-time step has since made good (f.nightly_quiet, with fresh boxes) is shown but not counted as a data warning. */
export function boxNote(f) {
  const note = boxNoteCore(f);
  const left = Array.isArray(f?.left_out) ? f.left_out.map((g) => `${g.away}@${g.home} ${md(g.date)}: ${g.why}`) : []; // the NBA Cup Final (freshness.js left_out): named, never counted (G62)
  if (!left.length) return note;
  const head = note.text ? note.text.replace(/\.+$/, "") : "All box scores on file";
  return { ...note, text: `${head}. ${left.join(". ")}.` };
}

function boxNoteCore(f) {
  if (!f || typeof f !== "object") return { text: "", title: "", counted: false };
  const nightly = typeof f.nightly === "string" && f.nightly ? [f.nightly.replace(/\.+$/, "")] : [];
  if (f.ok === true)
    return nightly.length
      ? {
          text: `${nightly[0]}.`,
          title: f.checked_at ? `Checked ${f.checked_at}` : "",
          counted: f.nightly_quiet !== true,
        }
      : { text: "", title: "", counted: false };
  const stale = Array.isArray(f.stale) ? f.stale : [];
  const parts = [...nightly],
    titles = [];
  let missing = null; // the stale part alone: a finished game with no box score, for the Problems block (Adam 12-14)
  if (stale.length) {
    const teams = stale.map((s) => s.team);
    const dates = [...new Set(stale.flatMap((s) => (s.missing_games ?? []).map((g) => g.date)))].sort();
    const lastOnly = stale.every((s) => s.missing_games?.length === 1 && s.missing_games[0].date === s.last_played);
    const which =
      dates.length === 1 ? `${lastOnly ? "last game" : "game"} ${md(dates[0])}` : `games ${listed(dates.map(md), 4)}`;
    missing = `Box scores behind for ${listed(teams, NAMED)}: ${which} not on file, so minutes use older games.`;
    parts.push(`Box scores behind for ${listed(teams, NAMED)}: ${which} not on file — minutes use older games`);
    titles.push(
      ...stale.map(
        (s) =>
          `${s.team}: missing ${(s.missing_games ?? []).map((g) => `${md(g.date)} ${g.away} at ${g.home}`).join(", ")}; newest box on file ${s.newest_box ? md(s.newest_box) : "none"}`,
      ),
    );
  }
  if (f.state === "unknown" || !stale.length)
    parts.push(
      `Box score freshness unknown: ${String(f.why ?? "no reason given").replace(/\.+$/, "")} — minutes may use older games`,
    );
  const text = `${parts.join(". ")}.`;
  return {
    text,
    title: [...titles, f.checked_at ? `Checked ${f.checked_at}` : ""].filter(Boolean).join("\n"),
    counted: true,
    ...(missing ? { missing } : {}),
  };
}

const WHO = 5; // men named on the missed-games line; the rest are counted
/** The missed-games line (server/boxes/absence.js, the slate's absence_state): "" when every injured man was counted; else "Games missed: not counted (why)" or
 *  "Games missed: N men could not be counted (Name TEAM: why; ...); M stored boxes could not be read". Pure. */
export function absenceNote(a) {
  if (!a || typeof a !== "object") return { text: "", title: "" };
  const reason = (s) => String(s ?? "no reason given").replace(/\.+$/, "");
  if (a.state === "unknown") return { text: `Games missed: not counted (${reason(a.why)})`, title: "" };
  const who = Array.isArray(a.uncounted) ? a.uncounted : [],
    parts = [];
  if (who.length)
    parts.push(
      `${who.length} ${who.length === 1 ? "man" : "men"} could not be counted (${who
        .slice(0, WHO)
        .map((u) => `${u.name} ${u.team}: ${reason(u.why)}`)
        .join("; ")}${who.length > WHO ? `; and ${who.length - WHO} more` : ""})`,
    );
  if (a.unread_boxes > 0)
    parts.push(`${a.unread_boxes} stored box${a.unread_boxes === 1 ? "" : "es"} could not be read`);
  if (a.duplicate_rows > 0)
    parts.push(`${a.duplicate_rows} duplicate schedule row${a.duplicate_rows === 1 ? "" : "s"} skipped`);
  return {
    text: parts.length ? `Games missed: ${parts.join("; ")}` : "",
    title: who.map((u) => `${u.name} ${u.team}: ${reason(u.why)}`).join("\n"),
  };
}

/** The header's Data warnings lists from the slate: conflicts, missing, and the box score and missed-games lines as entries (unless the box one is quiet). The button's count is the three lengths added. */
export function noteLists(slate) {
  const box = boxNote(slate?.box_freshness),
    missed = absenceNote(slate?.absence_state).text;
  return {
    conflicts: (slate?.conflicts ?? []).map(warningText),
    missing: [
      ...(slate?.missing ?? []).map(warningText),
      ...(slate?.min_ours_problem ? [slate.min_ours_problem] : []),
      ...(slate?.proj_problem ? [slate.proj_problem] : []),
    ],
    boxes: [...(box.text && box.counted ? [box.text] : []), ...(missed ? [missed] : [])],
  };
}
export const warningCount = (n) => n.conflicts.length + n.missing.length + n.boxes.length;

const boxesKey = (f) =>
  JSON.stringify([f?.state ?? null, f?.stale ?? [], f?.why ?? null, f?.nightly ?? null, f?.nightly_quiet === true]);
/**
 * The once-a-minute box check (slate-refresh.js onBoxes): the new answer when its state, stale list or reason differs from the one on show, else null. Nothing is asked, and
 * null comes back, when the slate on show has no box_freshness (the public site, or an app that does not check). fetchAnswer() is GET /api/boxes/freshness; a failed or
 * shapeless answer is "unknown" with the reason, never kept as ok. Never throws.
 */
export async function freshBoxes(slateData, fetchAnswer, nowMs = Date.now()) {
  if (!slateData || typeof slateData !== "object" || !Object.hasOwn(slateData, "box_freshness")) return null;
  let f;
  try {
    f = await fetchAnswer();
    if (!f || typeof f !== "object" || typeof f.state !== "string" || !Array.isArray(f.stale))
      throw new Error("the answer has no state");
  } catch (e) {
    f = {
      checked_at: new Date(nowMs).toISOString(),
      state: "unknown",
      ok: false,
      stale: [],
      why: `the box score check could not be read (${e?.message ?? e})`,
      season: null,
    };
  }
  return boxesKey(f) === boxesKey(slateData.box_freshness) ? null : f;
}
