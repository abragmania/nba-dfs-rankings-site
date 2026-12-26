// The player card's control strip (Adam 4:02-4:03 PM 12-10): right under the header and never collapsed, the role buttons and minutes boxes (card-role.js draws them into the slot) and, packed beside
// them, what else is known about his minutes and status (ours against TwoGun's is the table under it, card-figures.js): where our minutes come from, his usual minutes and tonight's change, his last game's minutes and role
// and his last 3 games' minutes average, his status tag, and whether his lineup spot is confirmed or expected. Small labels, bold values, explanations in hovers; DOM-free strings, tested in node.
// A missing figure is the board's dash with its reason, never zero (RULES R1, G62).
import { esc, wholeText, sgnMin, figSourceWord, statusBadge } from "./board-util.js?v=511d13a6e41b";
import { minChg } from "./player-table.js?v=511d13a6e41b";
import { isNum } from "./figures.js?v=511d13a6e41b";
import { dcls } from "./console-model.js?v=511d13a6e41b";

/** His recent minutes from the season's log (newest first): { last: { min, started }, avg3, n } or { why } when the log is not usable. Pure. */
export function recentMinutes(log) {
  if (log?.state !== "ok")
    return { why: log?.state === "error" ? `no game log: ${log.message}` : "the game log is still loading" };
  const games = (log.data.games ?? []).filter((g) => isNum(g.min)),
    top = games.slice(0, 3);
  if (!games.length) return { why: "no regular-season games on his log yet" };
  return {
    last: { min: games[0].min, started: games[0].started },
    avg3: top.reduce((s, g) => s + g.min, 0) / top.length,
    n: top.length,
  };
}

/** The strip's information chips as html. ctx: { dash(title), log (the card's log state), chip (the START/BENCH pill's data: role, state, title), inj (the news ruling for his status tag) }. */
export function stripInfoHtml(p, { dash, log = { state: "idle" }, chip = null, inj = null, settled = false }) {
  const c = (label, v, title = "", cls = "") =>
    `<span class="ci${cls ? ` ${cls}` : ""}"${title ? ` title="${esc(title)}"` : ""}><i>${label}</i> <b>${v}</b></span>`;
  const mine = p.minutes,
    chg = minChg(p),
    src = isNum(mine) ? figSourceWord(p, "min") : "";
  const off = p.dk_id == null ? "he is on the Out list, not in this slate's player pool" : null;
  const n = (v, why) => (isNum(v) ? wholeText(v) : dash(off ?? why));
  const rec = recentMinutes(log);
  const lastWord = rec.last
    ? `${wholeText(rec.last.min)}${typeof rec.last.started === "boolean" ? ` <small class="cirole">${rec.last.started ? "started" : "bench"}</small>` : ""}` // not in the box score: the minutes alone, counted under the game log
    : dash(rec.why);
  const badge = statusBadge(p, inj, settled);
  return [
    src ? c("from", esc(src), `Whose minutes the board shows: ${src}`) : "",
    c(
      "usual",
      `${n(p.min_usual, p.min_usual_note ?? "no usual minutes for him in this slate")}${chg !== null && isNum(p.min_usual) ? ` <i class="${dcls(chg)}">${sgnMin(chg)}</i>` : ""}`,
      `His usual (healthy) minutes, and tonight's change from them${p.min_usual_basis ? `: ${p.min_usual_basis}` : ""}`,
    ),
    c("last", lastWord, "His last game: minutes, and whether he started (box score)"),
    c(
      "last 3",
      rec.avg3 === undefined ? dash(rec.why) : wholeText(rec.avg3),
      `The average of his last ${rec.n ?? 3} games' minutes`,
    ),
    `<span class="ci" data-cbadge>${badge}</span>`, // empty (hidden by ui-sweep.css) with no tag; setBadge swaps it when a mark moves
    chip
      ? c(
          "lineup",
          chip.state === "confirmed" ? "confirmed" : "expected",
          chip.title,
          chip.state === "confirmed" ? "ok" : "exp",
        )
      : "",
  ]
    .filter(Boolean)
    .join("");
}
