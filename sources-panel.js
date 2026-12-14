// The page's own rows for the pull dropdown's Sources section (Lock, Projection, Numbers; the stamps are the status read's rows, foot-sections.js sourcesSection) and the short
// problem badges that stay in the main view (badgeHtml). The old "Sources and pull times" list at the page foot is gone (Adam 12-01). Pure strings, tested in node.
import { esc } from "./board-util.js";

const projWord = (s) =>
  s.proj_source === "ours"
    ? "Ours (our minutes x DK/min)"
    : s.proj_source === "twogun"
      ? "TwoGun's, as pulled"
      : "unknown";

/** Rows of [label, value, problem?] from the stamp texts already formatted by the page. */
export function sourceRows({ board, injuries, pulled, lock, slate, numbers }) {
  const miss = "missing";
  const rows = [
    ["Board", board ?? miss, board == null],
    ["Injuries", injuries ?? miss, injuries == null],
    ["Pulled", pulled ?? miss, pulled == null],
    ["Lock", lock ?? miss, lock == null],
  ];
  if (slate?.proj_source)
    rows.push([
      "Projection",
      slate.proj_problem ? `${projWord(slate)} · problem: ${slate.proj_problem}` : projWord(slate),
      Boolean(slate.proj_problem),
    ]);
  if (numbers) rows.push(["Numbers", numbers, false]);
  return rows;
}

/** The short problem badges that stay in the main view (at most about 60 characters each; the detail is the hover text). */
export function badgeHtml({ injuriesMissing = false, projProblem = "" } = {}) {
  const b = (text, title) => `<span class="pbadge" title="${esc(title)}">${esc(text)}</span>`;
  return [
    injuriesMissing ? b("Injuries: report time missing", "The TwoGun board row carries no injury report time") : "",
    projProblem ? b("Projections: problem", projProblem) : "",
  ]
    .filter(Boolean)
    .join("");
}
